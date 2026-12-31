"use client";

import React, { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { loadStripe, type StripeElementsOptions } from "@stripe/stripe-js";
import {
  Elements,
  ExpressCheckoutElement,
  PaymentElement,
  useElements,
  useStripe,
} from "@stripe/react-stripe-js";
import { Check, CreditCard, Info, Lock, X } from "lucide-react";
import { useAuth } from "@/components/layout/AuthProvider";
import { api } from "@/lib/api";

type CheckoutPlan = "pro" | "studio" | "team" | "team_plus" | "topup";

const PLAN_COPY: Record<
  CheckoutPlan,
  {
    name: string;
    price: string;
    cadence: string;
    typeLabel: string;
    description: string;
    quota: string;
    features: string[];
  }
> = {
  pro: {
    name: "RoomY Pro",
    price: "£19",
    cadence: "Monthly",
    typeLabel: "Subscription",
    description: "15 AI 3D credits · 10 direct .glb uploads per month",
    quota: "15 AI credits / mo",
    features: [
      "URL-to-furniture & floorplan pipelines",
      "Exact Fit dimension locks",
      "Switch or cancel anytime",
    ],
  },
  studio: {
    name: "RoomY Studio",
    price: "£49",
    cadence: "Monthly",
    typeLabel: "Subscription",
    description: "50 AI 3D credits · 50 direct .glb uploads per month",
    quota: "50 AI credits / mo",
    features: [
      "Walkthrough video-to-3D",
      "Priority conversion queue",
      "Switch or cancel anytime",
    ],
  },
  team: {
    name: "RoomY Team Studio",
    price: "£49/seat",
    cadence: "Monthly",
    typeLabel: "Team Subscription",
    description: "Core collaborative workspace with shared projects & team billing",
    quota: "50 AI credits / seat / mo",
    features: [
      "Shared team workspace & projects",
      "Basic team roles (Owner / Member)",
      "Standard read-only share links",
    ],
  },
  team_plus: {
    name: "RoomY Team Plus",
    price: "£54/seat + £200/mo",
    cadence: "Monthly",
    typeLabel: "Team Plus Subscription",
    description: "Full libraries, roles, BYOK AI keys (Claude/OpenAI/Gemini) & +100 pooled AI credits",
    quota: "50/seat + 100 pooled / mo",
    features: [
      "Bring your own AI API keys (Claude, OpenAI, Gemini)",
      "Shared team asset & material library",
      "Granular role permissions & templates",
    ],
  },
  topup: {
    name: "RoomY Top-up Pack",
    price: "£10",
    cadence: "One-time",
    typeLabel: "Credit Pack",
    description: "+10 non-expiring bonus AI 3D credits",
    quota: "+10 bonus credits",
    features: [
      "Never expires across billing cycles",
      "Applies after monthly quota",
    ],
  },
};

const PUBLISHABLE_KEY = process.env.NEXT_PUBLIC_STRIPE_PUBLISHABLE_KEY || "";

function CheckoutForm({
  plan,
  amountLabel,
}: {
  plan: CheckoutPlan;
  amountLabel: string;
}) {
  const stripe = useStripe();
  const elements = useElements();
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const returnUrl =
    typeof window !== "undefined"
      ? `${window.location.origin}/billing?checkout=success&item=${plan}`
      : "/billing?checkout=success";

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!stripe || !elements) return;
    setError(null);
    setSubmitting(true);
    const { error: confirmError } = await stripe.confirmPayment({
      elements,
      confirmParams: { return_url: returnUrl },
    });
    if (confirmError) {
      setError(confirmError.message || "Payment failed. Please check your details and try again.");
      setSubmitting(false);
    }
  };

  const handleExpressConfirm = async () => {
    if (!stripe || !elements) return;
    setError(null);
    setSubmitting(true);
    const { error: confirmError } = await stripe.confirmPayment({
      elements,
      confirmParams: { return_url: returnUrl },
    });
    if (confirmError) {
      setError(confirmError.message || "Express payment could not be completed.");
      setSubmitting(false);
    }
  };

  return (
    <form onSubmit={handleSubmit} className="space-y-4">
      {/* Express wallets (single element required by Stripe; renders Link above G Pay / Apple Pay) */}
      <ExpressCheckoutElement
        onConfirm={handleExpressConfirm}
        options={{
          buttonHeight: 44,
          buttonType: { applePay: "subscribe", googlePay: "pay" },
          layout: {
            maxColumns: 1,
            maxRows: 3,
          },
          paymentMethods: {
            applePay: "auto",
            googlePay: "auto",
            link: "auto",
          },
        }}
      />

      {/* All remaining payment methods in clean collapsed accordions */}
      <div className="rounded-xl border border-white/[0.06] bg-[#171717] p-3">
        <PaymentElement
          options={{
            layout: {
              type: "accordion",
              defaultCollapsed: true,
              radios: "never",
              spacedAccordionItems: true,
            },
            wallets: {
              applePay: "never",
              googlePay: "never",
            },
          }}
        />
      </div>

      {error && (
        <div className="flex items-start gap-2 rounded-xl border border-red-400/35 bg-red-500/10 p-3 text-xs text-red-200">
          <Info className="mt-0.5 h-3.5 w-3.5 shrink-0" />
          <span>{error}</span>
        </div>
      )}

      <button
        type="submit"
        disabled={!stripe || !elements || submitting}
        className="flex h-11 w-full items-center justify-center gap-2 rounded-xl bg-[#7ee85a] text-sm font-semibold text-[#050505] transition hover:bg-[#94f073] disabled:opacity-50"
      >
        <Lock className="h-3.5 w-3.5" />
        {submitting ? "Processing..." : `Pay ${amountLabel}`}
      </button>
    </form>
  );
}

