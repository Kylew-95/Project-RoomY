/**
 * Protected RoomY Studio Admin Dashboard (`/admin`).
 *
 * Allows allowlisted operators (configured via `ADMIN_EMAILS` on the backend)
 * to monitor live platform metrics, search customer accounts, grant bonus AI
 * credits, override plan tiers or update Stripe subscription seat quantities,
 * and inspect recent PII-redacted security audit logs.
 */

"use client";

import React, { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import {
  ArrowLeft,
  CreditCard,
  FolderKanban,
  RefreshCw,
  Search,
  ShieldAlert,
  Sparkles,
  Users,
} from "lucide-react";
import { useAuth } from "@/components/layout/AuthProvider";
import { api } from "@/lib/api";

interface AdminUserRow {
  id: string;
  email: string;
  full_name: string;
  plan: string;
  subscription_status: string;
  stripe_customer_id: string | null;
  stripe_subscription_id: string | null;
  ai_credits_used: number;
  bonus_ai_credits: number;
  uploads_used: number;
  created_at: string;
  updated_at: string;
}

interface AdminAuditLog {
  id: string;
  user_id: string | null;
  action: string;
  metadata: Record<string, unknown>;
  created_at: string;
}

/** Renders the operator Admin Dashboard guarded by backend ADMIN_EMAILS authorization. */
export default function AdminDashboardPage() {
  const { user, loading: authLoading } = useAuth();
  const [metrics, setMetrics] = useState<{
    total_users: number;
    active_paid: number;
    total_projects: number;
    total_ai_credits_used: number;
    total_bonus_credits: number;
  } | null>(null);
  const [users, setUsers] = useState<AdminUserRow[]>([]);
  const [logs, setLogs] = useState<AdminAuditLog[]>([]);
  const [search, setSearch] = useState("");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [toast, setToast] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [seatDrafts, setSeatDrafts] = useState<Record<string, string>>({});

  /** Fetch live overview metrics, audit logs, and filtered customer list. */
  const loadData = useCallback(async (query = "") => {
    setLoading(true);
    setError(null);
    try {
      const [overview, list] = await Promise.all([
        api.adminOverview(),
        api.adminListUsers(query),
      ]);
      setMetrics(overview.metrics);
      setLogs(overview.audit_logs);
      setUsers(list);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not load admin dashboard.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (!authLoading && user) {
      void loadData();
    } else if (!authLoading && !user) {
      setLoading(false);
    }
  }, [authLoading, user, loadData]);

  /** Grant or revoke bonus AI credits for a specific user. */
  const handleCredits = async (userId: string, delta: number) => {
    setBusyId(userId);
    setToast(null);
    try {
      const res = await api.adminAdjustCredits(userId, delta);
      setUsers((prev) =>
        prev.map((u) => (u.id === userId ? { ...u, bonus_ai_credits: res.bonus_ai_credits } : u))
      );
      setToast(`Updated bonus credits to ${res.bonus_ai_credits}.`);
    } catch (err) {
      setToast(err instanceof Error ? err.message : "Failed to update credits.");
    } finally {
      setBusyId(null);
    }
  };

  /** Override a user's plan/status and optionally update their Stripe seat quantity. */
  const handlePlanChange = async (row: AdminUserRow, nextPlan: string, nextStatus = "active") => {
    setBusyId(row.id);
    setToast(null);
    const rawSeats = seatDrafts[row.id];
    const parsedSeats = rawSeats ? Math.max(1, Math.min(500, Math.round(Number(rawSeats)))) : undefined;
    try {
      const res = await api.adminUpdatePlan(row.id, {
        plan: nextPlan,
        subscription_status: nextStatus,
        stripe_seats: parsedSeats && Number.isFinite(parsedSeats) ? parsedSeats : undefined,
      });
      setUsers((prev) =>
        prev.map((u) =>
          u.id === row.id ? { ...u, plan: res.plan, subscription_status: res.subscription_status } : u
        )
      );
      setToast(res.message);
    } catch (err) {
      setToast(err instanceof Error ? err.message : "Failed to update plan.");
    } finally {
      setBusyId(null);
    }
  };

  if (!authLoading && !user) {
    return (
      <div className="flex min-h-screen flex-col items-center justify-center bg-[#050505] px-4 text-center text-white">
        <ShieldAlert className="h-8 w-8 text-[#7ee85a]" />
        <h1 className="mt-3 text-xl font-semibold">Admin Dashboard</h1>
        <p className="mt-1 text-sm text-white/55">Sign in with an allowlisted operator account to continue.</p>
        <Link
          href="/auth/login?next=/admin"
          className="mt-5 inline-flex h-10 items-center rounded-md bg-[#7ee85a] px-5 text-sm font-semibold text-[#000001]"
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
            Dashboard
          </Link>
          <span className="h-4 w-px bg-white/15" />
          <span className="text-sm font-bold tracking-[0.2em] text-[#7ee85a]">ROOMY ADMIN</span>
        </div>
        <button
          type="button"
          onClick={() => void loadData(search)}
          className="inline-flex h-8 items-center gap-1.5 rounded-md border border-white/15 px-3 text-xs text-white/80 hover:bg-white/10"
        >
          <RefreshCw className={`h-3.5 w-3.5 ${loading ? "animate-spin" : ""}`} />
          Refresh
        </button>
      </header>

      <main className="mx-auto max-w-6xl space-y-6 px-4 py-8 sm:px-8">
        {toast && (
          <div className="rounded-lg border border-[#7ee85a]/40 bg-[#7ee85a]/10 px-4 py-2.5 text-xs text-[#7ee85a]">
            {toast}
          </div>
        )}

        {error ? (
          <div className="rounded-2xl border border-rose-500/40 bg-rose-950/20 p-6 text-sm text-rose-200">
            <div className="flex items-center gap-2 font-semibold">
              <ShieldAlert className="h-5 w-5" />
              Access Denied
            </div>
            <p className="mt-2 text-xs text-rose-200/80">{error}</p>
            <p className="mt-3 text-xs text-white/55">
              Set <code className="rounded bg-white/10 px-1.5 py-0.5 text-white">ADMIN_EMAILS</code> on your
              Railway/backend environment to a comma-separated list of authorized operator emails (e.g.{" "}
              <code className="rounded bg-white/10 px-1.5 py-0.5 text-white">{user?.email || "you@example.com"}</code>).
            </p>
          </div>
        ) : (
          <>
            {/* KPI Summary Row */}
            <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
              {[
                { label: "Total Users", value: metrics?.total_users ?? "—", icon: Users },
                { label: "Active Paid", value: metrics?.active_paid ?? "—", icon: CreditCard },
                { label: "Total Projects", value: metrics?.total_projects ?? "—", icon: FolderKanban },
                { label: "AI Credits Used", value: metrics?.total_ai_credits_used ?? "—", icon: Sparkles },
              ].map((kpi) => {
                const Icon = kpi.icon;
                return (
                  <div key={kpi.label} className="rounded-2xl border border-white/10 bg-[#0e0e0e] p-5">
                    <div className="flex items-center justify-between text-white/50">
                      <span className="text-xs font-medium">{kpi.label}</span>
                      <Icon className="h-4 w-4 text-[#7ee85a]" />
                    </div>
                    <p className="mt-2 text-2xl font-bold">{kpi.value}</p>
                  </div>
                );
              })}
            </div>

            {/* Customer Accounts Table */}
            <section className="rounded-2xl border border-white/10 bg-[#0e0e0e] p-5">
              <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
                <h2 className="text-base font-semibold">Customers, Seats &amp; Credits</h2>
                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    void loadData(search);
                  }}
                  className="flex items-center gap-2"
                >
                  <div className="relative">
                    <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-white/40" />
                    <input
                      type="text"
                      value={search}
                      onChange={(e) => setSearch(e.target.value)}
                      placeholder="Search email or name..."
                      className="h-8 w-56 rounded-md border border-white/15 bg-[#151515] pl-8 pr-3 text-xs text-white outline-none focus:border-[#7ee85a]"
                    />
                  </div>
                  <button
                    type="submit"
                    className="h-8 rounded-md bg-white/10 px-3 text-xs font-medium hover:bg-white/20"
                  >
                    Filter
                  </button>
                </form>
              </div>

              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead className="border-b border-white/10 text-[10px] uppercase tracking-wider text-white/45">
                    <tr>
                      <th className="py-2 pr-3">Customer</th>
                      <th className="py-2 pr-3">Plan / Status</th>
                      <th className="py-2 pr-3">AI Credits</th>
                      <th className="py-2 pr-3">Adjust Credits</th>
                      <th className="py-2">Plan / Stripe Seats</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-white/5">
                    {users.length === 0 ? (
                      <tr>
                        <td colSpan={5} className="py-6 text-center text-white/45">
                          {loading ? "Loading accounts..." : "No matching users found."}
                        </td>
                      </tr>
                    ) : (
                      users.map((u) => (
                        <tr key={u.id} className="align-middle">
                          <td className="py-3 pr-3">
                            <p className="font-medium text-white">{u.full_name || "Member"}</p>
                            <p className="text-[11px] text-white/50">{u.email}</p>
                          </td>
                          <td className="py-3 pr-3">
                            <span className="rounded-full bg-white/10 px-2 py-0.5 text-[10px] font-medium capitalize">
                              {u.plan}
                            </span>{" "}
                            <span className="text-[10px] text-white/50">{u.subscription_status}</span>
                          </td>
                          <td className="py-3 pr-3 text-white/80">
                            {u.ai_credits_used} used · <strong className="text-[#7ee85a]">{u.bonus_ai_credits} bonus</strong>
                          </td>
                          <td className="py-3 pr-3">
                            <div className="flex items-center gap-1">
                              {[10, 50, 100].map((amt) => (
                                <button
                                  key={amt}
                                  type="button"
                                  disabled={busyId === u.id}
                                  onClick={() => void handleCredits(u.id, amt)}
                                  className="rounded border border-[#7ee85a]/35 bg-[#7ee85a]/10 px-2 py-0.5 text-[10px] font-medium text-[#7ee85a] hover:bg-[#7ee85a] hover:text-[#000001] disabled:opacity-40"
                                >
                                  +{amt}
                                </button>
                              ))}
                            </div>
                          </td>
                          <td className="py-3">
                            <div className="flex flex-wrap items-center gap-1.5">
                              <input
                                type="number"
                                min={1}
                                max={500}
                                placeholder="Seats"
                                value={seatDrafts[u.id] || ""}
                                onChange={(e) =>
                                  setSeatDrafts((prev) => ({ ...prev, [u.id]: e.target.value }))
                                }
                                className="h-7 w-16 rounded border border-white/15 bg-[#151515] px-2 text-[11px] outline-none focus:border-[#7ee85a]"
                              />
                              <select
                                defaultValue={u.plan}
                                disabled={busyId === u.id}
                                onChange={(e) => void handlePlanChange(u, e.target.value)}
                                className="h-7 rounded border border-white/15 bg-[#151515] px-2 text-[11px] outline-none focus:border-[#7ee85a]"
                              >
                                <option value="free">free</option>
                                <option value="pro">pro</option>
                                <option value="studio">studio</option>
                                <option value="team">team</option>
                                <option value="team_plus">team_plus</option>
                                <option value="enterprise">enterprise</option>
                              </select>
                            </div>
                          </td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>
            </section>

            {/* Recent Security Audit Logs */}
            <section className="rounded-2xl border border-white/10 bg-[#0e0e0e] p-5">
              <h2 className="mb-3 text-base font-semibold">Recent Security Audit Logs</h2>
              {logs.length === 0 ? (
                <p className="text-xs text-white/45">No audit events recorded yet.</p>
              ) : (
                <div className="max-h-72 space-y-1.5 overflow-y-auto text-xs">
                  {logs.map((entry) => (
                    <div
                      key={entry.id}
                      className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-white/5 bg-[#141414] px-3 py-2"
                    >
                      <div className="flex items-center gap-2">
                        <span className="rounded bg-[#7ee85a]/15 px-2 py-0.5 font-mono text-[10px] text-[#7ee85a]">
                          {entry.action}
                        </span>
                        <span className="text-[11px] text-white/60">
                          {JSON.stringify(entry.metadata)}
                        </span>
                      </div>
                      <span className="text-[10px] text-white/40">
                        {new Date(entry.created_at).toLocaleString()}
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </section>
          </>
        )}
      </main>
    </div>
  );
}
