from fastapi import APIRouter

from app.core.config import get_settings
from app.core.database import check_database

router = APIRouter(tags=["health"])


@router.get("/health", summary="Backend status")
async def health() -> dict:
    settings = get_settings()
    return {
        "status": "ok",
        "service": settings.app_name,
        "version": settings.app_version,
        "database": await check_database(),
        "ai_configured": settings.openrouter_configured,
    }
