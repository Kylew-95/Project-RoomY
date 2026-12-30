"use client";

import React, { useCallback, useEffect, useState } from "react";
import { Check, Users, X } from "lucide-react";
import { supabase } from "@/lib/supabase";
import { useAuth } from "@/components/layout/AuthProvider";

interface PendingInvite {
  membership_id: string;
  team_id: string;
  team_name: string;
  team_plan: string;
  role: string;
  expires_at: string;
  created_at: string;
}

export function PendingTeamInvitesBanner({
  onAccepted,
}: {
  onAccepted?: () => void;
}) {
  const { user } = useAuth();
  const [invites, setInvites] = useState<PendingInvite[]>([]);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const loadInvites = useCallback(async () => {
    const sb = supabase;
    if (!sb || !user) {
      setInvites([]);
      return;
    }
    const { data, error: rpcErr } = await sb.rpc("my_pending_team_invites");
    if (rpcErr) {
      // Quietly ignore if migration hasn't been applied yet
      setInvites([]);
      return;
    }
    setInvites((data as PendingInvite[]) || []);
  }, [user]);

  useEffect(() => {
    void loadInvites();
  }, [loadInvites]);

  const handleRespond = async (id: string, action: "accept" | "decline") => {
    const sb = supabase;
    if (!sb) return;
    setBusyId(id);
    setError(null);
    try {
      const rpcName = action === "accept" ? "accept_team_invite" : "decline_team_invite";
      const { error: rpcErr } = await sb.rpc(rpcName, { p_membership_id: id });
      if (rpcErr) throw rpcErr;
      await loadInvites();
      if (action === "accept") {
        onAccepted?.();
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not update invite.");
    } finally {
      setBusyId(null);
    }
  };

  if (invites.length === 0) return null;

  return (
    <div className="space-y-2.5">
      {error && (
        <div className="rounded-lg border border-rose-400/40 bg-rose-500/10 px-3 py-2 text-xs text-rose-200">
          {error}
        </div>
      )}
      {invites.map((inv) => (
        <div
          key={inv.membership_id}
          className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[#7ee85a]/40 bg-[#7ee85a]/10 px-4 py-3"
        >
          <div className="flex min-w-0 items-center gap-3">
            <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-[#7ee85a]/20 text-[#7ee85a]">
              <Users className="h-4 w-4" />
            </div>
            <div className="min-w-0">
              <p className="text-sm font-semibold text-white">
                {inv.team_name}{" "}
                <span className="font-normal text-white/70">invited you to join their team</span>
              </p>
              <p className="text-xs text-white/55">
                Role: <span className="capitalize text-white/85">{inv.role}</span> · Accepting gives you access to shared team projects and materials while keeping your personal uploads private.
              </p>
            </div>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              disabled={busyId === inv.membership_id}
              onClick={() => void handleRespond(inv.membership_id, "decline")}
              className="inline-flex h-8 items-center gap-1 rounded-md border border-white/15 px-3 text-xs font-medium text-white/80 transition hover:bg-white/10 disabled:opacity-50"
            >
              <X className="h-3.5 w-3.5" />
              Decline
            </button>
            <button
              type="button"
              disabled={busyId === inv.membership_id}
              onClick={() => void handleRespond(inv.membership_id, "accept")}
              className="inline-flex h-8 items-center gap-1 rounded-md bg-[#7ee85a] px-3.5 text-xs font-semibold text-[#050505] transition hover:bg-[#94f073] disabled:opacity-50"
            >
              <Check className="h-3.5 w-3.5" />
              {busyId === inv.membership_id ? "Joining..." : "Accept"}
            </button>
          </div>
        </div>
      ))}
    </div>
  );
}
