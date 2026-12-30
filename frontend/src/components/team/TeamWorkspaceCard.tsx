"use client";

import React, { useCallback, useEffect, useMemo, useState } from "react";
import { GripVertical, Maximize2, Minimize2, RotateCcw, Shield, Trash2, UserPlus, Users } from "lucide-react";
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

type CardId = "overview" | "invite" | "members" | "perks" | "byok" | "activity";

const DEFAULT_CARD_ORDER: CardId[] = ["overview", "invite", "perks", "members", "byok", "activity"];
const DEFAULT_CARD_SPANS: Record<CardId, boolean> = {
  overview: true,
  invite: false,
  perks: false,
  members: true,
  byok: false,
  activity: false,
};

const ROLE_LABELS: Record<TeamMemberRow["role"], string> = {
  owner: "Owner",
  admin: "Admin",
  editor: "Editor",
  viewer: "Viewer",
};

interface CachedTeamSnapshot {
  team: TeamRow | null;
  members: TeamMemberRow[];
  logs: AuditLogRow[];
}
const teamSnapshotCache = new Map<string, CachedTeamSnapshot>();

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

const CardShell = React.memo(function CardShell({
  id,
  title,
  badge,
  spanFull,
  onToggleSpan,
  dragging,
  onDragStart,
  onDragOver,
  onDrop,
  onDragEnd,
  children,
}: {
  id: CardId;
  title: string;
  badge?: React.ReactNode;
  spanFull?: boolean;
  onToggleSpan: (id: CardId) => void;
  dragging: boolean;
  onDragStart: (id: CardId) => void;
  onDragOver: (e: React.DragEvent) => void;
  onDrop: (id: CardId) => void;
  onDragEnd: () => void;
  children: React.ReactNode;
}) {
  return (
    <div
      draggable
      onDragStart={() => onDragStart(id)}
      onDragOver={onDragOver}
      onDrop={() => onDrop(id)}
      onDragEnd={onDragEnd}
      className={`rounded-2xl border bg-[#0e0e0e] p-5 transition-colors ${
        spanFull ? "lg:col-span-2" : ""
      } ${
        dragging
          ? "border-[#7ee85a]/60 opacity-70"
          : "border-white/10 hover:border-white/20"
      }`}
    >
      <div className="mb-3.5 flex items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <GripVertical
            className="h-4 w-4 cursor-grab text-white/30 hover:text-white/70 active:cursor-grabbing"
            aria-label={`Drag to reorder ${title}`}
          />
          <h3 className="text-xs font-semibold uppercase tracking-wider text-white/80">
            {title}
          </h3>
        </div>
        <div className="flex items-center gap-2">
          {badge}
          <button
            type="button"
            onClick={() => onToggleSpan(id)}
            title={spanFull ? "Shrink to half width (side-by-side)" : "Expand to full width"}
            aria-label={spanFull ? "Half width" : "Full width"}
            className="rounded p-1 text-white/35 transition-colors hover:bg-white/10 hover:text-white"
          >
            {spanFull ? <Minimize2 className="h-3.5 w-3.5" /> : <Maximize2 className="h-3.5 w-3.5" />}
          </button>
        </div>
      </div>
      {children}
    </div>
  );
});

