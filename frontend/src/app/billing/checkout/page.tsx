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
import { ArrowLeft, Check, Info, Lock, ShieldCheck, Sparkles, Wifi } from "lucide-react";
import { ProfileMenu } from "@/components/layout/ProfileMenu";
import { useAuth } from "@/components/layout/AuthProvider";
import { api } from "@/lib/api";

type CheckoutPlan = "pro" | "studio" | "topup";

const PLAN_COPY: Record<
  CheckoutPlan,
  { name: string; price: string; cadence: string; desc: string; features: string[] }
> = {
  pro: {
    name: "RoomY Pro",
    price: "£19",
    cadence: "/ month",
    desc: "Full renovation toolkit & vision pipelines.",
    features: [
      "15 AI 3D credits / month",
      "10 direct .glb uploads / month",
      "URL-to-furniture & Exact Fit locks",
      "Switch or cancel anytime",
    ],
  },
  studio: {
    name: "RoomY Studio",
    price: "£49",
    cadence: "/ month",
    desc: "For designers managing multiple rooms.",
    features: [
      "50 AI 3D credits / month",
      "50 direct .glb uploads / month",
      "Walkthrough video-to-3D & priority queue",
      "Switch or cancel anytime",
    ],
  },
  topup: {
    name: "RoomY Top-up Pack",
    price: "£10",
    cadence: "one-time",
    desc: "Non-expiring bonus AI 3D credits.",
    features: [
      "+10 bonus AI 3D credits",
      "Never expires across billing cycles",
      "Applies after monthly allowance",
    ],
  },
};

const PUBLISHABLE_KEY = process.env.NEXT_PUBLIC_STRIPE_PUBLISHABLE_KEY || "";

function CheckoutForm({
  plan,
  amountLabel,
  cadenceLabel,
}: {
  plan: CheckoutPlan;
  amountLabel: string;
  cadenceLabel: string;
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
    <form onSubmit={handleSubmit} className="space-y-6">
      {/* Express Wallets: Apple Pay, Google Pay, Link */}
      <div className="space-y-2.5">
        <p className="text-[11px] font-medium uppercase tracking-[0.18em] text-white/45">
          Express Checkout
        </p>
        <div className="rounded-xl border border-white/10 bg-[#0b0b0b] p-3">
          <ExpressCheckoutElement
            onConfirm={handleExpressConfirm}
            options={{
              buttonHeight: 46,
              buttonType: { applePay: "subscribe", googlePay: "pay" },
              paymentMethods: {
                applePay: "auto",
                googlePay: "auto",
                link: "auto",
              },
            }}
          />
        </div>
      </div>

      <div className="flex items-center gap-3">
        <span className="h-px flex-1 bg-white/10" />
        <span className="text-[10px] font-medium uppercase tracking-[0.2em] text-white/35">
          or pay with card / wallet
        </span>
        <span className="h-px flex-1 bg-white/10" />
      </div>

      {/* Custom-themed Stripe PaymentElement (Cards, Revolut Pay, Klarna, etc.) */}
      <div className="rounded-xl border border-white/10 bg-[#0b0b0b] p-4">
        <PaymentElement
          options={{
            layout: {
              type: "tabs",
              defaultCollapsed: false,
            },
          }}
        />
      </div>

      {error && (
        <div className="flex items-start gap-2 rounded-xl border border-red-400/40 bg-red-500/10 p-3.5 text-xs text-red-200">
          <Info className="mt-0.5 h-4 w-4 shrink-0" />
          <span>{error}</span>
        </div>
      )}

      <button
        type="submit"
        disabled={!stripe || !elements || submitting}
        className="flex h-12 w-full items-center justify-center gap-2 rounded-xl bg-[#7ee85a] text-sm font-semibold text-[#000001] shadow-[0_0_24px_rgba(126,232,90,0.22)] transition hover:bg-[#94f073] disabled:opacity-50"
      >
        <Lock className="h-4 w-4" />
        {submitting
          ? "Processing securely..."
          : `Pay ${amountLabel} ${cadenceLabel === "one-time" ? "now" : cadenceLabel}`}
      </button>

      <div className="flex flex-wrap items-center justify-center gap-4 text-[11px] text-white/40">
        <span className="inline-flex items-center gap-1.5">
          <ShieldCheck className="h-3.5 w-3.5 text-[#7ee85a]" />
          Secured by Stripe
        </span>
        <span>·</span>
        <span>256-bit TLS encryption</span>
        <span>·</span>
        <span>Instant activation via webhook</span>
      </div>
    </form>
  );
}

