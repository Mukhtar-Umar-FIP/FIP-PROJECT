"""FlashGen API entry point.

Run locally with:  uvicorn app.main:app --reload --port 8000
Interactive docs:  http://localhost:8000/docs
"""

import logging
from contextlib import asynccontextmanager

from fastapi import APIRouter, FastAPI
from fastapi.middleware.cors import CORSMiddleware

from app.api.routes import auth, decks, documents, flashcards, health, progress
from app.core.config import get_settings
from app.core.database import close_supabase
from app.core.errors import register_exception_handlers
from app.core.limits import BodySizeLimitMiddleware

logging.basicConfig(level=logging.INFO, format="%(asctime)s %(levelname)s %(name)s: %(message)s")


@asynccontextmanager
async def lifespan(_: FastAPI):
    yield
    await close_supabase()


def create_app() -> FastAPI:
    settings = get_settings()
    app = FastAPI(
        title=settings.app_name,
        version=settings.app_version,
        description="Backend for FlashGen — AI-powered study flashcards.",
        lifespan=lifespan,
    )

    # Uploads get 1 MB of headroom for multipart framing; added first so that
    # CORS (added next, so outermost) still decorates its 413 responses.
    app.add_middleware(
        BodySizeLimitMiddleware,
        max_bytes=settings.max_upload_bytes + 1024 * 1024,
        message=f"The request is too large. Files can be up to {settings.max_upload_mb} MB.",
    )
    app.add_middleware(
        CORSMiddleware,
        allow_origins=settings.cors_origins,
        allow_credentials=False,
        allow_methods=["GET", "POST", "PUT", "DELETE", "OPTIONS"],
        allow_headers=["Content-Type", "Authorization"],
        max_age=600,
    )
    register_exception_handlers(app)

    api = APIRouter(prefix="/api")
    api.include_router(health.router)
    api.include_router(auth.router)
    api.include_router(decks.router)
    api.include_router(flashcards.router)
    api.include_router(progress.router)
    api.include_router(documents.router)
    app.include_router(api)
    return app


app = create_app()
