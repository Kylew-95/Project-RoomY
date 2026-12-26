from __future__ import annotations

from fastapi import APIRouter, Depends, HTTPException, status

from config import settings
from schemas.user import UserResponse
from security import get_current_user

router = APIRouter(prefix="/api/auth", tags=["auth"])


def _row_to_user(row: dict) -> UserResponse:
    return UserResponse(
        id=row["id"],
        email=row["email"],
        full_name=row["full_name"],
        plan=row["plan"],
        subscription_status=row["subscription_status"],
        stripe_customer_id=row["stripe_customer_id"],
        created_at=row["created_at"],
        updated_at=row["updated_at"],
    )


@router.get("/config")
def auth_config() -> dict:
    """Expose non-secret Supabase Auth configuration status to the client."""
    return {
        "provider": "supabase",
        "configured": settings.supabase_configured,
    }


@router.get("/me", response_model=UserResponse)
def me(current_user: dict = Depends(get_current_user)) -> UserResponse:
    return _row_to_user(current_user)


@router.post("/signup")
def signup_deprecated() -> None:
    raise HTTPException(
        status_code=status.HTTP_410_GONE,
        detail="Sign-up is handled directly through Supabase Auth on the client.",
    )


@router.post("/login")
def login_deprecated() -> None:
    raise HTTPException(
        status_code=status.HTTP_410_GONE,
        detail="Sign-in is handled directly through Supabase Auth on the client.",
    )
