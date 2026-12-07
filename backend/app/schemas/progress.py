from datetime import datetime
from uuid import UUID

from pydantic import BaseModel

from app.schemas.common import StudyStatus, StudyStatusField


class ProgressCreate(BaseModel):
    flashcard_id: UUID
    status: StudyStatusField


class ProgressRecord(BaseModel):
    id: UUID
    flashcard_id: UUID
    status: StudyStatus
    reviewed_at: datetime


class CardProgress(BaseModel):
    flashcard_id: UUID
    status: StudyStatus
    reviewed_at: datetime


class DeckProgress(BaseModel):
    deck_id: UUID
    total_cards: int
    known: int
    needs_practice: int
    not_studied: int
    review_count: int
    last_studied_at: datetime | None
    cards: list[CardProgress]


class ProgressSummary(BaseModel):
    total_decks: int
    total_flashcards: int
    total_reviews: int
    cards_reviewed: int
    known: int
    needs_practice: int
