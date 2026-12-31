"""Protected Admin Dashboard API router.

Objective:
  Exposes read/write endpoints for platform operators to monitor user/usage
  metrics, search customers, adjust bonus AI credits, override plans or update
  Stripe subscription seat quantities, and inspect PII-redacted security audit
  logs. Every route requires a verified Supabase JWT whose email is listed in
  ``ADMIN_EMAILS``.
"""

from __future__ import annotations

from typing import Any

from fastapi import APIRouter, Depends, HTTPException, Query, status
from pydantic import BaseModel, Field

from config import settings
from db import get_connection, parse_json_field, utc_now_iso
from security import get_current_user
from services.audit import log_security_event

router = APIRouter(prefix="/api/admin", tags=["admin"])


def require_admin(current_user: dict[str, Any] = Depends(get_current_user)) -> dict[str, Any]:
    """Verify the authenticated user's email belongs to the configured ADMIN_EMAILS allowlist."""
    allowlist = settings.admin_email_list
    email = str(current_user.get("email") or "").strip().lower()
    if not allowlist:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Admin Dashboard is disabled. Set ADMIN_EMAILS in your backend environment variables.",
        )
    if email not in allowlist:
        log_security_event(
            user_id=current_user.get("id"),
            action="admin_access_denied",
            metadata={"email": email},
        )
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="You do not have permission to access the Admin Dashboard.",
        )
    return current_user


class AdjustCreditsRequest(BaseModel):
    delta: int = Field(ge=-10000, le=10000)


class UpdatePlanRequest(BaseModel):
    plan: str = Field(min_length=2, max_length=32)
    subscription_status: str = Field(default="active", min_length=2, max_length=32)
    stripe_seats: int | None = Field(default=None, ge=1, le=500)


@router.get("/overview")
def admin_overview(_: dict[str, Any] = Depends(require_admin)) -> dict[str, Any]:
    """Return top-level KPI metrics and the 50 most recent PII-redacted security audit logs."""
    with get_connection() as conn:
        user_stats = conn.execute(
            """
            SELECT
                COUNT(*) AS total_users,
                SUM(CASE WHEN subscription_status IN ('active', 'trialing') AND plan != 'free' THEN 1 ELSE 0 END) AS active_paid,
                COALESCE(SUM(ai_credits_used), 0) AS total_ai_credits_used,
                COALESCE(SUM(bonus_ai_credits), 0) AS total_bonus_credits
            FROM users
            """
        ).fetchone()
        project_count = conn.execute("SELECT COUNT(*) AS cnt FROM projects").fetchone()
        audit_rows = conn.execute(
            """
            SELECT id, user_id, action, metadata_json, created_at
            FROM security_audit_logs
            ORDER BY created_at DESC
            LIMIT 50
            """
        ).fetchall()

    return {
        "metrics": {
            "total_users": int(user_stats["total_users"] or 0),
            "active_paid": int(user_stats["active_paid"] or 0),
            "total_projects": int(project_count["cnt"] or 0),
            "total_ai_credits_used": int(user_stats["total_ai_credits_used"] or 0),
            "total_bonus_credits": int(user_stats["total_bonus_credits"] or 0),
        },
        "audit_logs": [
            {
                "id": r["id"],
                "user_id": r["user_id"],
                "action": r["action"],
                "metadata": parse_json_field(r["metadata_json"], {}),
                "created_at": r["created_at"],
            }
            for r in audit_rows
        ],
    }


@router.get("/users")
def admin_list_users(
    q: str = Query(default="", max_length=120),
    _: dict[str, Any] = Depends(require_admin),
) -> list[dict[str, Any]]:
    """List customer accounts filtered by optional email/name substring."""
    term = f"%{q.strip().lower()}%"
    with get_connection() as conn:
        rows = conn.execute(
            """
            SELECT id, email, full_name, plan, subscription_status,
                   stripe_customer_id, stripe_subscription_id,
                   ai_credits_used, bonus_ai_credits, uploads_used,
                   created_at, updated_at
            FROM users
            WHERE LOWER(email) LIKE ? OR LOWER(full_name) LIKE ?
            ORDER BY created_at DESC
            LIMIT 200
            """,
            (term, term),
        ).fetchall()
    return [dict(r) for r in rows]


