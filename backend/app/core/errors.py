"""Domain exceptions and the handlers that turn them into safe HTTP responses.

Handlers never leak stack traces, SQL, or credentials: clients receive a short
message and a stable error code; details go to the server log only.
"""

import logging

from fastapi import FastAPI, Request
from fastapi.exceptions import RequestValidationError
from fastapi.responses import JSONResponse
from starlette import status
from starlette.exceptions import HTTPException as StarletteHTTPException

logger = logging.getLogger("flashgen")


class AppError(Exception):
    """Base class for errors that map to a specific HTTP response."""

    status_code = status.HTTP_500_INTERNAL_SERVER_ERROR
    code = "internal_error"
    headers: dict[str, str] | None = None

    def __init__(self, message: str) -> None:
        super().__init__(message)
        self.message = message


class NotFoundError(AppError):
    status_code = status.HTTP_404_NOT_FOUND
    code = "not_found"


class ValidationFailedError(AppError):
    status_code = status.HTTP_422_UNPROCESSABLE_CONTENT
    code = "invalid_input"


class DatabaseUnavailableError(AppError):
    status_code = status.HTTP_503_SERVICE_UNAVAILABLE
    code = "database_unavailable"


class DatabaseError(AppError):
    status_code = status.HTTP_502_BAD_GATEWAY
    code = "database_error"


class InsufficientMaterialError(AppError):
    status_code = status.HTTP_422_UNPROCESSABLE_CONTENT
    code = "insufficient_material"


# ----------------------------------------------------------------- documents


class UnsupportedFileError(AppError):
    status_code = status.HTTP_415_UNSUPPORTED_MEDIA_TYPE
    code = "unsupported_file"


class FileTooLargeError(AppError):
    status_code = status.HTTP_413_CONTENT_TOO_LARGE
    code = "file_too_large"


class EmptyDocumentError(AppError):
    status_code = status.HTTP_422_UNPROCESSABLE_CONTENT
    code = "empty_document"


class UnreadableDocumentError(AppError):
    status_code = status.HTTP_422_UNPROCESSABLE_CONTENT
    code = "unreadable_document"


# ------------------------------------------------------------------------ AI


class AIUnavailableError(AppError):
    """OpenRouter is not configured on this server."""

    status_code = status.HTTP_503_SERVICE_UNAVAILABLE
    code = "ai_unavailable"


class AIServiceError(AppError):
    """OpenRouter failed or returned something unusable."""

    status_code = status.HTTP_502_BAD_GATEWAY
    code = "ai_error"


class AITimeoutError(AppError):
    status_code = status.HTTP_504_GATEWAY_TIMEOUT
    code = "ai_timeout"


class RateLimitedError(AppError):
    status_code = status.HTTP_429_TOO_MANY_REQUESTS
    code = "rate_limited"


class AIRateLimitedError(RateLimitedError):
    pass


# ---------------------------------------------------------------------- auth


class UnauthorizedError(AppError):
    """Missing, invalid or expired access token."""

    status_code = status.HTTP_401_UNAUTHORIZED
    code = "unauthorized"
    headers = {"WWW-Authenticate": "Bearer"}


class InvalidCredentialsError(AppError):
    status_code = status.HTTP_401_UNAUTHORIZED
    code = "invalid_credentials"


class EmailNotConfirmedError(AppError):
    status_code = status.HTTP_403_FORBIDDEN
    code = "email_not_confirmed"


class AuthForbiddenError(AppError):
    status_code = status.HTTP_403_FORBIDDEN
    code = "forbidden"


class EmailTakenError(AppError):
    status_code = status.HTTP_409_CONFLICT
    code = "email_taken"


class AuthUnavailableError(AppError):
    status_code = status.HTTP_503_SERVICE_UNAVAILABLE
    code = "auth_unavailable"


_HTTP_CODES = {
    404: "not_found",
    405: "method_not_allowed",
    413: "file_too_large",
}


def _error(
    status_code: int, code: str, message: str, headers: dict[str, str] | None = None, **extra: object
) -> JSONResponse:
    return JSONResponse(status_code=status_code, content={"detail": message, "code": code, **extra}, headers=headers)


def register_exception_handlers(app: FastAPI) -> None:
    @app.exception_handler(AppError)
    async def handle_app_error(_: Request, exc: AppError) -> JSONResponse:
        return _error(exc.status_code, exc.code, exc.message, headers=exc.headers)

    @app.exception_handler(StarletteHTTPException)
    async def handle_http_error(_: Request, exc: StarletteHTTPException) -> JSONResponse:
        # Unknown routes, wrong methods, oversized bodies: same shape as other errors.
        code = _HTTP_CODES.get(exc.status_code, "http_error")
        return _error(exc.status_code, code, str(exc.detail), headers=getattr(exc, "headers", None))

    @app.exception_handler(RequestValidationError)
    async def handle_validation_error(_: Request, exc: RequestValidationError) -> JSONResponse:
        # Return field-level messages without echoing the (possibly huge) input back.
        errors = [
            {"field": ".".join(str(p) for p in err["loc"] if p != "body"), "message": err["msg"]}
            for err in exc.errors()
        ]
        first = errors[0]["message"] if errors else "Invalid request."
        return _error(status.HTTP_422_UNPROCESSABLE_CONTENT, "invalid_input", first, errors=errors)

    @app.exception_handler(Exception)
    async def handle_unexpected(request: Request, exc: Exception) -> JSONResponse:
        logger.exception("Unhandled error on %s %s", request.method, request.url.path, exc_info=exc)
        return _error(status.HTTP_500_INTERNAL_SERVER_ERROR, "internal_error", "Something went wrong on our side.")
