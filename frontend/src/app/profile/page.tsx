/**
 * Profile & Settings page for RoomY Studio.
 *
 * Provides a two-column settings workspace covering account profile editing,
 * subscription & billing shortcuts, two-factor authentication (2FA), and
 * GDPR/CCPA privacy and data rights controls.
 */

"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import { ArrowLeft, CreditCard, Lock, Shield, User as UserIcon } from "lucide-react";
import { ProfileMenu } from "@/components/layout/ProfileMenu";
import { useAuth } from "@/components/layout/AuthProvider";
import { supabase } from "@/lib/supabase";
import { TwoFactorCard } from "@/components/layout/TwoFactorCard";
import { PrivacyDataCard } from "@/components/layout/PrivacyDataCard";

type SettingsSection = "account" | "billing" | "security" | "privacy";

const NAV_ITEMS: { id: SettingsSection; label: string; description: string; icon: React.ComponentType<{ className?: string }> }[] = [
  { id: "account", label: "Account", description: "Name, email & password", icon: UserIcon },
  { id: "billing", label: "Billing", description: "Plan & invoices", icon: CreditCard },
  { id: "security", label: "Security", description: "Two-factor auth", icon: Lock },
  { id: "privacy", label: "Privacy & Data", description: "Export, cookies & delete", icon: Shield },
];

