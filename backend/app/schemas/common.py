"""Shared enums and helpers for request/response models."""

from enum import StrEnum
from typing import Annotated

from pydantic import BeforeValidator, StringConstraints


def _lower(value: object) -> object:
    """Accept 'Easy', 'EASY' or 'easy' — the AI and humans are inconsistent."""
    return value.strip().lower().replace(" ", "_").replace("-", "_") if isinstance(value, str) else value


class Difficulty(StrEnum):
    easy = "easy"
    medium = "medium"
    hard = "hard"


class CardType(StrEnum):
    qa = "qa"
    definitions = "definitions"
    mixed = "mixed"


class StudyStatus(StrEnum):
    known = "known"
    needs_practice = "needs_practice"


DifficultyField = Annotated[Difficulty, BeforeValidator(_lower)]
CardTypeField = Annotated[CardType, BeforeValidator(_lower)]
StudyStatusField = Annotated[StudyStatus, BeforeValidator(_lower)]


def text(min_length: int, max_length: int):
    """A trimmed string with length limits."""
    return Annotated[str, StringConstraints(strip_whitespace=True, min_length=min_length, max_length=max_length)]
