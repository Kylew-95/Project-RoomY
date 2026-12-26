from __future__ import annotations

import hashlib
import hmac
import secrets
from typing import Any

import httpx
from fastapi import Depends, HTTPException, status
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer

from config import settings
from db import get_connection, utc_now_iso

bearer_scheme = HTTPBearer(auto_error=False)


def hash_password(password: str) -> str:
    """Password hashing helper (unused for Supabase-managed auth accounts)."""
    salt = secrets.token_hex(16)
    iterations = 260_000
    dk = hashlib.pbkdf2_hmac("sha256", password.encode("utf-8"), salt.encode("utf-8"), iterations)
    return f"pbkdf2_sha256${iterations}${salt}${dk.hex()}"


def verify_password(plain_password: str, stored_hash: str) -> bool:
    try:
        scheme, iter_str, salt, expected_hex = stored_hash.split("$", 3)
        if scheme != "pbkdf2_sha256":
            return False
        iterations = int(iter_str)
        dk = hashlib.pbkdf2_hmac("sha256", plain_password.encode("utf-8"), salt.encode("utf-8"), iterations)
        return hmac.compare_digest(dk.hex(), expected_hex)
    except Exception:
        return False


def _verify_supabase_token(access_token: str) -> dict[str, Any]:
    """
    Validate a Supabase Auth access token by calling Supabase Auth /auth/v1/user.
    Works across HS256 and asymmetric signing keys and ensures revoked/deleted users fail immediately.
    """
    if not settings.supabase_configured:
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="Supabase Auth is not configured. Set SUPABASE_URL and SUPABASE_PUBLISHABLE_KEY in backend/.env.",
        )

    url = f"{settings.supabase_url.rstrip('/')}/auth/v1/user"
    headers = {
        "Authorization": f"Bearer {access_token}",
        "apikey": settings.supabase_public_key,
    }
    try:
        with httpx.Client(timeout=10.0) as client:
            res = client.get(url, headers=headers)
    except httpx.HTTPError as exc:
        raise HTTPException(
            status_code=status.HTTP_502_BAD_GATEWAY,
            detail=f"Unable to reach Supabase Auth: {exc}",
        ) from exc

    if res.status_code != 200:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Invalid or expired Supabase session token.",
        )

    data = res.json()
    if not data.get("id") or not data.get("email"):
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Incomplete Supabase user payload.",
        )
    return data


def _sync_local_user_profile(sb_user: dict[str, Any]) -> dict[str, Any]:
    """
    Ensure a local profile row exists keyed by Supabase auth user id.
    Note: user_metadata is ONLY used for display name, never for authorization or plan tier.
    """
    user_id = str(sb_user["id"])
    email = str(sb_user["email"]).lower().strip()
    user_meta = sb_user.get("user_metadata") or {}
    display_name = str(user_meta.get("full_name") or user_meta.get("name") or email.split("@")[0]).strip()
    now = utc_now_iso()

    with get_connection() as conn:
        row = conn.execute("SELECT * FROM users WHERE id = ?", (user_id,)).fetchone()
        if not row:
            conn.execute(
                """
                INSERT INTO users (id, email, full_name, password_hash, plan, subscription_status, created_at, updated_at)
                VALUES (?, ?, ?, 'supabase_managed', 'free', 'inactive', ?, ?)
                """,
                (user_id, email, display_name, now, now),
            )
            conn.commit()
            row = conn.execute("SELECT * FROM users WHERE id = ?", (user_id,)).fetchone()
        elif row["email"] != email:
            conn.execute(
                "UPDATE users SET email = ?, updated_at = ? WHERE id = ?",
                (email, now, user_id),
            )
            conn.commit()
            row = conn.execute("SELECT * FROM users WHERE id = ?", (user_id,)).fetchone()

    return dict(row)


def get_current_user(
    credentials: HTTPAuthorizationCredentials | None = Depends(bearer_scheme),
) -> dict[str, Any]:
    if not credentials or not credentials.credentials:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Authentication required. Sign in with Supabase first.",
        )
    sb_user = _verify_supabase_token(credentials.credentials)
    return _sync_local_user_profile(sb_user)


def get_optional_user(
    credentials: HTTPAuthorizationCredentials | None = Depends(bearer_scheme),
) -> dict[str, Any] | None:
    if not credentials or not credentials.credentials:
        return None
    try:
        return get_current_user(credentials)
    except HTTPException:
        return None
