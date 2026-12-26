from __future__ import annotations

from typing import Any

from config import settings


class StripeService:
    """Stripe billing wrapper. Deferred by default until STRIPE_ENABLED=true and keys are supplied."""

    @property
    def is_configured(self) -> bool:
        return bool(settings.stripe_enabled and settings.stripe_secret_key)

    def _price_id_for_plan(self, plan: str) -> str:
        if plan == "pro":
            return settings.stripe_price_id_pro
        if plan == "studio":
            return settings.stripe_price_id_studio
        return ""

    def create_checkout_session(
        self,
        *,
        user: dict[str, Any],
        plan: str,
        success_url: str | None = None,
        cancel_url: str | None = None,
    ) -> dict[str, Any]:
        if not self.is_configured:
            return {
                "status": "not_configured",
                "checkout_url": None,
                "session_id": None,
                "message": (
                    "Stripe billing is deferred and not yet configured. "
                    "Set STRIPE_ENABLED=true, STRIPE_SECRET_KEY, and price IDs in backend/.env to enable checkout."
                ),
            }

        price_id = self._price_id_for_plan(plan)
        if not price_id:
            return {
                "status": "not_configured",
                "checkout_url": None,
                "session_id": None,
                "message": f"Stripe price ID for plan '{plan}' is not configured.",
            }

        import stripe  # imported lazily so Stripe stays optional until enabled

        stripe.api_key = settings.stripe_secret_key
        session = stripe.checkout.Session.create(
            mode="subscription",
            customer_email=user["email"],
            line_items=[{"price": price_id, "quantity": 1}],
            success_url=success_url or f"{settings.frontend_url}/profile?billing=success",
            cancel_url=cancel_url or f"{settings.frontend_url}/pricing?billing=cancelled",
            metadata={"user_id": user["id"], "plan": plan},
        )
        return {
            "status": "ready",
            "checkout_url": session.url,
            "session_id": session.id,
            "message": "Checkout session created.",
        }

    def create_portal_session(self, *, user: dict[str, Any]) -> dict[str, Any]:
        if not self.is_configured:
            return {
                "status": "not_configured",
                "portal_url": None,
                "message": "Stripe customer portal will be enabled once Stripe credentials are configured.",
            }

        customer_id = user.get("stripe_customer_id")
        if not customer_id:
            return {
                "status": "not_configured",
                "portal_url": None,
                "message": "No Stripe customer record is linked to this account yet.",
            }

        import stripe

        stripe.api_key = settings.stripe_secret_key
        session = stripe.billing_portal.Session.create(
            customer=customer_id,
            return_url=f"{settings.frontend_url}/profile",
        )
        return {
            "status": "ready",
            "portal_url": session.url,
            "message": "Billing portal session created.",
        }

    def handle_webhook(self, *, payload: bytes, signature: str | None) -> dict[str, Any]:
        if not self.is_configured or not settings.stripe_webhook_secret:
            return {
                "received": True,
                "status": "not_configured",
                "message": "Stripe webhook received but Stripe integration is currently disabled.",
            }

        import stripe

        stripe.api_key = settings.stripe_secret_key
        event = stripe.Webhook.construct_event(payload, signature, settings.stripe_webhook_secret)
        return {
            "received": True,
            "status": "processed",
            "message": f"Processed Stripe event: {event['type']}",
            "event": event,
        }


stripe_service = StripeService()
