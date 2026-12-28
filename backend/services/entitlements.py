from __future__ import annotations

from typing import Any, Iterable

from fastapi import HTTPException

from db import get_connection, utc_now_iso
from services.stripe_service import get_plan_limits

PRO_AND_UP: tuple[str, ...] = ("pro", "studio", "team", "team_plus", "business")
STUDIO_AND_UP: tuple[str, ...] = ("studio", "team", "team_plus", "business")


def _normalized_plan(user: dict[str, Any]) -> str:
    return str(user.get("plan") or "free").strip().lower() or "free"


def require_plan(
    user: dict[str, Any],
    allowed_plans: Iterable[str],
    feature_name: str,
) -> str:
    """Block requests with HTTP 402 if the authenticated user's plan does not include the feature."""
    plan = _normalized_plan(user)
    allowed = {p.lower() for p in allowed_plans}
    if plan not in allowed:
        needed = "Studio" if "studio" in allowed and "pro" not in allowed else "Pro"
        raise HTTPException(
            status_code=402,
            detail=f"{feature_name} requires the {needed} plan or higher (current plan: {plan}). Visit /billing to upgrade.",
        )
    return plan


def consume_ai_credit(user: dict[str, Any], amount: int = 1) -> dict[str, Any]:
    """
    Enforce monthly AI credit allowance first, then fall back to non-expiring bonus credits.
    Raises HTTP 402 if insufficient credits remain.
    """
    plan = _normalized_plan(user)
    limits = get_plan_limits(plan)
    limit = int(limits["ai_credits_limit"])
    user_id = str(user["id"])

    with get_connection() as conn:
        row = conn.execute(
            "SELECT ai_credits_used, bonus_ai_credits FROM users WHERE id = ?",
            (user_id,),
        ).fetchone()
        if row is None:
            # Supabase-authenticated users may not exist in local SQLite cache yet
            if limit >= amount:
                return {"source": "monthly", "remaining": max(0, limit - amount)}
            raise HTTPException(
                status_code=402,
                detail="Your plan includes 0 monthly AI 3D credits. Upgrade to Pro or buy a Top-up Pack at /billing.",
            )

        used = int(row["ai_credits_used"] or 0)
        bonus = int(row["bonus_ai_credits"] or 0)

        if used + amount <= limit:
            conn.execute(
                "UPDATE users SET ai_credits_used = ?, updated_at = ? WHERE id = ?",
                (used + amount, utc_now_iso(), user_id),
            )
            conn.commit()
            return {"source": "monthly", "remaining": (limit - (used + amount)) + bonus}

        if bonus >= amount:
            conn.execute(
                "UPDATE users SET bonus_ai_credits = ?, updated_at = ? WHERE id = ?",
                (bonus - amount, utc_now_iso(), user_id),
            )
            conn.commit()
            return {"source": "bonus", "remaining": bonus - amount}

    raise HTTPException(
        status_code=402,
        detail=(
            f"Monthly AI 3D credit limit reached ({used}/{limit} used, {bonus} bonus left). "
            "Upgrade your plan or buy a Top-up Pack at /billing."
        ),
    )


def consume_upload(user: dict[str, Any], amount: int = 1) -> dict[str, Any]:
    """
    Enforce monthly direct .glb/.gltf upload allowance.
    Raises HTTP 402 if the user has hit their plan's upload cap.
    """
    plan = _normalized_plan(user)
    limits = get_plan_limits(plan)
    limit = int(limits["uploads_limit"])
    user_id = str(user["id"])

    with get_connection() as conn:
        row = conn.execute(
            "SELECT uploads_used FROM users WHERE id = ?",
            (user_id,),
        ).fetchone()
        if row is None:
            return {"remaining": max(0, limit - amount)}

        used = int(row["uploads_used"] or 0)
        if used + amount > limit:
            raise HTTPException(
                status_code=402,
                detail=(
                    f"Monthly .glb upload limit reached ({used}/{limit} on {plan}). "
                    "Upgrade your plan at /billing for more uploads."
                ),
            )

        conn.execute(
            "UPDATE users SET uploads_used = ?, updated_at = ? WHERE id = ?",
            (used + amount, utc_now_iso(), user_id),
        )
        conn.commit()
        return {"remaining": limit - (used + amount)}
