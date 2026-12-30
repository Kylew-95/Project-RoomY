"use client";

import React, { useCallback, useEffect, useRef, useState } from "react";
import { Check, Users } from "lucide-react";
import { supabase } from "@/lib/supabase";
import { useAuth } from "@/components/layout/AuthProvider";

interface TeamMemberOption {
  user_id: string;
  invited_email: string;
  role: string;
}

export function ProjectSharePopover({
  projectId,
  teamId,
  currentTeamId,
  onChanged,
}: {
  projectId: string;
  teamId: string;
  currentTeamId?: string | null;
  onChanged: (nextTeamId: string | null) => void;
}) {
  const { user } = useAuth();
  const [open, setOpen] = useState(false);
  const [members, setMembers] = useState<TeamMemberOption[]>([]);
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  const [shareAll, setShareAll] = useState(true);
  const [busy, setBusy] = useState(false);
  const containerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const onDocClick = (e: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    if (open) document.addEventListener("mousedown", onDocClick);
    return () => document.removeEventListener("mousedown", onDocClick);
  }, [open]);

  const loadOptions = useCallback(async () => {
    const sb = supabase;
    if (!sb) return;
    const [{ data: mRows }, { data: sRows }] = await Promise.all([
      sb
        .from("team_members")
        .select("user_id, invited_email, role")
        .eq("team_id", teamId)
        .eq("status", "accepted")
        .not("user_id", "is", null),
      sb
        .from("project_member_shares")
        .select("user_id")
        .eq("project_id", projectId),
    ]);
    const filtered = ((mRows as TeamMemberOption[]) || []).filter(
      (m) => m.user_id && m.user_id !== user?.id
    );
    setMembers(filtered);
    const ids = new Set(((sRows as { user_id: string }[]) || []).map((r) => r.user_id));
    setSelectedIds(ids);
    setShareAll(ids.size === 0);
  }, [projectId, teamId, user?.id]);

  useEffect(() => {
    if (open) void loadOptions();
  }, [open, loadOptions]);

  const handleShareAll = async () => {
    const sb = supabase;
    if (!sb) return;
    setBusy(true);
    try {
      await sb.from("project_member_shares").delete().eq("project_id", projectId);
      await sb.from("projects").update({ team_id: teamId }).eq("id", projectId);
      setSelectedIds(new Set());
      setShareAll(true);
      onChanged(teamId);
      setOpen(false);
    } finally {
      setBusy(false);
    }
  };

  const handleStopSharing = async () => {
    const sb = supabase;
    if (!sb) return;
    setBusy(true);
    try {
      await sb.from("project_member_shares").delete().eq("project_id", projectId);
      await sb.from("projects").update({ team_id: null }).eq("id", projectId);
      setSelectedIds(new Set());
      setShareAll(true);
      onChanged(null);
      setOpen(false);
    } finally {
      setBusy(false);
    }
  };

  const handleToggleMember = async (memberUserId: string) => {
    const sb = supabase;
    if (!sb || !user) return;
    setBusy(true);
    try {
      if (!currentTeamId) {
        await sb.from("projects").update({ team_id: teamId }).eq("id", projectId);
        onChanged(teamId);
      }
      const next = new Set(selectedIds);
      if (next.has(memberUserId)) {
        next.delete(memberUserId);
        await sb
          .from("project_member_shares")
          .delete()
          .eq("project_id", projectId)
          .eq("user_id", memberUserId);
        if (next.size === 0) {
          await sb.from("projects").update({ team_id: null }).eq("id", projectId);
          onChanged(null);
          setShareAll(true);
        }
      } else {
        next.add(memberUserId);
        await sb.from("project_member_shares").upsert(
          {
            project_id: projectId,
            team_id: teamId,
            user_id: memberUserId,
            shared_by: user.id,
          },
          { onConflict: "project_id,user_id" }
        );
        setShareAll(false);
      }
      setSelectedIds(next);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div ref={containerRef} className="relative">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        className={`inline-flex h-7 items-center gap-1 rounded-md border px-2 text-[10px] font-medium transition-colors ${
          currentTeamId
            ? "border-[#7ee85a]/40 bg-[#7ee85a]/10 text-[#7ee85a]"
            : "border-white/15 text-white/60 hover:border-white/35 hover:text-white"
        }`}
      >
        <Users className="h-3 w-3" />
        {currentTeamId ? "Shared" : "Share"}
      </button>

      {open && (
        <div className="absolute bottom-8 right-0 z-50 w-60 rounded-xl border border-white/15 bg-[#111111] p-2.5 text-white shadow-2xl">
          <p className="mb-2 px-1 text-[10px] font-semibold uppercase tracking-wider text-white/55">
            Share Project With
          </p>
          <div className="space-y-1">
            <button
              type="button"
              disabled={busy}
              onClick={() => void handleShareAll()}
              className={`flex w-full items-center justify-between rounded-lg px-2 py-1.5 text-left text-xs transition-colors ${
                currentTeamId && shareAll
                  ? "bg-[#7ee85a]/15 font-medium text-[#7ee85a]"
                  : "text-white/80 hover:bg-white/5"
              }`}
            >
              <span>Share with all team</span>
              {currentTeamId && shareAll && <Check className="h-3.5 w-3.5" />}
            </button>

            {members.length > 0 && <div className="my-1 h-px bg-white/10" />}

            {members.map((m) => {
              const checked = selectedIds.has(m.user_id);
              return (
                <button
                  key={m.user_id}
                  type="button"
                  disabled={busy}
                  onClick={() => void handleToggleMember(m.user_id)}
                  className={`flex w-full items-center justify-between gap-2 rounded-lg px-2 py-1.5 text-left text-xs transition-colors ${
                    checked
                      ? "bg-[#7ee85a]/10 text-white"
                      : "text-white/70 hover:bg-white/5 hover:text-white"
                  }`}
                >
                  <span className="truncate">{m.invited_email}</span>
                  <span
                    className={`flex h-4 w-4 shrink-0 items-center justify-center rounded border ${
                      checked
                        ? "border-[#7ee85a] bg-[#7ee85a] text-[#050505]"
                        : "border-white/25"
                    }`}
                  >
                    {checked && <Check className="h-3 w-3" />}
                  </span>
                </button>
              );
            })}

            {currentTeamId && (
              <>
                <div className="my-1 h-px bg-white/10" />
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => void handleStopSharing()}
                  className="flex w-full items-center justify-center rounded-lg px-2 py-1.5 text-[11px] font-medium text-rose-300 transition-colors hover:bg-rose-500/10"
                >
                  Stop sharing (Private)
                </button>
              </>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
