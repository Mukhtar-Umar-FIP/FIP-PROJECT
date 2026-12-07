"""In-memory fakes used by the API tests (no Supabase or OpenRouter needed).

InMemoryRepository mirrors the database behaviour the API relies on:
per-user ownership, cascading deletes, automatic `total_cards`, card
positions, latest-status progress and the card-list replacement function.
"""

from datetime import UTC, datetime
from uuid import UUID, uuid4

from app.core.errors import EmailTakenError, InvalidCredentialsError, NotFoundError, UnauthorizedError
from app.schemas.auth import AuthSession, AuthUser
from app.schemas.common import StudyStatus
from app.schemas.deck import DeckCreate, DeckDetail, DeckSummary
from app.schemas.flashcard import Flashcard, FlashcardCreate
from app.schemas.progress import CardProgress, DeckProgress, ProgressRecord, ProgressSummary
from app.services.openrouter import Completion


def _now() -> datetime:
    return datetime.now(UTC)


class Store:
    """The shared 'database' behind every user's repository."""

    def __init__(self) -> None:
        self.decks: dict[UUID, dict] = {}
        self.cards: dict[UUID, dict] = {}
        self.progress: list[dict] = []


class InMemoryRepository:
    def __init__(self, user_id: UUID, store: Store | None = None) -> None:
        self.user_id = user_id
        self.store = store or Store()

    def for_user(self, user_id: UUID) -> "InMemoryRepository":
        """Another user's view of the same data."""
        return InMemoryRepository(user_id, self.store)

    # Shortcuts used by tests.
    @property
    def cards(self) -> dict[UUID, dict]:
        return self.store.cards

    @property
    def progress(self) -> list[dict]:
        return self.store.progress

    # ---------------------------------------------------------------- helpers

    def _mine(self, deck_id: UUID) -> bool:
        deck = self.store.decks.get(deck_id)
        return deck is not None and deck["user_id"] == self.user_id

    def _card_mine(self, card_id: UUID) -> bool:
        card = self.store.cards.get(card_id)
        return card is not None and self._mine(card["deck_id"])

    def _deck_cards(self, deck_id: UUID) -> list[dict]:
        return sorted((c for c in self.store.cards.values() if c["deck_id"] == deck_id), key=lambda c: c["position"])

    def _latest(self, deck_ids: set[UUID]) -> dict[UUID, dict]:
        latest: dict[UUID, dict] = {}
        for rec in sorted(self.store.progress, key=lambda r: r["reviewed_at"]):
            card = self.store.cards.get(rec["flashcard_id"])
            if card and card["deck_id"] in deck_ids:
                latest[rec["flashcard_id"]] = rec
        return latest

    def _card(self, card: dict) -> Flashcard:
        latest = self._latest({card["deck_id"]}).get(card["id"])
        return Flashcard(**card, status=latest["status"] if latest else None)

    def _summary(self, deck_id: UUID) -> DeckSummary:
        deck = {k: v for k, v in self.store.decks[deck_id].items() if k != "user_id"}
        latest = self._latest({deck_id}).values()
        card_ids = {c["id"] for c in self._deck_cards(deck_id)}
        reviews = [r for r in self.store.progress if r["flashcard_id"] in card_ids]
        return DeckSummary(
            **deck,
            total_cards=len(card_ids),
            known_count=sum(1 for r in latest if r["status"] == StudyStatus.known),
            needs_practice_count=sum(1 for r in latest if r["status"] == StudyStatus.needs_practice),
            review_count=len(reviews),
            last_studied_at=max((r["reviewed_at"] for r in reviews), default=None),
        )

    def _detail(self, deck_id: UUID) -> DeckDetail:
        return DeckDetail(
            **self._summary(deck_id).model_dump(),
            flashcards=[self._card(c) for c in self._deck_cards(deck_id)],
        )

    def _add_card(self, deck_id: UUID, data: dict, position: int | None = None) -> dict:
        if position is None:
            position = max((c["position"] for c in self._deck_cards(deck_id)), default=-1) + 1
        now = _now()
        card = {"id": uuid4(), "deck_id": deck_id, "position": position, "created_at": now, "updated_at": now, **data}
        self.store.cards[card["id"]] = card
        return card

    def _drop_cards(self, card_ids: set[UUID]) -> None:
        for cid in card_ids:
            self.store.cards.pop(cid, None)
        self.store.progress[:] = [p for p in self.store.progress if p["flashcard_id"] not in card_ids]

    # ------------------------------------------------------------------ decks

    async def list_decks(self, search: str | None = None, subject: str | None = None, include_cards: bool = False):
        ids = [d for d in self.store.decks if self._mine(d)]
        items = [self._detail(d) if include_cards else self._summary(d) for d in ids]
        if subject:
            items = [d for d in items if d.subject == subject]
        if search:
            term = search.lower()
            items = [d for d in items if term in d.title.lower() or term in d.subject.lower()]
        return sorted(items, key=lambda d: d.created_at, reverse=True)

    async def get_deck(self, deck_id: UUID) -> DeckDetail | None:
        return self._detail(deck_id) if self._mine(deck_id) else None

    async def create_deck(self, data: DeckCreate) -> DeckDetail:
        now = _now()
        deck_id = uuid4()
        self.store.decks[deck_id] = {
            "id": deck_id,
            "user_id": self.user_id,
            "session_count": 0,
            "created_at": now,
            "updated_at": now,
            **data.model_dump(exclude={"flashcards"}),
        }
        for i, card in enumerate(data.flashcards):
            self._add_card(deck_id, card.model_dump(), position=i)
        return self._detail(deck_id)

    async def update_deck(self, deck_id: UUID, changes: dict) -> DeckDetail | None:
        if not self._mine(deck_id):
            return None
        changes = dict(changes)
        cards = changes.pop("flashcards", None)
        self.store.decks[deck_id].update(changes, updated_at=_now())
        if cards is not None:
            existing = {c["id"] for c in self._deck_cards(deck_id)}
            kept = {UUID(str(c["id"])) for c in cards if c.get("id") and UUID(str(c["id"])) in existing}
            self._drop_cards(existing - kept)
            for position, card in enumerate(cards):
                fields = {k: card.get(k) for k in ("question", "answer", "difficulty", "topic")}
                card_id = UUID(str(card["id"])) if card.get("id") else None
                if card_id in kept:
                    self.store.cards[card_id].update(fields, position=position, updated_at=_now())
                else:
                    self._add_card(deck_id, fields, position=position)
        return self._detail(deck_id)

    async def delete_deck(self, deck_id: UUID) -> bool:
        if not self._mine(deck_id):
            return False
        card_ids = {c["id"] for c in self._deck_cards(deck_id)}
        del self.store.decks[deck_id]
        self._drop_cards(card_ids)
        return True

    async def complete_session(self, deck_id: UUID) -> DeckDetail | None:
        if not self._mine(deck_id):
            return None
        self.store.decks[deck_id]["session_count"] += 1
        return self._detail(deck_id)

    # ------------------------------------------------------------- flashcards

    async def list_flashcards(self, deck_id: UUID) -> list[Flashcard] | None:
        if not self._mine(deck_id):
            return None
        return [self._card(c) for c in self._deck_cards(deck_id)]

    async def create_flashcard(self, data: FlashcardCreate) -> Flashcard:
        if not self._mine(data.deck_id):
            raise NotFoundError("Deck not found.")
        return self._card(self._add_card(data.deck_id, data.model_dump(exclude={"deck_id"})))

    async def update_flashcard(self, flashcard_id: UUID, changes: dict) -> Flashcard | None:
        if not self._card_mine(flashcard_id):
            return None
        card = self.store.cards[flashcard_id]
        card.update(changes, updated_at=_now())
        return self._card(card)

    async def delete_flashcard(self, flashcard_id: UUID) -> bool:
        if not self._card_mine(flashcard_id):
            return False
        self._drop_cards({flashcard_id})
        return True

    # --------------------------------------------------------------- progress

    async def record_progress(self, flashcard_id: UUID, status: StudyStatus) -> ProgressRecord:
        if not self._card_mine(flashcard_id):
            raise NotFoundError("Flashcard not found.")
        rec = {"id": uuid4(), "flashcard_id": flashcard_id, "status": status, "reviewed_at": _now()}
        self.store.progress.append(rec)
        return ProgressRecord(**rec)

    async def reset_progress(self, deck_id: UUID) -> bool:
        if not self._mine(deck_id):
            return False
        ids = {c["id"] for c in self._deck_cards(deck_id)}
        self.store.progress[:] = [p for p in self.store.progress if p["flashcard_id"] not in ids]
        return True

    async def get_deck_progress(self, deck_id: UUID) -> DeckProgress | None:
        if not self._mine(deck_id):
            return None
        s = self._summary(deck_id)
        return DeckProgress(
            deck_id=deck_id,
            total_cards=s.total_cards,
            known=s.known_count,
            needs_practice=s.needs_practice_count,
            not_studied=s.total_cards - s.known_count - s.needs_practice_count,
            review_count=s.review_count,
            last_studied_at=s.last_studied_at,
            cards=[CardProgress(**r) for r in self._latest({deck_id}).values()],
        )

    async def get_progress_summary(self) -> ProgressSummary:
        mine = {d for d in self.store.decks if self._mine(d)}
        cards = {cid for cid, c in self.store.cards.items() if c["deck_id"] in mine}
        latest = self._latest(mine).values()
        return ProgressSummary(
            total_decks=len(mine),
            total_flashcards=len(cards),
            total_reviews=sum(1 for p in self.store.progress if p["flashcard_id"] in cards),
            cards_reviewed=len(latest),
            known=sum(1 for r in latest if r["status"] == StudyStatus.known),
            needs_practice=sum(1 for r in latest if r["status"] == StudyStatus.needs_practice),
        )


