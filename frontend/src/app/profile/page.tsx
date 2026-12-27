"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import { ArrowLeft, CreditCard, Info } from "lucide-react";
import { ProfileMenu } from "@/components/layout/ProfileMenu";
import { useAuth } from "@/components/layout/AuthProvider";
import { supabase } from "@/lib/supabase";
import { openBillingPortal } from "@/lib/stripe";
import { TwoFactorCard } from "@/components/layout/TwoFactorCard";

export default function ProfilePage() {
  const { user, loading, refreshUser } = useAuth();
  const [fullName, setFullName] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [statusMsg, setStatusMsg] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [billingMsg, setBillingMsg] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (user) {
      setFullName(user.full_name);
    }
  }, [user]);

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!supabase || !user) return;
    setStatusMsg(null);
    setErrorMsg(null);
    setSaving(true);
    try {
      const cleanedName = fullName.trim();
      const { error: authErr } = await supabase.auth.updateUser({
        data: { full_name: cleanedName },
        ...(newPassword ? { password: newPassword } : {}),
      });
      if (authErr) throw authErr;

      // Sync display name into public.profiles
      const { error: profErr } = await supabase
        .from("profiles")
        .update({ full_name: cleanedName })
        .eq("id", user.id);
      if (profErr) throw profErr;

      setNewPassword("");
      await refreshUser();
      setStatusMsg("Profile saved.");
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "Failed to save profile.");
    } finally {
      setSaving(false);
    }
  };

  const handleOpenPortal = async () => {
    setBillingMsg(null);
    try {
      const res = await openBillingPortal();
      if (!res.redirected) setBillingMsg(res.message);
    } catch (err) {
      setBillingMsg(err instanceof Error ? err.message : "Unable to open billing portal.");
    }
  };

  if (!loading && !user) {
    return (
      <div className="flex min-h-screen flex-col items-center justify-center bg-[#050505] px-4 text-center text-white">
        <p className="text-lg font-bold tracking-[0.2em]">ROOMY</p>
        <h1 className="mt-4 text-xl font-semibold">Sign in to manage your profile</h1>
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

      <main className="mx-auto max-w-2xl space-y-6 px-4 py-10 sm:px-8">
        <div>
          <p className="text-xs uppercase tracking-[0.2em] text-[#7ee85a]">Account</p>
          <h1 className="mt-1 text-3xl font-semibold tracking-tight">Profile &amp; Settings</h1>
          <p className="mt-1 text-sm text-white/55">
            Update your name, password, and subscription settings directly in Supabase.
          </p>
        </div>

        <form
          onSubmit={handleSave}
          className="space-y-5 rounded-2xl border border-white/10 bg-[#0e0e0e] p-6"
        >
          <div className="flex items-center gap-4 border-b border-white/10 pb-5">
            <div className="h-12 w-12 overflow-hidden rounded-full bg-[#d2e6d1] text-center text-base font-bold leading-[3rem] text-[#000001]">
              {user?.avatar_url ? (
                <img
                  src={user.avatar_url}
                  alt={user.full_name}
                  referrerPolicy="no-referrer"
                  className="h-full w-full object-cover"
                />
              ) : (
                (user?.full_name || "R").slice(0, 2).toUpperCase()
              )}
            </div>
            <div>
              <p className="text-sm font-semibold">{user?.full_name}</p>
              <p className="text-xs text-white/50">{user?.email}</p>
            </div>
          </div>

          {statusMsg && (
            <div className="rounded-lg border border-emerald-400/40 bg-emerald-500/10 px-3 py-2 text-sm text-emerald-200">
              {statusMsg}
            </div>
          )}
          {errorMsg && (
            <div className="rounded-lg border border-rose-400/40 bg-rose-500/10 px-3 py-2 text-sm text-rose-200">
              {errorMsg}
            </div>
          )}

          <div className="space-y-1.5">
            <label className="text-xs font-medium text-white/80" htmlFor="fullName">
              Full name
            </label>
            <input
              id="fullName"
              type="text"
              value={fullName}
              onChange={(e) => setFullName(e.target.value)}
              className="h-11 w-full rounded-md border border-white/15 bg-[#161616] px-3 text-sm text-white outline-none focus:border-[#7ee85a]"
            />
          </div>

          <div className="space-y-1.5">
            <label className="text-xs font-medium text-white/80" htmlFor="newPassword">
              New password (optional)
            </label>
            <input
              id="newPassword"
              type="password"
              minLength={8}
              value={newPassword}
              onChange={(e) => setNewPassword(e.target.value)}
              placeholder="Min 8 characters"
              className="h-11 w-full rounded-md border border-white/15 bg-[#161616] px-3 text-sm text-white placeholder-white/35 outline-none focus:border-[#7ee85a]"
            />
          </div>

          <button
            type="submit"
            disabled={saving}
            className="h-10 rounded-md bg-[#7ee85a] px-5 text-xs font-semibold text-[#000001] transition hover:bg-[#94f073] disabled:opacity-50"
          >
            {saving ? "Saving..." : "Save changes"}
          </button>
        </form>

        <div className="space-y-4 rounded-2xl border border-white/10 bg-[#0e0e0e] p-6">
          <div className="flex items-center gap-2">
            <CreditCard className="h-5 w-5 text-[#7ee85a]" />
            <h2 className="text-lg font-semibold">Subscription &amp; Billing</h2>
          </div>
          <p className="text-xs text-white/60">
            Current plan: <span className="font-medium capitalize text-white">{user?.plan || "free"}</span>{" "}
            · Status: <span className="capitalize text-white/80">{user?.subscription_status || "inactive"}</span>
          </p>
          {billingMsg && (
            <div className="flex items-start gap-2 rounded-lg border border-amber-400/40 bg-amber-500/10 p-3 text-xs text-amber-200">
              <Info className="mt-0.5 h-4 w-4 shrink-0" />
              <span>{billingMsg}</span>
            </div>
          )}
          <div className="flex flex-wrap gap-3">
            <Link
              href="/billing"
              className="inline-flex h-9 items-center rounded-md bg-[#7ee85a] px-4 text-xs font-semibold text-[#000001] hover:bg-[#94f073]"
            >
              Manage Plan
            </Link>
            <button
              type="button"
              onClick={handleOpenPortal}
              className="inline-flex h-9 items-center rounded-md border border-white/15 px-4 text-xs font-medium text-white hover:bg-white/10"
            >
              Stripe Portal
            </button>
          </div>
        </div>

        <TwoFactorCard />
      </main>
    </div>
  );
}
