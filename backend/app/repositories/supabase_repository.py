"""Supabase (PostgREST) implementation of the Repository protocol.

An instance is bound to one signed-in user. Every query is filtered by that
user's id, directly on `decks` or through the deck for flashcards and study
progress, so one user can never read or change another user's data.

Every query goes through `_run`, which converts driver errors into the app's
own exceptions so routes never see raw SQL errors or connection details.
"""

import logging
import re
from typing import Any
from uuid import UUID

import httpx
from postgrest.exceptions import APIError
from supabase import AsyncClient

from app.core.errors import DatabaseError, DatabaseUnavailableError, NotFoundError, ValidationFailedError
from app.schemas.common import StudyStatus
from app.schemas.deck import DeckCreate, DeckDetail, DeckSummary
from app.schemas.flashcard import Flashcard, FlashcardCreate
from app.schemas.progress import CardProgress, DeckProgress, ProgressRecord, ProgressSummary

logger = logging.getLogger("flashgen.repository")

# PostgreSQL error codes we translate into friendly API errors.
FOREIGN_KEY_VIOLATION = "23503"
CHECK_VIOLATION = "23514"
NOT_NULL_VIOLATION = "23502"
INVALID_TEXT_REPRESENTATION = "22P02"
NO_DATA_FOUND = "P0002"  # raised by our functions when a deck isn't the user's

FLASHCARD_COLUMNS = "id, deck_id, question, answer, difficulty, topic, source_page, position, created_at, updated_at"
DECK_FIELDS = {"title", "subject", "description", "difficulty", "card_type"}
DECK_NOT_FOUND = "Deck not found."


def _safe_search(term: str) -> str:
    """Strip characters with meaning in PostgREST filter syntax."""
    return re.sub(r"[,()*%\\.:\"']", " ", term).strip()