export const TeamWorkspaceCard = React.memo(function TeamWorkspaceCard() {
  const { user } = useAuth();
  const cached = user ? teamSnapshotCache.get(user.id) : undefined;
  const [loading, setLoading] = useState(!cached);
  const [team, setTeam] = useState<TeamRow | null>(cached?.team ?? null);
  const [members, setMembers] = useState<TeamMemberRow[]>(cached?.members ?? []);
  const [profilesById, setProfilesById] = useState<
    Record<string, { id: string; full_name: string | null; avatar_url: string | null }>
  >({});
  const [logs, setLogs] = useState<AuditLogRow[]>(cached?.logs ?? []);
  const [error, setError] = useState<string | null>(null);
  const [status, setStatus] = useState<string | null>(null);

  // Draggable & resizable card ordering (persisted per team in localStorage)
  const [cardOrder, setCardOrder] = useState<CardId[]>(DEFAULT_CARD_ORDER);
  const [cardSpans, setCardSpans] = useState<Record<CardId, boolean>>(DEFAULT_CARD_SPANS);
  const [draggedCard, setDraggedCard] = useState<CardId | null>(null);

  // Create team state
  const [newTeamName, setNewTeamName] = useState("");
  const [creatingTeam, setCreatingTeam] = useState(false);

  // Invite state
  const [inviteEmail, setInviteEmail] = useState("");
  const [inviteRole, setInviteRole] = useState<"admin" | "editor" | "viewer">("editor");
  const [inviting, setInviting] = useState(false);

  // Remove confirmation modal
  const [removeTarget, setRemoveTarget] = useState<TeamMemberRow | null>(null);
  const [blockReinvite, setBlockReinvite] = useState(false);
  const [busyAction, setBusyAction] = useState(false);

  const loadTeamData = useCallback(async () => {
    const sb = supabase;
    if (!sb || !user) {
      setLoading(false);
      return;
    }
    if (!teamSnapshotCache.has(user.id)) {
      setLoading(true);
    }
    try {
      const { data: teams, error: teamErr } = await sb
        .from("teams")
        .select("id, name, owner_id, plan, seat_limit, created_at")
        .order("created_at", { ascending: false })
        .limit(1);
      if (teamErr) {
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
        teamSnapshotCache.set(user.id, { team: null, members: [], logs: [] });
        return;
      }

      try {
        const stored = localStorage.getItem(`roomy_team_card_order_${activeTeam.id}`);
        if (stored) {
          const parsed = JSON.parse(stored) as CardId[];
          const valid = parsed.filter((id) => DEFAULT_CARD_ORDER.includes(id));
          const missing = DEFAULT_CARD_ORDER.filter((id) => !valid.includes(id));
          setCardOrder([...valid, ...missing]);
        }
        const storedSpans = localStorage.getItem(`roomy_team_card_spans_${activeTeam.id}`);
        if (storedSpans) {
          setCardSpans({ ...DEFAULT_CARD_SPANS, ...(JSON.parse(storedSpans) as Partial<Record<CardId, boolean>>) });
        }
      } catch {
        // ignore storage errors
      }

      const [{ data: mRows }, { data: aRows }, { data: pRows }] = await Promise.all([
        sb
          .from("team_members")
          .select("id, team_id, user_id, invited_email, role, status, blocked_reinvite, expires_at, joined_at, created_at")
          .eq("team_id", activeTeam.id)
          .in("status", ["accepted", "pending"])
          .order("created_at", { ascending: true }),
        sb
          .from("team_audit_logs")
          .select("id, action, target_email, created_at")
          .eq("team_id", activeTeam.id)
          .order("created_at", { ascending: false })
          .limit(10),
        sb.rpc("get_team_profiles", { p_team_id: activeTeam.id }),
      ]);
      const nextMembers = (mRows as TeamMemberRow[]) || [];
      const nextLogs = (aRows as AuditLogRow[]) || [];
      const nextProfiles: Record<string, { id: string; full_name: string | null; avatar_url: string | null }> = {};
      if (Array.isArray(pRows)) {
        for (const p of pRows as { id: string; full_name: string | null; avatar_url: string | null }[]) {
          nextProfiles[p.id] = p;
        }
      }
      setMembers(nextMembers);
      setLogs(nextLogs);
      setProfilesById(nextProfiles);
      teamSnapshotCache.set(user.id, { team: activeTeam, members: nextMembers, logs: nextLogs });
    } finally {
      setLoading(false);
    }
  }, [user]);

  useEffect(() => {
    void loadTeamData();
  }, [loadTeamData]);

  const myRole = useMemo(
    () => members.find((m) => m.user_id === user?.id && m.status === "accepted")?.role || null,
    [members, user?.id]
  );
  const isOwner = myRole === "owner";
  const isAdmin = myRole === "owner" || myRole === "admin";
  const acceptedCount = members.filter((m) => m.status === "accepted").length;
  const pendingCount = members.filter((m) => m.status === "pending").length;
  const usedSeats = acceptedCount + pendingCount;
  const utilizationPct = team && team.seat_limit > 0 ? Math.round((usedSeats / team.seat_limit) * 100) : 0;

  const canCreateTeam = user?.plan === "team" || user?.plan === "team_plus";

  const persistOrder = (next: CardId[]) => {
    setCardOrder(next);
    if (team) {
      try {
        localStorage.setItem(`roomy_team_card_order_${team.id}`, JSON.stringify(next));
      } catch {
        // ignore storage errors
      }
    }
  };

  const toggleSpan = (id: CardId) => {
    const next = { ...cardSpans, [id]: !cardSpans[id] };
    setCardSpans(next);
    if (team) {
      try {
        localStorage.setItem(`roomy_team_card_spans_${team.id}`, JSON.stringify(next));
      } catch {
        // ignore storage errors
      }
    }
  };

  const resetLayout = () => {
    persistOrder(DEFAULT_CARD_ORDER);
    setCardSpans(DEFAULT_CARD_SPANS);
    if (team) {
      try {
        localStorage.removeItem(`roomy_team_card_spans_${team.id}`);
      } catch {
        // ignore storage errors
      }
    }
  };

  const handleDrop = (targetId: CardId) => {
    if (!draggedCard || draggedCard === targetId) return;
    const next = [...cardOrder];
    const fromIdx = next.indexOf(draggedCard);
    const toIdx = next.indexOf(targetId);
    if (fromIdx === -1 || toIdx === -1) return;
    next.splice(fromIdx, 1);
    next.splice(toIdx, 0, draggedCard);
    persistOrder(next);
    setDraggedCard(null);
  };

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

  if (loading) {
    return (
      <div className="space-y-4" aria-busy="true" aria-label="Loading team workspace">
        <div className="h-7 w-full" />
        <div className="grid gap-4 lg:grid-cols-2">
          <div className="h-[196px] rounded-2xl border border-white/10 bg-[#0e0e0e] lg:col-span-2" />
          <div className="h-[168px] rounded-2xl border border-white/10 bg-[#0e0e0e]" />
          <div className="h-[168px] rounded-2xl border border-white/10 bg-[#0e0e0e]" />
          <div className="h-[190px] rounded-2xl border border-white/10 bg-[#0e0e0e] lg:col-span-2" />
        </div>
      </div>
    );
  }

  if (!team) {
    return (
      <div className="space-y-4 rounded-2xl border border-white/10 bg-[#0e0e0e] p-6">
        <div className="flex items-center gap-2">
          <Users className="h-5 w-5 text-[#7ee85a]" />
          <h2 className="text-lg font-semibold">Team Workspace</h2>
        </div>
        {error && (
          <div className="rounded-lg border border-rose-400/40 bg-rose-500/10 px-3 py-2 text-xs text-rose-200">
            {error}
          </div>
        )}
        {canCreateTeam ? (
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
        )}
      </div>
    );
  }

  const renderCard = (id: CardId) => {
    const commonProps = {
      id,
      spanFull: cardSpans[id],
      onToggleSpan: toggleSpan,
      dragging: draggedCard === id,
      onDragStart: setDraggedCard,
      onDragOver: (e: React.DragEvent) => e.preventDefault(),
      onDrop: handleDrop,
      onDragEnd: () => setDraggedCard(null),
    };

    if (id === "overview") {
      return (
        <CardShell
          key={id}
          {...commonProps}
          title="Workspace Overview & Analytics"
          badge={
            <div className="flex items-center gap-2">
              <span className="rounded-full bg-[#7ee85a]/15 px-2.5 py-0.5 text-[10px] font-medium text-[#7ee85a]">
                {team.plan === "team_plus" ? "Team Plus" : "Team Studio"}
              </span>
              <span className="rounded-full border border-white/15 px-2.5 py-0.5 text-[10px] text-white/75">
                {usedSeats} / {team.seat_limit} seats
              </span>
            </div>
          }
        >
          <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
            <div>
              <p className="text-lg font-semibold text-white">{team.name}</p>
              <p className="text-xs text-white/50">
                Your role: <span className="capitalize text-white/85">{myRole || "member"}</span>
                {!isAdmin && " · Managed by team owner / admin"}
              </p>
            </div>
            <div className="w-full max-w-xs space-y-1">
              <div className="flex justify-between text-[10px] text-white/50">
                <span>Seat capacity</span>
                <span>{utilizationPct}% used</span>
              </div>
              <div className="h-2 w-full overflow-hidden rounded-full bg-white/10">
                <div
                  className="h-full w-full origin-left rounded-full bg-[#7ee85a] transition-transform duration-200"
                  style={{ transform: `scaleX(${Math.min(1, utilizationPct / 100)})` }}
                />
              </div>
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3 sm:grid-cols-5">
            <div className="rounded-xl border border-white/10 bg-[#141414] px-3.5 py-3">
              <p className="text-[10px] uppercase tracking-wider text-white/45">Active Members</p>
              <p className="mt-1 text-2xl font-semibold text-white">{acceptedCount}</p>
            </div>
            <div className="rounded-xl border border-white/10 bg-[#141414] px-3.5 py-3">
              <p className="text-[10px] uppercase tracking-wider text-white/45">Pending Invites</p>
              <p className="mt-1 text-2xl font-semibold text-amber-200">{pendingCount}</p>
            </div>
            <div className="rounded-xl border border-white/10 bg-[#141414] px-3.5 py-3">
              <p className="text-[10px] uppercase tracking-wider text-white/45">Available Seats</p>
              <p className="mt-1 text-2xl font-semibold text-[#7ee85a]">
                {Math.max(0, team.seat_limit - usedSeats)}
              </p>
            </div>
            <div className="rounded-xl border border-white/10 bg-[#141414] px-3.5 py-3">
              <p className="text-[10px] uppercase tracking-wider text-white/45">Utilization</p>
              <p className="mt-1 text-2xl font-semibold text-white">{utilizationPct}%</p>
            </div>
            <div className="rounded-xl border border-[#7ee85a]/25 bg-[#7ee85a]/5 px-3.5 py-3">
              <p className="text-[10px] uppercase tracking-wider text-[#7ee85a]/80">Pooled AI Credits</p>
              <p className="mt-1 text-2xl font-semibold text-[#7ee85a]">
                {team.plan === "team_plus" ? "100" : "—"}
              </p>
            </div>
          </div>
        </CardShell>
      );
    }

    if (id === "invite") {
      if (!isAdmin) return null;
      return (
        <CardShell key={id} {...commonProps} title="Invite Teammate">
          <form onSubmit={handleInvite} className="space-y-3">
            <input
              type="email"
              required
              value={inviteEmail}
              onChange={(e) => setInviteEmail(e.target.value)}
              placeholder="teammate@company.com"
              className="h-9 w-full rounded-md border border-white/15 bg-[#161616] px-3 text-xs text-white placeholder-white/35 outline-none focus:border-[#7ee85a]"
            />
            <div className="flex flex-wrap gap-2">
              <select
                value={inviteRole}
                onChange={(e) => setInviteRole(e.target.value as "admin" | "editor" | "viewer")}
                className="h-9 flex-1 rounded-md border border-white/15 bg-[#161616] px-2.5 text-xs text-white outline-none focus:border-[#7ee85a]"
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
        </CardShell>
      );
    }

    if (id === "perks") {
      return (
        <CardShell key={id} {...commonProps} title="Included Plan Offerings">
          <div className="flex flex-wrap gap-1.5">
            {[
              "Shared Team Projects",
              "Role-Based Permissions",
              "Seat Invites & Offboarding",
              "Shared Team Library",
              "Version History & Checkpoints",
              "Reusable Room Templates",
              "Activity Audit Log",
              ...(team.plan === "team_plus"
                ? ["100 Pooled Bonus AI Credits", "BYOK AI Keys (Owner only)", "Priority Dedicated Support"]
                : []),
            ].map((perk) => (
              <span
                key={perk}
                className="rounded-full border border-white/10 bg-white/[0.04] px-2.5 py-1 text-[10px] text-white/75"
              >
                {perk}
              </span>
            ))}
          </div>
        </CardShell>
      );
    }

    if (id === "members") {
      return (
        <CardShell
          key={id}
          {...commonProps}
          title="Members & Pending Invites"
          badge={
            <span className="text-[10px] text-white/45">
              {acceptedCount} active · {pendingCount} pending
            </span>
          }
        >
          <div className="divide-y divide-white/10 rounded-lg border border-white/10 bg-[#141414]">
            {members.map((m) => {
              const canRemove =
                m.status === "accepted" &&
                m.role !== "owner" &&
                (isOwner || (myRole === "admin" && m.role !== "admin"));
              const prof = m.user_id ? profilesById[m.user_id] : undefined;
              const isSelf = m.user_id === user?.id;
              const displayName =
                prof?.full_name || (isSelf ? user?.full_name : null) || m.invited_email;
              const avatarUrl =
                prof?.avatar_url || (isSelf ? user?.avatar_url : null) || null;
              const initials = (displayName || "M").slice(0, 2).toUpperCase();
              return (
                <div key={m.id} className="flex flex-wrap items-center justify-between gap-2 px-3 py-2.5">
                  <div className="flex min-w-0 items-center gap-2.5">
                    {avatarUrl ? (
                      <img
                        src={avatarUrl}
                        alt={displayName}
                        className="h-8 w-8 shrink-0 rounded-full border border-white/15 object-cover"
                      />
                    ) : (
                      <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-[#7ee85a]/15 text-[10px] font-bold text-[#7ee85a]">
                        {initials}
                      </span>
                    )}
                    <div className="min-w-0">
                      <p className="truncate text-xs font-medium text-white">
                        {displayName}
                        {isSelf && (
                          <span className="ml-1.5 text-[10px] text-white/45">(you)</span>
                        )}
                      </p>
                      <p className="text-[11px] text-white/45">
                        {m.status === "pending"
                          ? `Pending invite · expires ${new Date(m.expires_at).toLocaleDateString()}`
                          : "Active member"}
                      </p>
                    </div>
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
        </CardShell>
      );
    }

    if (id === "byok") {
      if (!isOwner || team.plan !== "team_plus") return null;
      return (
        <CardShell key={id} {...commonProps} title="AI Provider Keys (Owner Only)">
          <TeamAiKeysSection teamId={team.id} />
        </CardShell>
      );
    }

    if (id === "activity") {
      if (!isAdmin || logs.length === 0) return null;
      return (
        <CardShell key={id} {...commonProps} title="Recent Team Activity">
          <ul className="space-y-1.5 text-xs text-white/60">
            {logs.map((log) => (
              <li key={log.id} className="flex items-center justify-between gap-2 rounded-md bg-white/[0.02] px-2.5 py-1.5">
                <span className="truncate">
                  {ACTION_LABELS[log.action] || log.action}
                  {log.target_email ? ` ${log.target_email}` : ""}
                </span>
                <span className="shrink-0 text-[11px] text-white/35">
                  {new Date(log.created_at).toLocaleDateString()}
                </span>
              </li>
            ))}
          </ul>
        </CardShell>
      );
    }

    return null;
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-[11px] text-white/45">
          Drag cards by the grip icon to customize your team dashboard layout.
        </p>
        <button
          type="button"
          onClick={resetLayout}
          className="inline-flex h-7 items-center gap-1 rounded-md border border-white/15 px-2.5 text-[10px] text-white/65 transition hover:bg-white/10 hover:text-white"
        >
          <RotateCcw className="h-3 w-3" />
          Reset layout
        </button>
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

      <div className="grid gap-4 lg:grid-cols-2">
        {cardOrder.map((cardId) => renderCard(cardId))}
      </div>

      {removeTarget && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4">
          <div className="w-full max-w-md space-y-4 rounded-xl border border-white/15 bg-[#121212] p-5 text-white">
            <h3 className="text-base font-semibold">Remove {removeTarget.invited_email}?</h3>
            <p className="text-xs text-white/65">
              Their access to <strong>{team.name}</strong> projects and shared team materials will be revoked immediately, and their seat will return to your pool. Their personal uploads remain private, and all company projects stay with the team.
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
    </div>
  );
});
