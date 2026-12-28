import { api } from "./api";

/**
 * Stripe client helpers (deferred for later activation).
 * Calls the backend /api/billing endpoints, which gracefully return `not_configured`
 * until STRIPE_ENABLED=true and keys are added to backend/.env.
 */
export async function startCheckout(plan: "pro" | "studio" | "topup"): Promise<{
  redirected: boolean;
  message: string;
}> {
  const res = await api.createCheckoutSession(plan);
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
