import json

import pytest
from fastapi.testclient import TestClient

from app.api.deps import CurrentUser, get_ai_client, get_auth_service, get_repository
from app.main import app
from app.schemas.auth import AuthUser
from tests.fakes import FakeAuthService, FakeChatClient, InMemoryRepository


@pytest.fixture
def auth() -> FakeAuthService:
    return FakeAuthService()


@pytest.fixture
def user(auth: FakeAuthService) -> AuthUser:
    return auth.add_user("student@example.com", name="Sam Student")


@pytest.fixture
def token(auth: FakeAuthService, user: AuthUser) -> str:
    return auth.issue(user).access_token


@pytest.fixture
def repo(user: AuthUser) -> InMemoryRepository:
    """The signed-in user's data. `repo.for_user(...)` gives another user's view."""
    return InMemoryRepository(user.id)


@pytest.fixture
def ai() -> FakeChatClient:
    """The fake model. Tests queue replies with `ai.replies.append(...)`."""
    return FakeChatClient()


@pytest.fixture
def anon_client(repo: InMemoryRepository, ai: FakeChatClient, auth: FakeAuthService):
    """API client with fakes for Supabase Auth, the database and the model, not signed in."""

    async def scoped_repo(current: CurrentUser) -> InMemoryRepository:
        return repo.for_user(current.id)

    app.dependency_overrides[get_auth_service] = lambda: auth
    app.dependency_overrides[get_repository] = scoped_repo
    app.dependency_overrides[get_ai_client] = lambda: ai
    with TestClient(app, raise_server_exceptions=False) as test_client:
        yield test_client
    app.dependency_overrides.clear()


@pytest.fixture
def client(anon_client: TestClient, token: str) -> TestClient:
    """API client signed in as `user`."""
    anon_client.headers["Authorization"] = f"Bearer {token}"
    return anon_client


@pytest.fixture
def deck_payload() -> dict:
    return {
        "title": "Cell Structure & Function",
        "subject": "Biology",
        "description": "Lecture 4 notes",
        "difficulty": "Medium",
        "card_type": "mixed",
        "flashcards": [
            {"question": "What is a cell?", "answer": "The basic unit of life.", "difficulty": "Easy", "topic": "Cells"},
            {"question": "What do mitochondria do?", "answer": "Produce ATP.", "difficulty": "medium", "topic": "Organelles"},
            {"question": "Define osmosis.", "answer": "Diffusion of water across a membrane.", "difficulty": "HARD"},
        ],
    }


@pytest.fixture
def created_deck(client: TestClient, deck_payload: dict) -> dict:
    response = client.post("/api/decks", json=deck_payload)
    assert response.status_code == 201, response.text
    return response.json()


def cards_json(n: int, *, notice: str | None = None, prefix: str = "Question") -> str:
    """A well-formed model reply with n distinct cards."""
    cards = [
        {"question": f"{prefix} {i}?", "answer": f"Answer {i}.", "difficulty": "medium", "topic": f"Topic {i}"}
        for i in range(1, n + 1)
    ]
    return json.dumps({"flashcards": cards, "notice": notice})


MATERIAL = (
    "Photosynthesis is the process by which green plants convert light energy into chemical energy. "
    "It takes place in the chloroplasts, which contain the pigment chlorophyll. The light-dependent "
    "reactions occur in the thylakoid membranes and produce ATP and NADPH, releasing oxygen as a "
    "by-product. The Calvin cycle occurs in the stroma and uses ATP and NADPH to fix carbon dioxide "
    "into glucose. Factors that limit the rate of photosynthesis include light intensity, carbon "
    "dioxide concentration and temperature."
)
