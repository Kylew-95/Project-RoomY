"""User profile and GDPR/CCPA Data Subject Rights (DSR) API routes.

Provides endpoints to read/update the signed-in user's profile, export all
personal data as JSON, and permanently delete the account and local records.
"""

from __future__ import annotations

import json
import urllib.error
import urllib.request
from typing import Any

from fastapi import APIRouter, Depends, HTTPException, status
from pydantic import BaseModel

from config import settings
from db import get_connection, parse_json_field, utc_now_iso
from schemas.user import ProfileUpdate, UserResponse
from security import get_current_user, hash_password, verify_password
from services.audit import log_security_event

router = APIRouter(prefix="/api/users", tags=["users"])


class DeleteAccountRequest(BaseModel):
    confirm: str


def _delete_supabase_auth_user(user_id: str) -> tuple[bool, str]:
    """Delete the user from Supabase Auth if SUPABASE_SERVICE_ROLE_KEY is configured."""
    if not settings.supabase_url.strip() or not settings.supabase_service_role_key.strip():
        return False, "service_role_key_not_configured"
    url = f"{settings.supabase_url.rstrip('/')}/auth/v1/admin/users/{user_id}"
    req = urllib.request.Request(
        url,
        method="DELETE",
        headers={
            "apikey": settings.supabase_service_role_key.strip(),
            "Authorization": f"Bearer {settings.supabase_service_role_key.strip()}",
        },
    )
    try:
        with urllib.request.urlopen(req, timeout=10) as resp:
            if resp.status in (200, 204):
                return True, "deleted"
            return False, f"http_{resp.status}"
    except urllib.error.HTTPError as exc:
        if exc.code == 404:
            return True, "already_absent"
        return False, f"http_{exc.code}"
    except Exception as exc:
        return False, type(exc).__name__


@router.get("/me", response_model=UserResponse)
def get_profile(current_user: dict = Depends(get_current_user)) -> UserResponse:
    """Return the authenticated user's profile details."""
    return UserResponse(**{k: current_user[k] for k in UserResponse.model_fields})


@router.patch("/me", response_model=UserResponse)
def update_profile(payload: ProfileUpdate, current_user: dict = Depends(get_current_user)) -> UserResponse:
    """Update the authenticated user's display name or password and record an audit event."""
    updates: list[str] = []
    params: list[object] = []
    changed_fields: list[str] = []

    if payload.full_name is not None:
        cleaned = payload.full_name.strip()
        if not cleaned:
            raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Full name cannot be empty.")
        updates.append("full_name = ?")
        params.append(cleaned)
        changed_fields.append("full_name")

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
        changed_fields.append("password")

    if updates:
        updates.append("updated_at = ?")
        params.append(utc_now_iso())
        params.append(current_user["id"])
        with get_connection() as conn:
            conn.execute(f"UPDATE users SET {', '.join(updates)} WHERE id = ?", params)
            conn.commit()
        log_security_event(
            user_id=current_user["id"],
            action="profile_updated",
            metadata={"fields": changed_fields},
        )

    with get_connection() as conn:
        updated = conn.execute("SELECT * FROM users WHERE id = ?", (current_user["id"],)).fetchone()
    return UserResponse(**{k: updated[k] for k in UserResponse.model_fields})


@router.get("/me/export")
def export_my_data(current_user: dict = Depends(get_current_user)) -> dict[str, Any]:
    """GDPR/CCPA Data Subject Right: export all personal data associated with this account."""
    user_id = current_user["id"]

    with get_connection() as conn:
        user_row = conn.execute(
            """
            SELECT id, email, full_name, plan, subscription_status, current_period_end,
                   ai_credits_used, bonus_ai_credits, uploads_used, created_at, updated_at
            FROM users WHERE id = ?
            """,
            (user_id,),
        ).fetchone()
        project_rows = conn.execute(
            """
            SELECT id, name, description, scene_json, thumbnail_url, created_at, updated_at
            FROM projects WHERE user_id = ? ORDER BY created_at DESC
            """,
            (user_id,),
        ).fetchall()
        job_rows = conn.execute(
            """
            SELECT id, project_id, job_type, status, progress, message, created_at, updated_at
            FROM jobs WHERE user_id = ? ORDER BY created_at DESC
            """,
            (user_id,),
        ).fetchall()
        audit_rows = conn.execute(
            """
            SELECT id, action, metadata_json, created_at
            FROM security_audit_logs WHERE user_id = ? ORDER BY created_at DESC LIMIT 200
            """,
            (user_id,),
        ).fetchall()

    log_security_event(
        user_id=user_id,
        action="data_exported",
        metadata={"projects_count": len(project_rows), "jobs_count": len(job_rows)},
    )

    return {
        "exported_at": utc_now_iso(),
        "format_version": "1.0",
        "profile": dict(user_row) if user_row else None,
        "projects": [
            {
                "id": r["id"],
                "name": r["name"],
                "description": r["description"],
                "scene": parse_json_field(r["scene_json"], {}),
                "thumbnail_url": r["thumbnail_url"],
                "created_at": r["created_at"],
                "updated_at": r["updated_at"],
            }
            for r in project_rows
        ],
        "jobs": [dict(r) for r in job_rows],
        "security_audit_logs": [
            {
                "id": r["id"],
                "action": r["action"],
                "metadata": parse_json_field(r["metadata_json"], {}),
                "created_at": r["created_at"],
            }
            for r in audit_rows
        ],
    }


@router.delete("/me")
def delete_my_account(
    payload: DeleteAccountRequest,
    current_user: dict = Depends(get_current_user),
) -> dict[str, Any]:
    """GDPR/CCPA Data Subject Right: permanently delete the user's account and data."""
    if payload.confirm.strip().upper() != "DELETE":
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Please confirm deletion by sending {\"confirm\": \"DELETE\"}.",
        )

    user_id = current_user["id"]
    email = current_user.get("email", "")

    with get_connection() as conn:
        conn.execute("DELETE FROM jobs WHERE user_id = ?", (user_id,))
        conn.execute("DELETE FROM projects WHERE user_id = ?", (user_id,))
        conn.execute("DELETE FROM users WHERE id = ?", (user_id,))
        conn.commit()

    sb_deleted, sb_status = _delete_supabase_auth_user(user_id)

    log_security_event(
        user_id=None,
        action="account_deleted",
        metadata={"email": email, "supabase_deleted": sb_deleted, "supabase_status": sb_status},
    )

    return {
        "status": "deleted",
        "supabase_auth_deleted": sb_deleted,
        "supabase_status": sb_status,
        "message": (
            "Your RoomY account and local project data have been permanently deleted."
            if sb_deleted
            else "Your RoomY project and local account data have been deleted. "
            "If you signed up via Supabase Auth, complete auth removal from support or configure SUPABASE_SERVICE_ROLE_KEY."
        ),
    }
