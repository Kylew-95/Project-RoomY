from __future__ import annotations

from fastapi import APIRouter, Depends, Header, Request

from schemas.billing import (
    CheckoutSessionRequest,
    CheckoutSessionResponse,
    PortalSessionResponse,
    SubscriptionStatusResponse,
    WebhookAckResponse,
)
from security import get_current_user
from services.stripe_service import stripe_service

router = APIRouter(prefix="/api/billing", tags=["billing"])


@router.get("/status", response_model=SubscriptionStatusResponse)
def billing_status(current_user: dict = Depends(get_current_user)) -> SubscriptionStatusResponse:
    return SubscriptionStatusResponse(
        stripe_enabled=stripe_service.is_configured,
        plan=current_user["plan"],
        subscription_status=current_user["subscription_status"],
        message=(
            "Stripe billing is active."
            if stripe_service.is_configured
            else "Stripe billing is deferred and will be activated at a later date."
        ),
    )


@router.post("/checkout-session", response_model=CheckoutSessionResponse)
def create_checkout_session(
    payload: CheckoutSessionRequest,
    current_user: dict = Depends(get_current_user),
) -> CheckoutSessionResponse:
    result = stripe_service.create_checkout_session(
        user=current_user,
        plan=payload.plan,
        success_url=payload.success_url,
        cancel_url=payload.cancel_url,
    )
    return CheckoutSessionResponse(**result)


@router.post("/portal-session", response_model=PortalSessionResponse)
def create_portal_session(current_user: dict = Depends(get_current_user)) -> PortalSessionResponse:
    result = stripe_service.create_portal_session(user=current_user)
    return PortalSessionResponse(**result)


@router.post("/webhook", response_model=WebhookAckResponse)
async def stripe_webhook(
    request: Request,
    stripe_signature: str | None = Header(default=None, alias="stripe-signature"),
) -> WebhookAckResponse:
    payload = await request.body()
    result = stripe_service.handle_webhook(payload=payload, signature=stripe_signature)
    return WebhookAckResponse(
        received=result["received"],
        status=result["status"],
        message=result["message"],
    )
