from datetime import datetime
from uuid import UUID

from pydantic import BaseModel, Field, model_validator

from app.schemas.common import CardType, CardTypeField, Difficulty, DifficultyField, text
from app.schemas.flashcard import Flashcard, FlashcardIn, FlashcardSync

Title = text(1, 120)
Subject = text(1, 60)
Description = text(0, 1000)

MAX_CARDS_PER_DECK = 200


class DeckCreate(BaseModel):
    title: Title
    subject: Subject
    description: Description | None = None
    difficulty: DifficultyField = Difficulty.medium
    card_type: CardTypeField = CardType.mixed
    flashcards: list[FlashcardIn] = Field(default_factory=list, max_length=MAX_CARDS_PER_DECK)


class DeckUpdate(BaseModel):
    title: Title | None = None
    subject: Subject | None = None
    description: Description | None = None
    difficulty: DifficultyField | None = None
    card_type: CardTypeField | None = None
    # The deck's complete, ordered card list. Cards left out are deleted.
    flashcards: list[FlashcardSync] | None = Field(default=None, max_length=MAX_CARDS_PER_DECK)

    @model_validator(mode="after")
    def at_least_one_field(self) -> "DeckUpdate":
        if not self.model_fields_set:
            raise ValueError("Provide at least one field to update.")
        for name in ("title", "subject", "difficulty", "card_type", "flashcards"):
            if name in self.model_fields_set and getattr(self, name) is None:
                raise ValueError(f"{name} cannot be null.")
        return self


class DeckSummary(BaseModel):
    """A deck as listed on the dashboard / My Decks, with study progress."""

    id: UUID
    title: str
    subject: str
    description: str | None = None
    difficulty: Difficulty
    card_type: CardType
    total_cards: int
    known_count: int = 0
    needs_practice_count: int = 0
    review_count: int = 0
    session_count: int = 0
    last_studied_at: datetime | None = None
    created_at: datetime
    updated_at: datetime


class DeckDetail(DeckSummary):
    flashcards: list[Flashcard]
