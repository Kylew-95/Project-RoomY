"use client";

import React, { useState } from "react";
import Link from "next/link";
import { ArrowLeft, Check, CreditCard, Info } from "lucide-react";
import { ProfileMenu } from "@/components/layout/ProfileMenu";
import { useAuth } from "@/components/layout/AuthProvider";
import { openBillingPortal, startCheckout } from "@/lib/stripe";

const PLANS = [
  {
    id: "free" as const,
    name: "Starter",
    price: "$0",
    desc: "Blank-canvas 3D studio & core snapping.",
    features: ["Blank-canvas 3D editing", "Grid, object & wall snapping", "Live PBR flooring", "Export .glb"],
  },
  {
    id: "pro" as const,
    name: "Pro",
    price: "$19",
    desc: "Full renovation toolkit & vision pipelines.",
    highlighted: true,
    features: [
      "Everything in Starter",
      "URL-to-furniture scraping & 3D import",
      "2D floorplan & room photo vision",
      "Exact Fit calibration locks",
    ],
  },
  {
    id: "studio" as const,
    name: "Studio",
    price: "$49",
    desc: "For designers managing multiple rooms.",
    features: [
      "Everything in Pro",
      "Async walkthrough video reconstruction",
      "Unlimited saved room projects",
      "Priority pipeline queues",
    ],
  },
];

export default function BillingPage() {
  const { user, loading } = useAuth();
  const [notice, setNotice] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [intentPlan, setIntentPlan] = useState<"pro" | "studio" | null>(null);

  React.useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const p = params.get("plan");
    if (p === "pro" || p === "studio") setIntentPlan(p);
  }, []);

  const handleCheckout = async (plan: "pro" | "studio") => {
    setNotice(null);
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
              Selected plan: <strong className="capitalize text-[#7ee85a]">{intentPlan}</strong>. Click to continue to checkout once Stripe is enabled.
            </span>
            <button
              type="button"
              disabled={busy === intentPlan}
              onClick={() => void handleCheckout(intentPlan)}
              className="h-8 rounded-md bg-[#7ee85a] px-4 text-xs font-semibold text-[#000001] hover:bg-[#94f073] disabled:opacity-50"
            >
              {busy === intentPlan ? "Checking..." : `Continue to ${intentPlan}`}
            </button>
          </div>
        )}

        {notice && (
          <div className="flex items-start gap-2.5 rounded-xl border border-amber-400/40 bg-amber-500/10 p-4 text-sm text-amber-200">
            <Info className="mt-0.5 h-4 w-4 shrink-0" />
            <span>{notice}</span>
          </div>
        )}

        <div className="grid gap-5 md:grid-cols-3">
          {PLANS.map((plan) => {
            const isCurrent = (user?.plan || "free") === plan.id;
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
                  <h2 className="text-lg font-semibold">{plan.name}</h2>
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
                <p className="mt-1 text-xs text-white/55">{plan.desc}</p>
                <div className="mt-5 flex items-baseline gap-1">
                  <span className="text-3xl font-bold">{plan.price}</span>
                  <span className="text-xs text-white/45">/month</span>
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
      </main>
    </div>
  );
}
