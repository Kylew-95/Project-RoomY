---
name: roomy-stripe-billing
description: Complete Stripe configuration, live non-secret IDs, lookup_key conventions, custom embedded Elements checkout flow, PayPal PMC settings, and safe price sync workflow for Project RoomY.
---

# RoomY Stripe Billing & Configuration

Use this skill whenever adding, updating, debugging, or auditing Stripe products, prices, checkout flows, webhooks, or billing UI in Project RoomY.

## 1. Environment Variables (Names Only — Never Commit Values)
- **Backend (Railway):** `STRIPE_ENABLED`, `STRIPE_SECRET_KEY`, `STRIPE_WEBHOOK_SECRET`, `FRONTEND_URL`
- **Frontend (Vercel):** `NEXT_PUBLIC_STRIPE_PUBLISHABLE_KEY`, `NEXT_PUBLIC_API_URL`

## 2. Live Stripe Catalog Map (Test Mode — Non-Secret IDs)
| Plan Key | Product | Product ID | Lookup Key | Active Price | Price ID |
| --- | --- | --- | --- | --- | --- |
| `free` | RoomY Starter | `prod_VtFhd9aAODTkpx` | `roomy_starter_monthly` | £0/mo | `price_1UrTCEK7tWqsWLFCpCOp7tHe` |
| `pro` | RoomY Pro | `prod_VtFedM4Kh1HANJ` | `roomy_pro_monthly` | £19/mo | `price_1UrT92K7tWqsWLFCB3silAyF` |
| `studio` | RoomY Studio | `prod_VtFeWqUwjrxDxq` | `roomy_studio_monthly` | £49/mo | `price_1UrT93K7tWqsWLFCgFiJzPGP` |
| `topup` | RoomY Top-up Pack | `prod_VtFeeHmH3HHvdZ` | `roomy_topup_10` | £10 one-time | `price_1UrT94K7tWqsWLFCBWBi5d3J` |
| `team` | RoomY Team | `prod_VtWGNftQVlnCro` | `roomy_team_monthly` | £49/seat/mo | `price_1UrknLK7tWqsWLFCPOJIK8QC` |
| `team` | RoomY Team | `prod_VtWGNftQVlnCro` | `roomy_team_annual` | £468/seat/yr (£39/mo) | `price_1UrlAZK7tWqsWLFCbgU9hBNt` |
| `team_plus` | RoomY Team Plus | `prod_VtWGaYCcCIJvBk` | `roomy_team_plus_monthly` | £54/seat/mo | `price_1UrknLK7tWqsWLFCz4xNqydm` |
| `team_plus` | RoomY Team Plus | `prod_VtWGaYCcCIJvBk` | `roomy_team_plus_annual` | £516/seat/yr (£43/mo) | `price_1UrlAZK7tWqsWLFCR0o5TgUH` |
| `team_plus_fee` | RoomY Team Plus | `prod_VtWGaYCcCIJvBk` | `roomy_team_plus_fee_monthly` | £200/mo flat | `price_1Url8lK7tWqsWLFCq20Ftx4z` |
| `team_plus_fee` | RoomY Team Plus | `prod_VtWGaYCcCIJvBk` | `roomy_team_plus_fee_annual` | £1,920/yr flat (£160/mo) | `price_1UrlAZK7tWqsWLFC7myXmeq1` |

### Payment Method Configuration (PayPal)
- **`pmc_1UrSTWK7tWqsWLFCobxRkrTW`**: Has **PayPal ON** + Klarna ON (other default PMCs have PayPal OFF).
- `PaymentIntent.create` (`topup`): pass `payment_method_configuration="pmc_1UrSTWK7tWqsWLFCobxRkrTW"`.
- `Subscription.create`: pass `payment_settings={"save_default_payment_method": "on_subscription", "payment_method_types": ["card", "link", "paypal"]}`.

## 3. Single Source of Truth (Frontend)
- Define ALL plans, tabs, seat rates, platform fees, labels, and annual math in **`frontend/src/lib/plans.ts`** ONLY.
- Never duplicate `TIERS_BY_TAB` or `PLANS_BY_TAB` inside `/pricing` or `/billing`.
- Always compute displayed totals via `computePlanTotals(plan, cycle, teamSeats)`.
- Annual discount rule: **20% off annual** across Pro (`£15`), Studio (`£39`), Team Studio (`£39/seat`), Team Plus (`£43/seat`), and Team Plus platform fee (`£160/mo`).
- VAT disclosure: `/pricing`, `/billing`, and `/billing/checkout` all clearly state prices exclude VAT where applicable.

## 4. Custom Embedded Checkout Routing
- **Every** plan button (`/pricing`, `/billing`, AND post-login auto-checkout redirect) routes to:
  `/billing/checkout?plan=<id>&seats=<qty>&cycle=<monthly|annual>`
- Never route directly to `checkout.stripe.com`.
- Inside `/billing/checkout`, keep `<Elements>` **mounted** when switching between `Payment Information` and `Plan Details` tabs (toggle with CSS `block` / `hidden`) so Link/wallets never re-fetch.
- Cancelled checkout notices on `/billing` use an auto-dismissing toast (4s timeout + manual close).

## 5. Multi-Line-Item Team Plus Logic (Backend)
- `backend/services/stripe_service.py` resolves active Stripe Prices strictly by **`lookup_key`** (`LOOKUP_KEY_MAP`).
- Whenever `plan == "team_plus"`, BOTH `create_checkout_session` and `create_elements_intent` attach `team_plus_fee` as a second line item with **`quantity: 1`** and add its amount to `total_amount`.
- When reusing incomplete subscriptions in `create_elements_intent`, match `price_id`, `quantity`, AND expected item count (`2` for `team_plus`, `1` otherwise).
- `backend/routers/billing.py` forwards `quantity=payload.quantity` and `cycle=payload.cycle` to `create_elements_intent`.

## 6. Safe Price Update Procedure
1. Deactivate old Stripe price AND clear its lookup key: `stripe.Price.modify(old_id, active=False, lookup_key=None)`.
2. Create the new Stripe price with `lookup_key=<key>` and `transfer_lookup_key=True`.
3. Update `frontend/src/lib/plans.ts` (and fallback copy in `frontend/src/app/billing/checkout/page.tsx`) to match exact amounts.
4. Update this table in `SKILL.md` with the new active price ID.
5. Verify:
   - `Push-Location frontend; npx tsc --noEmit; Pop-Location`
   - `python -m py_compile backend/routers/billing.py backend/services/stripe_service.py`
6. Commit & push, then **hard-refresh (`Ctrl+Shift+R`)** after Vercel deploys so browser tabs don't show stale cached totals.
