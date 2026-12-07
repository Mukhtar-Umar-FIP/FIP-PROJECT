from uuid import UUID

from fastapi import APIRouter, Response, status

from app.api.deps import RepositoryDep
from app.core.errors import NotFoundError
from app.schemas.progress import DeckProgress, ProgressCreate, ProgressRecord, ProgressSummary

router = APIRouter(prefix="/progress", tags=["progress"])


@router.post("", response_model=ProgressRecord, status_code=status.HTTP_201_CREATED, summary="Record a study result")
async def record_progress(payload: ProgressCreate, repo: RepositoryDep) -> ProgressRecord:
    return await repo.record_progress(payload.flashcard_id, payload.status)


# Declared before /{deck_id} so "summary" is not parsed as a deck id.
@router.get("/summary", response_model=ProgressSummary, summary="Dashboard statistics")
async def progress_summary(repo: RepositoryDep) -> ProgressSummary:
    return await repo.get_progress_summary()


@router.get("/{deck_id}", response_model=DeckProgress, summary="Study progress for a deck")
async def deck_progress(deck_id: UUID, repo: RepositoryDep) -> DeckProgress:
    progress = await repo.get_deck_progress(deck_id)
    if progress is None:
        raise NotFoundError("Deck not found.")
    return progress


@router.delete("/{deck_id}", status_code=status.HTTP_204_NO_CONTENT, summary="Reset a deck's study progress")
async def reset_progress(deck_id: UUID, repo: RepositoryDep) -> Response:
    if not await repo.reset_progress(deck_id):
        raise NotFoundError("Deck not found.")
    return Response(status_code=status.HTTP_204_NO_CONTENT)
