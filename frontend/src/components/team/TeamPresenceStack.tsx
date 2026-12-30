"use client";

import React, { useEffect, useMemo, useRef, useState } from "react";
import { Users } from "lucide-react";
import { supabase } from "@/lib/supabase";
import { useAuth } from "@/components/layout/AuthProvider";

interface PresenceMember {
  userId: string;
  name: string;
  email: string;
  avatarUrl?: string | null;
  color: string;
}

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
  const [open, setOpen] = useState(false);
  const containerRef = useRef<HTMLDivElement>(null);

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
    };
    setMembers([me]);

    const channel = sb.channel(`roomy:project:${projectId}`, {
      config: { presence: { key: user.id } },
    });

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

    return () => {
      void sb.removeChannel(channel);
    };
  }, [projectId, user]);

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
            <span
              key={m.userId}
              className="relative flex h-6 w-6 shrink-0 items-center justify-center overflow-hidden rounded-full border-2 border-[#0e0e0e] text-[9px] font-bold text-[#050505]"
              style={{ backgroundColor: m.color }}
              title={m.name}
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
                    style={{ backgroundColor: m.color }}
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
