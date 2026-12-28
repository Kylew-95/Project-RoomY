"use client";

import React, { useState } from "react";
import Link from "next/link";
import { ArrowLeft, Check, CreditCard, Info, X } from "lucide-react";
import { ProfileMenu } from "@/components/layout/ProfileMenu";
import { useAuth } from "@/components/layout/AuthProvider";
import { api } from "@/lib/api";
import { openBillingPortal, startCheckout } from "@/lib/stripe";

type AudienceTab = "my_plan" | "team" | "business";
type BillingCycle = "monthly" | "annual";

interface PlanCardDef {
  id: "free" | "pro" | "studio" | "business";
  name: string;
  monthlyGbp: number;
  annualMonthlyGbp: number;
  desc: string;
  highlighted?: boolean;
  cta?: string;
  features: string[];
}

const AUDIENCE_TABS: { id: AudienceTab; label: string }[] = [
  { id: "my_plan", label: "My Plan" },
  { id: "team", label: "Team Plan" },
  { id: "business", label: "Business Plan" },
];

const PLANS_BY_TAB: Record<AudienceTab, PlanCardDef[]> = {
  my_plan: [
    {
      id: "free",
      name: "Starter",
      monthlyGbp: 0,
      annualMonthlyGbp: 0,
      desc: "Blank-canvas 2D & 3D studio & core snapping.",
      features: [
        "Blank-canvas 2D & 3D editing",
        "3 direct .glb uploads / month",
        "0 AI 3D conversions",
        "Live PBR flooring & .glb export",
      ],
    },
    {
      id: "pro",
      name: "Pro",
      monthlyGbp: 19,
      annualMonthlyGbp: 14,
      desc: "Full renovation toolkit & vision pipelines.",
      highlighted: true,
      features: [
        "Everything in Starter",
        "15 AI 3D credits / month",
        "10 direct .glb uploads / month",
        "URL-to-furniture, floorplan & Exact Fit locks",
        "Saved material library & HD AI renders",
      ],
    },
    {
      id: "studio",
      name: "Studio",
      monthlyGbp: 49,
      annualMonthlyGbp: 37,
      desc: "For designers managing multiple rooms.",
      features: [
        "Everything in Pro",
        "50 AI 3D credits / month",
        "50 direct .glb uploads / month",
        "Walkthrough video-to-3D & priority queues",
        "4K AI renders & custom textures",
      ],
    },
  ],
  team: [
    {
      id: "team" as "studio",
      name: "RoomY Team Studio",
      monthlyGbp: 49,
      annualMonthlyGbp: 37,
      desc: "Core collaborative workspace for freelance duos & boutique design teams.",
      highlighted: false,
      features: [
        "Everything in solo Studio",
        "Shared team workspace & collaborative projects",
        "50 AI 3D credits / seat / month",
        "50 direct .glb uploads / seat / month",
        "Basic team roles (Owner / Member)",
        "Standard read-only share links",
        "Centralized team billing",
      ],
    },
    {
      id: "team_plus" as "business",
      name: "RoomY Team Plus",
      monthlyGbp: 54,
      annualMonthlyGbp: 41,
      desc: "£54/seat/mo + £299/mo team platform fee for full libraries, roles, BYOK AI & priority queue.",
      highlighted: true,
      cta: "Choose Team Plus",
      features: [
        "Everything in RoomY Team Studio",
        "+100 pooled bonus AI 3D credits / month (capped)",
        "Bring your own AI API keys (Claude, OpenAI, Gemini)",
        "Shared team asset & material library",
        "Granular role permissions (Admin / Designer / Viewer)",
        "Branded client moodboards & 360° share links",
        "Version history & reusable room templates",
        "Priority conversion queue & team onboarding",
      ],
    },
  ],
  business: [
    {
      id: "business",
      name: "Business",
      monthlyGbp: 0,
      annualMonthlyGbp: 0,
      desc: "Full commercial setup for interior agencies & furniture showrooms.",
      highlighted: true,
      cta: "Contact Sales Team",
      features: [
        "Everything in Team Studio",
        "Multi-seat collaboration & shared library (planned)",
        "API access for catalog-to-3D pipelines (planned)",
        "360° panorama & walkthrough exports (planned)",
        "Branded client presentation profiles (planned)",
        "Priority support & training sessions",
      ],
    },
  ],
};

