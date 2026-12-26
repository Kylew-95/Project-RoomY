from __future__ import annotations

from typing import Literal
from pydantic import BaseModel

PlanTier = Literal["free", "pro", "studio"]


class CheckoutSessionRequest(BaseModel):
    plan: Literal["pro", "studio"]
    success_url: str | None = None
    cancel_url: str | None = None


class CheckoutSessionResponse(BaseModel):
    status: Literal["ready", "not_configured"]
    checkout_url: str | None = None
    session_id: str | None = None
    message: str


class PortalSessionResponse(BaseModel):
    status: Literal["ready", "not_configured"]
    portal_url: str | None = None
    message: str


class SubscriptionStatusResponse(BaseModel):
    stripe_enabled: bool
    plan: str
    subscription_status: str
    message: str


class WebhookAckResponse(BaseModel):
    received: bool
    status: Literal["processed", "ignored", "not_configured"]
    message: str
