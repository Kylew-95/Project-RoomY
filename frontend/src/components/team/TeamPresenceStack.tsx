"use client";

import React, { useEffect, useMemo, useRef, useState } from "react";
import { Users } from "lucide-react";
import { supabase } from "@/lib/supabase";
import { useAuth } from "@/components/layout/AuthProvider";

type PresenceStatus = "online" | "away" | "busy";

interface PresenceMember {
  userId: string;
  name: string;
  email: string;
  avatarUrl?: string | null;
  color: string;
  status: PresenceStatus;
}

const STATUS_DOT: Record<PresenceStatus, string> = {
  online: "#7ee85a",
  away: "#fbbf24",
  busy: "#f43f5e",
};

const STATUS_LABEL: Record<PresenceStatus, string> = {
  online: "Online",
  away: "Away",
  busy: "Busy",
};

const AVATAR_COLORS = [
  "#7ee85a",
  "#38bdf8",
  "#f472b6",
  "#fbbf24",
  "#a78bfa",
  "#fb923c",
];

function colorForUser(id: string): string {
  let hash = 0;
  for (let i = 0; i < id.length; i++) {
    hash = (hash * 31 + id.charCodeAt(i)) | 0;
  }
  return AVATAR_COLORS[Math.abs(hash) % AVATAR_COLORS.length];
}

