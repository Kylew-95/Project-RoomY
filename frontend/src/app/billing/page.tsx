"use client";

import React, { useState } from "react";
import Link from "next/link";
import { ArrowLeft, Check, CreditCard, Info, X } from "lucide-react";
import { ProfileMenu } from "@/components/layout/ProfileMenu";
import { useAuth } from "@/components/layout/AuthProvider";
import { api } from "@/lib/api";
import {
  AUDIENCE_TABS,
  PLANS_BY_TAB,
  TEAM_PLUS_PLATFORM_FEE_ANNUAL_MONTHLY_GBP,
  TEAM_PLUS_PLATFORM_FEE_LABEL,
  TEAM_PLUS_PLATFORM_FEE_MONTHLY_GBP,
  computePlanTotals,
  type AudienceTab,
  type BillingCycle,
} from "@/lib/plans";
import { openBillingPortal, startCheckout } from "@/lib/stripe";

export default function BillingPage() {
  const { user, loading } = useAuth();
  const [audience, setAudience] = useState<AudienceTab>("my_plan");
  const [cycle, setCycle] = useState<BillingCycle>("monthly");
  const [teamSeats, setTeamSeats] = useState<number>(3);
  const [topupCredits, setTopupCredits] = useState<number>(10);
  const [notice, setNotice] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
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
    let p = params.get("plan");
    let seats = Number(params.get("seats") || "0");
    let cyc = params.get("cycle");
    if (!p) {
      try {
        const raw = sessionStorage.getItem("roomy_pending_checkout");
        if (raw) {
          const parsed = JSON.parse(raw);
          p = parsed.plan || null;
          seats = Number(parsed.seats || "0");
          cyc = parsed.cycle || null;
          sessionStorage.removeItem("roomy_pending_checkout");
        }
      } catch {}
    }
    if (p === "pro" || p === "studio") setIntentPlan(p);
    if (p === "team" || p === "team_plus") {
      setAudience("team");
    }
    if (seats >= 2 && seats <= 100) {
      setTeamSeats(seats);
    }
    if (cyc === "monthly" || cyc === "annual") {
      setCycle(cyc);
    }
    const checkout = params.get("checkout");
    if (checkout === "success") {
      setNotice("Payment confirmed by Stripe. Your plan and credits update automatically via webhook.");
    } else if (checkout === "cancelled") {
      setNotice("Checkout cancelled — no charge was made.");
    }
  }, []);

  // Auto-dismiss transient notices (e.g. cancelled checkout) after 4s
  React.useEffect(() => {
    if (!notice) return;
    const timer = window.setTimeout(() => setNotice(null), 4000);
    return () => window.clearTimeout(timer);
  }, [notice]);

  // Auto-launch custom embedded checkout immediately after returning from login with a selected plan
  const autoCheckoutFired = React.useRef(false);
  React.useEffect(() => {
    if (!user || autoCheckoutFired.current) return;
    const params = new URLSearchParams(window.location.search);
    const p = params.get("plan");
    if (p === "pro" || p === "studio" || p === "team" || p === "team_plus") {
      autoCheckoutFired.current = true;
      const seatsParam = Number(params.get("seats") || "1");
      const qty = p === "team" || p === "team_plus" ? Math.max(2, Math.min(100, seatsParam)) : 1;
      const cyc = params.get("cycle") === "annual" ? "annual" : "monthly";
      const qs = new URLSearchParams({ plan: p });
      if (p === "team" || p === "team_plus") {
        qs.set("seats", String(qty));
        qs.set("cycle", cyc);
      }
      window.location.replace(`/billing/checkout?${qs.toString()}`);
    }
  }, [user]);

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

  const handleCheckout = async (plan: "pro" | "studio" | "team" | "team_plus" | "topup") => {
    setNotice(null);
    const qty =
      plan === "team" || plan === "team_plus"
        ? teamSeats
        : plan === "topup"
          ? Math.max(1, Math.min(1000, Math.round(topupCredits)))
          : 1;
    if (process.env.NEXT_PUBLIC_STRIPE_PUBLISHABLE_KEY) {
      const qs = new URLSearchParams({ plan });
      if (plan === "team" || plan === "team_plus") {
        qs.set("seats", String(qty));
        qs.set("cycle", cycle);
      } else if (plan === "topup") {
        qs.set("credits", String(qty));
      }
      window.location.replace(`/billing/checkout?${qs.toString()}`);
      return;
    }
    setBusy(plan);
    try {
      const res = await startCheckout(plan, qty, cycle);
      if (!res.redirected) setNotice(res.message);
    } catch (err) {
      setNotice(err instanceof Error ? err.message : "Could not start checkout.");
    } finally {
      setBusy(null);
    }
  };

  const handlePortal = () => {
    window.location.href = "/billing/manage";
  };

  if (!loading && !user) {
    return (
      <div className="flex min-h-screen flex-col items-center justify-center bg-[#050505] px-4 text-center text-white">
        <p className="text-lg font-bold tracking-[0.2em]">ROOMY STUDIO</p>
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
          <span className="hidden text-sm font-bold tracking-[0.2em] text-white sm:block">ROOMY STUDIO</span>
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
              <span className="font-medium capitalize text-white">{(user?.plan || "free").replace(/_/g, " ")}</span> · Status:{" "}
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

        {/* Audience tabs + Monthly/Annual toggle */}
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div className="inline-flex items-center gap-1 rounded-full border border-white/15 bg-[#0e0e0e] p-1">
            {AUDIENCE_TABS.map((tab) => {
              const active = audience === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setAudience(tab.id)}
                  className={`rounded-full px-4 py-1.5 text-xs font-semibold transition ${
                    active ? "bg-[#7ee85a] text-[#050505]" : "text-white/65 hover:text-white"
                  }`}
                >
                  {tab.label}
                </button>
              );
            })}
          </div>
          <div className="flex items-center gap-2.5 text-xs">
            <button
              type="button"
              onClick={() => setCycle("monthly")}
              className={cycle === "monthly" ? "font-semibold text-white" : "text-white/50 hover:text-white"}
            >
              Monthly
            </button>
            <button
              type="button"
              role="switch"
              aria-checked={cycle === "annual"}
              onClick={() => setCycle(cycle === "annual" ? "monthly" : "annual")}
              className={`relative h-5 w-10 rounded-full transition ${
                cycle === "annual" ? "bg-[#7ee85a]" : "bg-white/20"
              }`}
            >
              <span
                className={`absolute top-0.5 h-4 w-4 rounded-full bg-[#050505] transition ${
                  cycle === "annual" ? "left-5" : "left-0.5"
                }`}
              />
            </button>
            <button
              type="button"
              onClick={() => setCycle("annual")}
              className={`flex items-center gap-1.5 ${
                cycle === "annual" ? "font-semibold text-white" : "text-white/50 hover:text-white"
              }`}
            >
              <span>Annual</span>
              <span className="rounded-full bg-[#7ee85a]/15 px-2 py-0.5 text-[10px] font-semibold text-[#7ee85a]">
                Save 20%
              </span>
            </button>
          </div>
        </div>

        {/* Team Seats Slider — OUTSIDE above both cards so users see it controls both */}
        {audience === "team" && (
          <div className="mx-auto mb-5 max-w-md rounded-xl border border-[#7ee85a]/30 bg-[#0e120d] px-4 py-3">
            <div className="flex items-center justify-between text-xs">
              <span className="font-medium text-white/85">Team Seats (applies to both plans)</span>
              <span className="font-bold text-[#7ee85a]">{teamSeats} seats</span>
            </div>
            <input
              type="range"
              min={2}
              max={25}
              step={1}
              value={teamSeats}
              onChange={(e) => setTeamSeats(Number(e.target.value))}
              className="mt-2 w-full accent-[#7ee85a]"
            />
            <div className="mt-1 flex items-center justify-between text-[11px] text-white/55">
              <span>Team Studio: £{cycle === "annual" ? 39 : 49}/seat · Team Plus: £{cycle === "annual" ? 43 : 54}/seat</span>
              <span className="font-semibold text-white">
                +£{cycle === "annual" ? TEAM_PLUS_PLATFORM_FEE_ANNUAL_MONTHLY_GBP : TEAM_PLUS_PLATFORM_FEE_MONTHLY_GBP}/mo flat for Team Plus
              </span>
            </div>
            <p className="mt-1 text-[10px] text-white/45">{TEAM_PLUS_PLATFORM_FEE_LABEL}</p>
          </div>
        )}

        <div
          className={`grid gap-5 ${
            PLANS_BY_TAB[audience].length === 1
              ? "mx-auto max-w-md"
              : PLANS_BY_TAB[audience].length === 2
                ? "md:grid-cols-2"
                : "md:grid-cols-3"
          }`}
        >
          {PLANS_BY_TAB[audience].map((plan) => {
            const isCurrent = audience === "my_plan" && (user?.plan || "free") === plan.id;
            const isCustom = plan.id === "business";
            const live = cycle === "monthly" && !isCustom ? livePrices[plan.id] : undefined;
            const { isTeam, seatMonthly, platformFeeMonthly, monthlyTotal, annualTotal, annualSavings } =
              computePlanTotals(plan, cycle, teamSeats);
            const displayName = live?.name || plan.name;
            const displayDesc = live?.description || plan.description;
            const displayPrice = isCustom
              ? "Custom"
              : isTeam
                ? `£${monthlyTotal.toLocaleString("en-GB")}`
                : live?.price_formatted || `£${seatMonthly}`;
            const displayPeriod = isCustom
              ? ""
              : plan.id === "team"
                ? `/ mo total (£${seatMonthly}/seat × ${teamSeats})`
                : plan.id === "team_plus"
                  ? `/ mo total (£${seatMonthly}/seat × ${teamSeats} + £${platformFeeMonthly})`
                  : live?.interval
                    ? `/${live.interval}`
                    : "/month";
            return (
              <div
                key={`${audience}-${plan.id}-${plan.name}`}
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
                <div className="mt-5">
                  <div className="flex items-baseline gap-1">
                    <span className="text-3xl font-bold">{displayPrice}</span>
                    {displayPeriod && (
                      <span className="text-xs text-white/45">{displayPeriod}</span>
                    )}
                  </div>
                  {!isCustom && cycle === "annual" && plan.monthlyGbp > 0 && (
                    <p className="mt-1 text-[11px] text-[#7ee85a]">
                      £{annualTotal.toLocaleString("en-GB")}/year · Save £
                      {annualSavings.toLocaleString("en-GB")}/yr vs monthly
                    </p>
                  )}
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
                  ) : isCustom ? (
                    <button
                      type="button"
                      onClick={() =>
                        setNotice(
                          "Business & Team Plus plans are custom-priced — contact our sales team to set up seats, volume credits, and training."
                        )
                      }
                      className="h-10 w-full rounded-md bg-[#7ee85a] text-xs font-semibold text-[#000001] transition hover:bg-[#94f073]"
                    >
                      {plan.cta || "Contact Sales Team"}
                    </button>
                  ) : (
                    <button
                      type="button"
                      disabled={busy === plan.id}
                      onClick={() => handleCheckout(plan.id as "pro" | "studio" | "team" | "team_plus")}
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

        <p className="text-center text-xs text-white/45">
          All prices shown include VAT.
        </p>

        {/* Adjustable one-time credit top-up pack */}
        <div className="space-y-4 rounded-2xl border border-white/10 bg-[#0e0e0e] p-6">
          <div className="flex flex-wrap items-start justify-between gap-4">
            <div>
              <p className="text-xs font-medium uppercase tracking-wider text-[#7ee85a]">Need more models?</p>
              <h2 className="mt-1 text-lg font-semibold">
                Top-up Pack — {topupCredits} AI 3D {topupCredits === 1 ? "Credit" : "Credits"}
              </h2>
              <p className="mt-1 text-xs text-white/55">
                One-time £1 per credit (includes VAT). Bonus credits never expire and apply after your monthly allowance.
              </p>
            </div>
            <button
              type="button"
              disabled={busy === "topup"}
              onClick={() => void handleCheckout("topup")}
              className="h-10 shrink-0 rounded-md border border-[#7ee85a]/50 bg-[#7ee85a]/10 px-5 text-xs font-semibold text-[#7ee85a] transition hover:bg-[#7ee85a] hover:text-[#000001] disabled:opacity-50"
            >
              {busy === "topup" ? "Opening..." : `Buy ${topupCredits} ${topupCredits === 1 ? "Credit" : "Credits"} — £${topupCredits}`}
            </button>
          </div>

          <div className="flex flex-wrap items-center gap-3 border-t border-white/10 pt-4">
            <div className="inline-flex items-center rounded-lg border border-white/15 bg-[#151515]">
              <button
                type="button"
                aria-label="Decrease credits"
                onClick={() => setTopupCredits((c) => Math.max(1, c - (c <= 10 ? 1 : 5)))}
                className="h-9 w-9 text-sm font-medium text-white/80 transition hover:bg-white/10 hover:text-white"
              >
                −
              </button>
              <input
                type="number"
                min={1}
                max={1000}
                value={topupCredits}
                onChange={(e) => {
                  const val = Number(e.target.value);
                  if (Number.isFinite(val)) setTopupCredits(Math.max(1, Math.min(1000, Math.round(val))));
                }}
                aria-label="Credit quantity"
                className="h-9 w-16 bg-transparent text-center text-sm font-semibold text-white outline-none [appearance:textfield] [&::-webkit-inner-spin-button]:appearance-none [&::-webkit-outer-spin-button]:appearance-none"
              />
              <button
                type="button"
                aria-label="Increase credits"
                onClick={() => setTopupCredits((c) => Math.min(1000, c + (c < 10 ? 1 : 5)))}
                className="h-9 w-9 text-sm font-medium text-white/80 transition hover:bg-white/10 hover:text-white"
              >
                +
              </button>
            </div>

            <div className="flex flex-wrap items-center gap-1.5">
              {[10, 25, 50, 100].map((preset) => (
                <button
                  key={preset}
                  type="button"
                  onClick={() => setTopupCredits(preset)}
                  className={`h-8 rounded-md border px-3 text-xs font-medium transition ${
                    topupCredits === preset
                      ? "border-[#7ee85a]/60 bg-[#7ee85a]/15 text-[#7ee85a]"
                      : "border-white/10 bg-[#151515] text-white/65 hover:border-white/25 hover:text-white"
                  }`}
                >
                  {preset}
                </button>
              ))}
            </div>
          </div>
        </div>
      </main>
      {notice && (
        <div
          role="status"
          aria-live="polite"
          className="fixed bottom-5 right-5 z-50 flex max-w-sm items-start gap-2.5 rounded-xl border border-amber-400/40 bg-[#141414]/95 px-4 py-3 text-xs text-amber-200 shadow-2xl backdrop-blur-sm"
        >
          <Info className="mt-0.5 h-4 w-4 shrink-0 text-amber-300" />
          <span className="flex-1 leading-relaxed">{notice}</span>
          <button
            type="button"
            onClick={() => setNotice(null)}
            aria-label="Dismiss notification"
            className="rounded p-0.5 text-amber-200/70 transition hover:bg-white/10 hover:text-amber-100"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      )}
    </div>
  );
}
