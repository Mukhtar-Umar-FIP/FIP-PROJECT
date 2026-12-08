"""Unit tests for the Supabase layer, with the Supabase client mocked."""

from types import SimpleNamespace
from unittest.mock import AsyncMock, MagicMock
from uuid import uuid4

import httpx
import pytest
from fastapi.testclient import TestClient
from postgrest.exceptions import APIError

from app.core.config import get_settings
from app.core.errors import DatabaseError, DatabaseUnavailableError, NotFoundError, ValidationFailedError
from app.main import app
from app.repositories.supabase_repository import SupabaseRepository, _safe_search
from app.schemas.common import StudyStatus
from app.schemas.deck import DeckCreate
from app.schemas.flashcard import FlashcardCreate

NOW = "2026-12-07T10:00:00+00:00"
USER = uuid4()


class FakeQuery:
    """Records the PostgREST builder chain and returns a canned response."""

    def __init__(self, result=None, error: Exception | None = None):
        self.result, self.error, self.calls = result, error, []

    def __getattr__(self, name):
        def method(*args, **kwargs):
            self.calls.append((name, args, kwargs))
            return self

        return method

    async def execute(self):
        if self.error:
            raise self.error
        return SimpleNamespace(data=self.result)


def make_client(*queries: FakeQuery) -> MagicMock:
    """A Supabase client whose .table()/.rpc() calls return the given queries in order."""
    client = MagicMock()
    pending = list(queries)
    client.table.side_effect = lambda name: pending.pop(0)
    client.rpc.side_effect = lambda fn, params: pending.pop(0)
    return client


def deck_row(**overrides) -> dict:
    row = {
        "id": str(uuid4()), "title": "Deck", "subject": "Biology", "description": None,
        "difficulty": "medium", "card_type": "mixed", "total_cards": 0, "known_count": 0,
        "needs_practice_count": 0, "review_count": 0, "last_studied_at": None,
        "created_at": NOW, "updated_at": NOW,
    }
    return row | overrides


def api_error(code: str) -> APIError:
    return APIError({"message": "boom", "code": code, "details": "secret sql detail", "hint": None})


# ---------------------------------------------------------------- happy paths


async def test_create_deck_uses_single_transactional_rpc():
    row = deck_row(total_cards=1)
    card = {"id": str(uuid4()), "deck_id": row["id"], "question": "Q?", "answer": "A.", "difficulty": "easy",
            "topic": "", "position": 0, "created_at": NOW, "updated_at": NOW}
    rpc = FakeQuery(result=row["id"])
    statuses = FakeQuery(result=[{"flashcard_id": card["id"], "status": "known"}])
    client = make_client(rpc, FakeQuery(result=[row]), FakeQuery(result=[card]), statuses)

    deck = await SupabaseRepository(client, USER).create_deck(
        DeckCreate(title="Deck", subject="Biology", flashcards=[{"question": "Q?", "answer": "A.", "difficulty": "Easy"}])
    )

    fn, params = client.rpc.call_args.args
    assert fn == "create_deck_with_flashcards"
    assert params["p_user_id"] == str(USER)
    assert params["p_flashcards"] == [{"question": "Q?", "answer": "A.", "difficulty": "easy", "topic": "", "source_page": None}]
    assert "flashcards" not in params["p_deck"]
    assert deck.total_cards == 1 and deck.flashcards[0].question == "Q?"
    assert deck.flashcards[0].status == "known"


async def test_get_missing_deck_returns_none():
    client = make_client(FakeQuery(result=[]))
    assert await SupabaseRepository(client, USER).get_deck(uuid4()) is None


async def test_list_decks_applies_filters():
    query = FakeQuery(result=[deck_row()])
    decks = await SupabaseRepository(make_client(query), USER).list_decks(search="cell", subject="Biology")
    names = [c[0] for c in query.calls]
    assert names == ["select", "eq", "order", "eq", "or_"]
    assert query.calls[1][1] == ("user_id", str(USER))  # always scoped to the signed-in user
    assert query.calls[4][1][0] == "title.ilike.*cell*,subject.ilike.*cell*"
    assert len(decks) == 1


def test_search_terms_are_sanitised():
    assert _safe_search("a,b(c)*%") == "a b c"


async def test_progress_summary_rpc():
    summary = {"total_decks": 2, "total_flashcards": 10, "total_reviews": 4, "cards_reviewed": 3,
               "known": 2, "needs_practice": 1}
    result = await SupabaseRepository(make_client(FakeQuery(result=summary)), USER).get_progress_summary()
    assert result.total_flashcards == 10


# ------------------------------------------------------------ error mapping


async def test_foreign_key_violation_becomes_not_found():
    # Ownership check passes, then the deck is deleted before the insert lands.
    client = make_client(FakeQuery(result=[{"id": "x"}]), FakeQuery(error=api_error("23503")))
    with pytest.raises(NotFoundError, match="Deck not found"):
        await SupabaseRepository(client, USER).create_flashcard(FlashcardCreate(deck_id=uuid4(), question="Q", answer="A"))


