"""Supabase connection management.

A single async Supabase client is created lazily and shared by all requests.
Only the backend holds the service-role key; it bypasses Row Level Security,
which is enabled (with no policies) on every table so public keys get nothing.
"""

import asyncio
import logging

import httpx
from supabase import AsyncClient, AsyncClientOptions, acreate_client

from app.core.config import get_settings
from app.core.errors import DatabaseUnavailableError

logger = logging.getLogger("flashgen.database")

_client: AsyncClient | None = None
_lock = asyncio.Lock()


async def get_supabase() -> AsyncClient:
    """Return the shared Supabase client, creating it on first use."""
    global _client
    if _client is not None:
        return _client

    settings = get_settings()
    if not settings.supabase_configured:
        raise DatabaseUnavailableError(
            "The database is not configured. Set SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY in backend/.env."
        )

    async with _lock:
        if _client is None:
            assert settings.supabase_url and settings.supabase_service_role_key
            options = AsyncClientOptions(
                postgrest_client_timeout=httpx.Timeout(settings.database_timeout_seconds),
                auto_refresh_token=False,
                persist_session=False,
            )
            _client = await acreate_client(
                settings.supabase_url,
                settings.supabase_service_role_key.get_secret_value(),
                options=options,
            )
            logger.info("Supabase client initialised")
    return _client


async def close_supabase() -> None:
    global _client
    if _client is not None:
        try:
            await _client.postgrest.aclose()
        except Exception:  # pragma: no cover - best effort on shutdown
            logger.debug("Error while closing Supabase client", exc_info=True)
        _client = None


async def check_database() -> str:
    """Lightweight connectivity check for the health endpoint."""
    if not get_settings().supabase_configured:
        return "not_configured"
    try:
        client = await get_supabase()
        await client.table("decks").select("id").limit(1).execute()
        return "connected"
    except Exception:
        logger.warning("Database health check failed", exc_info=True)
        return "unavailable"