export function TeamPresenceStack({ projectId }: { projectId?: string }) {
  const { user } = useAuth();
  const [members, setMembers] = useState<PresenceMember[]>([]);
  const [myStatus, setMyStatus] = useState<PresenceStatus>("online");
  const [open, setOpen] = useState(false);
  const containerRef = useRef<HTMLDivElement>(null);
  const channelRef = useRef<ReturnType<NonNullable<typeof supabase>["channel"]> | null>(null);
  const manualStatusRef = useRef<PresenceStatus | null>(null);
  const myStatusRef = useRef<PresenceStatus>("online");
  myStatusRef.current = myStatus;

  useEffect(() => {
    const onDocClick = (e: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    document.addEventListener("mousedown", onDocClick);
    return () => document.removeEventListener("mousedown", onDocClick);
  }, []);

  useEffect(() => {
    const sb = supabase;
    if (!sb || !projectId || !user) {
      setMembers([]);
      return;
    }

    const me: PresenceMember = {
      userId: user.id,
      name: user.full_name || user.email || "Member",
      email: user.email || "",
      avatarUrl: user.avatar_url || null,
      color: colorForUser(user.id),
      status: myStatusRef.current,
    };
    setMembers([me]);

    const channel = sb.channel(`roomy:project:${projectId}`, {
      config: { presence: { key: user.id } },
    });
    channelRef.current = channel;

    channel
      .on("presence", { event: "sync" }, () => {
        const state = channel.presenceState<PresenceMember>();
        const list: PresenceMember[] = [];
        const seen = new Set<string>();
        for (const entries of Object.values(state)) {
          for (const entry of entries) {
            if (!entry?.userId || seen.has(entry.userId)) continue;
            seen.add(entry.userId);
            list.push({
              userId: entry.userId,
              name: entry.name || entry.email || "Member",
              email: entry.email || "",
              avatarUrl: entry.avatarUrl || null,
              color: entry.color || colorForUser(entry.userId),
              status: entry.status || "online",
            });
          }
        }
        if (list.length > 0) setMembers(list);
      })
      .subscribe(async (status) => {
        if (status === "SUBSCRIBED") {
          await channel.track(me);
        }
      });

    const trackStatus = (next: PresenceStatus) => {
      setMyStatus(next);
      setMembers((prev) =>
        prev.map((m) => (m.userId === user.id ? { ...m, status: next } : m))
      );
      void channel.track({ ...me, status: next });
    };

    const onVisibility = () => {
      if (manualStatusRef.current) return;
      trackStatus(document.visibilityState === "hidden" ? "away" : "online");
    };
    document.addEventListener("visibilitychange", onVisibility);

    return () => {
      document.removeEventListener("visibilitychange", onVisibility);
      channelRef.current = null;
      void sb.removeChannel(channel);
    };
  }, [projectId, user]);

  const handleSetStatus = (next: PresenceStatus) => {
    manualStatusRef.current = next === "online" ? null : next;
    setMyStatus(next);
    if (!user) return;
    setMembers((prev) =>
      prev.map((m) => (m.userId === user.id ? { ...m, status: next } : m))
    );
    const ch = channelRef.current;
    if (ch) {
      void ch.track({
        userId: user.id,
        name: user.full_name || user.email || "Member",
        email: user.email || "",
        avatarUrl: user.avatar_url || null,
        color: colorForUser(user.id),
        status: next,
      });
    }
  };

  const visible = useMemo(() => members.slice(0, 3), [members]);
  const overflow = Math.max(0, members.length - 3);

  if (!user || members.length === 0) return null;

  return (
    <div ref={containerRef} className="relative flex items-center">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        title={`${members.length} active in this session`}
        aria-label="Active session members"
        className="flex items-center -space-x-2 rounded-full border border-white/10 bg-background/80 px-1.5 py-1 transition hover:border-[#7ee85a]/50"
      >
        {visible.map((m) => {
          const initials = (m.name || m.email || "?").slice(0, 2).toUpperCase();
          return (
            <span key={m.userId} className="relative shrink-0" title={`${m.name} · ${STATUS_LABEL[m.status]}`}>
              <span
                className="flex h-6 w-6 items-center justify-center overflow-hidden rounded-full border-2 border-[#0e0e0e] text-[9px] font-bold text-[#050505]"
                style={{ backgroundColor: m.color }}
              >
                {m.avatarUrl ? (
                  <img
                    src={m.avatarUrl}
                    alt={m.name}
                    referrerPolicy="no-referrer"
                    className="h-full w-full object-cover"
                  />
                ) : (
                  initials
                )}
              </span>
              <span
                className="absolute -bottom-0.5 -right-0.5 h-2.5 w-2.5 rounded-full border-2 border-[#0e0e0e]"
                style={{ backgroundColor: STATUS_DOT[m.status] }}
              />
            </span>
          );
        })}
        {overflow > 0 && (
          <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full border-2 border-[#0e0e0e] bg-white/15 text-[9px] font-semibold text-white">
            +{overflow}
          </span>
        )}
      </button>

      {open && (
        <div className="absolute right-0 top-10 z-50 w-64 rounded-xl border border-white/15 bg-[#101010] p-3 text-white shadow-2xl">
          <div className="mb-2 flex items-center justify-between">
            <span className="inline-flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-white/75">
              <Users className="h-3.5 w-3.5 text-[#7ee85a]" />
              In This Session
            </span>
            <span className="rounded-full bg-[#7ee85a]/15 px-2 py-0.5 text-[10px] font-medium text-[#7ee85a]">
              {members.length} live
            </span>
          </div>
          <div className="mb-2.5 flex items-center gap-1 rounded-lg border border-white/10 bg-[#161616] p-1">
            {(["online", "away", "busy"] as const).map((st) => (
              <button
                key={st}
                type="button"
                onClick={() => handleSetStatus(st)}
                className={`flex flex-1 items-center justify-center gap-1 rounded px-1.5 py-1 text-[10px] font-medium transition-colors ${
                  myStatus === st ? "bg-white/10 text-white" : "text-white/50 hover:text-white/85"
                }`}
              >
                <span
                  className="h-1.5 w-1.5 rounded-full"
                  style={{ backgroundColor: STATUS_DOT[st] }}
                />
                {STATUS_LABEL[st]}
              </button>
            ))}
          </div>
          <div className="space-y-1.5">
            {members.map((m) => {
              const initials = (m.name || m.email || "?").slice(0, 2).toUpperCase();
              return (
                <div
                  key={m.userId}
                  className="flex items-center gap-2 rounded-lg bg-white/[0.03] px-2 py-1.5"
                >
                  <span
                    className="flex h-6 w-6 shrink-0 items-center justify-center overflow-hidden rounded-full text-[9px] font-bold text-[#050505]"
                    style={{ backgroundColor: m.color }}
                  >
                    {m.avatarUrl ? (
                      <img
                        src={m.avatarUrl}
                        alt={m.name}
                        referrerPolicy="no-referrer"
                        className="h-full w-full object-cover"
                      />
                    ) : (
                      initials
                    )}
                  </span>
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-xs font-medium text-white">
                      {m.name}
                      {m.userId === user.id && (
                        <span className="ml-1 text-[10px] text-white/45">(you)</span>
                      )}
                    </p>
                    {m.email && (
                      <p className="truncate text-[10px] text-white/45">{m.email}</p>
                    )}
                  </div>
                  <span
                    className="h-2 w-2 shrink-0 rounded-full"
                    style={{ backgroundColor: STATUS_DOT[m.status] }}
                    title={STATUS_LABEL[m.status]}
                  />
                </div>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
}