class SupabaseRepository:
    def __init__(self, client: AsyncClient, user_id: UUID) -> None:
        self.db = client
        self.user_id = str(user_id)

    # ------------------------------------------------------------------ helpers

    async def _run(self, query: Any, *, missing_parent: str | None = None) -> Any:
        """Execute a PostgREST query and return `response.data`, translating errors."""
        try:
            response = await query.execute()
        except APIError as exc:
            code = getattr(exc, "code", None)
            logger.warning("Supabase API error %s: %s", code, getattr(exc, "message", exc))
            if code == NO_DATA_FOUND:
                raise NotFoundError(missing_parent or DECK_NOT_FOUND) from exc
            if code == FOREIGN_KEY_VIOLATION and missing_parent:
                raise NotFoundError(missing_parent) from exc
            if code in (CHECK_VIOLATION, NOT_NULL_VIOLATION, INVALID_TEXT_REPRESENTATION):
                raise ValidationFailedError("Some of the values provided are not valid.") from exc
            raise DatabaseError("The database rejected the request.") from exc
        except (httpx.TimeoutException, httpx.NetworkError) as exc:
            logger.error("Supabase connection problem: %s", exc.__class__.__name__)
            raise DatabaseUnavailableError("The database is temporarily unavailable. Please try again.") from exc
        except httpx.HTTPError as exc:
            logger.error("Supabase HTTP error: %s", exc.__class__.__name__)
            raise DatabaseError("The database request failed.") from exc
        return response.data if response is not None else None

    async def _execute(self, query: Any, *, missing_parent: str | None = None) -> list[dict]:
        """Execute a query that returns rows."""
        data = await self._run(query, missing_parent=missing_parent)
        if data is None:
            return []
        return data if isinstance(data, list) else [data]

    async def _rpc(self, fn: str, params: dict | None = None) -> Any:
        return await self._run(self.db.rpc(fn, {"p_user_id": self.user_id, **(params or {})}))

    def _my_decks(self, table: str = "decks", columns: str = "*") -> Any:
        return self.db.table(table).select(columns).eq("user_id", self.user_id)

    async def _owns_deck(self, deck_id: UUID) -> bool:
        return bool(await self._execute(self._my_decks(columns="id").eq("id", str(deck_id)).limit(1)))

    async def _owns_card(self, flashcard_id: UUID) -> bool:
        rows = await self._execute(
            self.db.table("flashcards")
            .select("id, decks!inner(user_id)")
            .eq("id", str(flashcard_id))
            .eq("decks.user_id", self.user_id)
            .limit(1)
        )
        return bool(rows)

    async def _cards(self, deck_ids: list[str]) -> dict[str, list[dict]]:
        """Flashcards (with their latest study status) grouped by deck id."""
        if not deck_ids:
            return {}
        cards = await self._execute(
            self.db.table("flashcards")
            .select(FLASHCARD_COLUMNS)
            .in_("deck_id", deck_ids)
            .order("position")
            .order("created_at")
        )
        statuses = await self._execute(
            self.db.table("latest_card_status").select("flashcard_id, status").in_("deck_id", deck_ids)
        )
        status_by_card = {s["flashcard_id"]: s["status"] for s in statuses}
        grouped: dict[str, list[dict]] = {d: [] for d in deck_ids}
        for card in cards:
            grouped.setdefault(card["deck_id"], []).append({**card, "status": status_by_card.get(card["id"])})
        return grouped

    # -------------------------------------------------------------------- decks

    async def list_decks(
        self, search: str | None = None, subject: str | None = None, include_cards: bool = False
    ) -> list[DeckSummary] | list[DeckDetail]:
        query = self._my_decks("deck_summaries").order("created_at", desc=True)
        if subject:
            query = query.eq("subject", subject)
        if search and (term := _safe_search(search)):
            query = query.or_(f"title.ilike.*{term}*,subject.ilike.*{term}*")
        rows = await self._execute(query)
        if not include_cards:
            return [DeckSummary.model_validate(r) for r in rows]
        cards = await self._cards([r["id"] for r in rows])
        return [DeckDetail.model_validate({**r, "flashcards": cards.get(r["id"], [])}) for r in rows]

    async def get_deck(self, deck_id: UUID) -> DeckDetail | None:
        rows = await self._execute(self._my_decks("deck_summaries").eq("id", str(deck_id)).limit(1))
        if not rows:
            return None
        cards = await self._cards([rows[0]["id"]])
        return DeckDetail.model_validate({**rows[0], "flashcards": cards.get(rows[0]["id"], [])})

    async def create_deck(self, data: DeckCreate) -> DeckDetail:
        deck = data.model_dump(mode="json", exclude={"flashcards"})
        cards = [c.model_dump(mode="json") for c in data.flashcards]
        deck_id = await self._rpc("create_deck_with_flashcards", {"p_deck": deck, "p_flashcards": cards})
        created = await self.get_deck(UUID(str(deck_id)))
        if created is None:  # pragma: no cover - would indicate a broken RPC
            raise DatabaseError("The deck could not be created.")
        return created

    async def update_deck(self, deck_id: UUID, changes: dict) -> DeckDetail | None:
        fields = {k: v for k, v in changes.items() if k in DECK_FIELDS}
        if fields:
            rows = await self._execute(
                self.db.table("decks").update(fields).eq("id", str(deck_id)).eq("user_id", self.user_id)
            )
            if not rows:
                return None
        if changes.get("flashcards") is not None:
            try:
                await self._rpc(
                    "replace_deck_flashcards", {"p_deck_id": str(deck_id), "p_flashcards": changes["flashcards"]}
                )
            except NotFoundError:
                return None
        return await self.get_deck(deck_id)

    async def delete_deck(self, deck_id: UUID) -> bool:
        # Flashcards and their study progress are removed by ON DELETE CASCADE.
        rows = await self._execute(
            self.db.table("decks").delete().eq("id", str(deck_id)).eq("user_id", self.user_id)
        )
        return bool(rows)

    async def complete_session(self, deck_id: UUID) -> DeckDetail | None:
        try:
            await self._rpc("complete_study_session", {"p_deck_id": str(deck_id)})
        except NotFoundError:
            return None
        return await self.get_deck(deck_id)

    # --------------------------------------------------------------- flashcards

    async def list_flashcards(self, deck_id: UUID) -> list[Flashcard] | None:
        if not await self._owns_deck(deck_id):
            return None
        cards = await self._cards([str(deck_id)])
        return [Flashcard.model_validate(r) for r in cards.get(str(deck_id), [])]

    async def create_flashcard(self, data: FlashcardCreate) -> Flashcard:
        if not await self._owns_deck(data.deck_id):
            raise NotFoundError(DECK_NOT_FOUND)
        rows = await self._execute(
            self.db.table("flashcards").insert(data.model_dump(mode="json")),
            missing_parent=DECK_NOT_FOUND,
        )
        return Flashcard.model_validate(rows[0])

    async def update_flashcard(self, flashcard_id: UUID, changes: dict) -> Flashcard | None:
        if not await self._owns_card(flashcard_id):
            return None
        rows = await self._execute(self.db.table("flashcards").update(changes).eq("id", str(flashcard_id)))
        if not rows:
            return None
        status = await self._execute(
            self.db.table("latest_card_status").select("status").eq("flashcard_id", str(flashcard_id)).limit(1)
        )
        return Flashcard.model_validate({**rows[0], "status": status[0]["status"] if status else None})

    async def delete_flashcard(self, flashcard_id: UUID) -> bool:
        if not await self._owns_card(flashcard_id):
            return False
        rows = await self._execute(self.db.table("flashcards").delete().eq("id", str(flashcard_id)))
        return bool(rows)

    # ----------------------------------------------------------------- progress

    async def record_progress(self, flashcard_id: UUID, status: StudyStatus) -> ProgressRecord:
        if not await self._owns_card(flashcard_id):
            raise NotFoundError("Flashcard not found.")
        rows = await self._execute(
            self.db.table("study_progress").insert({"flashcard_id": str(flashcard_id), "status": status.value}),
            missing_parent="Flashcard not found.",
        )
        return ProgressRecord.model_validate(rows[0])

    async def reset_progress(self, deck_id: UUID) -> bool:
        try:
            await self._rpc("reset_deck_progress", {"p_deck_id": str(deck_id)})
        except NotFoundError:
            return False
        return True

    async def get_deck_progress(self, deck_id: UUID) -> DeckProgress | None:
        deck_rows = await self._execute(
            self._my_decks(
                "deck_summaries", "id, total_cards, known_count, needs_practice_count, review_count, last_studied_at"
            )
            .eq("id", str(deck_id))
            .limit(1)
        )
        if not deck_rows:
            return None
        deck = deck_rows[0]
        statuses = await self._execute(
            self.db.table("latest_card_status").select("flashcard_id, status, reviewed_at").eq("deck_id", str(deck_id))
        )
        known, practice = deck["known_count"], deck["needs_practice_count"]
        return DeckProgress(
            deck_id=deck_id,
            total_cards=deck["total_cards"],
            known=known,
            needs_practice=practice,
            not_studied=max(deck["total_cards"] - known - practice, 0),
            review_count=deck["review_count"],
            last_studied_at=deck["last_studied_at"],
            cards=[CardProgress.model_validate(s) for s in statuses],
        )

    async def get_progress_summary(self) -> ProgressSummary:
        return ProgressSummary.model_validate(await self._rpc("get_progress_summary"))
