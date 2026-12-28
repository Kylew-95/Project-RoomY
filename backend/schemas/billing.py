from __future__ import annotations

from typing import Literal
from pydantic import BaseModel

PlanTier = Literal["free", "pro", "studio", "team", "team_plus"]
CheckoutItem = Literal["pro", "studio", "team", "team_plus", "topup"]


class CheckoutSessionRequest(BaseModel):
    plan: CheckoutItem
    quantity: int = 1
    cycle: Literal["monthly", "annual"] = "monthly"
    success_url: str | None = None
    cancel_url: str | None = None


class CheckoutSessionResponse(BaseModel):
    status: Literal["ready", "not_configured"]
    checkout_url: str | None = None
    session_id: str | None = None
    message: str


class ElementsIntentResponse(BaseModel):
    status: Literal["ready", "not_configured"]
    client_secret: str | None = None
    mode: Literal["payment", "subscription"] | None = None
    amount: int | None = None
    currency: str = "gbp"
    plan_name: str | None = None
    message: str


class PortalSessionResponse(BaseModel):
    status: Literal["ready", "not_configured"]
    portal_url: str | None = None
    message: str


class SubscriptionStatusResponse(BaseModel):
    stripe_enabled: bool
    plan: str
    subscription_status: str
    current_period_end: str | None = None
    ai_credits_used: int = 0
    ai_credits_limit: int = 0
    bonus_ai_credits: int = 0
    uploads_used: int = 0
    uploads_limit: int = 3
    message: str


class WebhookAckResponse(BaseModel):
    received: bool
    status: Literal["processed", "ignored", "not_configured"]
    message: str