export default function CustomCheckoutPage() {
  const { user, loading } = useAuth();
  const [plan, setPlan] = useState<CheckoutPlan>("pro");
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
    if (p === "pro" || p === "studio" || p === "topup") {
      setPlan(p);
    }
  }, []);

  useEffect(() => {
    if (!user) return;
    if (!PUBLISHABLE_KEY) {
      setFetching(false);
      setServerError(
        "Missing NEXT_PUBLIC_STRIPE_PUBLISHABLE_KEY in frontend environment variables. Add your pk_test_... key in Vercel and redeploy."
      );
      return;
    }

    let cancelled = false;
    setFetching(true);
    setServerError(null);
    api
      .createElementsIntent(plan)
      .then((res) => {
        if (cancelled) return;
        if (res.status === "ready" && res.client_secret) {
          setClientSecret(res.client_secret);
          if (res.amount !== null && res.amount !== undefined) {
            const major = res.amount / 100;
            setLiveAmount(`£${Number.isInteger(major) ? major : major.toFixed(2)}`);
          }
          if (res.plan_name) setLiveName(res.plan_name);
        } else {
          setServerError(res.message || "Could not initialize Stripe checkout.");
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
  }, [user, plan]);

  const copy = PLAN_COPY[plan];
  const displayAmount = liveAmount || copy.price;
  const displayName = liveName || copy.name;

  const elementsOptions: StripeElementsOptions | undefined = clientSecret
    ? {
        clientSecret,
        appearance: {
          theme: "night",
          variables: {
            colorPrimary: "#7ee85a",
            colorBackground: "#0b0b0b",
            colorText: "#ffffff",
            colorTextSecondary: "#a1a1aa",
            colorDanger: "#ef4444",
            fontFamily: "Inter, system-ui, sans-serif",
            spacingUnit: "4px",
            borderRadius: "10px",
          },
          rules: {
            ".Input": {
              backgroundColor: "#111111",
              border: "1px solid rgba(255,255,255,0.12)",
              boxShadow: "none",
            },
            ".Input:focus": {
              border: "1px solid #7ee85a",
              boxShadow: "0 0 0 1px rgba(126,232,90,0.35)",
            },
            ".Tab": {
              backgroundColor: "#101010",
              border: "1px solid rgba(255,255,255,0.1)",
            },
            ".Tab--selected": {
              backgroundColor: "#121810",
              border: "1px solid #7ee85a",
              color: "#7ee85a",
            },
          },
        },
      }
    : undefined;

  if (!loading && !user) {
    return (
      <div className="flex min-h-screen flex-col items-center justify-center bg-[#050505] px-4 text-center text-white">
        <p className="text-lg font-bold tracking-[0.2em]">ROOMY</p>
        <h1 className="mt-4 text-xl font-semibold">Sign in to complete checkout</h1>
        <Link
          href={`/auth/login?next=/billing/checkout?plan=${plan}`}
          className="mt-6 inline-flex h-10 items-center rounded-md bg-[#7ee85a] px-5 text-sm font-semibold text-[#000001]"
        >
          Log in
        </Link>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-[#050505] text-white">
      <header className="flex h-16 items-center justify-between border-b border-white/10 bg-[#080808] px-4 sm:px-8">
        <div className="flex items-center gap-4">
          <Link
            href="/billing"
            className="inline-flex items-center gap-2 text-xs font-medium text-white/65 transition hover:text-white"
          >
            <ArrowLeft className="h-4 w-4" />
            Back to Billing
          </Link>
          <span className="hidden h-4 w-px bg-white/15 sm:block" />
          <span className="hidden text-sm font-bold tracking-[0.2em] text-white sm:block">ROOMY</span>
        </div>
        <ProfileMenu />
      </header>

      <main className="mx-auto grid max-w-5xl gap-8 px-4 py-10 sm:px-8 lg:grid-cols-12">
        {/* Left: Luxury RoomY Order Summary & Bank Card Preview */}
        <section className="space-y-5 lg:col-span-5">
          <div>
            <p className="text-[11px] font-medium uppercase tracking-[0.2em] text-[#7ee85a]">
              Secure Checkout
            </p>
            <h1 className="mt-1 text-2xl font-semibold tracking-tight">{displayName}</h1>
            <p className="mt-1 text-xs text-white/55">{copy.desc}</p>
          </div>

          <div className="relative flex aspect-[1.586/1] flex-col justify-between overflow-hidden rounded-2xl border border-[#7ee85a]/40 bg-gradient-to-br from-[#161e13] via-[#0d110c] to-[#050505] p-5 shadow-[0_20px_60px_rgba(126,232,90,0.12)]">
            <div className="pointer-events-none absolute -right-12 -top-12 h-36 w-36 rounded-full bg-[#7ee85a]/15 blur-3xl" />
            <div className="relative flex items-center justify-between">
              <span className="text-sm font-bold tracking-[0.24em] text-white">ROOMY</span>
              <Wifi className="h-4 w-4 rotate-90 text-white/45" />
            </div>
            <div className="relative flex items-center justify-between">
              <div className="h-7 w-9 rounded-md border border-[#d4af37]/45 bg-gradient-to-br from-[#e6cf7e]/75 to-[#9a7b2c]/55" />
              <span className="inline-flex items-center gap-1 rounded-full bg-[#7ee85a]/15 px-2.5 py-0.5 text-[10px] font-semibold uppercase tracking-wider text-[#7ee85a]">
                <Sparkles className="h-3 w-3" />
                {plan === "topup" ? "Top-up" : "Subscription"}
              </span>
            </div>
            <div className="relative flex items-end justify-between">
              <div>
                <p className="text-[10px] uppercase tracking-wider text-white/45">Total due today</p>
                <p className="text-2xl font-bold text-white">
                  {displayAmount}{" "}
                  <span className="text-xs font-normal text-white/55">{copy.cadence}</span>
                </p>
              </div>
              <p className="font-mono text-xs text-white/60">GBP</p>
            </div>
          </div>

          <div className="rounded-2xl border border-white/10 bg-[#0e0e0e] p-5">
            <p className="text-xs font-medium uppercase tracking-wider text-white/45">
              Included with {displayName}
            </p>
            <ul className="mt-3 space-y-2.5 text-xs text-white/80">
              {copy.features.map((f) => (
                <li key={f} className="flex items-start gap-2">
                  <Check className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[#7ee85a]" />
                  <span>{f}</span>
                </li>
              ))}
            </ul>
          </div>
        </section>

        {/* Right: Custom Dark-Theme Stripe Elements */}
        <section className="rounded-2xl border border-white/10 bg-[#0e0e0e] p-5 sm:p-7 lg:col-span-7">
          {fetching ? (
            <div className="flex h-64 flex-col items-center justify-center gap-3 text-sm text-white/50">
              <div className="h-6 w-6 animate-spin rounded-full border-2 border-white/20 border-t-[#7ee85a]" />
              <span>Preparing secure payment screen...</span>
            </div>
          ) : serverError ? (
            <div className="space-y-4">
              <div className="flex items-start gap-2.5 rounded-xl border border-amber-400/40 bg-amber-500/10 p-4 text-sm text-amber-200">
                <Info className="mt-0.5 h-4 w-4 shrink-0" />
                <span>{serverError}</span>
              </div>
              <Link
                href="/billing"
                className="inline-flex h-10 items-center rounded-md border border-white/15 px-4 text-xs font-medium text-white hover:bg-white/10"
              >
                Return to Billing
              </Link>
            </div>
          ) : stripePromise && elementsOptions ? (
            <Elements stripe={stripePromise} options={elementsOptions}>
              <CheckoutForm
                plan={plan}
                amountLabel={displayAmount}
                cadenceLabel={copy.cadence}
              />
            </Elements>
          ) : null}
        </section>
      </main>
    </div>
  );
}