export default function CustomCheckoutPage() {
  const { user, loading } = useAuth();
  const [plan, setPlan] = useState<CheckoutPlan>("pro");
  const [seats, setSeats] = useState<number>(3);
  const [credits, setCredits] = useState<number>(10);
  const [cycle, setCycle] = useState<"monthly" | "annual">("monthly");
  const [tab, setTab] = useState<"payment" | "details">("payment");
  const [clientSecret, setClientSecret] = useState<string | null>(null);
  const [serverError, setServerError] = useState<string | null>(null);
  const [fetching, setFetching] = useState(true);
  const [liveAmount, setLiveAmount] = useState<string | null>(null);
  const [liveName, setLiveName] = useState<string | null>(null);

  const stripePromise = useMemo(
    () => (PUBLISHABLE_KEY ? loadStripe(PUBLISHABLE_KEY) : null),
    []
  );

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const p = params.get("plan");
    if (p === "pro" || p === "studio" || p === "team" || p === "team_plus" || p === "topup") {
      setPlan(p);
    }
    const s = Number(params.get("seats") || "0");
    if (s >= 2 && s <= 100) setSeats(s);
    const cr = Number(params.get("credits") || "0");
    if (cr >= 1 && cr <= 1000) setCredits(Math.round(cr));
    const c = params.get("cycle");
    if (c === "annual" || c === "monthly") setCycle(c);
  }, []);

  useEffect(() => {
    if (!user) return;
    if (!PUBLISHABLE_KEY) {
      setFetching(false);
      setServerError(
        "Missing NEXT_PUBLIC_STRIPE_PUBLISHABLE_KEY (pk_test_...) in Vercel environment variables."
      );
      return;
    }

    let cancelled = false;
    setFetching(true);
    setServerError(null);
    const intentQty =
      plan === "team" || plan === "team_plus" ? seats : plan === "topup" ? credits : 1;
    api
      .createElementsIntent(plan, intentQty, cycle)
      .then((res) => {
        if (cancelled) return;
        if (res.status === "ready" && res.client_secret) {
          setClientSecret(res.client_secret);
          if (res.amount !== null && res.amount !== undefined) {
            const major = res.amount / 100;
            setLiveAmount(
            `£${major.toLocaleString("en-GB", {
              minimumFractionDigits: Number.isInteger(major) ? 0 : 2,
              maximumFractionDigits: 2,
            })}`
          );
          }
          if (res.plan_name) setLiveName(res.plan_name);
        } else {
          setServerError(res.message || "Could not initialize checkout.");
        }
      })
      .catch((err) => {
        if (cancelled) return;
        setServerError(err instanceof Error ? err.message : "Could not initialize checkout.");
      })
      .finally(() => {
        if (!cancelled) setFetching(false);
      });

    return () => {
      cancelled = true;
    };
  }, [user, plan, seats, credits, cycle]);

  const copy = PLAN_COPY[plan];
  const displayAmount = liveAmount || (plan === "topup" ? `£${credits}` : copy.price);
  const displayName = liveName || (plan === "topup" ? `RoomY AI Credits (${credits})` : copy.name);
  const todayStr = new Date().toLocaleDateString("en-GB", {
    day: "numeric",
    month: "short",
    year: "numeric",
  });

  const elementsOptions: StripeElementsOptions | undefined = clientSecret
    ? {
        clientSecret,
        appearance: {
          theme: "night",
          variables: {
            colorPrimary: "#7ee85a",
            colorBackground: "#171717",
            colorText: "#f5f5f5",
            colorTextSecondary: "#8e8e93",
            colorDanger: "#ef4444",
            fontFamily: "Inter, system-ui, sans-serif",
            spacingUnit: "4px",
            borderRadius: "10px",
          },
          rules: {
            ".Input": {
              backgroundColor: "#111111",
              border: "1px solid rgba(255,255,255,0.1)",
              boxShadow: "none",
            },
            ".Input:focus": {
              border: "1px solid #7ee85a",
              boxShadow: "none",
            },
            ".AccordionItem": {
              backgroundColor: "#131313",
              border: "1px solid rgba(255,255,255,0.08)",
              boxShadow: "none",
            },
            ".AccordionItem--selected": {
              backgroundColor: "#1a1a1a",
              border: "1px solid rgba(126,232,90,0.45)",
            },
          },
        },
      }
    : undefined;

  if (!loading && !user) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-[#181818] px-4 text-white">
        <div className="w-full max-w-sm rounded-2xl border border-white/10 bg-[#111111] p-6 text-center">
          <p className="text-sm font-bold tracking-[0.2em]">ROOMY STUDIO</p>
          <h1 className="mt-4 text-lg font-semibold">Sign in to continue</h1>
          <Link
            href={`/auth/login?next=/billing/checkout?plan=${plan}`}
            className="mt-5 inline-flex h-10 w-full items-center justify-center rounded-xl bg-[#7ee85a] text-sm font-semibold text-[#050505]"
          >
            Log in
          </Link>
        </div>
      </div>
    );
  }

  return (
    <div className="flex min-h-screen items-center justify-center bg-[#1e1e1e] p-4 text-white">
      <div className="w-full max-w-[460px] rounded-2xl border border-white/[0.08] bg-[#111111] p-6 shadow-2xl">
        {/* Header Row */}
        <div className="flex items-center justify-between">
          <h1 className="text-base font-semibold tracking-tight text-white">Checkout Details</h1>
          <Link
            href="/billing"
            aria-label="Close checkout"
            className="flex h-8 w-8 items-center justify-center rounded-lg text-white/55 transition hover:bg-white/10 hover:text-white"
          >
            <X className="h-4 w-4" />
          </Link>
        </div>

        {/* Account Row */}
        <div className="mt-5 flex items-center justify-between gap-3 border-b border-white/[0.08] pb-5">
          <div className="flex min-w-0 items-center gap-3">
            <div className="flex h-9 w-12 shrink-0 items-center justify-center rounded-lg border border-white/10 bg-[#1c1c1e] text-white/70">
              <CreditCard className="h-4 w-4" />
            </div>
            <div className="min-w-0">
              <p className="text-[11px] text-white/45">Account</p>
              <p className="truncate text-sm font-medium text-white">
                {user?.full_name || user?.email || "RoomY Member"}
              </p>
            </div>
          </div>
          <span className="shrink-0 text-xs text-white/45">{todayStr}</span>
        </div>

        {/* Amount Hero Row */}
        <div className="mt-5 flex items-center justify-between gap-3">
          <div>
            <p className="text-3xl font-bold text-white">{displayAmount}</p>
            <p className="mt-0.5 text-xs text-white/50">
              {displayName} · {copy.cadence}
            </p>
            <p className="mt-0.5 text-[10px] text-white/40">
              Includes VAT
            </p>
          </div>
          <span className="inline-flex items-center gap-1.5 rounded-full bg-[#1a2e14] px-3 py-1 text-[11px] font-medium text-[#7ee85a]">
            <Check className="h-3 w-3" />
            Sandbox
          </span>
        </div>

        {/* Segmented Pill Tabs */}
        <div className="mt-5 grid grid-cols-2 rounded-xl bg-[#191919] p-1">
          <button
            type="button"
            onClick={() => setTab("payment")}
            className={`h-8 rounded-lg text-xs font-medium transition ${
              tab === "payment" ? "bg-[#2a2a2c] text-white shadow-sm" : "text-white/50 hover:text-white/80"
            }`}
          >
            Payment Information
          </button>
          <button
            type="button"
            onClick={() => {
              if (document.activeElement instanceof HTMLElement) {
                document.activeElement.blur();
              }
              setTab("details");
            }}
            className={`h-8 rounded-lg text-xs font-medium transition ${
              tab === "details" ? "bg-[#2a2a2c] text-white shadow-sm" : "text-white/50 hover:text-white/80"
            }`}
          >
            Plan Details
          </button>
        </div>

        {/* Active Tab Body — unmount Stripe Elements on Plan Details so Google Pay iframe never leaves a ghost artifact */}
        <div className="mt-4">
          {tab === "payment" ? (
            <div>
              {fetching ? (
                <div className="flex h-40 flex-col items-center justify-center gap-3 rounded-xl border border-white/[0.06] bg-[#171717] text-xs text-white/50">
                  <div className="h-5 w-5 animate-spin rounded-full border-2 border-white/20 border-t-[#7ee85a]" />
                  <span>Loading payment methods...</span>
                </div>
              ) : serverError ? (
                <div className="flex items-start gap-2 rounded-xl border border-amber-400/35 bg-amber-500/10 p-3.5 text-xs text-amber-200">
                  <Info className="mt-0.5 h-4 w-4 shrink-0" />
                  <span>{serverError}</span>
                </div>
              ) : stripePromise && elementsOptions ? (
                <Elements stripe={stripePromise} options={elementsOptions}>
                  <CheckoutForm plan={plan} amountLabel={displayAmount} />
                </Elements>
              ) : null}
            </div>
          ) : (
            <div className="space-y-4 rounded-xl border border-white/[0.06] bg-[#171717] p-4 text-sm">
              <div>
                <p className="text-[11px] text-white/45">Description</p>
                <p className="mt-0.5 font-medium text-white">{copy.description}</p>
              </div>
              <div>
                <p className="text-[11px] text-white/45">Type</p>
                <p className="mt-0.5 font-medium text-white">{copy.typeLabel}</p>
              </div>
              <div>
                <p className="text-[11px] text-white/45">Allowance</p>
                <p className="mt-0.5 font-medium text-white">{copy.quota}</p>
              </div>
              <div className="border-t border-white/[0.06] pt-3">
                <p className="text-[11px] text-white/45">Included</p>
                <ul className="mt-2 space-y-1.5 text-xs text-white/75">
                  {copy.features.map((f) => (
                    <li key={f} className="flex items-center gap-2">
                      <Check className="h-3 w-3 shrink-0 text-[#7ee85a]" />
                      <span>{f}</span>
                    </li>
                  ))}
                </ul>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
