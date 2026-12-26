from __future__ import annotations

from fastapi import APIRouter, Depends, HTTPException, status

from db import get_connection, utc_now_iso
from schemas.user import ProfileUpdate, UserResponse
from security import get_current_user, hash_password, verify_password

router = APIRouter(prefix="/api/users", tags=["users"])


@router.get("/me", response_model=UserResponse)
def get_profile(current_user: dict = Depends(get_current_user)) -> UserResponse:
    return UserResponse(**{k: current_user[k] for k in UserResponse.model_fields})


@router.patch("/me", response_model=UserResponse)
def update_profile(payload: ProfileUpdate, current_user: dict = Depends(get_current_user)) -> UserResponse:
    updates: list[str] = []
    params: list[object] = []

    if payload.full_name is not None:
        cleaned = payload.full_name.strip()
        if not cleaned:
            raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Full name cannot be empty.")
        updates.append("full_name = ?")
        params.append(cleaned)

    if payload.new_password is not None:
        if not payload.current_password:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="Current password is required to set a new password.",
            )
        with get_connection() as conn:
            row = conn.execute("SELECT password_hash FROM users WHERE id = ?", (current_user["id"],)).fetchone()
        if not row or not verify_password(payload.current_password, row["password_hash"]):
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="Current password is incorrect.",
            )
        updates.append("password_hash = ?")
        params.append(hash_password(payload.new_password))

    if updates:
        updates.append("updated_at = ?")
        params.append(utc_now_iso())
        params.append(current_user["id"])
        with get_connection() as conn:
            conn.execute(f"UPDATE users SET {', '.join(updates)} WHERE id = ?", params)
            conn.commit()

    with get_connection() as conn:
        updated = conn.execute("SELECT * FROM users WHERE id = ?", (current_user["id"],)).fetchone()
    return UserResponse(**{k: updated[k] for k in UserResponse.model_fields})