# ---------------------------------------------------------------------- auth


class FakeAuthService:
    """Stands in for Supabase Auth: a dict of accounts and issued tokens."""

    def __init__(self, *, confirm_email: bool = False) -> None:
        self.confirm_email = confirm_email
        self.accounts: dict[str, dict] = {}  # email -> {password, user}
        self.tokens: dict[str, AuthUser] = {}  # access token -> user
        self.refresh_tokens: dict[str, AuthUser] = {}
        self.signed_out: list[str] = []

    def add_user(self, email: str, password: str = "correct-horse", name: str = "Test User") -> AuthUser:
        user = AuthUser(id=uuid4(), email=email, name=name)
        self.accounts[email] = {"password": password, "user": user}
        return user

    def issue(self, user: AuthUser) -> AuthSession:
        access, refresh = f"access-{uuid4()}", f"refresh-{uuid4()}"
        self.tokens[access] = user
        self.refresh_tokens[refresh] = user
        return AuthSession(access_token=access, refresh_token=refresh, expires_in=3600, expires_at=2_000_000_000, user=user)

    async def sign_up(self, email: str, password: str, name: str) -> AuthSession | None:
        if email in self.accounts:
            if self.confirm_email:
                return None
            raise EmailTakenError("An account with this email already exists. Try signing in.")
        user = self.add_user(email, password, name)
        return None if self.confirm_email else self.issue(user)

    async def sign_in(self, email: str, password: str) -> AuthSession:
        account = self.accounts.get(email)
        if not account or account["password"] != password:
            raise InvalidCredentialsError("Incorrect email or password.")
        return self.issue(account["user"])

    async def refresh(self, refresh_token: str) -> AuthSession:
        user = self.refresh_tokens.pop(refresh_token, None)
        if user is None:
            raise UnauthorizedError("Your session has expired. Please sign in again.")
        return self.issue(user)

    async def sign_out(self, access_token: str) -> None:
        self.signed_out.append(access_token)
        self.tokens.pop(access_token, None)

    async def get_user(self, access_token: str) -> AuthUser:
        user = self.tokens.get(access_token)
        if user is None:
            raise UnauthorizedError("Your session has expired. Please sign in again.")
        return user

    async def update_profile(self, access_token: str, changes: dict[str, str]) -> AuthUser:
        user = (await self.get_user(access_token)).model_copy(update=changes)
        self.tokens[access_token] = user
        self.accounts[user.email]["user"] = user
        return user


# ------------------------------------------------------------------------ AI


class FakeChatClient:
    """Stands in for OpenRouter. Replies are returned in order; exceptions are raised."""

    model = "test/fake-model"

    def __init__(self, *replies: "str | Exception") -> None:
        self.replies = list(replies)
        self.calls: list[list[dict[str, str]]] = []

    async def complete(self, messages: list[dict[str, str]], *, json_mode: bool = True) -> Completion:
        self.calls.append(messages)
        if not self.replies:
            raise AssertionError("FakeChatClient ran out of replies")
        reply = self.replies.pop(0)
        if isinstance(reply, Exception):
            raise reply
        return Completion(content=reply, model=self.model, finish_reason="stop")

    @property
    def last_prompt(self) -> str:
        return self.calls[-1][-1]["content"]
