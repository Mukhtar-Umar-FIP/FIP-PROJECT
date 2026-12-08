"""Flashcard generation: material → retrieval → prompt → model → validated cards."""

import json
import logging
import re
from typing import Any

from pydantic import ValidationError
from starlette.concurrency import run_in_threadpool

from app.core.config import Settings
from app.core.errors import AIServiceError, InsufficientMaterialError
from app.prompts.flashcard_prompts import REPAIR_PROMPT, build_messages
from app.schemas.common import Difficulty
from app.schemas.generation import GeneratedFlashcard, GenerationOptions, GenerationResponse, RetrievalInfo
from app.services.document_processor import clean_text
from app.services.openrouter import ChatClient
from app.services.pages import pages_in, strip_markers
from app.services.retrieval import select_context

logger = logging.getLogger("flashgen.generator")

MIN_MATERIAL_WORDS = 15
MAX_TOPIC_CHARS = 120
_FENCE = re.compile(r"^```[a-zA-Z]*\s*|\s*```$")


class FlashcardGenerator:
    def __init__(self, client: ChatClient, settings: Settings) -> None:
        self._client = client
        self._settings = settings

    async def generate(self, material: str, options: GenerationOptions) -> GenerationResponse:
        material = clean_text(material)
        if len(strip_markers(material).split()) < MIN_MATERIAL_WORDS:
            raise InsufficientMaterialError(
                "There isn't enough material to make flashcards. Add at least a few sentences."
            )

        s = self._settings
        retrieval = await run_in_threadpool(
            select_context,
            material[: s.max_material_chars],
            max_chars=s.max_context_chars,
            query=options.query or options.title,
            chunk_words=s.chunk_words,
            overlap_words=min(s.chunk_overlap_words, s.chunk_words - 1),
        )

        # Pages the model actually saw: a card may only cite one of these.
        pages = pages_in(retrieval.context)
        messages = build_messages(
            material=retrieval.context,
            count=options.count,
            difficulty=options.difficulty,
            card_type=options.card_type,
            focus=options.focus,
            include_topics=options.include_topics,
            subject=options.subject,
            title=options.title,
            is_excerpt=retrieval.is_excerpt,
            has_pages=bool(pages),
        )

        completion = await self._client.complete(messages)
        parsed = parse_flashcards(completion.content, options, pages)
        if parsed is None:
            # One repair attempt: show the model its reply and restate the contract.
            logger.warning("Unparseable model output (finish_reason=%s); retrying once", completion.finish_reason)
            retry_messages = [
                *messages,
                {"role": "assistant", "content": completion.content[:8000]},
                {"role": "user", "content": REPAIR_PROMPT},
            ]
            completion = await self._client.complete(retry_messages)
            parsed = parse_flashcards(completion.content, options, pages)
        if parsed is None:
            raise AIServiceError("The AI returned a response we couldn't use. Please try again.")

        cards, notice = parsed
        cards = deduplicate(cards)[: options.count]
        if not cards:
            raise InsufficientMaterialError(
                notice or "The material doesn't contain enough information to make flashcards."
            )
        if len(cards) < options.count:
            notice = notice or (
                f"The material supported {len(cards)} of the {options.count} flashcards requested."
            )
        else:
            notice = None

        return GenerationResponse(
            flashcards=cards,
            requested=options.count,
            generated=len(cards),
            notice=notice,
            model=completion.model,
            retrieval=RetrievalInfo(
                strategy=retrieval.strategy,
                chunks_total=retrieval.chunks_total,
                chunks_used=retrieval.chunks_used,
                characters_used=len(retrieval.context),
            ),
        )


def parse_flashcards(
    content: str, options: GenerationOptions, pages: set[int] | None = None
) -> tuple[list[GeneratedFlashcard], str | None] | None:
    """Parse and validate the model's reply.

    Returns None when the reply isn't JSON in the expected shape (worth a
    retry). Individual invalid cards are dropped rather than failing the batch.
    """
    data = _load_json(content)
    if isinstance(data, dict):
        items = data.get("flashcards", data.get("cards"))
        notice = data.get("notice") if isinstance(data.get("notice"), str) else None
    elif isinstance(data, list):
        items, notice = data, None
    else:
        return None
    if not isinstance(items, list):
        return None

    cards: list[GeneratedFlashcard] = []
    for item in items:
        card = _to_card(item, options, pages or set())
        if card is not None:
            cards.append(card)
    if items and not cards:
        return None  # every card was malformed: treat like unparseable output
    return cards, (notice.strip()[:500] or None) if notice else None


def _load_json(content: str) -> Any:
    text = _FENCE.sub("", content.strip())
    start = min((i for i in (text.find("{"), text.find("[")) if i >= 0), default=-1)
    if start < 0:
        return None
    try:
        # raw_decode ignores any commentary after the JSON value.
        value, _ = json.JSONDecoder().raw_decode(text[start:])
    except json.JSONDecodeError:
        return None
    return value


def _to_card(item: Any, options: GenerationOptions, pages: set[int]) -> GeneratedFlashcard | None:
    if not isinstance(item, dict):
        return None
    item = {str(k).lower(): v for k, v in item.items()}
    difficulty = str(item.get("difficulty", "")).strip().lower()
    topic = item.get("topic") if options.include_topics else ""
    try:
        return GeneratedFlashcard(
            question=item.get("question") or item.get("front"),
            answer=item.get("answer") or item.get("back"),
            difficulty=difficulty if difficulty in Difficulty.__members__ else options.difficulty,
            topic=(topic.strip()[:MAX_TOPIC_CHARS] if isinstance(topic, str) else ""),
            source_page=_source_page(item.get("source_page", item.get("page")), pages),
        )
    except ValidationError:
        return None


def _source_page(value: Any, pages: set[int]) -> int | None:
    """The cited page, if it is one the model was shown. Anything else is dropped (the card is kept)."""
    if isinstance(value, bool):
        return None
    if isinstance(value, str) and value.strip().isdigit():
        value = int(value.strip())
    return value if isinstance(value, int) and value in pages else None


def _normalise(question: str) -> str:
    return " ".join(re.sub(r"[^\w\s]", " ", question.lower()).split())


def deduplicate(cards: list[GeneratedFlashcard]) -> list[GeneratedFlashcard]:
    seen: set[str] = set()
    unique = []
    for card in cards:
        key = _normalise(card.question)
        if key not in seen:
            seen.add(key)
            unique.append(card)
    return unique
