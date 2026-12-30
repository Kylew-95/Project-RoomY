"use client";

import React, { useCallback, useEffect, useMemo, useState } from "react";
import { LogOut, Shield, Trash2, UserPlus, Users } from "lucide-react";
import { supabase } from "@/lib/supabase";
import { useAuth } from "@/components/layout/AuthProvider";
import { TeamAiKeysSection } from "@/components/team/TeamAiKeysSection";

interface TeamRow {
  id: string;
  name: string;
  owner_id: string;
  plan: "team" | "team_plus";
  seat_limit: number;
  created_at: string;
}

interface TeamMemberRow {
  id: string;
  team_id: string;
  user_id: string | null;
  invited_email: string;
  role: "owner" | "admin" | "editor" | "viewer";
  status: "pending" | "accepted" | "declined" | "expired" | "revoked" | "left" | "removed";
  blocked_reinvite: boolean;
  expires_at: string;
  joined_at: string | null;
  created_at: string;
}

interface AuditLogRow {
  id: string;
  action: string;
  target_email: string | null;
  created_at: string;
}

const ROLE_LABELS: Record<TeamMemberRow["role"], string> = {
  owner: "Owner",
  admin: "Admin",
  editor: "Editor",
  viewer: "Viewer",
};

const ACTION_LABELS: Record<string, string> = {
  team_created: "Created team workspace",
  member_invited: "Invited",
  invite_accepted: "Accepted invite",
  invite_declined: "Declined invite",
  invite_revoked: "Revoked invite for",
  member_left: "Left team",
  member_removed: "Removed",
  ownership_transferred: "Transferred ownership to",
  ai_key_updated: "Updated AI API key",
  ai_key_removed: "Removed AI API key",
};

