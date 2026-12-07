"""Sign-up, sign-in and token verification through Supabase Auth (GoTrue).

https://supabase.com/docs/reference/api/auth

The backend talks to Supabase Auth on the browser's behalf, so the React app
needs no Supabase URL or key: it only ever calls this API. Users live in
Supabase's built-in `auth.users` table, and passwords are hashed and checked
by Supabase, never stored or logged here.

Access tokens are verified by asking Supabase Auth who they belong to
(`GET /auth/v1/user`). This works for both legacy (HS256) and newer
asymmetric signing keys, and a revoked session stops working at once. To
avoid a round trip on every request, a successful check is cached in memory
for a short time.
"""

import hashlib
import logging
import time
from typing import Any

import httpx

from app.core.config import Settings
from app.core.errors import (
    AppError,
    AuthForbiddenError,
    AuthUnavailableError,
    EmailNotConfirmedError,
    EmailTakenError,
    InvalidCredentialsError,
    RateLimitedError,
    UnauthorizedError,
    ValidationFailedError,
)
from app.schemas.auth import AuthSession, AuthUser

logger = logging.getLogger("flashgen.auth")

TOKEN_CACHE_SECONDS = 60
TOKEN_CACHE_MAX = 2048
SESSION_EXPIRED = "Your session has expired. Please sign in again."

# token sha256 -> (user, monotonic expiry). Shared by all AuthService instances.
_token_cache: dict[str, tuple[AuthUser, float]] = {}


def clear_token_cache() -> None:
    _token_cache.clear()


def _token_key(token: str) -> str:
    return hashlib.sha256(token.encode()).hexdigest()


class AuthService:
    def __init__(self, settings: Settings, transport: httpx.AsyncBaseTransport | None = None) -> None:
        self._settings = settings
        self._transport = transport  # injected by tests

    # ----------------------------------------------------------------- public

    async def sign_up(self, email: str, password: str, name: str) -> AuthSession | None:
        """Create an account. Returns a session, or None when email confirmation is required."""
        body = await self._call(
            "POST",
            "/signup",
            json={"email": email, "password": password, "data": {"full_name": name}},
            # Where the confirmation email's link should land (must be an allowed
            # redirect URL in Supabase; otherwise Supabase uses the Site URL).
            params={"redirect_to": f"{self._settings.frontend_url}/sign-in?confirmed=1"},
        )
        if body.get("access_token"):
            return _session(body)
        return None

    async def sign_in(self, email: str, password: str) -> AuthSession:
        body = await self._call(
            "POST", "/token", params={"grant_type": "password"}, json={"email": email, "password": password}
        )
        return _session(body)

    async def refresh(self, refresh_token: str) -> AuthSession:
        body = await self._call(
            "POST", "/token", params={"grant_type": "refresh_token"}, json={"refresh_token": refresh_token}
        )
        return _session(body)

    async def sign_out(self, access_token: str) -> None:
        """Revoke this session's refresh token. Already-expired sessions are fine."""
        _token_cache.pop(_token_key(access_token), None)
        try:
            await self._call("POST", "/logout", params={"scope": "local"}, token=access_token)
        except (UnauthorizedError, InvalidCredentialsError):
            pass

    async def get_user(self, access_token: str) -> AuthUser:
        """The user an access token belongs to. Raises UnauthorizedError if it isn't valid."""
        key = _token_key(access_token)
        cached = _token_cache.get(key)
        if cached and cached[1] > time.monotonic():
            return cached[0]

        user = _user(await self._call("GET", "/user", token=access_token))
        if len(_token_cache) >= TOKEN_CACHE_MAX:
            now = time.monotonic()
            for k in [k for k, (_, exp) in _token_cache.items() if exp <= now] or list(_token_cache)[:256]:
                _token_cache.pop(k, None)
        _token_cache[key] = (user, time.monotonic() + TOKEN_CACHE_SECONDS)
        return user

    async def update_profile(self, access_token: str, changes: dict[str, str]) -> AuthUser:
        data = {"full_name" if k == "name" else k: v for k, v in changes.items()}
        user = _user(await self._call("PUT", "/user", token=access_token, json={"data": data}))
        _token_cache.pop(_token_key(access_token), None)
        return user

    # --------------------------------------------------------------- internal

    async def _call(
        self,
        method: str,
        path: str,
        *,
        json: dict | None = None,
        params: dict | None = None,
        token: str | None = None,
    ) -> dict[str, Any]:
        s = self._settings
        if not s.supabase_configured:
            raise AuthUnavailableError(
                "Sign-in isn't configured. Set SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY in backend/.env."
            )
        assert s.supabase_url and s.supabase_service_role_key
        headers = {"apikey": s.supabase_service_role_key.get_secret_value()}
        if token:
            headers["Authorization"] = f"Bearer {token}"

        try:
            async with httpx.AsyncClient(
                base_url=f"{s.supabase_url}/auth/v1",
                timeout=httpx.Timeout(s.database_timeout_seconds),
                transport=self._transport,
            ) as client:
                response = await client.request(method, path, json=json, params=params, headers=headers)
        except httpx.HTTPError as exc:
            logger.error("Supabase Auth unreachable: %s", type(exc).__name__)
            raise AuthUnavailableError("The sign-in service is temporarily unavailable. Please try again.") from exc

        if response.status_code >= 400:
            raise _auth_error(response, path)
        if response.status_code == 204 or not response.content:
            return {}
        try:
            body = response.json()
        except ValueError as exc:
            raise AuthUnavailableError("The sign-in service returned an unexpected response.") from exc
        return body if isinstance(body, dict) else {}


