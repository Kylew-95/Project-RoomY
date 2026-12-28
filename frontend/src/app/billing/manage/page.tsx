"use client";

import React, { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { ArrowLeft, ArrowLeftRight, CheckCircle2, CreditCard, Info, RotateCcw, XCircle } from "lucide-react";
import { ProfileMenu } from "@/components/layout/ProfileMenu";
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
  if (!Number.isFinite(amountMinor) || amountMinor <= 0) return "£0";
  const sym = currency.toUpperCase() === "GBP" ? "£" : `${currency.toUpperCase()} `;
  const major = amountMinor / 100;
  return `${sym}${Number.isInteger(major) ? major : major.toFixed(2)}`;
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
        <h1 className="mt-4 text-xl font-semibold">Sign in to manage your cards &amp; plan</h1>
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
          : "Free";

  const periodText = (() => {
    if (!sub?.current_period_end) return null;
    const d = new Date(sub.current_period_end);
    if (Number.isNaN(d.getTime())) return null;
    const formatted = d.toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" });
    return sub.cancel_at_period_end
      ? `Ends on ${formatted} · Reverts to Starter`
      : `Renews on ${formatted}`;
  })();

  return (
    <div className="min-h-screen bg-[#050505] text-white">
      <header className="flex h-16 items-center justify-between border-b border-white/10 bg-[#080808] px-4 sm:px-8">
        <div className="flex items-center gap-4">
          <Link
            href="/billing"
            className="inline-flex items-center gap-2 text-xs font-medium text-white/65 transition hover:text-white"
          >
            <ArrowLeft className="h-4 w-4" />
            Back to Plans
          </Link>
          <span className="hidden h-4 w-px bg-white/15 sm:block" />
          <span className="hidden text-sm font-bold tracking-[0.2em] text-white sm:block">ROOMY</span>
        </div>
        <ProfileMenu />
      </header>

      <main className="mx-auto max-w-xl space-y-5 px-4 py-10 sm:px-6">
        <div>
          <p className="text-[11px] font-medium uppercase tracking-[0.2em] text-[#7ee85a]">
            Manage Subscription &amp; Cards
          </p>
          <h1 className="mt-1 text-2xl font-semibold tracking-tight">Your wallet &amp; active plan</h1>
          <p className="mt-1 text-xs text-white/55">
            Live payment method, instant renewal control, and one-click cancellation.
          </p>
        </div>

        {/* 1. Single Live Bank / Wallet Card */}
        <PaymentMethodCard
          paymentMethod={pm}
          holderFallback={user?.full_name || user?.email}
        />

        <button
          type="button"
          disabled={busy !== null}
          onClick={() => void handleUpdatePaymentMethod()}
          className="flex h-12 w-full items-center justify-center gap-2 rounded-xl bg-[#7ee85a] text-sm font-semibold text-[#000001] transition hover:bg-[#94f073] disabled:opacity-50"
        >
          <CreditCard className="h-4 w-4" />
          {busy === "update-pm"
            ? "Opening..."
            : pm
              ? "Update Payment Method"
              : "Add Payment Method"}
        </button>

        {/* 2. Active Plan Card */}
        <section className="space-y-4 rounded-2xl border border-white/10 bg-[#0e0e0e] p-5">
          <div className="flex items-center justify-between gap-2">
            <h2 className="text-sm font-semibold text-white">Active Plan</h2>
            <span
              className={`rounded-full border px-2.5 py-0.5 text-[10px] font-semibold uppercase tracking-wider ${
                sub?.cancel_at_period_end
                  ? "border-amber-400/40 bg-amber-500/15 text-amber-200"
                  : "border-[#7ee85a]/40 bg-[#7ee85a]/15 text-[#7ee85a]"
              }`}
            >
              {badgeLabel}
            </span>
          </div>

          {fetching && !data ? (
            <p className="text-xs text-white/50">Loading live plan details…</p>
          ) : (
            <div>
              <p className="text-lg font-bold text-white">
                {sub?.plan_name || "RoomY Starter"}
                {sub && sub.amount_minor > 0
                  ? ` · ${formatMinor(sub.amount_minor, sub.currency)}/mo`
                  : ""}
              </p>
              {periodText && <p className="mt-0.5 text-xs text-white/55">{periodText}</p>}
            </div>
          )}

          <div className="space-y-2.5 pt-1">
            <Link
              href="/billing"
              className="flex h-11 w-full items-center justify-center gap-2 rounded-xl border border-white/15 bg-white/5 text-xs font-semibold text-white transition hover:bg-white/10"
            >
              <ArrowLeftRight className="h-4 w-4 text-[#7ee85a]" />
              Change Plan
            </Link>

            {hasActiveSub && !sub?.cancel_at_period_end && !confirmingCancel && (
              <button
                type="button"
                disabled={busy !== null}
                onClick={() => setConfirmingCancel(true)}
                className="flex h-11 w-full items-center justify-center gap-2 rounded-xl border border-red-400/30 bg-red-500/10 text-xs font-semibold text-red-300 transition hover:bg-red-500/15 disabled:opacity-50"
              >
                <XCircle className="h-4 w-4" />
                Cancel Subscription
              </button>
            )}

            {hasActiveSub && !sub?.cancel_at_period_end && confirmingCancel && (
              <div className="space-y-3 rounded-xl border border-red-400/40 bg-red-500/10 p-3.5 text-xs text-red-100">
                <p>
                  Cancel your subscription? You&apos;ll keep full access until the end of your current period, then revert to RoomY Starter.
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
          </div>
        </section>

        {notice && (
          <div className="flex items-start gap-2 rounded-xl border border-[#7ee85a]/40 bg-[#7ee85a]/10 p-3.5 text-xs text-[#d2e6d1]">
            <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-[#7ee85a]" />
            <span>{notice}</span>
          </div>
        )}

        {error && (
          <div className="flex items-start gap-2 rounded-xl border border-red-400/40 bg-red-500/10 p-3.5 text-xs text-red-200">
            <Info className="mt-0.5 h-4 w-4 shrink-0" />
            <span>{error}</span>
          </div>
        )}
      </main>
    </div>
  );
}
