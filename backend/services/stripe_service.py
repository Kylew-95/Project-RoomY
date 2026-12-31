from __future__ import annotations

from datetime import datetime, timezone
import hashlib
import time
from typing import Any

import httpx

from config import settings
from db import get_connection, utc_now_iso

# Canonical tier entitlements matching pricing/page.tsx & billing/page.tsx (GBP)
PLAN_LIMITS: dict[str, dict[str, int]] = {
    "free": {"ai_credits_limit": 0, "uploads_limit": 3},
    "pro": {"ai_credits_limit": 15, "uploads_limit": 10},
    "studio": {"ai_credits_limit": 50, "uploads_limit": 50},
    "team": {"ai_credits_limit": 75, "uploads_limit": 75},
    "team_plus": {"ai_credits_limit": 150, "uploads_limit": 200},
}
TOPUP_CREDITS_AMOUNT = 10


# Lookup keys / metadata.plan tags used to discover the live catalog purely inside Stripe
LOOKUP_KEY_MAP: dict[str, str] = {
    "roomy_pro_monthly": "pro",
    "roomy_studio_monthly": "studio",
    "roomy_team_monthly": "team",
    "roomy_team_annual": "team",
    "roomy_team_plus_monthly": "team_plus",
    "roomy_team_plus_annual": "team_plus",
    "roomy_team_plus_fee_monthly": "team_plus_fee",
    "roomy_team_plus_fee_annual": "team_plus_fee",
    "roomy_topup_10": "topup",
}


def get_plan_limits(plan: str | None) -> dict[str, int]:
    return PLAN_LIMITS.get((plan or "free").lower(), PLAN_LIMITS["free"])


def _ts_to_iso(ts: int | float | None) -> str | None:
    if not ts:
        return None
    return datetime.fromtimestamp(float(ts), tz=timezone.utc).isoformat()


def _format_amount(unit_amount: int | None, currency: str | None) -> str:
    if unit_amount is None:
        return "£0"
    symbols = {"gbp": "£", "usd": "$", "eur": "€"}
    sym = symbols.get((currency or "gbp").lower(), f"{(currency or 'GBP').upper()} ")
    major = unit_amount / 100.0
    if major.is_integer():
        return f"{sym}{int(major)}"
    return f"{sym}{major:.2f}"


def _plan_key_from_price_obj(price_obj: dict[str, Any]) -> str | None:
    lookup = (price_obj.get("lookup_key") or "").strip().lower()
    if lookup in LOOKUP_KEY_MAP:
        return LOOKUP_KEY_MAP[lookup]
    product = price_obj.get("product")
    if isinstance(product, dict):
        meta_plan = ((product.get("metadata") or {}).get("plan") or "").strip().lower()
        if meta_plan in ("pro", "studio", "topup"):
            return meta_plan
        name = (product.get("name") or "").lower()
        if "studio" in name:
            return "studio"
        if "pro" in name:
            return "pro"
        if "top" in name or "credit" in name:
            return "topup"
    return None


def _sync_subscription_to_supabase(
    *,
    user_id: str,
    plan: str,
    status: str,
    stripe_customer_id: str | None,
    stripe_subscription_id: str | None,
    current_period_end: str | None,
) -> None:
    """Best-effort mirror to Supabase public.subscriptions when SUPABASE_SERVICE_ROLE_KEY is set."""
    if not settings.supabase_url.strip() or not settings.supabase_service_role_key.strip():
        return
    url = f"{settings.supabase_url.rstrip('/')}/rest/v1/subscriptions"
    headers = {
        "apikey": settings.supabase_service_role_key.strip(),
        "Authorization": f"Bearer {settings.supabase_service_role_key.strip()}",
        "Content-Type": "application/json",
        "Prefer": "resolution=merge-duplicates,return=minimal",
    }
    payload = {
        "user_id": user_id,
        "plan": plan if plan in ("free", "pro", "studio") else "free",
        "status": status if status in ("inactive", "trialing", "active", "past_due", "cancelled") else "inactive",
        "stripe_customer_id": stripe_customer_id,
        "stripe_subscription_id": stripe_subscription_id,
        "current_period_end": current_period_end,
    }
    try:
        with httpx.Client(timeout=10.0) as client:
            client.post(url, headers=headers, json=payload)
    except Exception:
        # Local SQLite remains authoritative; Supabase mirror retries on the next webhook event
        pass


