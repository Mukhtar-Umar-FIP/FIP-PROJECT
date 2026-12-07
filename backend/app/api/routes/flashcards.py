from uuid import UUID

from fastapi import APIRouter, Response, status

from app.api.deps import CurrentUser, GeneratorDep, RepositoryDep
from app.core.errors import NotFoundError
from app.schemas.flashcard import Flashcard, FlashcardCreate, FlashcardUpdate
from app.schemas.generation import GenerationRequest, GenerationResponse

router = APIRouter(prefix="/flashcards", tags=["flashcards"])

FLASHCARD_NOT_FOUND = "Flashcard not found."


@router.post(
    "/generate",
    response_model=GenerationResponse,
    summary="Generate flashcards from study material",
    description=(
        "Generates draft flashcards from pasted text with the configured OpenRouter model. "
        "Nothing is saved: review the cards, then save them with POST /api/decks."
    ),
)
async def generate_flashcards(payload: GenerationRequest, generator: GeneratorDep, _: CurrentUser) -> GenerationResponse:
    return await generator.generate(payload.text, payload)


@router.get("/{deck_id}", response_model=list[Flashcard], summary="List a deck's flashcards")
async def list_flashcards(deck_id: UUID, repo: RepositoryDep) -> list[Flashcard]:
    cards = await repo.list_flashcards(deck_id)
    if cards is None:
        raise NotFoundError("Deck not found.")
    return cards


@router.post("", response_model=Flashcard, status_code=status.HTTP_201_CREATED, summary="Add a flashcard to a deck")
async def create_flashcard(payload: FlashcardCreate, repo: RepositoryDep) -> Flashcard:
    return await repo.create_flashcard(payload)


@router.put("/{flashcard_id}", response_model=Flashcard, summary="Edit a flashcard")
async def update_flashcard(flashcard_id: UUID, payload: FlashcardUpdate, repo: RepositoryDep) -> Flashcard:
    card = await repo.update_flashcard(flashcard_id, payload.model_dump(mode="json", exclude_unset=True))
    if card is None:
        raise NotFoundError(FLASHCARD_NOT_FOUND)
    return card


@router.delete("/{flashcard_id}", status_code=status.HTTP_204_NO_CONTENT, summary="Delete a flashcard")
async def delete_flashcard(flashcard_id: UUID, repo: RepositoryDep) -> Response:
    if not await repo.delete_flashcard(flashcard_id):
        raise NotFoundError(FLASHCARD_NOT_FOUND)
    return Response(status_code=status.HTTP_204_NO_CONTENT)
