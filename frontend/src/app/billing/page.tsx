"use client";

import React, { useState } from "react";
import Link from "next/link";
import { ArrowLeft, Check, CreditCard, Info, ShieldCheck, Sparkles, Wifi } from "lucide-react";
import { ProfileMenu } from "@/components/layout/ProfileMenu";
import { useAuth } from "@/components/layout/AuthProvider";
import { api } from "@/lib/api";
import { openBillingPortal, startCheckout } from "@/lib/stripe";

type WalletCardId = "card" | "apple_pay" | "google_pay" | "link";

const WALLET_CARDS: {
  id: WalletCardId;
  label: string;
  brand: string;
  subtitle: string;
  last4: string;
  expiry: string;
  surface: string;
  accent: string;
  badgeClass: string;
}[] = [
  {
    id: "card",
    label: "RoomY Visa",
    brand: "VISA",
    subtitle: "Debit & Credit Cards",
    last4: "4242",
    expiry: "12 / 28",
    surface:
      "bg-gradient-to-br from-[#161a14] via-[#0d100c] to-[#050505] border-[#7ee85a]/45 shadow-[0_12px_40px_rgba(126,232,90,0.12)]",
    accent: "text-[#7ee85a]",
    badgeClass: "bg-[#7ee85a]/15 text-[#7ee85a] border-[#7ee85a]/30",
  },
  {
    id: "apple_pay",
    label: "Apple Pay",
    brand: " Pay",
    subtitle: "Express Wallet · Safari",
    last4: "iOS",
    expiry: "Instant",
    surface:
      "bg-gradient-to-br from-[#2b2b2f] via-[#18181b] to-[#09090b] border-white/25 shadow-[0_12px_36px_rgba(0,0,0,0.45)]",
    accent: "text-white",
    badgeClass: "bg-white/10 text-white border-white/20",
  },
  {
    id: "google_pay",
    label: "Google Pay",
    brand: "G Pay",
    subtitle: "Express Wallet · Chrome & Android",
    last4: "Pay",
    expiry: "Instant",
    surface:
      "bg-gradient-to-br from-[#1d2432] via-[#12161f] to-[#0a0c10] border-sky-400/30 shadow-[0_12px_36px_rgba(56,189,248,0.08)]",
    accent: "text-sky-300",
    badgeClass: "bg-sky-400/10 text-sky-200 border-sky-400/25",
  },
  {
    id: "link",
    label: "Link",
    brand: "link",
    subtitle: "1-Click Stripe Checkout",
    last4: "Fast",
    expiry: "Saved",
    surface:
      "bg-gradient-to-br from-[#0e2219] via-[#091610] to-[#050a08] border-emerald-400/30 shadow-[0_12px_36px_rgba(16,185,129,0.08)]",
    accent: "text-emerald-300",
    badgeClass: "bg-emerald-400/10 text-emerald-200 border-emerald-400/25",
  },
];

const PLANS = [
  {
    id: "free" as const,
    name: "Starter",
    price: "£0",
    desc: "Blank-canvas 3D studio & core snapping.",
    features: [
      "Blank-canvas 3D editing",
      "3 direct .glb uploads / month",
      "0 AI 3D conversions",
      "Live PBR flooring & .glb export",
    ],
  },
  {
    id: "pro" as const,
    name: "Pro",
    price: "£19",
    desc: "Full renovation toolkit & vision pipelines.",
    highlighted: true,
    features: [
      "Everything in Starter",
      "15 AI 3D credits / month",
      "10 direct .glb uploads / month",
      "URL-to-furniture, floorplan & Exact Fit locks",
    ],
  },
  {
    id: "studio" as const,
    name: "Studio",
    price: "£49",
    desc: "For designers managing multiple rooms.",
    features: [
      "Everything in Pro",
      "50 AI 3D credits / month",
      "50 direct .glb uploads / month",
      "Walkthrough video-to-3D & priority queues",
    ],
  },
];

