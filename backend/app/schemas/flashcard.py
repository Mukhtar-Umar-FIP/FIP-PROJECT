from datetime import datetime
from uuid import UUID

from pydantic import BaseModel, ConfigDict, model_validator

from app.schemas.common import Difficulty, DifficultyField, StudyStatus, text

Question = text(1, 1000)
Answer = text(1, 3000)
Topic = text(0, 120)


class FlashcardBase(BaseModel):
    question: Question
    answer: Answer
    difficulty: DifficultyField = Difficulty.medium
    topic: Topic = ""


class FlashcardIn(FlashcardBase):
    """A card supplied as part of a new deck."""


class FlashcardSync(FlashcardBase):
    """A card in an edited deck. Cards with the id of an existing card update it
    (keeping its study progress); cards without one are added."""

    id: UUID | None = None


class FlashcardCreate(FlashcardBase):
    """Add a single card to an existing deck."""

    deck_id: UUID


class FlashcardUpdate(BaseModel):
    question: Question | None = None
    answer: Answer | None = None
    difficulty: DifficultyField | None = None
    topic: Topic | None = None
    position: int | None = None

    @model_validator(mode="after")
    def at_least_one_field(self) -> "FlashcardUpdate":
        if not self.model_fields_set:
            raise ValueError("Provide at least one field to update.")
        for name in ("question", "answer", "difficulty", "topic"):
            if name in self.model_fields_set and getattr(self, name) is None:
                raise ValueError(f"{name} cannot be null.")
        return self


class Flashcard(FlashcardBase):
    model_config = ConfigDict(from_attributes=True)

    id: UUID
    deck_id: UUID
    position: int | None = None
    # The card's latest study result; null until it has been reviewed.
    status: StudyStatus | None = None
    created_at: datetime
    updated_at: datetime
