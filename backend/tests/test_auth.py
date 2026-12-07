"""Authentication: the auth endpoints, protected routes, per-user data and the Supabase Auth client."""

import json

import httpx
import pytest

from app.core.config import Settings
from app.core.errors import (
    AuthUnavailableError,
    EmailNotConfirmedError,
    EmailTakenError,
    InvalidCredentialsError,
    RateLimitedError,
    UnauthorizedError,
)
from app.services.auth import AuthService, clear_token_cache
from tests.conftest import MATERIAL, cards_json

# ----------------------------------------------------------------- endpoints


def test_sign_up_returns_a_session(anon_client):
    response = anon_client.post(
        "/api/auth/signup", json={"name": " Ada Lovelace ", "email": " Ada@Example.com ", "password": "analytical1"}
    )
    assert response.status_code == 201
    body = response.json()
    assert body["confirmation_required"] is False
    assert body["session"]["user"] == {**body["session"]["user"], "email": "ada@example.com", "name": "Ada Lovelace"}


def test_sign_up_with_email_confirmation(anon_client, auth):
    auth.confirm_email = True
    response = anon_client.post("/api/auth/signup", json={"name": "Ada", "email": "ada@example.com", "password": "analytical1"})
    body = response.json()
    assert body["session"] is None and body["confirmation_required"] is True
    assert "ada@example.com" in body["message"]


@pytest.mark.parametrize(
    "payload",
    [
        {"name": "Ada", "email": "not-an-email", "password": "analytical1"},
        {"name": "Ada", "email": "ada@example.com", "password": "short"},
        {"name": "", "email": "ada@example.com", "password": "analytical1"},
        {"name": "Ada", "email": "ada@example.com", "password": "x" * 73},
    ],
)
def test_sign_up_validation(anon_client, payload):
    assert anon_client.post("/api/auth/signup", json=payload).status_code == 422


def test_sign_up_existing_email(anon_client, user):
    response = anon_client.post(
        "/api/auth/signup", json={"name": "Sam", "email": user.email, "password": "analytical1"}
    )
    assert response.status_code == 409 and response.json()["code"] == "email_taken"


def test_sign_in_and_use_the_token(anon_client, user):
    response = anon_client.post("/api/auth/login", json={"email": "STUDENT@example.com", "password": "correct-horse"})
    assert response.status_code == 200
    token = response.json()["access_token"]
    me = anon_client.get("/api/auth/me", headers={"Authorization": f"Bearer {token}"})
    assert me.json()["email"] == user.email and me.json()["name"] == "Sam Student"


def test_sign_in_wrong_password(anon_client, user):
    response = anon_client.post("/api/auth/login", json={"email": user.email, "password": "wrong"})
    assert response.status_code == 401
    assert response.json() == {"detail": "Incorrect email or password.", "code": "invalid_credentials"}


def test_refresh_rotates_tokens(anon_client, auth, user):
    session = auth.issue(user)
    response = anon_client.post("/api/auth/refresh", json={"refresh_token": session.refresh_token})
    assert response.status_code == 200
    assert response.json()["refresh_token"] != session.refresh_token
    # A refresh token works once.
    again = anon_client.post("/api/auth/refresh", json={"refresh_token": session.refresh_token})
    assert again.status_code == 401


def test_sign_out_revokes_the_token(client, auth, token):
    assert client.post("/api/auth/logout").status_code == 204
    assert token in auth.signed_out
    assert client.get("/api/decks").status_code == 401


def test_update_profile(client):
    response = client.put("/api/auth/me", json={"name": "Samira", "institution": "Northfield University"})
    assert response.status_code == 200
    assert response.json()["name"] == "Samira" and response.json()["institution"] == "Northfield University"
    assert client.put("/api/auth/me", json={}).status_code == 422
    assert client.put("/api/auth/me", json={"name": None}).status_code == 422


# ------------------------------------------------------------ protected routes


@pytest.mark.parametrize(
    ("method", "path"),
    [
        ("get", "/api/decks"),
        ("post", "/api/decks"),
        ("get", "/api/progress/summary"),
        ("post", "/api/flashcards/generate"),
        ("post", "/api/documents/extract"),
        ("get", "/api/auth/me"),
    ],
)
def test_endpoints_require_sign_in(anon_client, method, path):
    response = getattr(anon_client, method)(path)
    assert response.status_code == 401
    assert response.json()["code"] == "unauthorized"
    assert response.headers["www-authenticate"] == "Bearer"


def test_invalid_token_is_rejected(anon_client):
    response = anon_client.get("/api/decks", headers={"Authorization": "Bearer forged"})
    assert response.status_code == 401


def test_health_is_public(anon_client):
    assert anon_client.get("/api/health").status_code == 200


def test_generation_requires_sign_in_before_calling_ai(anon_client, ai):
    anon_client.post("/api/flashcards/generate", json={"text": MATERIAL})
    assert ai.calls == []


def test_signed_in_generation_works(client, ai):
    ai.replies.append(cards_json(3))
    assert client.post("/api/flashcards/generate", json={"text": MATERIAL, "count": 3}).status_code == 200


# ------------------------------------------------------------ data isolation