@router.post("/users/{user_id}/credits")
def admin_adjust_credits(
    user_id: str,
    payload: AdjustCreditsRequest,
    admin: dict[str, Any] = Depends(require_admin),
) -> dict[str, Any]:
    """Adjust a user's bonus AI credits balance and record an audit log entry."""
    with get_connection() as conn:
        row = conn.execute("SELECT id, email, bonus_ai_credits FROM users WHERE id = ?", (user_id,)).fetchone()
        if not row:
            raise HTTPException(status_code=404, detail="User not found.")
        next_bonus = max(0, int(row["bonus_ai_credits"] or 0) + payload.delta)
        conn.execute(
            "UPDATE users SET bonus_ai_credits = ?, updated_at = ? WHERE id = ?",
            (next_bonus, utc_now_iso(), user_id),
        )
        conn.commit()

    log_security_event(
        user_id=user_id,
        action="admin_credits_adjusted",
        metadata={"admin_email": admin.get("email"), "delta": payload.delta, "new_bonus": next_bonus},
    )
    return {"user_id": user_id, "bonus_ai_credits": next_bonus}


@router.post("/users/{user_id}/plan")
def admin_update_plan(
    user_id: str,
    payload: UpdatePlanRequest,
    admin: dict[str, Any] = Depends(require_admin),
) -> dict[str, Any]:
    """Override a user's plan/status and optionally update their Stripe subscription seat quantity."""
    allowed_plans = {"free", "pro", "studio", "team", "team_plus", "enterprise"}
    if payload.plan not in allowed_plans:
        raise HTTPException(status_code=400, detail=f"Plan must be one of: {', '.join(sorted(allowed_plans))}")

    with get_connection() as conn:
        row = conn.execute(
            "SELECT id, email, stripe_subscription_id FROM users WHERE id = ?",
            (user_id,),
        ).fetchone()
        if not row:
            raise HTTPException(status_code=404, detail="User not found.")

    stripe_updated = False
    stripe_note = ""
    if payload.stripe_seats is not None and row["stripe_subscription_id"] and settings.stripe_secret_key:
        try:
            import stripe

            stripe.api_key = settings.stripe_secret_key
            sub = stripe.Subscription.retrieve(row["stripe_subscription_id"])
            items = ((sub.get("items") or {}).get("data")) or []
            if items:
                seat_item = items[0]
                stripe.Subscription.modify(
                    row["stripe_subscription_id"],
                    items=[{"id": seat_item["id"], "quantity": payload.stripe_seats}],
                    proration_behavior="create_prorations",
                )
                stripe_updated = True
                stripe_note = f"Updated Stripe seats to {payload.stripe_seats}."
        except Exception as exc:
            stripe_note = f"Stripe seat update skipped: {exc}"

    with get_connection() as conn:
        conn.execute(
            "UPDATE users SET plan = ?, subscription_status = ?, updated_at = ? WHERE id = ?",
            (payload.plan, payload.subscription_status, utc_now_iso(), user_id),
        )
        conn.commit()

    log_security_event(
        user_id=user_id,
        action="admin_plan_updated",
        metadata={
            "admin_email": admin.get("email"),
            "plan": payload.plan,
            "status": payload.subscription_status,
            "stripe_seats": payload.stripe_seats,
            "stripe_updated": stripe_updated,
        },
    )
    return {
        "user_id": user_id,
        "plan": payload.plan,
        "subscription_status": payload.subscription_status,
        "stripe_updated": stripe_updated,
        "message": stripe_note or "Plan updated.",
    }