export function TeamWorkspaceCard() {
  const { user } = useAuth();
  const [loading, setLoading] = useState(true);
  const [team, setTeam] = useState<TeamRow | null>(null);
  const [members, setMembers] = useState<TeamMemberRow[]>([]);
  const [logs, setLogs] = useState<AuditLogRow[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [status, setStatus] = useState<string | null>(null);

  // Create team state
  const [newTeamName, setNewTeamName] = useState("");
  const [creatingTeam, setCreatingTeam] = useState(false);

  // Invite state
  const [inviteEmail, setInviteEmail] = useState("");
  const [inviteRole, setInviteRole] = useState<"admin" | "editor" | "viewer">("editor");
  const [inviting, setInviting] = useState(false);

  // Confirm modals
  const [removeTarget, setRemoveTarget] = useState<TeamMemberRow | null>(null);
  const [blockReinvite, setBlockReinvite] = useState(false);
  const [confirmLeave, setConfirmLeave] = useState(false);
  const [busyAction, setBusyAction] = useState(false);

  const loadTeamData = useCallback(async () => {
    const sb = supabase;
    if (!sb || !user) {
      setLoading(false);
      return;
    }
    setLoading(true);
    try {
      const { data: teams, error: teamErr } = await sb
        .from("teams")
        .select("id, name, owner_id, plan, seat_limit, created_at")
        .order("created_at", { ascending: false })
        .limit(1);
      if (teamErr) {
        // Migration not applied yet
        setTeam(null);
        setMembers([]);
        setLogs([]);
        return;
      }
      const activeTeam = ((teams as TeamRow[]) || [])[0] || null;
      setTeam(activeTeam);
      if (!activeTeam) {
        setMembers([]);
        setLogs([]);
        return;
      }

      const { data: mRows } = await sb
        .from("team_members")
        .select("id, team_id, user_id, invited_email, role, status, blocked_reinvite, expires_at, joined_at, created_at")
        .eq("team_id", activeTeam.id)
        .in("status", ["accepted", "pending"])
        .order("created_at", { ascending: true });
      setMembers((mRows as TeamMemberRow[]) || []);

      const { data: aRows } = await sb
        .from("team_audit_logs")
        .select("id, action, target_email, created_at")
        .eq("team_id", activeTeam.id)
        .order("created_at", { ascending: false })
        .limit(8);
      setLogs((aRows as AuditLogRow[]) || []);
    } finally {
      setLoading(false);
    }
  }, [user]);

  useEffect(() => {
    void loadTeamData();
  }, [loadTeamData]);

  const myMembership = useMemo(
    () => members.find((m) => m.user_id === user?.id && m.status === "accepted") || null,
    [members, user?.id]
  );
  const myRole = myMembership?.role || null;
  const isOwner = myRole === "owner";
  const isAdmin = myRole === "owner" || myRole === "admin";
  const acceptedCount = members.filter((m) => m.status === "accepted").length;
  const pendingCount = members.filter((m) => m.status === "pending").length;
  const usedSeats = acceptedCount + pendingCount;

  const canCreateTeam = user?.plan === "team" || user?.plan === "team_plus";

  const handleCreateTeam = async (e: React.FormEvent) => {
    e.preventDefault();
    const sb = supabase;
    if (!sb || !newTeamName.trim()) return;
    setCreatingTeam(true);
    setError(null);
    setStatus(null);
    try {
      const plan = user?.plan === "team_plus" ? "team_plus" : "team";
      const { error: rpcErr } = await sb.rpc("create_team", {
        p_name: newTeamName.trim(),
        p_plan: plan,
        p_seat_limit: plan === "team_plus" ? 25 : 10,
      });
      if (rpcErr) throw rpcErr;
      setNewTeamName("");
      setStatus("Team workspace created.");
      await loadTeamData();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not create team.");
    } finally {
      setCreatingTeam(false);
    }
  };

  const handleInvite = async (e: React.FormEvent) => {
    e.preventDefault();
    const sb = supabase;
    if (!sb || !team || !inviteEmail.trim()) return;
    setInviting(true);
    setError(null);
    setStatus(null);
    try {
      const { error: rpcErr } = await sb.rpc("invite_team_member", {
        p_team_id: team.id,
        p_email: inviteEmail.trim(),
        p_role: inviteRole,
      });
      if (rpcErr) throw rpcErr;
      setInviteEmail("");
      setStatus("Invite sent. They'll see it in their dashboard once signed in.");
      await loadTeamData();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not send invite.");
    } finally {
      setInviting(false);
    }
  };

  const handleRevoke = async (id: string) => {
    const sb = supabase;
    if (!sb) return;
    setBusyAction(true);
    setError(null);
    setStatus(null);
    try {
      const { error: rpcErr } = await sb.rpc("revoke_team_invite", { p_membership_id: id });
      if (rpcErr) throw rpcErr;
      setStatus("Pending invite revoked. Seat returned to pool.");
      await loadTeamData();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not revoke invite.");
    } finally {
      setBusyAction(false);
    }
  };

  const handleConfirmRemove = async () => {
    const sb = supabase;
    if (!sb || !removeTarget) return;
    setBusyAction(true);
    setError(null);
    setStatus(null);
    try {
      const { error: rpcErr } = await sb.rpc("remove_team_member", {
        p_membership_id: removeTarget.id,
        p_block_reinvite: blockReinvite,
      });
      if (rpcErr) throw rpcErr;
      setStatus(`${removeTarget.invited_email} removed. Seat returned to pool.`);
      setRemoveTarget(null);
      setBlockReinvite(false);
      await loadTeamData();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not remove member.");
    } finally {
      setBusyAction(false);
    }
  };

  const handleConfirmLeave = async () => {
    const sb = supabase;
    if (!sb || !team) return;
    setBusyAction(true);
    setError(null);
    setStatus(null);
    try {
      const { error: rpcErr } = await sb.rpc("leave_team", { p_team_id: team.id });
      if (rpcErr) throw rpcErr;
      setConfirmLeave(false);
      setStatus("You left the team. Your personal projects remain private.");
      await loadTeamData();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not leave team.");
    } finally {
      setBusyAction(false);
    }
  };

  return (
    <div className="space-y-4 rounded-2xl border border-white/10 bg-[#0e0e0e] p-6">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <Users className="h-5 w-5 text-[#7ee85a]" />
          <h2 className="text-lg font-semibold">Team Workspace</h2>
        </div>
        {team && (
          <div className="flex items-center gap-2">
            <span className="rounded-full bg-[#7ee85a]/15 px-2.5 py-0.5 text-[11px] font-medium text-[#7ee85a]">
              {team.plan === "team_plus" ? "Team Plus" : "Team Studio"}
            </span>
            <span className="rounded-full border border-white/15 px-2.5 py-0.5 text-[11px] text-white/75">
              {usedSeats} / {team.seat_limit} seats
            </span>
          </div>
        )}
      </div>

      {status && (
        <div className="rounded-lg border border-emerald-400/40 bg-emerald-500/10 px-3 py-2 text-xs text-emerald-200">
          {status}
        </div>
      )}
      {error && (
        <div className="rounded-lg border border-rose-400/40 bg-rose-500/10 px-3 py-2 text-xs text-rose-200">
          {error}
        </div>
      )}

      {loading ? (
        <p className="text-xs text-white/45">Loading workspace…</p>
      ) : !team ? (
        canCreateTeam ? (
          <form onSubmit={handleCreateTeam} className="space-y-3">
            <p className="text-xs text-white/60">
              Create your company workspace to invite teammates, manage roles, and share team libraries.
            </p>
            <div className="flex flex-wrap gap-2">
              <input
                type="text"
                required
                value={newTeamName}
                onChange={(e) => setNewTeamName(e.target.value)}
                placeholder="Company or studio name"
                className="h-9 min-w-[200px] flex-1 rounded-md border border-white/15 bg-[#161616] px-3 text-xs text-white placeholder-white/35 outline-none focus:border-[#7ee85a]"
              />
              <button
                type="submit"
                disabled={creatingTeam}
                className="h-9 rounded-md bg-[#7ee85a] px-4 text-xs font-semibold text-[#050505] hover:bg-[#94f073] disabled:opacity-50"
              >
                {creatingTeam ? "Creating…" : "Create Team"}
              </button>
            </div>
          </form>
        ) : (
          <p className="text-xs text-white/55">
            You&apos;re currently on a personal account. Upgrade to <strong>Team Studio</strong> or <strong>Team Plus</strong> to create a workspace, or accept an invite from a teammate on your dashboard.
          </p>
        )
      ) : (
        <div className="space-y-5">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-white/10 pb-3">
            <div>
              <p className="text-sm font-semibold text-white">{team.name}</p>
              <p className="text-xs text-white/50">
                Your role: <span className="capitalize text-white/80">{myRole || "member"}</span>
                {pendingCount > 0 ? ` · ${pendingCount} pending invite${pendingCount === 1 ? "" : "s"}` : ""}
              </p>
            </div>
            {!isOwner && myMembership && (
              <button
                type="button"
                onClick={() => setConfirmLeave(true)}
                className="inline-flex h-8 items-center gap-1.5 rounded-md border border-white/15 px-3 text-xs font-medium text-white/75 transition hover:border-rose-400/50 hover:text-rose-200"
              >
                <LogOut className="h-3.5 w-3.5" />
                Leave Team
              </button>
            )}
          </div>

          <div className="grid grid-cols-2 gap-3 sm:grid-cols-5">
            <div className="rounded-lg border border-white/10 bg-[#141414] px-3 py-2.5">
              <p className="text-[10px] uppercase tracking-wider text-white/45">Active Members</p>
              <p className="mt-1 text-xl font-semibold text-white">{acceptedCount}</p>
            </div>
            <div className="rounded-lg border border-white/10 bg-[#141414] px-3 py-2.5">
              <p className="text-[10px] uppercase tracking-wider text-white/45">Pending Invites</p>
              <p className="mt-1 text-xl font-semibold text-amber-200">{pendingCount}</p>
            </div>
            <div className="rounded-lg border border-white/10 bg-[#141414] px-3 py-2.5">
              <p className="text-[10px] uppercase tracking-wider text-white/45">Available Seats</p>
              <p className="mt-1 text-xl font-semibold text-[#7ee85a]">
                {Math.max(0, team.seat_limit - usedSeats)}
              </p>
            </div>
            <div className="rounded-lg border border-white/10 bg-[#141414] px-3 py-2.5">
              <p className="text-[10px] uppercase tracking-wider text-white/45">Seat Utilization</p>
              <p className="mt-1 text-xl font-semibold text-white">
                {team.seat_limit > 0 ? Math.round((usedSeats / team.seat_limit) * 100) : 0}%
              </p>
            </div>
            <div className="rounded-lg border border-[#7ee85a]/25 bg-[#7ee85a]/5 px-3 py-2.5">
              <p className="text-[10px] uppercase tracking-wider text-[#7ee85a]/80">Pooled AI Credits</p>
              <p className="mt-1 text-xl font-semibold text-[#7ee85a]">
                {team.plan === "team_plus" ? "100" : "—"}
              </p>
            </div>
          </div>

          <div className="flex flex-wrap gap-1.5">
            {[
              "Shared Team Projects",
              "Role-Based Permissions",
              "Seat Invites & Offboarding",
              "Shared Team Library",
              "Version History & Checkpoints",
              "Reusable Room Templates",
              "Activity Audit Log",
              ...(team.plan === "team_plus" ? ["BYOK AI Keys (Claude / OpenAI / Gemini)", "Priority Dedicated Support"] : []),
            ].map((perk) => (
              <span
                key={perk}
                className="rounded-full border border-white/10 bg-white/[0.04] px-2.5 py-1 text-[10px] text-white/70"
              >
                {perk}
              </span>
            ))}
          </div>

          {isAdmin && (
            <form onSubmit={handleInvite} className="space-y-2">
              <label className="text-[11px] font-semibold uppercase tracking-wider text-white/55">
                Invite teammate
              </label>
              <div className="flex flex-wrap gap-2">
                <input
                  type="email"
                  required
                  value={inviteEmail}
                  onChange={(e) => setInviteEmail(e.target.value)}
                  placeholder="teammate@company.com"
                  className="h-9 min-w-[200px] flex-1 rounded-md border border-white/15 bg-[#161616] px-3 text-xs text-white placeholder-white/35 outline-none focus:border-[#7ee85a]"
                />
                <select
                  value={inviteRole}
                  onChange={(e) => setInviteRole(e.target.value as "admin" | "editor" | "viewer")}
                  className="h-9 rounded-md border border-white/15 bg-[#161616] px-2.5 text-xs text-white outline-none focus:border-[#7ee85a]"
                >
                  {isOwner && <option value="admin">Admin</option>}
                  <option value="editor">Editor</option>
                  <option value="viewer">Viewer</option>
                </select>
                <button
                  type="submit"
                  disabled={inviting || usedSeats >= team.seat_limit}
                  className="inline-flex h-9 items-center gap-1.5 rounded-md bg-[#7ee85a] px-4 text-xs font-semibold text-[#050505] hover:bg-[#94f073] disabled:opacity-50"
                >
                  <UserPlus className="h-3.5 w-3.5" />
                  {inviting ? "Sending…" : "Send Invite"}
                </button>
              </div>
              {usedSeats >= team.seat_limit && (
                <p className="text-[11px] text-amber-300">
                  All {team.seat_limit} seats are in use. Remove a member or revoke a pending invite to free a seat.
                </p>
              )}
            </form>
          )}

          <div className="space-y-2">
            <p className="text-[11px] font-semibold uppercase tracking-wider text-white/55">
              Members &amp; Pending Invites
            </p>
            <div className="divide-y divide-white/10 rounded-lg border border-white/10 bg-[#141414]">
              {members.map((m) => {
                const canRemove =
                  m.status === "accepted" &&
                  m.role !== "owner" &&
                  (isOwner || (myRole === "admin" && m.role !== "admin"));
                return (
                  <div key={m.id} className="flex flex-wrap items-center justify-between gap-2 px-3 py-2.5">
                    <div className="min-w-0">
                      <p className="truncate text-xs font-medium text-white">
                        {m.invited_email}
                        {m.user_id === user?.id && (
                          <span className="ml-1.5 text-[10px] text-white/45">(you)</span>
                        )}
                      </p>
                      <p className="text-[11px] text-white/45">
                        {m.status === "pending"
                          ? `Pending invite · expires ${new Date(m.expires_at).toLocaleDateString()}`
                          : "Active member"}
                      </p>
                    </div>
                    <div className="flex items-center gap-2">
                      <span
                        className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[10px] font-medium ${
                          m.status === "pending"
                            ? "border border-amber-400/35 bg-amber-500/10 text-amber-200"
                            : m.role === "owner"
                              ? "bg-[#7ee85a]/15 text-[#7ee85a]"
                              : "border border-white/15 bg-white/5 text-white/75"
                        }`}
                      >
                        {m.role === "owner" && <Shield className="h-2.5 w-2.5" />}
                        {ROLE_LABELS[m.role]}
                      </span>
                      {m.status === "pending" && isAdmin && (
                        <button
                          type="button"
                          disabled={busyAction}
                          onClick={() => void handleRevoke(m.id)}
                          className="rounded border border-white/15 px-2 py-1 text-[10px] text-white/70 hover:border-rose-400/50 hover:text-rose-200"
                        >
                          Revoke
                        </button>
                      )}
                      {canRemove && (
                        <button
                          type="button"
                          disabled={busyAction}
                          onClick={() => {
                            setRemoveTarget(m);
                            setBlockReinvite(false);
                          }}
                          className="inline-flex items-center gap-1 rounded border border-white/15 px-2 py-1 text-[10px] text-white/70 hover:border-rose-400/50 hover:text-rose-200"
                        >
                          <Trash2 className="h-3 w-3" />
                          Remove
                        </button>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>

          {isOwner && team.plan === "team_plus" && <TeamAiKeysSection teamId={team.id} />}

          {isAdmin && logs.length > 0 && (
            <div className="space-y-1.5 border-t border-white/10 pt-3">
              <p className="text-[11px] font-semibold uppercase tracking-wider text-white/55">
                Recent Team Activity
              </p>
              <ul className="space-y-1 text-[11px] text-white/55">
                {logs.map((log) => (
                  <li key={log.id} className="flex items-center justify-between gap-2">
                    <span className="truncate">
                      {ACTION_LABELS[log.action] || log.action}
                      {log.target_email ? ` ${log.target_email}` : ""}
                    </span>
                    <span className="shrink-0 text-white/35">
                      {new Date(log.created_at).toLocaleDateString()}
                    </span>
                  </li>
                ))}
              </ul>
            </div>
          )}
        </div>
      )}

      {/* Remove Member Confirmation Modal */}
      {removeTarget && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4">
          <div className="w-full max-w-md space-y-4 rounded-xl border border-white/15 bg-[#121212] p-5 text-white">
            <h3 className="text-base font-semibold">Remove {removeTarget.invited_email}?</h3>
            <p className="text-xs text-white/65">
              Their access to <strong>{team?.name}</strong> projects and shared team materials will be revoked immediately, and their seat will return to your pool. Their personal uploads remain private, and all company projects stay with the team.
            </p>
            <label className="flex items-center gap-2 text-xs text-white/75">
              <input
                type="checkbox"
                checked={blockReinvite}
                onChange={(e) => setBlockReinvite(e.target.checked)}
                className="rounded border-white/25 bg-[#1a1a1a] accent-[#7ee85a]"
              />
              Prevent this email from being re-invited
            </label>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setRemoveTarget(null)}
                className="h-9 rounded-md border border-white/15 px-3.5 text-xs text-white/80 hover:bg-white/10"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={busyAction}
                onClick={() => void handleConfirmRemove()}
                className="h-9 rounded-md bg-rose-500 px-4 text-xs font-semibold text-white hover:bg-rose-400 disabled:opacity-50"
              >
                {busyAction ? "Removing…" : "Remove Member"}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Leave Team Confirmation Modal */}
      {confirmLeave && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4">
          <div className="w-full max-w-md space-y-4 rounded-xl border border-white/15 bg-[#121212] p-5 text-white">
            <h3 className="text-base font-semibold">Leave {team?.name}?</h3>
            <p className="text-xs text-white/65">
              You&apos;ll lose access to team projects and shared team materials immediately. Your personal projects and personal uploads remain completely private and untouched.
            </p>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setConfirmLeave(false)}
                className="h-9 rounded-md border border-white/15 px-3.5 text-xs text-white/80 hover:bg-white/10"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={busyAction}
                onClick={() => void handleConfirmLeave()}
                className="h-9 rounded-md bg-rose-500 px-4 text-xs font-semibold text-white hover:bg-rose-400 disabled:opacity-50"
              >
                {busyAction ? "Leaving…" : "Leave Team"}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
