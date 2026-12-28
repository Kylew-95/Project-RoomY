"use client";

import React, { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import {
  ArrowLeft,
  ArrowLeftRight,
  CalendarClock,
  CheckCircle2,
  CreditCard,
  Info,
  RotateCcw,
  ShieldCheck,
  Sparkles,
  XCircle,
} from "lucide-react";
import { useAuth } from "@/components/layout/AuthProvider";
import { PaymentMethodCard, type PaymentMethodDisplay } from "@/components/billing/PaymentMethodCard";
import { api } from "@/lib/api";

type ManageState = {
  stripe_enabled: boolean;
  subscription: {
    id?: string | null;
    plan_id: string;
    plan_name: string;
    status: string;
    cancel_at_period_end: boolean;
    current_period_end?: string | null;
    amount_minor: number;
    currency: string;
  };
  payment_method: PaymentMethodDisplay | null;
};

function formatMinor(amountMinor: number, currency: string) {
  if (!Number.isFinite(amountMinor) || amountMinor <= 0) return "£0.00";
  const sym = currency.toUpperCase() === "GBP" ? "£" : `${currency.toUpperCase()} `;
  return `${sym}${(amountMinor / 100).toFixed(2)}`;
}

export default function ManageBillingPage() {
  const { user, loading } = useAuth();
  const [data, setData] = useState<ManageState | null>(null);
  const [fetching, setFetching] = useState(true);
  const [busy, setBusy] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [confirmingCancel, setConfirmingCancel] = useState(false);

  const loadData = useCallback(async () => {
    setFetching(true);
    try {
      const res = await api.billingManage();
      setData(res);
      setError(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not load your subscription and card details.");
    } finally {
      setFetching(false);
    }
  }, []);

  useEffect(() => {
    if (!user) return;
    const params = new URLSearchParams(window.location.search);
    if (params.get("billing") === "card_updated") {
      setNotice("Payment method updated.");
    }
    void loadData();
  }, [user, loadData]);

  const handleUpdatePaymentMethod = async () => {
    setBusy("update-pm");
    setError(null);
    setNotice(null);
    try {
      const res = await api.createPaymentMethodSetup();
      if (res.status === "ready" && res.checkout_url) {
        window.location.href = res.checkout_url;
        return;
      }
      setError(res.message || "Could not open payment method setup.");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not update payment method.");
    } finally {
      setBusy(null);
    }
  };

  const handleCancel = async () => {
    setBusy("cancel");
    setError(null);
    setNotice(null);
    try {
      await api.cancelSubscription();
      setConfirmingCancel(false);
      await loadData();
      setNotice("Subscription cancelled. You keep access until the end of your current period.");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not cancel subscription.");
    } finally {
      setBusy(null);
    }
  };

  const handleResume = async () => {
    setBusy("resume");
    setError(null);
    setNotice(null);
    try {
      await api.resumeSubscription();
      await loadData();
      setNotice("Subscription resumed.");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not resume subscription.");
    } finally {
      setBusy(null);
    }
  };

  if (!loading && !user) {
    return (
      <div className="flex min-h-screen flex-col items-center justify-center bg-[#050505] px-4 text-center text-white">
        <p className="text-lg font-bold tracking-[0.2em]">ROOMY</p>
        <h1 className="mt-4 text-xl font-semibold">Sign in to manage your wallet &amp; plan</h1>
        <Link
          href="/auth/login?next=/billing/manage"
          className="mt-6 inline-flex h-10 items-center rounded-md bg-[#7ee85a] px-5 text-sm font-semibold text-[#000001]"
        >
          Log in
        </Link>
      </div>
    );
  }

  const sub = data?.subscription;
  const pm = data?.payment_method ?? null;
  const hasActiveSub = Boolean(sub?.id && (sub.status === "active" || sub.status === "trialing"));
  const badgeLabel = sub?.cancel_at_period_end
    ? "Cancelling"
    : sub?.status === "trialing"
      ? "Trial"
      : sub?.plan_id === "pro"
        ? "Pro"
        : sub?.plan_id === "studio"
          ? "Studio"
          : "Starter";

  const periodText = (() => {
    if (!sub?.current_period_end) return "No renewal date scheduled";
    const d = new Date(sub.current_period_end);
    if (Number.isNaN(d.getTime())) return "No renewal date scheduled";
    const formatted = d.toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" });
    return sub.cancel_at_period_end
      ? `Ends ${formatted} · Reverts to Starter`
      : `Renews ${formatted}`;
  })();

  const monthlyLabel =
    sub && sub.amount_minor > 0 ? formatMinor(sub.amount_minor, sub.currency) : "£0.00";

  return (
    <div className="flex min-h-screen items-center justify-center bg-gradient-to-br from-[#0b1409] via-[#060606] to-[#0a0c0e] p-4 text-white sm:p-8">
      {/* Main Floating Split-Screen Card Shell */}
      <div className="grid w-full max-w-5xl overflow-hidden rounded-[28px] border border-white/10 bg-[#0d0d0d] shadow-[0_30px_100px_rgba(0,0,0,0.75)] lg:grid-cols-12">
        {/* LEFT PANEL: Clean Centered Wallet Actions */}
        <section className="flex flex-col justify-between p-6 sm:p-10 lg:col-span-5">
          <div>
            <Link
              href="/billing"
              className="inline-flex h-9 w-9 items-center justify-center rounded-xl border border-white/10 bg-white/5 text-white/75 transition hover:border-[#7ee85a]/50 hover:text-white"
              aria-label="Back to Plans"
            >
              <ArrowLeft className="h-4 w-4" />
            </Link>

            <div className="mt-6 flex flex-col items-center text-center">
              <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-[#7ee85a] text-lg font-black tracking-tight text-[#050505] shadow-[0_8px_24px_rgba(126,232,90,0.35)]">
                R
              </div>
              <h1 className="mt-4 text-xl font-bold tracking-tight text-white">
                Manage Wallet &amp; Plan
              </h1>
              <p className="mt-1 text-xs text-white/50">
                Live saved card, instant updates &amp; cancellation
              </p>
            </div>

            <div className="mt-7 space-y-3">
              <button
                type="button"
                disabled={busy !== null}
                onClick={() => void handleUpdatePaymentMethod()}
                className="flex h-12 w-full items-center justify-center gap-2 rounded-xl bg-[#7ee85a] text-sm font-semibold text-[#000001] shadow-[0_8px_28px_rgba(126,232,90,0.28)] transition hover:bg-[#94f073] disabled:opacity-50"
              >
                <CreditCard className="h-4 w-4" />
                {busy === "update-pm"
                  ? "Opening..."
                  : pm
                    ? "Update Payment Method"
                    : "Add Payment Method"}
              </button>

              <Link
                href="/billing"
                className="flex h-11 w-full items-center justify-center gap-2 rounded-xl border border-white/12 bg-[#121212] text-xs font-semibold text-white transition hover:border-[#7ee85a]/40 hover:bg-white/10"
              >
                <ArrowLeftRight className="h-4 w-4 text-[#7ee85a]" />
                Change Plan
              </Link>

              {hasActiveSub && !sub?.cancel_at_period_end && !confirmingCancel && (
                <button
                  type="button"
                  disabled={busy !== null}
                  onClick={() => setConfirmingCancel(true)}
                  className="flex h-11 w-full items-center justify-center gap-2 rounded-xl border border-red-400/25 bg-red-500/10 text-xs font-semibold text-red-300 transition hover:bg-red-500/15 disabled:opacity-50"
                >
                  <XCircle className="h-4 w-4" />
                  Cancel Subscription
                </button>
              )}

              {hasActiveSub && !sub?.cancel_at_period_end && confirmingCancel && (
                <div className="space-y-3 rounded-xl border border-red-400/40 bg-red-500/10 p-3.5 text-xs text-red-100">
                  <p>
                    Cancel now? You keep access until the end of your current period, then revert to RoomY Starter.
                  </p>
                  <div className="flex gap-2">
                    <button
                      type="button"
                      disabled={busy === "cancel"}
                      onClick={() => void handleCancel()}
                      className="h-9 flex-1 rounded-lg bg-red-500 text-xs font-semibold text-white hover:bg-red-400 disabled:opacity-50"
                    >
                      {busy === "cancel" ? "Cancelling..." : "Confirm Cancel"}
                    </button>
                    <button
                      type="button"
                      onClick={() => setConfirmingCancel(false)}
                      className="h-9 flex-1 rounded-lg border border-white/20 text-xs font-medium text-white hover:bg-white/10"
                    >
                      Keep Plan
                    </button>
                  </div>
                </div>
              )}

              {hasActiveSub && sub?.cancel_at_period_end && (
                <button
                  type="button"
                  disabled={busy !== null}
                  onClick={() => void handleResume()}
                  className="flex h-11 w-full items-center justify-center gap-2 rounded-xl border border-[#7ee85a]/40 bg-[#7ee85a]/10 text-xs font-semibold text-[#7ee85a] transition hover:bg-[#7ee85a]/20 disabled:opacity-50"
                >
                  <RotateCcw className="h-4 w-4" />
                  {busy === "resume" ? "Resuming..." : "Resume Subscription"}
                </button>
              )}

              {notice && (
                <div className="flex items-start gap-2 rounded-xl border border-[#7ee85a]/40 bg-[#7ee85a]/10 p-3 text-xs text-[#d2e6d1]">
                  <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-[#7ee85a]" />
                  <span>{notice}</span>
                </div>
              )}

              {error && (
                <div className="flex items-start gap-2 rounded-xl border border-red-400/40 bg-red-500/10 p-3 text-xs text-red-200">
                  <Info className="mt-0.5 h-4 w-4 shrink-0" />
                  <span>{error}</span>
                </div>
              )}
            </div>
          </div>

          {/* Minimal 3-step indicator matching reference */}
          <div className="mt-8 flex items-center justify-center gap-2">
            <span className="h-1 w-8 rounded-full bg-[#7ee85a]" />
            <span className="h-1 w-8 rounded-full bg-white/15" />
            <span className="h-1 w-8 rounded-full bg-white/15" />
          </div>
        </section>

        {/* RIGHT PANEL: Floating Live PaymentMethodCard + Overlapping Summary Cards */}
        <section className="relative flex flex-col items-center justify-center border-t border-white/10 bg-[#080908] p-6 sm:p-10 lg:col-span-7 lg:border-l lg:border-t-0">
          {/* Subtle decorative circular arc halo behind the card */}
          <div className="pointer-events-none absolute top-14 h-72 w-72 rounded-full border border-[#7ee85a]/25 sm:h-80 sm:w-80" />
          <div className="pointer-events-none absolute top-10 h-64 w-64 rounded-full bg-[#7ee85a]/10 blur-3xl" />

          <div className="relative z-10 w-full max-w-md">
            {/* Floating Live Card Preview */}
            <div className="relative mx-auto w-[92%] shadow-[0_24px_60px_rgba(0,0,0,0.65)]">
              <PaymentMethodCard
                paymentMethod={pm}
                holderFallback={user?.full_name || user?.email}
              />
            </div>

            {/* Stacked Summary Cards overlapping bottom edge of card */}
            <div className="relative z-20 -mt-5 space-y-2.5">
              <div className="flex items-center justify-between gap-3 rounded-xl border border-white/10 bg-[#121312]/95 px-4 py-3.5 shadow-lg backdrop-blur">
                <div className="flex min-w-0 items-center gap-3">
                  <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-[#7ee85a]/15 text-[#7ee85a]">
                    <Sparkles className="h-4 w-4" />
                  </div>
                  <div className="min-w-0">
                    <p className="truncate text-sm font-semibold text-white">
                      {fetching && !data ? "Loading plan..." : sub?.plan_name || "RoomY Starter"}
                    </p>
                    <p className="truncate text-[11px] text-white/45">
                      Status: <span className="capitalize">{badgeLabel}</span>
                    </p>
                  </div>
                </div>
                <span className="font-mono text-sm font-semibold text-white">{monthlyLabel}</span>
              </div>

              <div className="flex items-center justify-between gap-3 rounded-xl border border-white/10 bg-[#121312]/95 px-4 py-3.5 shadow-lg backdrop-blur">
                <div className="flex min-w-0 items-center gap-3">
                  <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-white/10 text-white/75">
                    <CalendarClock className="h-4 w-4" />
                  </div>
                  <div className="min-w-0">
                    <p className="truncate text-sm font-semibold text-white">Billing Cycle</p>
                    <p className="truncate text-[11px] text-white/45">{periodText}</p>
                  </div>
                </div>
                <span
                  className={`rounded-full border px-2.5 py-0.5 text-[10px] font-semibold uppercase tracking-wider ${
                    sub?.cancel_at_period_end
                      ? "border-amber-400/40 bg-amber-500/15 text-amber-200"
                      : "border-[#7ee85a]/35 bg-[#7ee85a]/15 text-[#7ee85a]"
                  }`}
                >
                  {badgeLabel}
                </span>
              </div>

              {/* Total Strip */}
              <div className="flex items-center justify-between rounded-xl border border-[#7ee85a]/30 bg-[#10180e] px-4 py-3.5">
                <div className="flex items-center gap-2.5 text-sm font-semibold text-[#7ee85a]">
                  <CreditCard className="h-4 w-4" />
                  <span>Monthly Total</span>
                </div>
                <span className="font-mono text-base font-bold text-[#7ee85a]">
                  {monthlyLabel}
                  <span className="ml-1 text-[11px] font-normal text-white/50">
                    {sub && sub.amount_minor > 0 ? "/mo" : "GBP"}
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