export default function BillingPage() {
  const { user, loading } = useAuth();
  const [notice, setNotice] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [activeCard, setActiveCard] = useState<WalletCardId>("card");
  const [intentPlan, setIntentPlan] = useState<"pro" | "studio" | null>(null);
  const [livePrices, setLivePrices] = useState<
    Record<string, { name: string; description: string; price_formatted: string; interval: string | null }>
  >({});
  const [usage, setUsage] = useState<{
    ai_credits_used: number;
    ai_credits_limit: number;
    bonus_ai_credits: number;
    uploads_used: number;
    uploads_limit: number;
  } | null>(null);

  React.useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const p = params.get("plan");
    if (p === "pro" || p === "studio") setIntentPlan(p);
    const checkout = params.get("checkout");
    if (checkout === "success") {
      setNotice("Payment confirmed by Stripe. Your plan and credits update automatically via webhook.");
    } else if (checkout === "cancelled") {
      setNotice("Checkout cancelled — no charge was made.");
    }
  }, []);

  React.useEffect(() => {
    api
      .billingCatalog()
      .then((res) => {
        if (!res.stripe_enabled || !res.items?.length) return;
        const next: Record<
          string,
          { name: string; description: string; price_formatted: string; interval: string | null }
        > = {};
        for (const item of res.items) {
          next[item.id] = {
            name: item.name,
            description: item.description,
            price_formatted: item.price_formatted,
            interval: item.interval,
          };
        }
        setLivePrices(next);
      })
      .catch(() => {
        // Keep GBP fallback display if backend is unreachable
      });
  }, []);

  React.useEffect(() => {
    if (!user) return;
    api
      .billingStatus()
      .then((s) =>
        setUsage({
          ai_credits_used: s.ai_credits_used,
          ai_credits_limit: s.ai_credits_limit,
          bonus_ai_credits: s.bonus_ai_credits,
          uploads_used: s.uploads_used,
          uploads_limit: s.uploads_limit,
        })
      )
      .catch(() => {
        // Keep page usable if backend is unreachable
      });
  }, [user]);

  const handleCheckout = async (plan: "pro" | "studio" | "topup") => {
    setNotice(null);
    // Use our custom dark/lime Stripe Elements checkout screen when publishable key is set
    if (process.env.NEXT_PUBLIC_STRIPE_PUBLISHABLE_KEY) {
      window.location.href = `/billing/checkout?plan=${plan}`;
      return;
    }
    setBusy(plan);
    try {
      const res = await startCheckout(plan);
      if (!res.redirected) setNotice(res.message);
    } catch (err) {
      setNotice(err instanceof Error ? err.message : "Could not start checkout.");
    } finally {
      setBusy(null);
    }
  };

  const handlePortal = async () => {
    setNotice(null);
    setBusy("portal");
    try {
      const res = await openBillingPortal();
      if (!res.redirected) setNotice(res.message);
    } catch (err) {
      setNotice(err instanceof Error ? err.message : "Unable to open billing portal.");
    } finally {
      setBusy(null);
    }
  };

  if (!loading && !user) {
    return (
      <div className="flex min-h-screen flex-col items-center justify-center bg-[#050505] px-4 text-center text-white">
        <p className="text-lg font-bold tracking-[0.2em]">ROOMY</p>
        <h1 className="mt-4 text-xl font-semibold">Sign in to manage your subscription</h1>
        <Link
          href="/auth/login"
          className="mt-6 inline-flex h-10 items-center rounded-md bg-[#7ee85a] px-5 text-sm font-semibold text-[#000001]"
        >
          Log in
        </Link>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-[#050505] text-white">
      {/* Workspace top bar (stays inside authenticated app shell) */}
      <header className="flex h-16 items-center justify-between border-b border-white/10 bg-[#080808] px-4 sm:px-8">
        <div className="flex items-center gap-4">
          <Link
            href="/dashboard"
            className="inline-flex items-center gap-2 text-xs font-medium text-white/65 transition hover:text-white"
          >
            <ArrowLeft className="h-4 w-4" />
            Back to Dashboard
          </Link>
          <span className="hidden h-4 w-px bg-white/15 sm:block" />
          <span className="hidden text-sm font-bold tracking-[0.2em] text-white sm:block">ROOMY</span>
        </div>
        <ProfileMenu />
      </header>

      <main className="mx-auto max-w-5xl space-y-6 px-4 py-10 sm:px-8">
        <div className="flex flex-wrap items-end justify-between gap-4 border-b border-white/10 pb-6">
          <div>
            <p className="text-xs uppercase tracking-[0.2em] text-[#7ee85a]">Workspace Billing</p>
            <h1 className="mt-1 text-3xl font-semibold tracking-tight">Subscription &amp; Plans</h1>
            <p className="mt-1 text-sm text-white/55">
              Current plan:{" "}
              <span className="font-medium capitalize text-white">{user?.plan || "free"}</span> · Status:{" "}
              <span className="capitalize text-white/80">{user?.subscription_status || "inactive"}</span>
            </p>
          </div>
          <button
            type="button"
            disabled={busy === "portal"}
            onClick={handlePortal}
            className="inline-flex h-10 items-center gap-2 rounded-md border border-white/15 px-4 text-xs font-medium text-white transition hover:bg-white/10 disabled:opacity-50"
          >
            <CreditCard className="h-4 w-4 text-[#7ee85a]" />
            {busy === "portal" ? "Opening..." : "Manage Billing Portal"}
          </button>
        </div>

        {intentPlan && (user?.plan || "free") !== intentPlan && (
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[#7ee85a]/40 bg-[#7ee85a]/10 p-4 text-sm text-[#d2e6d1]">
            <span>
              Selected plan: <strong className="capitalize text-[#7ee85a]">{intentPlan}</strong>. Ready to upgrade with Apple Pay, Google Pay, Link, or card.
            </span>
            <button
              type="button"
              disabled={busy === intentPlan}
              onClick={() => void handleCheckout(intentPlan)}
              className="h-8 rounded-md bg-[#7ee85a] px-4 text-xs font-semibold text-[#000001] hover:bg-[#94f073] disabled:opacity-50"
            >
              {busy === intentPlan ? "Opening..." : `Continue to ${intentPlan}`}
            </button>
          </div>
        )}

        {/* Custom Bank-Card Payment Wallet View */}
        <section className="rounded-2xl border border-white/10 bg-[#0a0a0a] p-5 sm:p-6">
          <div className="flex flex-wrap items-center justify-between gap-3 pb-4">
            <div>
              <p className="text-[11px] font-medium uppercase tracking-[0.2em] text-[#7ee85a]">
                Payment Wallet
              </p>
              <h2 className="mt-0.5 text-lg font-semibold text-white">Cards &amp; Express Pay</h2>
              <p className="mt-0.5 text-xs text-white/50">
                Select your preferred payment method style. All payments are secured by Stripe.
              </p>
            </div>
            <button
              type="button"
              disabled={busy === "portal"}
              onClick={handlePortal}
              className="inline-flex h-9 items-center gap-2 rounded-lg border border-white/15 bg-white/5 px-3.5 text-xs font-medium text-white transition hover:border-[#7ee85a]/50 hover:bg-[#7ee85a]/10 disabled:opacity-50"
            >
              <CreditCard className="h-3.5 w-3.5 text-[#7ee85a]" />
              {busy === "portal" ? "Opening..." : "Add / Edit Card in Stripe"}
            </button>
          </div>

          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            {WALLET_CARDS.map((card) => {
              const isActive = activeCard === card.id;
              return (
                <button
                  key={card.id}
                  type="button"
                  onClick={() => setActiveCard(card.id)}
                  className={`group relative flex aspect-[1.586/1] flex-col justify-between overflow-hidden rounded-2xl border p-4 text-left transition duration-200 ${card.surface} ${
                    isActive
                      ? "ring-2 ring-[#7ee85a] ring-offset-2 ring-offset-[#0a0a0a]"
                      : "opacity-85 hover:opacity-100 hover:-translate-y-0.5"
                  }`}
                >
                  {/* Subtle top sheen */}
                  <div className="pointer-events-none absolute -right-10 -top-10 h-28 w-28 rounded-full bg-white/10 blur-2xl" />
                  {card.id === "google_pay" && (
                    <div className="pointer-events-none absolute inset-x-0 top-0 h-1 bg-gradient-to-r from-[#4285F4] via-[#EA4335] via-[#FBBC05] to-[#34A853]" />
                  )}

                  <div className="relative flex items-start justify-between gap-2">
                    <span className={`text-lg font-bold tracking-tight ${card.accent}`}>
                      {card.brand}
                    </span>
                    <div className="flex items-center gap-1.5">
                      {isActive && (
                        <span
                          className={`rounded-full border px-2 py-0.5 text-[9px] font-semibold uppercase tracking-wider ${card.badgeClass}`}
                        >
                          Preferred
                        </span>
                      )}
                      <Wifi className="h-3.5 w-3.5 rotate-90 text-white/40" />
                    </div>
                  </div>

                  {/* Metallic EMV chip for classic card */}
                  <div className="relative flex items-center justify-between">
                    {card.id === "card" ? (
                      <div className="h-6 w-8 rounded-md border border-[#d4af37]/40 bg-gradient-to-br from-[#e6cf7e]/70 to-[#9a7b2c]/50 shadow-inner" />
                    ) : (
                      <span className="inline-flex items-center gap-1 text-[10px] text-white/55">
                        <Sparkles className="h-3 w-3 opacity-70" />
                        Tap / 1-Click
                      </span>
                    )}
                    <span className="font-mono text-xs tracking-[0.2em] text-white/80">
                      •••• {card.last4}
                    </span>
                  </div>

                  <div className="relative flex items-end justify-between text-[10px]">
                    <div>
                      <p className="font-medium text-white/90">{card.label}</p>
                      <p className="text-white/45">{card.subtitle}</p>
                    </div>
                    <span className="font-mono text-white/50">{card.expiry}</span>
                  </div>
                </button>
              );
            })}
          </div>

          <div className="mt-4 flex flex-wrap items-center justify-between gap-2 border-t border-white/10 pt-3 text-[11px] text-white/45">
            <span className="inline-flex items-center gap-1.5">
              <ShieldCheck className="h-3.5 w-3.5 text-[#7ee85a]" />
              256-bit encrypted checkout · Revolut Pay, Klarna &amp; regional wallets appear automatically where supported
            </span>
            <span className="font-mono text-white/35">GBP (£)</span>
          </div>
        </section>

        {notice && (
          <div className="flex items-start gap-2.5 rounded-xl border border-amber-400/40 bg-amber-500/10 p-4 text-sm text-amber-200">
            <Info className="mt-0.5 h-4 w-4 shrink-0" />
            <span>{notice}</span>
          </div>
        )}

        {usage && (
          <div className="grid gap-4 sm:grid-cols-2">
            <div className="rounded-xl border border-white/10 bg-[#0e0e0e] p-4">
              <div className="flex items-center justify-between text-xs">
                <span className="text-white/60">AI 3D credits this period</span>
                <span className="font-mono text-white">
                  {usage.ai_credits_used} / {usage.ai_credits_limit}
                  {usage.bonus_ai_credits > 0 ? ` (+${usage.bonus_ai_credits} bonus)` : ""}
                </span>
              </div>
              <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-white/10">
                <div
                  className="h-full rounded-full bg-[#7ee85a]"
                  style={{
                    width: `${
                      usage.ai_credits_limit > 0
                        ? Math.min(100, (usage.ai_credits_used / usage.ai_credits_limit) * 100)
                        : 0
                    }%`,
                  }}
                />
              </div>
            </div>
            <div className="rounded-xl border border-white/10 bg-[#0e0e0e] p-4">
              <div className="flex items-center justify-between text-xs">
                <span className="text-white/60">Direct .glb uploads this period</span>
                <span className="font-mono text-white">
                  {usage.uploads_used} / {usage.uploads_limit}
                </span>
              </div>
              <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-white/10">
                <div
                  className="h-full rounded-full bg-[#7ee85a]"
                  style={{
                    width: `${
                      usage.uploads_limit > 0
                        ? Math.min(100, (usage.uploads_used / usage.uploads_limit) * 100)
                        : 0
                    }%`,
                  }}
                />
              </div>
            </div>
          </div>
        )}

        <div className="grid gap-5 md:grid-cols-3">
          {PLANS.map((plan) => {
            const isCurrent = (user?.plan || "free") === plan.id;
            const live = livePrices[plan.id];
            const displayName = live?.name || plan.name;
            const displayDesc = live?.description || plan.desc;
            const displayPrice = live?.price_formatted || plan.price;
            const displayPeriod = live?.interval ? `/${live.interval}` : "/month";
            return (
              <div
                key={plan.id}
                className={`flex flex-col rounded-2xl border p-6 ${
                  plan.highlighted
                    ? "border-[#7ee85a]/50 bg-[#0e120d]"
                    : "border-white/10 bg-[#0e0e0e]"
                }`}
              >
                <div className="flex items-center justify-between">
                  <h2 className="text-lg font-semibold">{displayName}</h2>
                  {isCurrent ? (
                    <span className="rounded-full bg-[#d2e6d1]/15 px-2.5 py-0.5 text-[10px] font-medium text-[#d2e6d1]">
                      Current
                    </span>
                  ) : plan.highlighted ? (
                    <span className="rounded-full bg-[#7ee85a]/15 px-2.5 py-0.5 text-[10px] font-medium text-[#7ee85a]">
                      Popular
                    </span>
                  ) : null}
                </div>
                <p className="mt-1 text-xs text-white/55">{displayDesc}</p>
                <div className="mt-5 flex items-baseline gap-1">
                  <span className="text-3xl font-bold">{displayPrice}</span>
                  <span className="text-xs text-white/45">{displayPeriod}</span>
                </div>
                <ul className="mt-6 flex-1 space-y-2.5 text-xs text-white/80">
                  {plan.features.map((f) => (
                    <li key={f} className="flex items-start gap-2">
                      <Check className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[#7ee85a]" />
                      <span>{f}</span>
                    </li>
                  ))}
                </ul>
                <div className="mt-6">
                  {isCurrent ? (
                    <div className="flex h-10 items-center justify-center rounded-md border border-white/15 text-xs font-medium text-white/50">
                      Active Plan
                    </div>
                  ) : plan.id === "free" ? (
                    <button
                      type="button"
                      disabled
                      className="flex h-10 w-full items-center justify-center rounded-md border border-white/10 text-xs text-white/40"
                    >
                      Downgrade via Portal
                    </button>
                  ) : (
                    <button
                      type="button"
                      disabled={busy === plan.id}
                      onClick={() => handleCheckout(plan.id)}
                      className={`h-10 w-full rounded-md text-xs font-semibold transition disabled:opacity-50 ${
                        plan.highlighted
                          ? "bg-[#7ee85a] text-[#000001] hover:bg-[#94f073]"
                          : "border border-white/20 text-white hover:bg-white/10"
                      }`}
                    >
                      {busy === plan.id ? "Checking billing..." : `Upgrade to ${plan.name}`}
                    </button>
                  )}
                </div>
              </div>
            );
          })}
        </div>

        {/* One-time credit top-up pack */}
        <div className="flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-white/10 bg-[#0e0e0e] p-6">
          <div>
            <p className="text-xs font-medium uppercase tracking-wider text-[#7ee85a]">Need more models?</p>
            <h2 className="mt-1 text-lg font-semibold">Top-up Pack — 10 AI 3D Credits</h2>
            <p className="mt-1 text-xs text-white/55">
              One-time £10 purchase. Bonus credits never expire and apply after your monthly allowance.
            </p>
          </div>
          <button
            type="button"
            disabled={busy === "topup"}
            onClick={() => void handleCheckout("topup")}
            className="h-10 shrink-0 rounded-md border border-[#7ee85a]/50 bg-[#7ee85a]/10 px-5 text-xs font-semibold text-[#7ee85a] transition hover:bg-[#7ee85a] hover:text-[#000001] disabled:opacity-50"
          >
            {busy === "topup" ? "Opening..." : "Buy 10 Credits — £10"}
          </button>
        </div>
      </main>
    </div>
  );
}