export default function BillingPage() {
  const { user, loading } = useAuth();
  const [audience, setAudience] = useState<AudienceTab>("my_plan");
  const [cycle, setCycle] = useState<BillingCycle>("monthly");
  const [teamSeats, setTeamSeats] = useState<number>(3);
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

  // Auto-launch Stripe Checkout immediately after returning from login with a selected plan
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
      void startCheckout(p, qty, cyc).then((res) => {
        if (!res.redirected) setNotice(res.message);
      });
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
    const qty = plan === "team" || plan === "team_plus" ? teamSeats : 1;
    if (process.env.NEXT_PUBLIC_STRIPE_PUBLISHABLE_KEY) {
      const qs = new URLSearchParams({ plan });
      if (plan === "team" || plan === "team_plus") {
        qs.set("seats", String(qty));
        qs.set("cycle", cycle);
      }
      window.location.href = `/billing/checkout?${qs.toString()}`;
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
                Save ~25%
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
              <span>Team Studio: £{cycle === "annual" ? 37 : 49}/seat · Team Plus: £{cycle === "annual" ? 41 : 54}/seat</span>
              <span className="font-semibold text-white">
                +£{cycle === "annual" ? 224 : 299}/mo flat for Team Plus
              </span>
            </div>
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
            const priceNum = cycle === "annual" ? plan.annualMonthlyGbp : plan.monthlyGbp;
            const annualTotal = plan.annualMonthlyGbp * 12;
            const annualSavings = (plan.monthlyGbp - plan.annualMonthlyGbp) * 12;
            const displayName = live?.name || plan.name;
            const displayDesc = live?.description || plan.desc;
            const displayPrice = isCustom ? "Custom" : live?.price_formatted || `£${priceNum}`;
            const displayPeriod = isCustom ? "" : live?.interval ? `/${live.interval}` : "/month";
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
                    <span className="text-3xl font-bold">
                      {!isCustom && audience === "team" && plan.name === "RoomY Team Studio"
                        ? `£${(cycle === "annual" ? plan.annualMonthlyGbp : plan.monthlyGbp) * teamSeats}`
                        : !isCustom && audience === "team" && plan.name === "RoomY Team Plus"
                          ? `£${(cycle === "annual" ? plan.annualMonthlyGbp : plan.monthlyGbp) * teamSeats + (cycle === "annual" ? 224 : 299)}`
                          : displayPrice}
                    </span>
                    {displayPeriod && (
                      <span className="text-xs text-white/45">
                        {plan.name === "RoomY Team Studio"
                          ? `/ mo total (£${cycle === "annual" ? plan.annualMonthlyGbp : plan.monthlyGbp}/seat × ${teamSeats})`
                          : plan.name === "RoomY Team Plus"
                            ? `/ mo total (£${cycle === "annual" ? plan.annualMonthlyGbp : plan.monthlyGbp}/seat × ${teamSeats} + £${cycle === "annual" ? 224 : 299})`
                            : displayPeriod}
                      </span>
                    )}
                  </div>
                  {!isCustom && cycle === "annual" && plan.monthlyGbp > 0 && (() => {
                    const seatMult =
                      audience === "team" &&
                      (plan.name === "RoomY Team Studio" || plan.name === "RoomY Team Plus")
                        ? teamSeats
                        : 1;
                    const extraAnnual =
                      audience === "team" && plan.name === "RoomY Team Plus" ? 224 * 12 : 0;
                    const extraSavingsAnnual =
                      audience === "team" && plan.name === "RoomY Team Plus" ? (299 - 224) * 12 : 0;
                    return (
                      <p className="mt-1 text-[11px] text-[#7ee85a]">
                        £{annualTotal * seatMult + extraAnnual}/year · Save £
                        {annualSavings * seatMult + extraSavingsAnnual}/yr vs monthly
                      </p>
                    );
                  })()}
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
