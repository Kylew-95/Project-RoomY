import { api } from "./api";

/**
 * Stripe client helpers.
 * Calls the backend /api/billing endpoints (returns `not_configured`
 * gracefully when STRIPE_ENABLED=false or keys are missing in backend/.env).
 */
export async function startCheckout(
  plan: "pro" | "studio" | "team" | "team_plus" | "topup",
  quantity = 1,
  cycle: "monthly" | "annual" = "monthly"
): Promise<{
  redirected: boolean;
  message: string;
}> {
  const res = await api.createCheckoutSession(plan, quantity, cycle);
  if (res.status === "ready" && res.checkout_url) {
    window.location.href = res.checkout_url;
    return { redirected: true, message: res.message };
  }
  return { redirected: false, message: res.message };
}

export async function openBillingPortal(): Promise<{
  redirected: boolean;
  message: string;
}> {
  const res = await api.createPortalSession();
  if (res.status === "ready" && res.portal_url) {
    window.location.href = res.portal_url;
    return { redirected: true, message: res.message };
  }
  return { redirected: false, message: res.message };
}