def _user(data: dict[str, Any]) -> AuthUser:
    meta = data.get("user_metadata") or {}
    try:
        return AuthUser(
            id=data["id"],
            email=data.get("email") or "",
            name=str(meta.get("full_name") or meta.get("name") or ""),
            institution=str(meta.get("institution") or ""),
        )
    except (KeyError, ValueError) as exc:
        raise AuthUnavailableError("The sign-in service returned an unexpected response.") from exc


def _session(data: dict[str, Any]) -> AuthSession:
    try:
        expires_in = int(data.get("expires_in") or 3600)
        return AuthSession(
            access_token=data["access_token"],
            refresh_token=data["refresh_token"],
            token_type=data.get("token_type") or "bearer",
            expires_in=expires_in,
            expires_at=int(data.get("expires_at") or time.time() + expires_in),
            user=_user(data["user"]),
        )
    except (KeyError, TypeError, ValueError) as exc:
        raise AuthUnavailableError("The sign-in service returned an unexpected response.") from exc


# GoTrue error codes → (exception, message shown to the user).
_ERRORS: dict[str, tuple[type[AppError], str]] = {
    "invalid_credentials": (InvalidCredentialsError, "Incorrect email or password."),
    "email_not_confirmed": (
        EmailNotConfirmedError,
        "Confirm your email address first. Check your inbox for the link we sent.",
    ),
    "user_already_exists": (EmailTakenError, "An account with this email already exists. Try signing in."),
    "email_exists": (EmailTakenError, "An account with this email already exists. Try signing in."),
    "weak_password": (ValidationFailedError, "Choose a stronger password."),
    "email_address_invalid": (ValidationFailedError, "Enter a valid email address."),
    "validation_failed": (ValidationFailedError, "Check your details and try again."),
    "signup_disabled": (AuthForbiddenError, "New sign-ups are currently disabled."),
    "email_provider_disabled": (AuthForbiddenError, "Email sign-in is disabled for this project."),
    "user_banned": (AuthForbiddenError, "This account has been suspended."),
    "over_request_rate_limit": (RateLimitedError, "Too many attempts. Please wait a minute and try again."),
    "over_email_send_rate_limit": (RateLimitedError, "Too many emails sent. Please wait a while and try again."),
    "refresh_token_not_found": (UnauthorizedError, SESSION_EXPIRED),
    "refresh_token_already_used": (UnauthorizedError, SESSION_EXPIRED),
    "session_not_found": (UnauthorizedError, SESSION_EXPIRED),
    "session_expired": (UnauthorizedError, SESSION_EXPIRED),
    "bad_jwt": (UnauthorizedError, SESSION_EXPIRED),
    "no_authorization": (UnauthorizedError, SESSION_EXPIRED),
    "user_not_found": (UnauthorizedError, SESSION_EXPIRED),
}


def _auth_error(response: httpx.Response, path: str) -> AppError:
    try:
        body = response.json()
    except ValueError:
        body = {}
    if not isinstance(body, dict):
        body = {}
    code = body.get("error_code") or body.get("error") or ""
    status = response.status_code
    # Older GoTrue versions report bad passwords and bad refresh tokens as invalid_grant.
    if code == "invalid_grant":
        code = "refresh_token_not_found" if "refresh" in str(body.get("error_description", "")).lower() else "invalid_credentials"

    logger.info("Supabase Auth %s returned %d (%s)", path, status, code or "no code")
    if code in _ERRORS:
        error_cls, message = _ERRORS[code]
        if code == "weak_password":
            message = str(body.get("msg") or message)[:300]
        return error_cls(message)
    if status == 429:
        return RateLimitedError("Too many attempts. Please wait a minute and try again.")
    if status in (401, 403):
        return UnauthorizedError(SESSION_EXPIRED)
    if status >= 500:
        logger.error("Supabase Auth server error on %s (HTTP %d)", path, status)
        return AuthUnavailableError("The sign-in service is temporarily unavailable. Please try again.")
    return ValidationFailedError("We couldn't complete that request. Check your details and try again.")
