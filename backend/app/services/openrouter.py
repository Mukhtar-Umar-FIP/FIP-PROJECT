"""Minimal async client for OpenRouter's chat-completions API.

https://openrouter.ai/docs/api-reference/chat-completion

The API key is sent only as the Authorization header to OpenRouter. It never
appears in error messages, logs or responses: failures are mapped to short,
generic AppErrors and logged by status code only.
"""

import asyncio
import logging
from dataclasses import dataclass
from typing import Protocol

import httpx

from app.core.config import Settings
from app.core.errors import AIRateLimitedError, AIServiceError, AITimeoutError, AIUnavailableError

logger = logging.getLogger("flashgen.openrouter")

OPENROUTER_URL = "https://openrouter.ai/api/v1/chat/completions"
RETRY_STATUSES = {408, 500, 502, 503, 504}
MAX_ATTEMPTS = 2


@dataclass(frozen=True)
class Completion:
    content: str
    model: str
    finish_reason: str | None = None


class ChatClient(Protocol):
    """What the generator needs from a model provider. Tests supply a fake."""

    @property
    def model(self) -> str: ...

    async def complete(self, messages: list[dict[str, str]], *, json_mode: bool = True) -> Completion: ...


class OpenRouterClient:
    def __init__(self, settings: Settings, transport: httpx.AsyncBaseTransport | None = None) -> None:
        self._settings = settings
        self._transport = transport  # injected by tests

    @property
    def model(self) -> str:
        return self._settings.openrouter_model

    async def complete(self, messages: list[dict[str, str]], *, json_mode: bool = True) -> Completion:
        key = self._settings.openrouter_api_key
        if key is None:
            raise AIUnavailableError("AI generation isn't configured. Set OPENROUTER_API_KEY in backend/.env.")

        payload: dict[str, object] = {
            "model": self.model,
            "messages": messages,
            "temperature": self._settings.openrouter_temperature,
            "max_tokens": self._settings.openrouter_max_tokens,
        }
        if json_mode:
            payload["response_format"] = {"type": "json_object"}

        headers = {
            "Authorization": f"Bearer {key.get_secret_value()}",
            "Content-Type": "application/json",
            # Optional attribution headers recognised by OpenRouter.
            "HTTP-Referer": self._settings.frontend_url,
            "X-Title": self._settings.app_name,
        }
        timeout = httpx.Timeout(self._settings.openrouter_timeout_seconds, connect=10.0)

        async with httpx.AsyncClient(timeout=timeout, transport=self._transport) as client:
            for attempt in range(1, MAX_ATTEMPTS + 1):
                retry = attempt < MAX_ATTEMPTS
                try:
                    response = await client.post(OPENROUTER_URL, json=payload, headers=headers)
                except httpx.TimeoutException as exc:
                    logger.warning("OpenRouter timed out (attempt %d)", attempt)
                    if retry:
                        continue
                    raise AITimeoutError("The AI service took too long to respond. Please try again.") from exc
                except httpx.HTTPError as exc:
                    logger.warning("OpenRouter network error %s (attempt %d)", type(exc).__name__, attempt)
                    if retry:
                        await asyncio.sleep(0.5)
                        continue
                    raise AIServiceError("Couldn't reach the AI service. Please try again.") from exc

                if response.status_code in RETRY_STATUSES and retry:
                    logger.warning("OpenRouter returned %d (attempt %d), retrying", response.status_code, attempt)
                    await asyncio.sleep(0.5)
                    continue
                return _parse_completion(response, self.model)

        raise AIServiceError("The AI service is unavailable. Please try again.")  # pragma: no cover


def _parse_completion(response: httpx.Response, default_model: str) -> Completion:
    status = response.status_code
    if status == 429:
        raise AIRateLimitedError("The AI service is busy. Please wait a moment and try again.")
    if status in (401, 403):
        logger.error("OpenRouter rejected the API key (HTTP %d)", status)
        raise AIServiceError("The AI service rejected this server's credentials.")
    if status == 402:
        logger.error("OpenRouter account is out of credits (HTTP 402)")
        raise AIServiceError("The AI service account has run out of credits.")
    if status == 408:
        raise AITimeoutError("The AI service took too long to respond. Please try again.")
    if status >= 400:
        logger.error("OpenRouter returned HTTP %d", status)
        raise AIServiceError("The AI service couldn't complete the request. Please try again.")

    try:
        body = response.json()
    except ValueError as exc:
        raise AIServiceError("The AI service returned an unreadable response.") from exc

    # OpenRouter can report provider errors inside a 200 response.
    if isinstance(body, dict) and body.get("error"):
        code = body["error"].get("code") if isinstance(body["error"], dict) else None
        logger.error("OpenRouter returned an error payload (code %s)", code)
        if code == 429:
            raise AIRateLimitedError("The AI service is busy. Please wait a moment and try again.")
        raise AIServiceError("The AI service couldn't complete the request. Please try again.")

    try:
        choice = body["choices"][0]
        content = choice["message"]["content"]
    except (KeyError, IndexError, TypeError) as exc:
        raise AIServiceError("The AI service returned an unexpected response.") from exc
    if not isinstance(content, str) or not content.strip():
        raise AIServiceError("The AI service returned an empty response. Please try again.")

    return Completion(content=content, model=body.get("model") or default_model, finish_reason=choice.get("finish_reason"))
