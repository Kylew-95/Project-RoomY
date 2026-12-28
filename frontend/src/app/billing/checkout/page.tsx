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
import { ArrowLeft, Check, CreditCard, Info, Lock, ShieldCheck, Sparkles, Wifi } from "lucide-react";
import { useAuth } from "@/components/layout/AuthProvider";
import { api } from "@/lib/api";

type CheckoutPlan = "pro" | "studio" | "topup";

const PLAN_ITEMS: Record<
  CheckoutPlan,
  {
    name: string;
    price: string;
    cadence: string;
    subtitle: string;
    lineItems: { title: string; detail: string; qty: string; price: string }[];
  }
> = {
  pro: {
    name: "RoomY Pro",
    price: "£19",
    cadence: "/mo",
    subtitle: "Full renovation toolkit & vision pipelines",
    lineItems: [
      {
        title: "RoomY Pro Plan",
        detail: "15 AI 3D credits · 10 direct .glb uploads / mo",
        qty: "x1",
        price: "£19.00",
      },
      {
        title: "Studio Features",
        detail: "URL-to-furniture, floorplan & Exact Fit locks",
        qty: "Incl.",
        price: "£0.00",
      },
    ],
  },
  studio: {
    name: "RoomY Studio",
    price: "£49",
    cadence: "/mo",
    subtitle: "For designers managing multiple rooms",
    lineItems: [
      {
        title: "RoomY Studio Plan",
        detail: "50 AI 3D credits · 50 direct .glb uploads / mo",
        qty: "x1",
        price: "£49.00",
      },
      {
        title: "Priority Pipelines",
        detail: "Walkthrough video-to-3D & priority queues",
        qty: "Incl.",
        price: "£0.00",
      },
    ],
  },
  topup: {
    name: "RoomY Top-up Pack",
    price: "£10",
    cadence: "one-time",
    subtitle: "Non-expiring bonus AI 3D credits",
    lineItems: [
      {
        title: "Bonus AI 3D Credits",
        detail: "Never expires · stacks after monthly quota",
        qty: "x10",
        price: "£10.00",
      },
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
    <form onSubmit={handleSubmit} className="space-y-5">
      <ExpressCheckoutElement
        onConfirm={handleExpressConfirm}
        options={{
          buttonHeight: 44,
          buttonType: { applePay: "subscribe", googlePay: "pay" },
          paymentMethods: {
            applePay: "auto",
            googlePay: "auto",
            link: "auto",
          },
        }}
      />

      <div className="flex items-center gap-3">
        <span className="h-px flex-1 bg-white/10" />
        <span className="text-[10px] font-medium uppercase tracking-[0.2em] text-white/35">
          or card details
        </span>
        <span className="h-px flex-1 bg-white/10" />
      </div>

      <PaymentElement
        options={{
          layout: {
            type: "tabs",
            defaultCollapsed: false,
          },
        }}
      />

      {error && (
        <div className="flex items-start gap-2 rounded-xl border border-red-400/40 bg-red-500/10 p-3 text-xs text-red-200">
          <Info className="mt-0.5 h-4 w-4 shrink-0" />
          <span>{error}</span>
        </div>
      )}

      <button
        type="submit"
        disabled={!stripe || !elements || submitting}
        className="flex h-12 w-full items-center justify-center gap-2 rounded-xl bg-[#7ee85a] text-sm font-semibold text-[#000001] shadow-[0_8px_28px_rgba(126,232,90,0.28)] transition hover:bg-[#94f073] disabled:opacity-50"
      >
        <Lock className="h-4 w-4" />
        {submitting
          ? "Processing..."
          : `Pay ${amountLabel}${cadenceLabel === "one-time" ? "" : ` ${cadenceLabel}`}`}
      </button>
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
        "Sandbox preview: add NEXT_PUBLIC_STRIPE_PUBLISHABLE_KEY (pk_test_...) when you're ready to activate live card inputs."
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
            setLiveAmount(`£${major.toFixed(2)}`);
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

  const copy = PLAN_ITEMS[plan];
  const displayAmount = liveAmount || `${copy.price}.00`;
  const displayName = liveName || copy.name;
  const holderName = (user?.full_name || user?.email || "ROOMY MEMBER").toUpperCase();

  const elementsOptions: StripeElementsOptions | undefined = clientSecret
    ? {
        clientSecret,
        appearance: {
          theme: "night",
          variables: {
            colorPrimary: "#7ee85a",
            colorBackground: "#0d0d0d",
            colorText: "#ffffff",
            colorTextSecondary: "#a1a1aa",
            colorDanger: "#ef4444",
            fontFamily: "Inter, system-ui, sans-serif",
            spacingUnit: "4px",
            borderRadius: "10px",
          },
          rules: {
            ".Input": {
              backgroundColor: "#121212",
              border: "1px solid rgba(255,255,255,0.12)",
              boxShadow: "none",
            },
            ".Input:focus": {
              border: "1px solid #7ee85a",
              boxShadow: "0 0 0 1px rgba(126,232,90,0.35)",
            },
            ".Tab": {
              backgroundColor: "#111111",
              border: "1px solid rgba(255,255,255,0.1)",
            },
            ".Tab--selected": {
              backgroundColor: "#141d11",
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
    <div className="flex min-h-screen items-center justify-center bg-gradient-to-br from-[#0b1409] via-[#060606] to-[#0a0c0e] p-4 text-white sm:p-8">
      {/* Main Floating Split-Screen Card Shell */}
      <div className="grid w-full max-w-5xl overflow-hidden rounded-[28px] border border-white/10 bg-[#0d0d0d] shadow-[0_30px_100px_rgba(0,0,0,0.75)] lg:grid-cols-12">
        {/* LEFT PANEL: Clean Centered Billing Details Form */}
        <section className="flex flex-col justify-between p-6 sm:p-10 lg:col-span-5">
          <div>
            <Link
              href="/billing"
              className="inline-flex h-9 w-9 items-center justify-center rounded-xl border border-white/10 bg-white/5 text-white/75 transition hover:border-[#7ee85a]/50 hover:text-white"
              aria-label="Back to Billing"
            >
              <ArrowLeft className="h-4 w-4" />
            </Link>

            <div className="mt-6 flex flex-col items-center text-center">
              <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-[#7ee85a] text-lg font-black tracking-tight text-[#050505] shadow-[0_8px_24px_rgba(126,232,90,0.35)]">
                R
              </div>
              <h1 className="mt-4 text-xl font-bold tracking-tight text-white">
                Enter Billing Details
              </h1>
              <p className="mt-1 text-xs text-white/50">
                Save details to renew automatically · Sandbox mode
              </p>
            </div>

            <div className="mt-7">
              {fetching ? (
                <div className="flex h-48 flex-col items-center justify-center gap-3 text-xs text-white/50">
                  <div className="h-6 w-6 animate-spin rounded-full border-2 border-white/20 border-t-[#7ee85a]" />
                  <span>Preparing secure payment...</span>
                </div>
              ) : serverError ? (
                <div className="space-y-4">
                  <div className="flex items-start gap-2.5 rounded-xl border border-[#7ee85a]/30 bg-[#7ee85a]/10 p-3.5 text-xs text-[#d2e6d1]">
                    <Info className="mt-0.5 h-4 w-4 shrink-0 text-[#7ee85a]" />
                    <span>{serverError}</span>
                  </div>
                  <Link
                    href="/billing"
                    className="flex h-11 w-full items-center justify-center rounded-xl bg-[#7ee85a] text-xs font-semibold text-[#000001] transition hover:bg-[#94f073]"
                  >
                    Back to Plans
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
            </div>
          </div>

          {/* Minimal 3-step indicator matching reference */}
          <div className="mt-8 flex items-center justify-center gap-2">
            <span className="h-1 w-8 rounded-full bg-[#7ee85a]" />
            <span className="h-1 w-8 rounded-full bg-[#7ee85a]" />
            <span className="h-1 w-8 rounded-full bg-white/15" />
          </div>
        </section>

        {/* RIGHT PANEL: Floating Bank Card + Overlapping Line-Item Cards */}
        <section className="relative flex flex-col items-center justify-center border-t border-white/10 bg-[#080908] p-6 sm:p-10 lg:col-span-7 lg:border-l lg:border-t-0">
          {/* Subtle decorative circular arc halo behind the card */}
          <div className="pointer-events-none absolute top-14 h-72 w-72 rounded-full border border-[#7ee85a]/25 sm:h-80 sm:w-80" />
          <div className="pointer-events-none absolute top-10 h-64 w-64 rounded-full bg-[#7ee85a]/10 blur-3xl" />

          <div className="relative z-10 w-full max-w-md">
            {/* Floating Gradient Card */}
            <div className="relative mx-auto flex aspect-[1.65/1] w-[90%] flex-col justify-between overflow-hidden rounded-2xl border border-[#7ee85a]/45 bg-gradient-to-br from-[#233f1b] via-[#13220f] to-[#0a1108] p-5 shadow-[0_24px_60px_rgba(0,0,0,0.65)]">
              <div className="pointer-events-none absolute -right-10 -top-10 h-32 w-32 rounded-full bg-[#7ee85a]/25 blur-2xl" />
              <div className="relative flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <Sparkles className="h-4 w-4 text-[#7ee85a]" />
                  <span className="text-xs font-bold tracking-[0.2em] text-white">ROOMY</span>
                </div>
                <span className="text-sm font-bold italic tracking-wide text-white/95">
                  {displayName}
                </span>
              </div>

              <div className="relative flex items-end justify-between">
                <div>
                  <p className="text-[10px] font-medium uppercase tracking-[0.16em] text-white/50">
                    Cardholder
                  </p>
                  <p className="mt-0.5 text-xs font-semibold tracking-[0.12em] text-white">
                    {holderName}
                  </p>
                </div>
                <Wifi className="h-4 w-4 rotate-90 text-white/55" />
              </div>
            </div>

            {/* Stacked Order Line-Item Cards overlapping bottom edge of card */}
            <div className="relative z-20 -mt-5 space-y-2.5">
              {copy.lineItems.map((item) => (
                <div
                  key={item.title}
                  className="flex items-center justify-between gap-3 rounded-xl border border-white/10 bg-[#121312]/95 px-4 py-3.5 shadow-lg backdrop-blur"
                >
                  <div className="flex min-w-0 items-center gap-3">
                    <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-[#7ee85a]/15 text-[#7ee85a]">
                      <Check className="h-4 w-4" />
                    </div>
                    <div className="min-w-0">
                      <p className="truncate text-sm font-semibold text-white">{item.title}</p>
                      <p className="truncate text-[11px] text-white/45">{item.detail}</p>
                    </div>
                  </div>
                  <div className="flex shrink-0 items-center gap-4 text-right">
                    <span className="text-xs font-medium text-white/45">{item.qty}</span>
                    <span className="font-mono text-sm font-semibold text-white">
                      {item.price}
                    </span>
                  </div>
                </div>
              ))}

              {/* Total Amount Highlight Strip */}
              <div className="flex items-center justify-between rounded-xl border border-[#7ee85a]/30 bg-[#10180e] px-4 py-3.5">
                <div className="flex items-center gap-2.5 text-sm font-semibold text-[#7ee85a]">
                  <CreditCard className="h-4 w-4" />
                  <span>Total Amount</span>
                </div>
                <span className="font-mono text-base font-bold text-[#7ee85a]">
                  {displayAmount}
                  <span className="ml-1 text-[11px] font-normal text-white/50">
                    {copy.cadence === "one-time" ? "GBP" : copy.cadence}
                  </span>
                </span>
              </div>
            </div>

            {/* Trust Badge Strip */}
            <div className="mt-5 flex flex-col items-center gap-2 text-center">
              <p className="text-[9px] font-semibold uppercase tracking-[0.2em] text-white/35">
                Guaranteed Safe Checkout
              </p>
              <div className="flex flex-wrap items-center justify-center gap-2">
                {["Apple Pay", "G Pay", "Link", "VISA", "Mastercard", "AMEX"].map((badge) => (
                  <span
                    key={badge}
                    className="rounded-md border border-white/10 bg-white/5 px-2 py-0.5 text-[10px] font-medium text-white/65"
                  >
                    {badge}
                  </span>
                ))}
              </div>
              <span className="inline-flex items-center gap-1 text-[10px] text-white/35">
                <ShieldCheck className="h-3 w-3 text-[#7ee85a]" />
                Powered by Stripe · Test / Sandbox Mode
              </span>
            </div>
          </div>
        </section>
      </div>
    </div>
  );
}
