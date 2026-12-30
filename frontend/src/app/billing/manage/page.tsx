"use client";

import React, { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { ArrowLeftRight, Check, CreditCard, Info, RotateCcw, X, XCircle } from "lucide-react";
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
  const [tab, setTab] = useState<"payment" | "plan">("payment");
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
      setNotice("Subscription cancelled. Access continues until the end of the current period.");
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
      <div className="flex min-h-screen items-center justify-center bg-[#1e1e1e] px-4 text-white">
        <div className="w-full max-w-sm rounded-2xl border border-white/10 bg-[#111111] p-6 text-center">
          <p className="text-sm font-bold tracking-[0.2em]">ROOMY STUDIO</p>
          <h1 className="mt-4 text-lg font-semibold">Sign in to manage billing</h1>
          <Link
            href="/auth/login?next=/billing/manage"
            className="mt-5 inline-flex h-10 w-full items-center justify-center rounded-xl bg-[#7ee85a] text-sm font-semibold text-[#050505]"
          >
            Log in
          </Link>
        </div>
      </div>
    );
  }

  const sub = data?.subscription;
  const pm = data?.payment_method ?? null;
  const hasActiveSub = Boolean(sub?.id && (sub.status === "active" || sub.status === "trialing"));
  const effectivePlanName = (() => {
    const raw = user?.plan || sub?.plan_id || "free";
    if (raw === "team_plus") return "RoomY Team Plus";
    if (raw === "team") return "RoomY Team Studio";
    if (raw === "studio") return "RoomY Studio";
    if (raw === "pro") return "RoomY Pro";
    return sub?.plan_name || "RoomY Starter";
  })();
  const badgeLabel = sub?.cancel_at_period_end
    ? "Cancelling"
    : user?.subscription_status?.toLowerCase().includes("seat")
      ? user.subscription_status
      : sub?.status === "trialing"
        ? "Trial"
        : hasActiveSub || (user?.plan && user.plan !== "free" && user.subscription_status === "active")
          ? "Active"
          : "Starter";

  const periodText = (() => {
    if (!sub?.current_period_end) return "No renewal date";
    const d = new Date(sub.current_period_end);
    if (Number.isNaN(d.getTime())) return "No renewal date";
    const formatted = d.toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" });
    return sub.cancel_at_period_end ? `Ends ${formatted}` : `Renews ${formatted}`;
  })();

  const monthlyLabel =
    sub && sub.amount_minor > 0 ? formatMinor(sub.amount_minor, sub.currency) : "£0";

  return (
    <div className="flex min-h-screen items-center justify-center bg-[#1e1e1e] p-4 text-white">
      <div className="w-full max-w-[460px] rounded-2xl border border-white/[0.08] bg-[#111111] p-6 shadow-2xl">
        {/* Header Row */}
        <div className="flex items-center justify-between">
          <h1 className="text-base font-semibold tracking-tight text-white">Billing Details</h1>
          <Link
            href="/billing"
            aria-label="Close billing details"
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
          <span className="shrink-0 text-xs text-white/45">{periodText}</span>
        </div>

        {/* Plan Hero Row (no currency display on /billing/manage) */}
        <div className="mt-5 flex items-center justify-between gap-3">
          <div>
            <p className="text-xl font-semibold text-white">
              {fetching && !data && !user ? "—" : effectivePlanName}
            </p>
            <p className="mt-0.5 text-xs text-white/50">
              Manage your subscription or payment method
            </p>
          </div>
          <span
            className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-[11px] font-medium capitalize ${
              sub?.cancel_at_period_end
                ? "bg-amber-500/15 text-amber-200"
                : "bg-[#1a2e14] text-[#7ee85a]"
            }`}
          >
            <Check className="h-3 w-3" />
            {badgeLabel}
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
            Payment Method
          </button>
          <button
            type="button"
            onClick={() => setTab("plan")}
            className={`h-8 rounded-lg text-xs font-medium transition ${
              tab === "plan" ? "bg-[#2a2a2c] text-white shadow-sm" : "text-white/50 hover:text-white/80"
            }`}
          >
            Subscription
          </button>
        </div>

        {/* Tab Body */}
        <div className="mt-4 space-y-4">
          {tab === "payment" ? (
            <>
              <PaymentMethodCard
                paymentMethod={pm}
                holderFallback={user?.full_name || user?.email}
              />
              <button
                type="button"
                disabled={busy !== null}
                onClick={() => void handleUpdatePaymentMethod()}
                className="flex h-11 w-full items-center justify-center gap-2 rounded-xl bg-[#7ee85a] text-sm font-semibold text-[#050505] transition hover:bg-[#94f073] disabled:opacity-50"
              >
                <CreditCard className="h-4 w-4" />
                {busy === "update-pm"
                  ? "Opening..."
                  : pm
                    ? "Update Payment Method"
                    : "Add Payment Method"}
              </button>
            </>
          ) : (
            <div className="space-y-4 rounded-xl border border-white/[0.06] bg-[#171717] p-4">
              <div className="space-y-3 text-sm">
                <div>
                  <p className="text-[11px] text-white/45">Plan</p>
                  <p className="mt-0.5 font-medium text-white">{effectivePlanName}</p>
                </div>
                <div>
                  <p className="text-[11px] text-white/45">Status</p>
                  <p className="mt-0.5 font-medium capitalize text-white">
                    {user?.subscription_status || sub?.status || "inactive"}
                  </p>
                </div>
                <div>
                  <p className="text-[11px] text-white/45">Billing Cycle</p>
                  <p className="mt-0.5 font-medium text-white">{periodText}</p>
                </div>
              </div>

              <div className="space-y-2 border-t border-white/[0.06] pt-3">
                <Link
                  href="/billing"
                  className="flex h-10 w-full items-center justify-center gap-2 rounded-xl border border-white/10 bg-[#222224] text-xs font-semibold text-white transition hover:bg-[#2c2c2f]"
                >
                  <ArrowLeftRight className="h-3.5 w-3.5 text-[#7ee85a]" />
                  Change Plan
                </Link>

                {hasActiveSub && !sub?.cancel_at_period_end && !confirmingCancel && (
                  <button
                    type="button"
                    disabled={busy !== null}
                    onClick={() => setConfirmingCancel(true)}
                    className="flex h-10 w-full items-center justify-center gap-2 rounded-xl border border-red-400/25 bg-red-500/10 text-xs font-semibold text-red-300 transition hover:bg-red-500/15 disabled:opacity-50"
                  >
                    <XCircle className="h-3.5 w-3.5" />
                    Cancel Subscription
                  </button>
                )}

                {hasActiveSub && !sub?.cancel_at_period_end && confirmingCancel && (
                  <div className="space-y-2.5 rounded-xl border border-red-400/35 bg-red-500/10 p-3 text-xs text-red-100">
                    <p>
                      Cancel now? You keep access until the end of your current period, then revert to Starter.
                    </p>
                    <div className="flex gap-2">
                      <button
                        type="button"
                        disabled={busy === "cancel"}
                        onClick={() => void handleCancel()}
                        className="h-8 flex-1 rounded-lg bg-red-500 text-xs font-semibold text-white hover:bg-red-400 disabled:opacity-50"
                      >
                        {busy === "cancel" ? "Cancelling..." : "Confirm"}
                      </button>
                      <button
                        type="button"
                        onClick={() => setConfirmingCancel(false)}
                        className="h-8 flex-1 rounded-lg border border-white/20 text-xs text-white hover:bg-white/10"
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
                    className="flex h-10 w-full items-center justify-center gap-2 rounded-xl border border-[#7ee85a]/40 bg-[#7ee85a]/10 text-xs font-semibold text-[#7ee85a] transition hover:bg-[#7ee85a]/20 disabled:opacity-50"
                  >
                    <RotateCcw className="h-3.5 w-3.5" />
                    {busy === "resume" ? "Resuming..." : "Resume Subscription"}
                  </button>
                )}
              </div>
            </div>
          )}

          {notice && (
            <div className="flex items-start gap-2 rounded-xl border border-[#7ee85a]/35 bg-[#7ee85a]/10 p-3 text-xs text-[#d2e6d1]">
              <Check className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[#7ee85a]" />
              <span>{notice}</span>
            </div>
          )}

          {error && (
            <div className="flex items-start gap-2 rounded-xl border border-red-400/35 bg-red-500/10 p-3 text-xs text-red-200">
              <Info className="mt-0.5 h-3.5 w-3.5 shrink-0" />
              <span>{error}</span>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
