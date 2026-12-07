from fastapi import APIRouter, Response, status

from app.api.deps import AccessTokenDep, AuthServiceDep, CurrentUser
from app.schemas.auth import (
    AuthSession,
    AuthUser,
    ProfileUpdate,
    RefreshRequest,
    SignInRequest,
    SignUpRequest,
    SignUpResponse,
)

router = APIRouter(prefix="/auth", tags=["auth"])


@router.post(
    "/signup",
    response_model=SignUpResponse,
    status_code=status.HTTP_201_CREATED,
    summary="Create an account",
    description=(
        "Creates a Supabase Auth user. If the project requires email confirmation (the Supabase default), "
        "no session is returned and the user must click the link in their inbox before signing in."
    ),
)
async def sign_up(payload: SignUpRequest, auth: AuthServiceDep) -> SignUpResponse:
    session = await auth.sign_up(payload.email, payload.password, payload.name)
    if session is None:
        # Also the response for an email that is already registered, so the
        # endpoint doesn't reveal which addresses have accounts.
        return SignUpResponse(
            session=None,
            confirmation_required=True,
            message=f"Check {payload.email} for a link to confirm your account, then sign in.",
        )
    return SignUpResponse(session=session, confirmation_required=False, message="Your account is ready.")


@router.post("/login", response_model=AuthSession, summary="Sign in with email and password")
async def sign_in(payload: SignInRequest, auth: AuthServiceDep) -> AuthSession:
    return await auth.sign_in(payload.email, payload.password)


@router.post(
    "/refresh",
    response_model=AuthSession,
    summary="Exchange a refresh token for a new session",
    description="Access tokens expire after about an hour; refresh tokens can be used once.",
)
async def refresh(payload: RefreshRequest, auth: AuthServiceDep) -> AuthSession:
    return await auth.refresh(payload.refresh_token)


@router.post("/logout", status_code=status.HTTP_204_NO_CONTENT, summary="Sign out this session")
async def sign_out(token: AccessTokenDep, auth: AuthServiceDep) -> Response:
    await auth.sign_out(token)
    return Response(status_code=status.HTTP_204_NO_CONTENT)


@router.get("/me", response_model=AuthUser, summary="The signed-in user")
async def me(user: CurrentUser) -> AuthUser:
    return user


@router.put("/me", response_model=AuthUser, summary="Update your name or institution")
async def update_me(payload: ProfileUpdate, _: CurrentUser, token: AccessTokenDep, auth: AuthServiceDep) -> AuthUser:
    return await auth.update_profile(token, payload.model_dump(exclude_unset=True))