async def test_check_violation_becomes_validation_error():
    client = make_client(FakeQuery(result=[{"id": "x"}]), FakeQuery(error=api_error("23514")))
    with pytest.raises(ValidationFailedError):
        await SupabaseRepository(client, USER).record_progress(uuid4(), StudyStatus.known)


async def test_other_api_errors_hide_details():
    client = make_client(FakeQuery(error=api_error("42P01")))
    with pytest.raises(DatabaseError) as info:
        await SupabaseRepository(client, USER).list_decks()
    assert "secret" not in info.value.message


async def test_timeouts_become_service_unavailable():
    client = make_client(FakeQuery(error=httpx.ConnectTimeout("timed out")))
    with pytest.raises(DatabaseUnavailableError):
        await SupabaseRepository(client, USER).delete_deck(uuid4())


# ------------------------------------------------------- configuration / API


def test_api_returns_503_when_database_not_configured(monkeypatch):
    monkeypatch.setenv("SUPABASE_URL", "")
    monkeypatch.setenv("SUPABASE_SERVICE_ROLE_KEY", "")
    get_settings.cache_clear()
    try:
        with TestClient(app) as client:
            assert client.get("/api/decks").status_code == 401  # no token at all
            response = client.get("/api/decks", headers={"Authorization": "Bearer some-token"})
            assert response.status_code == 503
            assert response.json()["code"] == "auth_unavailable"
            assert client.get("/api/health").json()["database"] == "not_configured"
    finally:
        get_settings.cache_clear()


def test_database_errors_reach_client_without_internals(monkeypatch):
    from app.api.deps import get_repository

    repo = MagicMock()
    repo.list_decks = AsyncMock(side_effect=DatabaseError("The database rejected the request."))
    app.dependency_overrides[get_repository] = lambda: repo
    try:
        with TestClient(app) as client:
            response = client.get("/api/decks")
        assert response.status_code == 502
        assert response.json() == {"detail": "The database rejected the request.", "code": "database_error"}
    finally:
        app.dependency_overrides.clear()


def test_unexpected_errors_return_generic_500():
    from app.api.deps import get_repository

    repo = MagicMock()
    repo.list_decks = AsyncMock(side_effect=RuntimeError("password=hunter2"))
    app.dependency_overrides[get_repository] = lambda: repo
    try:
        with TestClient(app, raise_server_exceptions=False) as client:
            response = client.get("/api/decks")
        assert response.status_code == 500
        assert "hunter2" not in response.text
    finally:
        app.dependency_overrides.clear()


def test_cors_allows_frontend_origin(client):
    response = client.options(
        "/api/decks",
        headers={"Origin": "http://localhost:5173", "Access-Control-Request-Method": "POST"},
    )
    assert response.headers.get("access-control-allow-origin") == "http://localhost:5173"
    blocked = client.options(
        "/api/decks",
        headers={"Origin": "https://evil.example", "Access-Control-Request-Method": "POST"},
    )
    assert "access-control-allow-origin" not in blocked.headers


def test_blank_env_values_mean_not_configured(monkeypatch):
    monkeypatch.setenv("OPENROUTER_API_KEY", "")
    monkeypatch.setenv("SUPABASE_SERVICE_ROLE_KEY", "   ")
    get_settings.cache_clear()
    try:
        settings = get_settings()
        assert not settings.openrouter_configured
        assert not settings.supabase_configured
    finally:
        get_settings.cache_clear()


# ------------------------------------------------------------ user scoping


async def test_other_users_cards_are_not_found():
    """The ownership check joins through decks and filters on the user id."""
    owns = FakeQuery(result=[])
    repo = SupabaseRepository(make_client(owns), USER)
    assert await repo.update_flashcard(uuid4(), {"answer": "x"}) is None
    assert ("eq", ("decks.user_id", str(USER)), {}) in owns.calls


async def test_update_and_delete_are_scoped_to_user():
    update = FakeQuery(result=[])
    assert await SupabaseRepository(make_client(update), USER).update_deck(uuid4(), {"title": "x"}) is None
    assert ("eq", ("user_id", str(USER)), {}) in update.calls

    delete = FakeQuery(result=[])
    assert await SupabaseRepository(make_client(delete), USER).delete_deck(uuid4()) is False
    assert ("eq", ("user_id", str(USER)), {}) in delete.calls


async def test_replacing_cards_of_someone_elses_deck_is_not_found():
    client = make_client(FakeQuery(error=api_error("P0002")))
    repo = SupabaseRepository(client, USER)
    assert await repo.update_deck(uuid4(), {"flashcards": []}) is None
    fn, params = client.rpc.call_args.args
    assert fn == "replace_deck_flashcards" and params["p_user_id"] == str(USER)


async def test_reset_and_session_rpcs_pass_user():
    client = make_client(FakeQuery(result=None), FakeQuery(error=api_error("P0002")))
    repo = SupabaseRepository(client, USER)
    assert await repo.reset_progress(uuid4()) is True
    assert await repo.complete_session(uuid4()) is None
    assert [c.args[0] for c in client.rpc.call_args_list] == ["reset_deck_progress", "complete_study_session"]
