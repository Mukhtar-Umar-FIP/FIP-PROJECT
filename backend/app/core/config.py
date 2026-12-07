"""Application settings, loaded from environment variables and `backend/.env`."""

from functools import lru_cache
from pathlib import Path

from pydantic import Field, SecretStr, field_validator
from pydantic_settings import BaseSettings, SettingsConfigDict

BACKEND_DIR = Path(__file__).resolve().parents[2]


class Settings(BaseSettings):
    model_config = SettingsConfigDict(
        env_file=BACKEND_DIR / ".env",
        env_file_encoding="utf-8",
        extra="ignore",
    )

    app_name: str = "FlashGen API"
    app_version: str = "1.0.0"
    environment: str = "development"

    # Supabase — the service-role key never leaves the backend.
    supabase_url: str | None = None
    supabase_service_role_key: SecretStr | None = None
    database_timeout_seconds: float = Field(default=10.0, gt=0, le=60)

    # OpenRouter (used by the generation service).
    openrouter_api_key: SecretStr | None = None
    openrouter_model: str = "openai/gpt-4o-mini"
    openrouter_timeout_seconds: float = Field(default=60.0, gt=0, le=180)
    openrouter_max_tokens: int = Field(default=6000, ge=500, le=32_000)
    openrouter_temperature: float = Field(default=0.3, ge=0, le=2)

    # CORS: the React dev server and any extra comma-separated origins.
    frontend_url: str = "http://localhost:5173"
    extra_cors_origins: str = ""

    # Input limits.
    max_upload_mb: int = Field(default=10, gt=0, le=50)
    max_material_chars: int = Field(default=200_000, gt=0, le=200_000)
    max_pdf_pages: int = Field(default=500, gt=0)

    # Retrieval: material longer than this is narrowed with TF-IDF before it
    # reaches the model (~12k chars ≈ 3k tokens keeps prompts fast and cheap).
    max_context_chars: int = Field(default=12_000, ge=2_000, le=100_000)
    chunk_words: int = Field(default=180, ge=40, le=1_000)
    chunk_overlap_words: int = Field(default=40, ge=0, le=500)

    @field_validator("supabase_url", "supabase_service_role_key", "openrouter_api_key", mode="before")
    @classmethod
    def blank_is_unset(cls, value: object) -> object:
        """`KEY=` in .env means "not configured", not an empty credential."""
        return None if isinstance(value, str) and not value.strip() else value

    @property
    def openrouter_configured(self) -> bool:
        return self.openrouter_api_key is not None

    @field_validator("supabase_url", "frontend_url")
    @classmethod
    def strip_trailing_slash(cls, value: str | None) -> str | None:
        return value.rstrip("/") if value else value

    @property
    def supabase_configured(self) -> bool:
        return bool(self.supabase_url and self.supabase_service_role_key)

    @property
    def cors_origins(self) -> list[str]:
        origins = {self.frontend_url}
        # Vite sometimes serves on 127.0.0.1 instead of localhost.
        if "localhost" in self.frontend_url:
            origins.add(self.frontend_url.replace("localhost", "127.0.0.1"))
        origins.update(o.strip().rstrip("/") for o in self.extra_cors_origins.split(",") if o.strip())
        return sorted(origins)

    @property
    def max_upload_bytes(self) -> int:
        return self.max_upload_mb * 1024 * 1024


@lru_cache
def get_settings() -> Settings:
    return Settings()
