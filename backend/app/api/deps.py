"""FastAPI dependencies shared by the routes."""

from typing import Annotated

from fastapi import Depends
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer

from app.core.config import get_settings
from app.core.database import get_supabase
from app.core.errors import UnauthorizedError
from app.repositories.base import Repository
from app.repositories.supabase_repository import SupabaseRepository
from app.schemas.auth import AuthUser
from app.services.auth import AuthService
from app.services.flashcard_generator import FlashcardGenerator
from app.services.openrouter import ChatClient, OpenRouterClient

_bearer = HTTPBearer(auto_error=False, description="The access token from POST /api/auth/login.")


def get_auth_service() -> AuthService:
    """Supabase Auth. Tests override this with a fake."""
    return AuthService(get_settings())


AuthServiceDep = Annotated[AuthService, Depends(get_auth_service)]


async def get_access_token(
    credentials: Annotated[HTTPAuthorizationCredentials | None, Depends(_bearer)],
) -> str:
    if credentials is None or not credentials.credentials:
        raise UnauthorizedError("Sign in to continue.")
    return credentials.credentials


AccessTokenDep = Annotated[str, Depends(get_access_token)]


async def get_current_user(token: AccessTokenDep, auth: AuthServiceDep) -> AuthUser:
    """The signed-in user. Every data and AI endpoint depends on this."""
    return await auth.get_user(token)


CurrentUser = Annotated[AuthUser, Depends(get_current_user)]


async def get_repository(user: CurrentUser) -> Repository:
    """The signed-in user's data. Tests override this dependency."""
    return SupabaseRepository(await get_supabase(), user.id)


RepositoryDep = Annotated[Repository, Depends(get_repository)]


def get_ai_client() -> ChatClient:
    """The model provider. Tests override this with a fake."""
    return OpenRouterClient(get_settings())


def get_generator(client: Annotated[ChatClient, Depends(get_ai_client)]) -> FlashcardGenerator:
    return FlashcardGenerator(client, get_settings())


GeneratorDep = Annotated[FlashcardGenerator, Depends(get_generator)]
