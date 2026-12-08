"""Request/response models for AI flashcard generation and document upload."""

from enum import StrEnum
from typing import Annotated, Literal

from pydantic import BaseModel, BeforeValidator, Field

from app.schemas.common import CardType, CardTypeField, Difficulty, DifficultyField, _lower
from app.schemas.common import text as bounded
from app.schemas.flashcard import Answer, Question, Topic

MAX_MATERIAL_CHARS = 200_000
MIN_CARDS, MAX_CARDS = 1, 30


class GenerationFocus(StrEnum):
    balanced = "balanced"
    concepts = "concepts"
    details = "details"


GenerationFocusField = Annotated[GenerationFocus, BeforeValidator(_lower)]
CardCount = Annotated[int, Field(ge=MIN_CARDS, le=MAX_CARDS)]


class GenerationOptions(BaseModel):
    """How the cards should be written. Shared by text and document generation."""

    count: CardCount = 10
    difficulty: DifficultyField = Difficulty.medium
    card_type: CardTypeField = CardType.mixed
    focus: GenerationFocusField = GenerationFocus.balanced
    include_topics: bool = True
    subject: bounded(0, 60) = ""
    title: bounded(0, 120) = ""
    # Optional steer for retrieval, e.g. "photosynthesis light reactions".
    query: bounded(0, 300) = ""


class GenerationRequest(GenerationOptions):
    """POST /api/flashcards/generate — generate from pasted text."""

    text: bounded(1, MAX_MATERIAL_CHARS)


class GeneratedFlashcard(BaseModel):
    """A draft card. It is not saved until the user saves the deck."""

    question: Question
    answer: Answer
    difficulty: DifficultyField = Difficulty.medium
    topic: Topic = ""
    # The PDF page the answer comes from, when the material has page markers.
    source_page: int | None = None


class RetrievalInfo(BaseModel):
    """How the material was narrowed down before it reached the model."""

    strategy: Literal["full_text", "tfidf", "sampled"]
    chunks_total: int
    chunks_used: int
    characters_used: int


class GenerationResponse(BaseModel):
    flashcards: list[GeneratedFlashcard]
    requested: int
    generated: int
    # Set when the material only supported fewer cards than requested.
    notice: str | None = None
    model: str
    retrieval: RetrievalInfo


class DocumentInfo(BaseModel):
    filename: str
    file_type: Literal["pdf", "txt"]
    pages: int | None = None
    characters: int
    words: int
    # True when the text was cut at the material limit.
    truncated: bool = False


class ExtractedDocument(DocumentInfo):
    """POST /api/documents/extract — the text, for review before generating."""

    text: str


class DocumentGenerationResponse(GenerationResponse):
    """POST /api/documents/generate — cards plus what was read from the file."""

    document: DocumentInfo
