from __future__ import annotations

from fastapi import APIRouter, Depends, Header, Request

from schemas.billing import (
    CheckoutSessionRequest,
    CheckoutSessionResponse,
    ElementsIntentResponse,
    PortalSessionResponse,
    SubscriptionStatusResponse,
    WebhookAckResponse,
)
from security import get_current_user
from services.stripe_service import get_plan_limits, stripe_service

router = APIRouter(prefix="/api/billing", tags=["billing"])


@router.get("/catalog")
def billing_catalog() -> dict:
    """Public live catalog fetched directly from Stripe (falls back cleanly when Stripe is off)."""
    return stripe_service.get_catalog()


@router.get("/status", response_model=SubscriptionStatusResponse)
def billing_status(current_user: dict = Depends(get_current_user)) -> SubscriptionStatusResponse:
    plan = current_user.get("plan") or "free"
    limits = get_plan_limits(plan)
    return SubscriptionStatusResponse(
        stripe_enabled=stripe_service.is_configured,
        plan=plan,
        subscription_status=current_user.get("subscription_status") or "inactive",
        current_period_end=current_user.get("current_period_end"),
        ai_credits_used=int(current_user.get("ai_credits_used") or 0),
        ai_credits_limit=limits["ai_credits_limit"],
        bonus_ai_credits=int(current_user.get("bonus_ai_credits") or 0),
        uploads_used=int(current_user.get("uploads_used") or 0),
        uploads_limit=limits["uploads_limit"],
        message=(
            "Stripe billing is active."
            if stripe_service.is_configured
            else "Stripe billing is deferred and will be activated once keys are added."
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
        quantity=payload.quantity,
        cycle=payload.cycle,
        success_url=payload.success_url,
        cancel_url=payload.cancel_url,
    )
    return CheckoutSessionResponse(**result)


@router.post("/elements-intent", response_model=ElementsIntentResponse)
def create_elements_intent(
    payload: CheckoutSessionRequest,
    current_user: dict = Depends(get_current_user),
) -> ElementsIntentResponse:
    result = stripe_service.create_elements_intent(
        user=current_user,
        plan=payload.plan,
        quantity=payload.quantity,
        cycle=payload.cycle,
    )
    return ElementsIntentResponse(**result)


@router.post("/portal-session", response_model=PortalSessionResponse)
def create_portal_session(current_user: dict = Depends(get_current_user)) -> PortalSessionResponse:
    result = stripe_service.create_portal_session(user=current_user)
    return PortalSessionResponse(**result)


@router.get("/manage")
def billing_manage(current_user: dict = Depends(get_current_user)) -> dict:
    """Live subscription & saved payment method metadata for custom /billing/manage page (Project Meret pattern)."""
    return stripe_service.get_billing_management(user=current_user)


@router.post("/subscription/cancel")
def cancel_subscription(current_user: dict = Depends(get_current_user)) -> dict:
    return stripe_service.cancel_subscription(user=current_user)


@router.post("/subscription/resume")
def resume_subscription(current_user: dict = Depends(get_current_user)) -> dict:
    return stripe_service.resume_subscription(user=current_user)


@router.post("/payment-method/setup", response_model=CheckoutSessionResponse)
def create_payment_method_setup(current_user: dict = Depends(get_current_user)) -> CheckoutSessionResponse:
    result = stripe_service.create_payment_method_setup_session(user=current_user)
    return CheckoutSessionResponse(**result)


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