def test_users_only_see_their_own_decks(client, anon_client, auth, created_deck):
    other = auth.add_user("other@example.com")
    other_headers = {"Authorization": f"Bearer {auth.issue(other).access_token}"}
    deck_id = created_deck["id"]
    card_id = created_deck["flashcards"][0]["id"]

    assert anon_client.get("/api/decks", headers=other_headers).json() == []
    assert anon_client.get(f"/api/decks/{deck_id}", headers=other_headers).status_code == 404
    assert anon_client.put(f"/api/decks/{deck_id}", json={"title": "Mine now"}, headers=other_headers).status_code == 404
    assert anon_client.delete(f"/api/decks/{deck_id}", headers=other_headers).status_code == 404
    assert anon_client.put(f"/api/flashcards/{card_id}", json={"answer": "x"}, headers=other_headers).status_code == 404
    response = anon_client.post("/api/progress", json={"flashcard_id": card_id, "status": "known"}, headers=other_headers)
    assert response.status_code == 404
    assert anon_client.get("/api/progress/summary", headers=other_headers).json()["total_decks"] == 0

    # The owner's deck is untouched.
    assert client.get(f"/api/decks/{deck_id}").json()["title"] == created_deck["title"]


# -------------------------------------------------------- Supabase Auth client


def service(handler, **settings) -> AuthService:
    clear_token_cache()
    settings = {"supabase_url": "https://proj.supabase.co", "supabase_service_role_key": "service-secret", **settings}
    return AuthService(Settings(_env_file=None, **settings), transport=httpx.MockTransport(handler))


GOTRUE_USER = {"id": "8f9f3c1e-8c1f-4a52-9a3b-2b8d6f0c1a11", "email": "ada@example.com",
               "user_metadata": {"full_name": "Ada", "institution": "Cambridge"}}
GOTRUE_SESSION = {"access_token": "at", "refresh_token": "rt", "token_type": "bearer", "expires_in": 3600,
                  "expires_at": 1_900_000_000, "user": GOTRUE_USER}


async def test_sign_in_request_shape():
    seen = {}

    def handler(request: httpx.Request) -> httpx.Response:
        seen.update(url=str(request.url), apikey=request.headers["apikey"], body=json.loads(request.content))
        return httpx.Response(200, json=GOTRUE_SESSION)

    session = await service(handler).sign_in("ada@example.com", "pw")
    assert seen["url"] == "https://proj.supabase.co/auth/v1/token?grant_type=password"
    assert seen["apikey"] == "service-secret"
    assert seen["body"] == {"email": "ada@example.com", "password": "pw"}
    assert session.user.name == "Ada" and session.user.institution == "Cambridge"


async def test_sign_up_without_session_means_confirmation():
    def handler(request):
        body = json.loads(request.content)
        assert body["data"] == {"full_name": "Ada"}
        assert "redirect_to=http" in str(request.url)
        return httpx.Response(200, json=GOTRUE_USER)

    assert await service(handler).sign_up("ada@example.com", "password1", "Ada") is None


@pytest.mark.parametrize(
    ("status", "body", "error"),
    [
        (400, {"error_code": "invalid_credentials", "msg": "Invalid login credentials"}, InvalidCredentialsError),
        (400, {"error": "invalid_grant", "error_description": "Invalid login credentials"}, InvalidCredentialsError),
        (400, {"error_code": "email_not_confirmed"}, EmailNotConfirmedError),
        (422, {"error_code": "user_already_exists"}, EmailTakenError),
        (429, {"error_code": "over_request_rate_limit"}, RateLimitedError),
        (400, {"error_code": "refresh_token_not_found"}, UnauthorizedError),
        (500, {"message": "db down"}, AuthUnavailableError),
    ],
)
async def test_gotrue_errors_are_mapped(status, body, error):
    with pytest.raises(error) as info:
        await service(lambda r: httpx.Response(status, json=body)).sign_in("a@b.co", "pw")
    assert "service-secret" not in info.value.message


async def test_weak_password_message_is_passed_on():
    from app.core.errors import ValidationFailedError

    body = {"error_code": "weak_password", "msg": "Password should contain at least one digit."}
    with pytest.raises(ValidationFailedError, match="at least one digit"):
        await service(lambda r: httpx.Response(422, json=body)).sign_up("a@b.co", "password", "A")


async def test_get_user_is_cached_briefly():
    calls = []

    def handler(request):
        calls.append(request.headers["authorization"])
        return httpx.Response(200, json=GOTRUE_USER)

    auth = service(handler)
    assert (await auth.get_user("tok")).email == "ada@example.com"
    await auth.get_user("tok")
    assert calls == ["Bearer tok"]


async def test_invalid_token_is_unauthorized_and_not_cached():
    auth = service(lambda r: httpx.Response(401, json={"error_code": "bad_jwt"}))
    for _ in range(2):
        with pytest.raises(UnauthorizedError):
            await auth.get_user("bad")


async def test_sign_out_ignores_expired_sessions():
    await service(lambda r: httpx.Response(401, json={"error_code": "session_not_found"})).sign_out("old")


async def test_unreachable_or_unconfigured_auth():
    def handler(request):
        raise httpx.ConnectError("down", request=request)

    with pytest.raises(AuthUnavailableError):
        await service(handler).get_user("tok")
    with pytest.raises(AuthUnavailableError):
        await AuthService(Settings(_env_file=None, supabase_url="", supabase_service_role_key="")).get_user("tok")