/** Renders the redesigned Profile & Settings workspace with sidebar section navigation. */
export default function ProfilePage() {
  const { user, loading, refreshUser } = useAuth();
  const [section, setSection] = useState<SettingsSection>("account");
  const [fullName, setFullName] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [statusMsg, setStatusMsg] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (user) {
      setFullName(user.full_name);
    }
  }, [user]);

  /** Save updated display name and optional password change to Supabase Auth and public.profiles. */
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

  if (!loading && !user) {
    return (
      <div className="flex min-h-screen flex-col items-center justify-center bg-[#050505] px-4 text-center text-white">
        <p className="text-lg font-bold tracking-[0.2em]">ROOMY STUDIO</p>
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

  const planLabel = (user?.plan || "free").replace(/_/g, " ");
  const isActivePlan = user?.subscription_status === "active" || user?.subscription_status === "trialing";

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
          <span className="hidden text-sm font-bold tracking-[0.2em] text-white sm:block">ROOMY STUDIO</span>
        </div>
        <ProfileMenu />
      </header>

      <main className="mx-auto max-w-5xl px-4 py-10 sm:px-8">
        {/* Compact Identity Banner */}
        <div className="mb-8 flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-white/10 bg-gradient-to-r from-[#0e0e0e] via-[#10130f] to-[#0e0e0e] p-5 sm:p-6">
          <div className="flex items-center gap-4">
            <div className="h-14 w-14 overflow-hidden rounded-full bg-[#d2e6d1] text-center text-lg font-bold leading-[3.5rem] text-[#000001] ring-2 ring-[#7ee85a]/30">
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
              <p className="text-[11px] font-medium uppercase tracking-[0.2em] text-[#7ee85a]">Settings</p>
              <h1 className="text-xl font-semibold tracking-tight sm:text-2xl">
                {user?.full_name || "Profile & Settings"}
              </h1>
              <p className="text-xs text-white/55">{user?.email}</p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <span className="rounded-full border border-white/10 bg-white/5 px-3 py-1 text-xs font-medium capitalize text-white/90">
              {planLabel} plan
            </span>
            <span
              className={`rounded-full px-2.5 py-1 text-[11px] font-medium capitalize ${
                isActivePlan ? "bg-[#7ee85a]/15 text-[#7ee85a]" : "bg-white/10 text-white/55"
              }`}
            >
              {user?.subscription_status || "inactive"}
            </span>
          </div>
        </div>

        <div className="grid gap-6 md:grid-cols-[220px_1fr]">
          {/* Left Settings Navigation */}
          <nav aria-label="Settings sections" className="flex flex-row gap-2 overflow-x-auto pb-1 md:flex-col md:overflow-visible md:pb-0">
            {NAV_ITEMS.map((item) => {
              const Icon = item.icon;
              const active = section === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setSection(item.id)}
                  className={`flex shrink-0 items-center gap-3 rounded-xl border px-3.5 py-2.5 text-left transition md:w-full ${
                    active
                      ? "border-[#7ee85a]/40 bg-[#7ee85a]/10 text-white"
                      : "border-transparent bg-[#0e0e0e]/60 text-white/60 hover:border-white/10 hover:bg-[#121212] hover:text-white"
                  }`}
                >
                  <Icon className={`h-4 w-4 shrink-0 ${active ? "text-[#7ee85a]" : "text-white/45"}`} />
                  <div className="min-w-0">
                    <p className="text-xs font-semibold leading-tight">{item.label}</p>
                    <p className="hidden truncate text-[10px] text-white/45 md:block">{item.description}</p>
                  </div>
                </button>
              );
            })}
          </nav>

          {/* Right Active Section Panel */}
          <div className="min-w-0 space-y-6">
            {section === "account" && (
              <form
                onSubmit={handleSave}
                className="space-y-5 rounded-2xl border border-white/10 bg-[#0e0e0e] p-6"
              >
                <div className="border-b border-white/10 pb-4">
                  <h2 className="text-lg font-semibold">Account Details</h2>
                  <p className="mt-0.5 text-xs text-white/55">
                    Manage your public display name and login password.
                  </p>
                </div>

                {statusMsg && (
                  <div className="rounded-lg border border-emerald-400/40 bg-emerald-500/10 px-3 py-2 text-xs text-emerald-200">
                    {statusMsg}
                  </div>
                )}
                {errorMsg && (
                  <div className="rounded-lg border border-rose-400/40 bg-rose-500/10 px-3 py-2 text-xs text-rose-200">
                    {errorMsg}
                  </div>
                )}

                <div className="grid gap-4 sm:grid-cols-2">
                  <div className="space-y-1.5">
                    <label className="text-xs font-medium text-white/80" htmlFor="fullName">
                      Full name
                    </label>
                    <input
                      id="fullName"
                      type="text"
                      value={fullName}
                      onChange={(e) => setFullName(e.target.value)}
                      className="h-10 w-full rounded-lg border border-white/15 bg-[#151515] px-3 text-sm text-white outline-none transition focus:border-[#7ee85a]"
                    />
                  </div>
                  <div className="space-y-1.5">
                    <label className="text-xs font-medium text-white/80" htmlFor="emailReadonly">
                      Email address
                    </label>
                    <input
                      id="emailReadonly"
                      type="email"
                      value={user?.email || ""}
                      disabled
                      className="h-10 w-full cursor-not-allowed rounded-lg border border-white/10 bg-[#121212] px-3 text-sm text-white/50 outline-none"
                    />
                  </div>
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
                    className="h-10 w-full rounded-lg border border-white/15 bg-[#151515] px-3 text-sm text-white placeholder-white/35 outline-none transition focus:border-[#7ee85a] sm:max-w-sm"
                  />
                </div>

                <div className="flex items-center justify-end border-t border-white/10 pt-4">
                  <button
                    type="submit"
                    disabled={saving}
                    className="h-9 rounded-lg bg-[#7ee85a] px-5 text-xs font-semibold text-[#000001] transition hover:bg-[#94f073] disabled:opacity-50"
                  >
                    {saving ? "Saving..." : "Save changes"}
                  </button>
                </div>
              </form>
            )}

            {section === "billing" && (
              <div className="space-y-5 rounded-2xl border border-white/10 bg-[#0e0e0e] p-6">
                <div className="border-b border-white/10 pb-4">
                  <h2 className="text-lg font-semibold">Subscription &amp; Billing</h2>
                  <p className="mt-0.5 text-xs text-white/55">
                    Upgrade your plan, manage seats, or view Stripe invoices and payment methods.
                  </p>
                </div>

                <div className="grid gap-3 sm:grid-cols-2">
                  <div className="rounded-xl border border-white/10 bg-[#141414] p-4">
                    <p className="text-[11px] uppercase tracking-wider text-white/45">Current Plan</p>
                    <p className="mt-1 text-lg font-semibold capitalize text-white">{planLabel}</p>
                  </div>
                  <div className="rounded-xl border border-white/10 bg-[#141414] p-4">
                    <p className="text-[11px] uppercase tracking-wider text-white/45">Status</p>
                    <p className={`mt-1 text-lg font-semibold capitalize ${isActivePlan ? "text-[#7ee85a]" : "text-white/80"}`}>
                      {user?.subscription_status || "inactive"}
                    </p>
                  </div>
                </div>

                <div className="flex flex-wrap gap-3 border-t border-white/10 pt-4">
                  <Link
                    href="/billing"
                    className="inline-flex h-9 items-center rounded-lg bg-[#7ee85a] px-4 text-xs font-semibold text-[#000001] transition hover:bg-[#94f073]"
                  >
                    Manage Plan
                  </Link>
                  <Link
                    href="/billing/manage"
                    className="inline-flex h-9 items-center rounded-lg border border-white/15 px-4 text-xs font-medium text-white transition hover:bg-white/10"
                  >
                    Billing Portal
                  </Link>
                </div>
              </div>
            )}

            {section === "security" && <TwoFactorCard />}

            {section === "privacy" && <PrivacyDataCard />}
          </div>
        </div>
      </main>
    </div>
  );
}