class StripeService:
    """Production Stripe billing wrapper (hosted Checkout, Customer Portal, idempotent webhooks)."""

    @property
    def is_configured(self) -> bool:
        return bool(settings.stripe_enabled and settings.stripe_secret_key)

    def get_catalog(self) -> dict[str, Any]:
        """Fetch live active products & prices purely from Stripe (zero price IDs in .env)."""
        if not self.is_configured:
            return {"stripe_enabled": False, "items": []}

        import stripe

        stripe.api_key = settings.stripe_secret_key
        prices = stripe.Price.list(active=True, expand=["data.product"], limit=50)
        items: dict[str, dict[str, Any]] = {}
        for price in prices.get("data", []):
            plan_key = _plan_key_from_price_obj(price)
            if not plan_key or plan_key in items:
                continue
            product = price.get("product") if isinstance(price.get("product"), dict) else {}
            recurring = price.get("recurring") or {}
            items[plan_key] = {
                "id": plan_key,
                "price_id": price["id"],
                "name": product.get("name") or plan_key.title(),
                "description": product.get("description") or "",
                "unit_amount": price.get("unit_amount"),
                "currency": (price.get("currency") or "gbp").lower(),
                "price_formatted": _format_amount(price.get("unit_amount"), price.get("currency")),
                "interval": recurring.get("interval"),
                "lookup_key": price.get("lookup_key"),
            }
        return {"stripe_enabled": True, "items": list(items.values())}

    def _resolve_price_id(self, stripe_mod: Any, item: str, cycle: str = "monthly") -> str:
        """Look up a live Stripe Price ID directly from Stripe by lookup_key or product metadata/name."""
        stripe_mod.api_key = settings.stripe_secret_key
        desired_interval = "year" if cycle == "annual" else "month"
        prices = stripe_mod.Price.list(active=True, expand=["data.product"], limit=50)
        fallback = ""
        for price in prices.get("data", []):
            if _plan_key_from_price_obj(price) == item:
                recurring = price.get("recurring") or {}
                if item == "topup" or recurring.get("interval") == desired_interval:
                    return str(price["id"])
                if not fallback:
                    fallback = str(price["id"])
        return fallback

    def _normalize_status(self, stripe_status: str | None) -> str:
        mapping = {
            "active": "active",
            "trialing": "trialing",
            "past_due": "past_due",
            "unpaid": "past_due",
            "canceled": "cancelled",
            "cancelled": "cancelled",
            "incomplete": "inactive",
            "incomplete_expired": "inactive",
            "paused": "inactive",
        }
        return mapping.get((stripe_status or "").lower(), "inactive")

    def _ensure_customer(self, stripe_mod: Any, user: dict[str, Any]) -> str:
        existing = user.get("stripe_customer_id")
        if existing:
            return str(existing)
        customer = stripe_mod.Customer.create(
            email=user["email"],
            name=user.get("full_name") or user["email"],
            metadata={"user_id": user["id"]},
            idempotency_key=f"customer:{user['id']}",
        )
        now = utc_now_iso()
        with get_connection() as conn:
            conn.execute(
                "UPDATE users SET stripe_customer_id = ?, updated_at = ? WHERE id = ?",
                (customer.id, now, user["id"]),
            )
            conn.commit()
        return str(customer.id)

    def create_checkout_session(
        self,
        *,
        user: dict[str, Any],
        plan: str,
        quantity: int = 1,
        cycle: str = "monthly",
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
                    "Set STRIPE_ENABLED=true, STRIPE_SECRET_KEY, and price IDs in Railway/backend env to enable checkout."
                ),
            }

        import stripe  # imported lazily so Stripe stays optional until enabled

        stripe.api_key = settings.stripe_secret_key
        qty = max(1, min(100, int(quantity or 1)))
        price_id = self._resolve_price_id(stripe, plan, cycle=cycle)
        if not price_id:
            return {
                "status": "not_configured",
                "checkout_url": None,
                "session_id": None,
                "message": (
                    f"No active Stripe Price found for '{plan}' ({cycle}). "
                    "Create it in Stripe with lookup_key 'roomy_pro_monthly', 'roomy_studio_monthly', 'roomy_team_monthly', 'roomy_team_annual', 'roomy_team_plus_monthly', or 'roomy_topup_10'."
                ),
            }
        customer_id = self._ensure_customer(stripe, user)
        mode = "payment" if plan == "topup" else "subscription"
        resolved_success = success_url or f"{settings.frontend_url}/billing?checkout=success&item={plan}&seats={qty}"
        resolved_cancel = cancel_url or f"{settings.frontend_url}/billing?checkout=cancelled"

        # 60-second idempotency bucket prevents duplicate double-click Checkout sessions
        bucket = int(time.time() // 60)
        idem_seed = f"checkout:{user['id']}:{plan}:{price_id}:{qty}:{bucket}"
        idem_key = hashlib.sha256(idem_seed.encode("utf-8")).hexdigest()[:48]

        line_items: list[dict[str, Any]] = [{"price": price_id, "quantity": qty}]
        if plan == "team_plus":
            fee_price_id = self._resolve_price_id(stripe, "team_plus_fee", cycle=cycle)
            if fee_price_id:
                line_items.append({"price": fee_price_id, "quantity": 1})

        kwargs: dict[str, Any] = {
            "mode": mode,
            "customer": customer_id,
            "client_reference_id": user["id"],
            "line_items": line_items,
            "success_url": resolved_success,
            "cancel_url": resolved_cancel,
            "metadata": {"user_id": user["id"], "plan": plan, "seats": str(qty), "cycle": cycle},
            "managed_payments": {"enabled": False},
            "idempotency_key": idem_key,
        }
        if mode == "subscription":
            kwargs["subscription_data"] = {
                "metadata": {"user_id": user["id"], "plan": plan, "seats": str(qty), "cycle": cycle},
            }

        session = stripe.checkout.Session.create(**kwargs)
        return {
            "status": "ready",
            "checkout_url": session.url,
            "session_id": session.id,
            "message": "Checkout session created.",
        }

    def create_elements_intent(
        self,
        *,
        user: dict[str, Any],
        plan: str,
        quantity: int = 1,
        cycle: str = "monthly",
    ) -> dict[str, Any]:
        """Create a Stripe PaymentIntent (topup) or incomplete Subscription PaymentIntent (pro/studio/team/team_plus) for custom Elements UI."""
        if not self.is_configured:
            return {
                "status": "not_configured",
                "client_secret": None,
                "mode": None,
                "amount": None,
                "currency": "gbp",
                "plan_name": None,
                "message": "Stripe billing is not configured on the server yet.",
            }

        import stripe

        stripe.api_key = settings.stripe_secret_key
        qty = max(1, min(100, int(quantity or 1))) if plan in ("team", "team_plus") else 1
        eff_cycle = "annual" if cycle == "annual" else "monthly"
        price_id = self._resolve_price_id(stripe, plan, cycle=eff_cycle)
        if not price_id:
            return {
                "status": "not_configured",
                "client_secret": None,
                "mode": None,
                "amount": None,
                "currency": "gbp",
                "plan_name": None,
                "message": f"No active Stripe Price found for '{plan}'.",
            }

        price_obj = stripe.Price.retrieve(price_id, expand=["product"])
        product_obj = price_obj.get("product") if isinstance(price_obj.get("product"), dict) else {}
        unit_amount = int(price_obj.get("unit_amount") or 0)
        fee_price_id = ""
        fee_amount = 0
        if plan == "team_plus":
            fee_price_id = self._resolve_price_id(stripe, "team_plus_fee", cycle=eff_cycle)
            if fee_price_id:
                fee_price_obj = stripe.Price.retrieve(fee_price_id)
                fee_amount = int(fee_price_obj.get("unit_amount") or 0)
        total_amount = unit_amount * qty + fee_amount
        currency = str(price_obj.get("currency") or "gbp").lower()
        plan_name = str(product_obj.get("name") or plan.title())
        if qty > 1:
            plan_name = f"{plan_name} ({qty} seats)"
        if fee_price_id:
            plan_name = f"{plan_name} + platform fee"
        customer_id = self._ensure_customer(stripe, user)
        # Use the active PaymentMethodConfiguration that has PayPal enabled
        pmc_id = "pmc_1UrSTWK7tWqsWLFCobxRkrTW"

        if plan == "topup":
            qty = max(1, min(1000, int(quantity or TOPUP_CREDITS_AMOUNT)))
            per_credit_amount = max(1, int(round(unit_amount / TOPUP_CREDITS_AMOUNT)))
            total_amount = per_credit_amount * qty
            plan_name = f"RoomY AI Credits ({qty})"
            pi = stripe.PaymentIntent.create(
                amount=total_amount,
                currency=currency,
                customer=customer_id,
                payment_method_configuration=pmc_id,
                metadata={"user_id": user["id"], "plan": "topup", "credits": str(qty)},
            )
            return {
                "status": "ready",
                "client_secret": pi.client_secret,
                "mode": "payment",
                "amount": total_amount,
                "currency": currency,
                "plan_name": plan_name,
                "message": "Payment intent ready.",
            }

        # Reuse an existing incomplete subscription for the same customer & price instead of creating duplicates
        sub = None
        try:
            existing_subs = stripe.Subscription.list(
                customer=customer_id,
                status="incomplete",
                limit=10,
                expand=["data.latest_invoice.payment_intent", "data.latest_invoice.confirmation_secret"],
            )
            for candidate in existing_subs.get("data", []):
                items = ((candidate.get("items") or {}).get("data")) or []
                has_expected_len = len(items) == (2 if fee_price_id else 1)
                if (
                    has_expected_len
                    and items
                    and (items[0].get("price") or {}).get("id") == price_id
                    and int(items[0].get("quantity") or 1) == qty
                ):
                    sub = candidate
                    break
        except Exception:
            sub = None

        if sub is None:
            sub_items: list[dict[str, Any]] = [{"price": price_id, "quantity": qty}]
            if fee_price_id:
                sub_items.append({"price": fee_price_id, "quantity": 1})
            sub = stripe.Subscription.create(
                customer=customer_id,
                items=sub_items,
                payment_behavior="default_incomplete",
                payment_settings={
                    "save_default_payment_method": "on_subscription",
                    "payment_method_types": ["card", "link", "paypal"],
                },
                expand=["latest_invoice.payment_intent", "latest_invoice.confirmation_secret"],
                metadata={"user_id": user["id"], "plan": plan, "quantity": str(qty), "cycle": eff_cycle},
            )
        latest_invoice = sub.get("latest_invoice") or {}
        client_secret = None
        if isinstance(latest_invoice, dict):
            pi_obj = latest_invoice.get("payment_intent")
            if isinstance(pi_obj, dict):
                client_secret = pi_obj.get("client_secret")
            if not client_secret:
                conf = latest_invoice.get("confirmation_secret")
                if isinstance(conf, dict):
                    client_secret = conf.get("client_secret")
        if not client_secret:
            raise RuntimeError("Stripe did not return a payment client_secret for this subscription.")

        return {
            "status": "ready",
            "client_secret": client_secret,
            "mode": "subscription",
            "amount": total_amount,
            "currency": currency,
            "plan_name": plan_name,
            "message": "Subscription payment intent ready.",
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
            return_url=f"{settings.frontend_url}/billing",
        )
        return {
            "status": "ready",
            "portal_url": session.url,
            "message": "Billing portal session created.",
        }

    def _serialize_payment_method(self, pm: Any) -> dict[str, Any] | None:
        if not pm or not isinstance(pm, dict):
            return None
        pm_type = str(pm.get("type") or "card").lower()
        card = pm.get("card") if isinstance(pm.get("card"), dict) else {}
        wallet_obj = card.get("wallet") if isinstance(card.get("wallet"), dict) else {}
        billing = pm.get("billing_details") if isinstance(pm.get("billing_details"), dict) else {}
        wallet_type = wallet_obj.get("type") if wallet_obj else None
        brand = str(card.get("brand") or pm_type)
        holder_name = billing.get("name")
        email = billing.get("email")
        if pm_type == "link" and isinstance(pm.get("link"), dict):
            email = email or pm["link"].get("email")
        if pm_type == "paypal" and isinstance(pm.get("paypal"), dict):
            email = email or pm["paypal"].get("payer_email")
        return {
            "id": str(pm.get("id") or ""),
            "type": pm_type,
            "brand": brand,
            "last4": card.get("last4"),
            "exp_month": card.get("exp_month"),
            "exp_year": card.get("exp_year"),
            "wallet": wallet_type,
            "email": email,
            "holder_name": holder_name,
        }

    def get_billing_management(self, *, user: dict[str, Any]) -> dict[str, Any]:
        """Return live active subscription summary and non-sensitive Stripe PaymentMethod metadata (Project Meret pattern)."""
        plan_id = str(user.get("plan") or "free").lower()
        sub_status = str(user.get("subscription_status") or "inactive").lower()
        fallback_prices = {"free": 0, "pro": 1900, "studio": 4900}
        plan_names = {"free": "RoomY Starter", "pro": "RoomY Pro", "studio": "RoomY Studio"}
        sub_summary: dict[str, Any] = {
            "id": user.get("stripe_subscription_id"),
            "plan_id": plan_id,
            "plan_name": plan_names.get(plan_id, plan_id.title()),
            "status": sub_status,
            "cancel_at_period_end": False,
            "current_period_end": user.get("current_period_end"),
            "amount_minor": fallback_prices.get(plan_id, 0),
            "currency": "GBP",
        }
        payment_method: dict[str, Any] | None = None

        if not self.is_configured:
            return {
                "stripe_enabled": False,
                "subscription": sub_summary,
                "payment_method": None,
            }

        customer_id = user.get("stripe_customer_id")
        if not customer_id:
            return {
                "stripe_enabled": True,
                "subscription": sub_summary,
                "payment_method": None,
            }

        import stripe

        stripe.api_key = settings.stripe_secret_key
        sub_id = user.get("stripe_subscription_id")
        if sub_id:
            try:
                sub = stripe.Subscription.retrieve(
                    sub_id,
                    expand=["default_payment_method", "items.data.price.product"],
                )
                norm_status = self._normalize_status(sub.get("status"))
                # Only treat active / trialing / past_due subscriptions as an active paid plan.
                # Unpaid/incomplete/cancelled subscriptions must keep showing Starter (£0.00).
                if norm_status in ("active", "trialing", "past_due"):
                    sub_summary["id"] = str(sub.get("id") or sub_id)
                    sub_summary["status"] = norm_status
                    sub_summary["cancel_at_period_end"] = bool(sub.get("cancel_at_period_end"))
                    sub_summary["current_period_end"] = _ts_to_iso(sub.get("current_period_end"))
                    items = ((sub.get("items") or {}).get("data")) or []
                    if items:
                        price = items[0].get("price") or {}
                        sub_summary["amount_minor"] = int(price.get("unit_amount") or 0)
                        sub_summary["currency"] = str(price.get("currency") or "gbp").upper()
                        detected = _plan_key_from_price_obj(price)
                        if detected in ("pro", "studio"):
                            sub_summary["plan_id"] = detected
                        prod = price.get("product")
                        if isinstance(prod, dict) and prod.get("name"):
                            sub_summary["plan_name"] = str(prod["name"])
                    if isinstance(sub.get("default_payment_method"), dict):
                        payment_method = self._serialize_payment_method(sub.get("default_payment_method"))
                else:
                    sub_summary["id"] = None
                    sub_summary["plan_id"] = "free"
                    sub_summary["plan_name"] = "RoomY Starter"
                    sub_summary["status"] = "inactive"
                    sub_summary["amount_minor"] = 0
                    sub_summary["current_period_end"] = None
            except Exception:
                pass

        if payment_method is None:
            try:
                cust = stripe.Customer.retrieve(
                    customer_id,
                    expand=["invoice_settings.default_payment_method"],
                )
                inv_settings = cust.get("invoice_settings") if isinstance(cust, dict) else {}
                if isinstance(inv_settings, dict) and isinstance(inv_settings.get("default_payment_method"), dict):
                    payment_method = self._serialize_payment_method(inv_settings.get("default_payment_method"))
            except Exception:
                pass

        if payment_method is None:
            try:
                pms = stripe.PaymentMethod.list(customer=customer_id, limit=1)
                data = pms.get("data") or []
                if data:
                    payment_method = self._serialize_payment_method(data[0])
            except Exception:
                pass

        return {
            "stripe_enabled": True,
            "subscription": sub_summary,
            "payment_method": payment_method,
        }

    def cancel_subscription(self, *, user: dict[str, Any]) -> dict[str, Any]:
        if not self.is_configured:
            raise RuntimeError("Stripe billing is not configured.")
        sub_id = user.get("stripe_subscription_id")
        if not sub_id:
            raise ValueError("No active Stripe subscription found for this account.")
        import stripe

        stripe.api_key = settings.stripe_secret_key
        sub = stripe.Subscription.modify(sub_id, cancel_at_period_end=True)
        return {
            "subscription_id": str(sub["id"]),
            "status": self._normalize_status(sub.get("status")),
            "cancel_at_period_end": bool(sub.get("cancel_at_period_end")),
            "current_period_end": _ts_to_iso(sub.get("current_period_end")),
        }

    def resume_subscription(self, *, user: dict[str, Any]) -> dict[str, Any]:
        if not self.is_configured:
            raise RuntimeError("Stripe billing is not configured.")
        sub_id = user.get("stripe_subscription_id")
        if not sub_id:
            raise ValueError("No active Stripe subscription found for this account.")
        import stripe

        stripe.api_key = settings.stripe_secret_key
        sub = stripe.Subscription.modify(sub_id, cancel_at_period_end=False)
        return {
            "subscription_id": str(sub["id"]),
            "status": self._normalize_status(sub.get("status")),
            "cancel_at_period_end": bool(sub.get("cancel_at_period_end")),
            "current_period_end": _ts_to_iso(sub.get("current_period_end")),
        }

    def create_payment_method_setup_session(
        self,
        *,
        user: dict[str, Any],
        success_url: str | None = None,
        cancel_url: str | None = None,
    ) -> dict[str, Any]:
        if not self.is_configured:
            return {
                "status": "not_configured",
                "checkout_url": None,
                "session_id": None,
                "message": "Stripe billing is not configured yet.",
            }
        import stripe

        stripe.api_key = settings.stripe_secret_key
        customer_id = self._ensure_customer(stripe, user)
        resolved_success = success_url or f"{settings.frontend_url}/billing/manage?billing=card_updated"
        resolved_cancel = cancel_url or f"{settings.frontend_url}/billing/manage?billing=cancelled"
        session = stripe.checkout.Session.create(
            mode="setup",
            customer=customer_id,
            success_url=resolved_success,
            cancel_url=resolved_cancel,
            currency="gbp",
            managed_payments={"enabled": False},
        )
        return {
            "status": "ready",
            "checkout_url": session.url,
            "session_id": session.id,
            "message": "Payment method setup session created.",
        }

    def _find_user_id(
        self,
        *,
        conn: Any,
        metadata_user_id: str | None,
        customer_id: str | None,
        subscription_id: str | None,
    ) -> str | None:
        if metadata_user_id:
            row = conn.execute("SELECT id FROM users WHERE id = ?", (metadata_user_id,)).fetchone()
            if row:
                return str(row["id"])
        if subscription_id:
            row = conn.execute(
                "SELECT id FROM users WHERE stripe_subscription_id = ?", (subscription_id,)
            ).fetchone()
            if row:
                return str(row["id"])
        if customer_id:
            row = conn.execute(
                "SELECT id FROM users WHERE stripe_customer_id = ?", (customer_id,)
            ).fetchone()
            if row:
                return str(row["id"])
        return None

    def _apply_subscription_state(
        self,
        *,
        conn: Any,
        stripe_mod: Any,
        subscription_id: str,
        fallback_user_id: str | None = None,
        fallback_plan: str | None = None,
        reset_usage: bool = False,
    ) -> bool:
        """Retrieve the canonical subscription object fresh from Stripe so stale webhooks never overwrite state."""
        sub = stripe_mod.Subscription.retrieve(subscription_id)
        customer_id = str(sub.get("customer") or "") or None
        meta = sub.get("metadata") or {}
        norm_status = self._normalize_status(sub.get("status"))
        period_end_iso = _ts_to_iso(sub.get("current_period_end"))

        plan = meta.get("plan") or fallback_plan or "free"
        items_data = ((sub.get("items") or {}).get("data")) or []
        if items_data:
            first_item = items_data[0]
            price_obj = first_item.get("price") or {}
            detected = _plan_key_from_price_obj(price_obj)
            if detected in ("pro", "studio"):
                plan = detected
        if norm_status in ("cancelled", "inactive"):
            plan = "free"

        user_id = self._find_user_id(
            conn=conn,
            metadata_user_id=meta.get("user_id") or fallback_user_id,
            customer_id=customer_id,
            subscription_id=subscription_id,
        )
        if not user_id:
            return False

        now = utc_now_iso()
        if reset_usage:
            conn.execute(
                """
                UPDATE users
                SET plan = ?, subscription_status = ?, stripe_customer_id = COALESCE(?, stripe_customer_id),
                    stripe_subscription_id = ?, current_period_end = ?,
                    ai_credits_used = 0, uploads_used = 0, updated_at = ?
                WHERE id = ?
                """,
                (plan, norm_status, customer_id, subscription_id, period_end_iso, now, user_id),
            )
        else:
            conn.execute(
                """
                UPDATE users
                SET plan = ?, subscription_status = ?, stripe_customer_id = COALESCE(?, stripe_customer_id),
                    stripe_subscription_id = ?, current_period_end = ?, updated_at = ?
                WHERE id = ?
                """,
                (plan, norm_status, customer_id, subscription_id, period_end_iso, now, user_id),
            )

        _sync_subscription_to_supabase(
            user_id=user_id,
            plan=plan,
            status=norm_status,
            stripe_customer_id=customer_id,
            stripe_subscription_id=subscription_id,
            current_period_end=period_end_iso,
        )
        return True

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
        event_id = str(event["id"])
        event_type = str(event["type"])
        data_obj = (event.get("data") or {}).get("object") or {}

        with get_connection() as conn:
            # Idempotency: ignore duplicate deliveries cleanly
            seen = conn.execute(
                "SELECT event_id FROM stripe_events WHERE event_id = ?", (event_id,)
            ).fetchone()
            if seen:
                return {
                    "received": True,
                    "status": "ignored",
                    "message": f"Duplicate Stripe event ignored: {event_id}",
                }

            processed = False
            if event_type == "checkout.session.completed":
                mode = data_obj.get("mode")
                meta = data_obj.get("metadata") or {}
                user_id_hint = meta.get("user_id") or data_obj.get("client_reference_id")
                customer_id = str(data_obj.get("customer") or "") or None

                if mode == "subscription" and data_obj.get("subscription"):
                    processed = self._apply_subscription_state(
                        conn=conn,
                        stripe_mod=stripe,
                        subscription_id=str(data_obj["subscription"]),
                        fallback_user_id=user_id_hint,
                        fallback_plan=meta.get("plan"),
                        reset_usage=True,
                    )
                elif mode == "payment" and meta.get("plan") == "topup":
                    user_id = self._find_user_id(
                        conn=conn,
                        metadata_user_id=user_id_hint,
                        customer_id=customer_id,
                        subscription_id=None,
                    )
                    if user_id:
                        try:
                            credits_to_add = max(1, int(meta.get("credits") or TOPUP_CREDITS_AMOUNT))
                        except (TypeError, ValueError):
                            credits_to_add = TOPUP_CREDITS_AMOUNT
                        conn.execute(
                            """
                            UPDATE users
                            SET bonus_ai_credits = bonus_ai_credits + ?,
                                stripe_customer_id = COALESCE(?, stripe_customer_id),
                                updated_at = ?
                            WHERE id = ?
                            """,
                            (credits_to_add, customer_id, utc_now_iso(), user_id),
                        )
                        processed = True

            elif event_type in (
                "customer.subscription.created",
                "customer.subscription.updated",
                "customer.subscription.deleted",
            ):
                sub_id = data_obj.get("id")
                if sub_id:
                    processed = self._apply_subscription_state(
                        conn=conn,
                        stripe_mod=stripe,
                        subscription_id=str(sub_id),
                    )

            elif event_type == "invoice.paid":
                sub_id = data_obj.get("subscription")
                if sub_id:
                    # Reset monthly usage allowances on renewal payment
                    processed = self._apply_subscription_state(
                        conn=conn,
                        stripe_mod=stripe,
                        subscription_id=str(sub_id),
                        reset_usage=True,
                    )

            elif event_type == "invoice.payment_failed":
                sub_id = data_obj.get("subscription")
                if sub_id:
                    processed = self._apply_subscription_state(
                        conn=conn,
                        stripe_mod=stripe,
                        subscription_id=str(sub_id),
                    )

            conn.execute(
                "INSERT INTO stripe_events (event_id, event_type, processed_at) VALUES (?, ?, ?)",
                (event_id, event_type, utc_now_iso()),
            )
            conn.commit()

        return {
            "received": True,
            "status": "processed" if processed else "ignored",
            "message": f"Handled Stripe event: {event_type}",
        }


stripe_service = StripeService()
