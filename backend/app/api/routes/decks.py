from uuid import UUID

from fastapi import APIRouter, Query, Response, status

from app.api.deps import RepositoryDep
from app.core.errors import NotFoundError
from app.schemas.deck import DeckCreate, DeckDetail, DeckSummary, DeckUpdate

router = APIRouter(prefix="/decks", tags=["decks"])

DECK_NOT_FOUND = "Deck not found."


@router.get("", response_model=list[DeckDetail] | list[DeckSummary], summary="List your decks")
async def list_decks(
    repo: RepositoryDep,
    search: str | None = Query(default=None, max_length=100, description="Match title or subject"),
    subject: str | None = Query(default=None, max_length=60, description="Exact subject filter"),
    include_cards: bool = Query(default=False, description="Include each deck's flashcards (one request for the app)"),
) -> list[DeckDetail] | list[DeckSummary]:
    return await repo.list_decks(search=search, subject=subject, include_cards=include_cards)


@router.get("/{deck_id}", response_model=DeckDetail, summary="Get a deck with its flashcards")
async def get_deck(deck_id: UUID, repo: RepositoryDep) -> DeckDetail:
    deck = await repo.get_deck(deck_id)
    if deck is None:
        raise NotFoundError(DECK_NOT_FOUND)
    return deck


@router.post("", response_model=DeckDetail, status_code=status.HTTP_201_CREATED, summary="Create a deck")
async def create_deck(payload: DeckCreate, repo: RepositoryDep) -> DeckDetail:
    """Create a deck, optionally with its flashcards in the same transaction."""
    return await repo.create_deck(payload)


@router.put(
    "/{deck_id}",
    response_model=DeckDetail,
    summary="Update a deck",
    description=(
        "Updates any of the deck's fields. Send `flashcards` to replace the card list in one transaction: "
        "cards with an existing `id` are edited (keeping their study progress), cards without one are added, "
        "and cards left out are deleted."
    ),
)
async def update_deck(deck_id: UUID, payload: DeckUpdate, repo: RepositoryDep) -> DeckDetail:
    changes = payload.model_dump(mode="json", exclude_unset=True, exclude={"flashcards"})
    if payload.flashcards is not None:
        # Every card in full (defaults included), not just the fields the client sent.
        changes["flashcards"] = [card.model_dump(mode="json") for card in payload.flashcards]
    deck = await repo.update_deck(deck_id, changes)
    if deck is None:
        raise NotFoundError(DECK_NOT_FOUND)
    return deck


@router.post("/{deck_id}/sessions", response_model=DeckDetail, summary="Record a finished study session")
async def complete_session(deck_id: UUID, repo: RepositoryDep) -> DeckDetail:
    deck = await repo.complete_session(deck_id)
    if deck is None:
        raise NotFoundError(DECK_NOT_FOUND)
    return deck


@router.delete("/{deck_id}", status_code=status.HTTP_204_NO_CONTENT, summary="Delete a deck and its flashcards")
async def delete_deck(deck_id: UUID, repo: RepositoryDep) -> Response:
    if not await repo.delete_deck(deck_id):
        raise NotFoundError(DECK_NOT_FOUND)
    return Response(status_code=status.HTTP_204_NO_CONTENT)
