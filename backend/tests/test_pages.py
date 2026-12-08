"""Source-page references: PDF page markers → retrieval → prompt → card → saved deck."""

import json

from app.core.config import Settings
from app.prompts.flashcard_prompts import build_messages
from app.schemas.common import CardType, Difficulty
from app.schemas.generation import GenerationFocus, GenerationOptions
from app.services.flashcard_generator import FlashcardGenerator, parse_flashcards
from app.services.pages import page_at, pages_in, strip_markers
from app.services.retrieval import select_context
from tests.fakes import FakeChatClient
from tests.test_documents import make_pdf, upload

PAGED = (
    "[Page 1]\nPhotosynthesis converts light energy into chemical energy stored in glucose molecules.\n\n"
    "[Page 2]\nThe Calvin cycle in the stroma fixes carbon dioxide using ATP and NADPH from the light reactions.\n\n"
    "[Page 4]\nStomata are pores on the leaf surface; guard cells open and close them to control gas exchange."
)


def reply(*cards: dict) -> str:
    base = {"question": "Q?", "answer": "A.", "difficulty": "medium", "topic": "T"}
    return json.dumps({"flashcards": [{**base, "question": f"Q{i}?", **c} for i, c in enumerate(cards)], "notice": None})


# ------------------------------------------------------------------ markers


def test_marker_helpers():
    assert pages_in(PAGED) == {1, 2, 4}
    assert page_at(PAGED, 0) == 1
    assert page_at(PAGED, PAGED.index("Calvin")) == 2
    assert page_at(PAGED, PAGED.index("Stomata")) == 4
    assert page_at("No markers here.", 5) is None
    assert "[Page" not in strip_markers(PAGED)
    # Only a whole line counts as a marker, not a mention in the text.
    assert pages_in("See [Page 9] for details.") == set()


def test_pdf_pages_are_marked_and_blank_pages_skipped(client):
    body = upload(client, "notes.pdf", make_pdf("Cells are the unit of life.", "", "Mitochondria make ATP.")).json()
    assert body["pages"] == 3
    assert pages_in(body["text"]) == {1, 3}  # page 2 is blank
    assert body["words"] == 9


def test_txt_files_have_no_page_markers(client):
    body = upload(client, "notes.txt", b"Cells are the unit of life. Mitochondria make ATP.").json()
    assert pages_in(body["text"]) == set()


# ---------------------------------------------------------------- retrieval


def test_every_selected_passage_names_its_page():
    pages = [f"[Page {n}]\n" + " ".join(f"topic{n}word{i} filler text about subject {n}." for i in range(120)) for n in range(1, 9)]
    text = "\n\n".join(pages)
    result = select_context(text, max_chars=3000, query="topic6word50", chunk_words=60, overlap_words=10)
    assert result.strategy == "tfidf"
    for passage in result.context.split("\n\n...\n\n"):
        assert passage.startswith("[Page "), passage[:40]
        assert "]\n" in passage[:14]
    assert 6 in pages_in(result.context)


def test_markers_do_not_affect_tfidf_vocabulary():
    plain = "\n\n".join(" ".join(f"alpha{n} beta{i}." for i in range(200)) for n in range(4))
    marked = "\n\n".join(f"[Page {n + 1}]\n" + " ".join(f"alpha{n} beta{i}." for i in range(200)) for n in range(4))
    a = select_context(plain, max_chars=2000, query="alpha2", chunk_words=80, overlap_words=10)
    b = select_context(marked, max_chars=2000, query="alpha2", chunk_words=80, overlap_words=10)
    assert a.chunks_used == b.chunks_used and "alpha2" in b.context


# ------------------------------------------------------------------- prompt


def _messages(has_pages: bool) -> str:
    return build_messages(
        material=PAGED, count=3, difficulty=Difficulty.medium, card_type=CardType.qa,
        focus=GenerationFocus.balanced, include_topics=True, has_pages=has_pages,
    )[1]["content"]


def test_prompt_asks_for_pages_only_when_material_has_them():
    assert '"source_page"' in _messages(True)
    assert "Source pages" not in _messages(False)


# ------------------------------------------------------------ parsing cards


def test_page_kept_when_the_model_saw_it():
    cards, _ = parse_flashcards(reply({"source_page": 2}, {"source_page": "4"}), GenerationOptions(), {1, 2, 4})
    assert [c.source_page for c in cards] == [2, 4]


def test_unknown_or_invalid_page_is_dropped_but_card_kept():
    cards, _ = parse_flashcards(
        reply({"source_page": 3}, {"source_page": "two"}, {"source_page": True}, {"source_page": None}, {}),
        GenerationOptions(),
        {1, 2, 4},
    )
    assert len(cards) == 5
    assert all(c.source_page is None for c in cards)


def test_pasted_text_never_gets_a_page():
    cards, _ = parse_flashcards(reply({"source_page": 1}), GenerationOptions(), set())
    assert cards[0].source_page is None


async def test_generator_passes_pages_through():
    ai = FakeChatClient(reply({"source_page": 1}, {"source_page": 4}, {"source_page": 7}))
    result = await FlashcardGenerator(ai, Settings(_env_file=None)).generate(PAGED, GenerationOptions(count=3))
    assert [c.source_page for c in result.flashcards] == [1, 4, None]  # page 7 isn't in the material
    assert "Source pages" in ai.last_prompt


async def test_word_minimum_ignores_markers():
    ai = FakeChatClient(reply({}))
    generator = FlashcardGenerator(ai, Settings(_env_file=None))
    try:
        await generator.generate("[Page 1]\n[Page 2]\n[Page 3]\nToo short.", GenerationOptions())
    except Exception as exc:
        assert getattr(exc, "code", "") == "insufficient_material"
    else:
        raise AssertionError("expected insufficient_material")
    assert not ai.calls


# ------------------------------------------------------------------- saving


def test_page_is_saved_and_returned(client):
    deck = client.post("/api/decks", json={"title": "Bio", "subject": "Biology", "flashcards": [
        {"question": "Q1?", "answer": "A1.", "source_page": 3},
        {"question": "Q2?", "answer": "A2."},
    ]}).json()
    assert [c["source_page"] for c in deck["flashcards"]] == [3, None]

    edited = client.put(f"/api/decks/{deck['id']}", json={"flashcards": [
        {"id": deck["flashcards"][0]["id"], "question": "Q1 edited?", "answer": "A1.", "source_page": 3},
        {"question": "New?", "answer": "New."},
    ]}).json()
    assert [c["source_page"] for c in edited["flashcards"]] == [3, None]


def test_invalid_page_is_rejected_on_save(client):
    response = client.post("/api/decks", json={"title": "Bio", "subject": "Biology", "flashcards": [
        {"question": "Q?", "answer": "A.", "source_page": 0},
    ]})
    assert response.status_code == 422
