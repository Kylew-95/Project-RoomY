"use client";

import React, { useEffect, useMemo, useRef, useState } from "react";
import { MousePointer2, Users } from "lucide-react";
import { supabase } from "@/lib/supabase";
import { useAuth } from "@/components/layout/AuthProvider";
import { useSceneStore } from "@/store/useSceneStore";
import type { SceneState } from "@/lib/types";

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

interface RemoteCursor {
  tabId: string;
  userId: string;
  name: string;
  color: string;
  xPct: number;
  yPct: number;
  ts: number;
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
  const [cursors, setCursors] = useState<Record<string, RemoteCursor>>({});
  const [showCursors, setShowCursors] = useState<boolean>(() => {
    if (typeof window === "undefined") return true;
    try {
      return localStorage.getItem("roomy_show_cursors") !== "0";
    } catch {
      return true;
    }
  });
  const [myStatus, setMyStatus] = useState<PresenceStatus>(() => {
    if (typeof window === "undefined") return "online";
    try {
      const saved = localStorage.getItem("roomy_user_status") as PresenceStatus | null;
      return saved === "online" || saved === "away" || saved === "busy" ? saved : "online";
    } catch {
      return "online";
    }
  });
  const [liveConnected, setLiveConnected] = useState(false);
  const [open, setOpen] = useState(false);
  const containerRef = useRef<HTMLDivElement>(null);
  const channelRef = useRef<ReturnType<NonNullable<typeof supabase>["channel"]> | null>(null);
  const tabIdRef = useRef<string>(
    typeof crypto !== "undefined" && typeof crypto.randomUUID === "function"
      ? crypto.randomUUID()
      : `tab-${Math.random().toString(36).slice(2)}`
  );
  const manualStatusRef = useRef<PresenceStatus | null>(null);
  const myStatusRef = useRef<PresenceStatus>("online");
  myStatusRef.current = myStatus;
  const userRef = useRef(user);
  userRef.current = user;

  useEffect(() => {
    const onDocClick = (e: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    document.addEventListener("mousedown", onDocClick);
    return () => document.removeEventListener("mousedown", onDocClick);
  }, []);

  const userId = user?.id;

  useEffect(() => {
    const sb = supabase;
    const currentUser = userRef.current;
    if (!sb || !projectId || !userId || !currentUser) {
      setMembers([]);
      setLiveConnected(false);
      return;
    }

    const tabId = tabIdRef.current;
    const me: PresenceMember = {
      userId,
      name: currentUser.full_name || currentUser.email || "Member",
      email: currentUser.email || "",
      avatarUrl: currentUser.avatar_url || null,
      color: colorForUser(userId),
      status: myStatusRef.current,
    };
    setMembers([me]);

    const channel = sb.channel(`roomy:project:${projectId.toLowerCase()}`, {
      config: {
        broadcast: { self: false, ack: false },
        presence: { key: tabId },
      },
    });
    channelRef.current = channel;

    let isSubscribed = false;
    let applyingRemote = false;

    const sendBroadcast = (event: string, payload: Record<string, unknown>) => {
      if (!isSubscribed) return;
      void channel.send({ type: "broadcast", event, payload });
    };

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
      .on("broadcast", { event: "cursor" }, ({ payload }) => {
        const c = payload as RemoteCursor | undefined;
        if (!c?.tabId || c.tabId === tabId) return;
        setCursors((prev) => ({
          ...prev,
          [c.tabId]: { ...c, ts: Date.now() },
        }));
      })
      .on("broadcast", { event: "scene_patch" }, ({ payload }) => {
        const msg = payload as
          | {
              tabId?: string;
              key?: "walls" | "dividers" | "furniture" | "flooring" | "floorings" | "groups";
              value?: unknown;
            }
          | undefined;
        if (!msg?.tabId || msg.tabId === tabId || !msg.key) return;
        applyingRemote = true;
        try {
          const cur = useSceneStore.getState().scene;
          const preserveHiddenList = (
            localList: { id: string; hidden?: boolean }[] | undefined,
            remoteList: { id: string; hidden?: boolean }[] | undefined
          ) => {
            if (!Array.isArray(remoteList)) return remoteList;
            const localMap = new Map((localList || []).map((it) => [it.id, it.hidden]));
            return remoteList.map((it) =>
              localMap.has(it.id) ? { ...it, hidden: localMap.get(it.id) } : it
            );
          };
          let mergedValue = msg.value;
          if (msg.key === "flooring" && msg.value && typeof msg.value === "object") {
            const rf = msg.value as { id: string; hidden?: boolean };
            mergedValue =
              cur.flooring && cur.flooring.id === rf.id
                ? { ...rf, hidden: cur.flooring.hidden }
                : rf;
          } else if (
            msg.key === "walls" ||
            msg.key === "dividers" ||
            msg.key === "furniture" ||
            msg.key === "floorings"
          ) {
            mergedValue = preserveHiddenList(
              cur[msg.key] as { id: string; hidden?: boolean }[] | undefined,
              msg.value as { id: string; hidden?: boolean }[] | undefined
            );
          }
          const next = { ...cur, [msg.key]: mergedValue } as SceneState;
          // Preserve each user's local selection, undo/redo stack & item/level visibility
          useSceneStore.setState({ scene: next, dirty: true });
        } finally {
          applyingRemote = false;
        }
      })
      .subscribe(async (status) => {
        if (status === "SUBSCRIBED") {
          isSubscribed = true;
          setLiveConnected(true);
          await channel.track(me);
        } else if (status === "CLOSED" || status === "CHANNEL_ERROR" || status === "TIMED_OUT") {
          isSubscribed = false;
          setLiveConnected(false);
        }
      });

    // Game-like per-slice live sync (only sends changed slice: furniture, walls, dividers, flooring, floorings, groups)
    let lastScene = useSceneStore.getState().scene;
    const pendingKeys = new Set<"walls" | "dividers" | "furniture" | "flooring" | "floorings" | "groups">();
    let syncTimer: number | null = null;
    const unsubScene = useSceneStore.subscribe((state) => {
      if (applyingRemote) {
        lastScene = state.scene;
        return;
      }
      const prev = lastScene;
      const cur = state.scene;
      if (cur === prev) return;
      if (cur.furniture !== prev.furniture) pendingKeys.add("furniture");
      if (cur.walls !== prev.walls) pendingKeys.add("walls");
      if (cur.dividers !== prev.dividers) pendingKeys.add("dividers");
      if (cur.flooring !== prev.flooring) pendingKeys.add("flooring");
      if (cur.floorings !== prev.floorings) pendingKeys.add("floorings");
      if (cur.groups !== prev.groups) pendingKeys.add("groups");
      lastScene = cur;
      if (pendingKeys.size === 0 || syncTimer !== null) return;
      syncTimer = window.setTimeout(() => {
        syncTimer = null;
        const latest = useSceneStore.getState().scene;
        pendingKeys.forEach((key) => {
          sendBroadcast("scene_patch", {
            tabId,
            key,
            value: latest[key],
          });
        });
        pendingKeys.clear();
      }, 45);
    });

    let lastSent = 0;
    const onPointerMove = (e: PointerEvent) => {
      if (!isSubscribed) return;
      const now = Date.now();
      if (now - lastSent < 45) return;
      lastSent = now;
      const w = window.innerWidth || 1;
      const h = window.innerHeight || 1;
      sendBroadcast("cursor", {
        tabId,
        userId,
        name: me.name,
        color: me.color,
        xPct: Math.max(0, Math.min(1, e.clientX / w)),
        yPct: Math.max(0, Math.min(1, e.clientY / h)),
        ts: now,
      });
    };
    window.addEventListener("pointermove", onPointerMove, { passive: true });

    const pruneTimer = window.setInterval(() => {
      const cutoff = Date.now() - 8000;
      setCursors((prev) => {
        let changed = false;
        const next: Record<string, RemoteCursor> = {};
        for (const [k, v] of Object.entries(prev)) {
          if (v.ts >= cutoff) next[k] = v;
          else changed = true;
        }
        return changed ? next : prev;
      });
    }, 2000);

    const trackStatus = (next: PresenceStatus) => {
      setMyStatus(next);
      setMembers((prev) =>
        prev.map((m) => (m.userId === userId ? { ...m, status: next } : m))
      );
      if (isSubscribed) {
        void channel.track({ ...me, status: next });
      }
    };

    const onVisibility = () => {
      if (manualStatusRef.current) return;
      trackStatus(document.visibilityState === "hidden" ? "away" : "online");
    };
    document.addEventListener("visibilitychange", onVisibility);

    const onStatusEvent = (e: Event) => {
      const next = (e as CustomEvent<PresenceStatus>).detail;
      if (next === "online" || next === "away" || next === "busy") {
        manualStatusRef.current = next === "online" ? null : next;
        trackStatus(next);
      }
    };
    window.addEventListener("roomy-status-change", onStatusEvent);

    return () => {
      isSubscribed = false;
      setLiveConnected(false);
      document.removeEventListener("visibilitychange", onVisibility);
      window.removeEventListener("roomy-status-change", onStatusEvent);
      window.removeEventListener("pointermove", onPointerMove);
      window.clearInterval(pruneTimer);
      if (syncTimer !== null) window.clearTimeout(syncTimer);
      unsubScene();
      channelRef.current = null;
      void sb.removeChannel(channel);
    };
  }, [projectId, userId]);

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

  const toggleCursors = () => {
    setShowCursors((prev) => {
      const next = !prev;
      try {
        localStorage.setItem("roomy_show_cursors", next ? "1" : "0");
      } catch {
        // ignore storage errors
      }
      return next;
    });
  };

  const visible = useMemo(() => members.slice(0, 3), [members]);
  const overflow = Math.max(0, members.length - 3);
  const activeCursors = useMemo(() => Object.values(cursors), [cursors]);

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
              {liveConnected ? `${members.length} live` : "Connecting…"}
            </span>
          </div>
          <button
            type="button"
            onClick={toggleCursors}
            className="mb-2.5 flex w-full items-center justify-between rounded-lg border border-white/10 bg-[#161616] px-2.5 py-1.5 text-[11px] font-medium text-white/80 transition-colors hover:border-white/25 hover:text-white"
          >
            <span className="inline-flex items-center gap-1.5">
              <MousePointer2 className="h-3.5 w-3.5 text-[#7ee85a]" />
              Live cursors
            </span>
            <span className={showCursors ? "text-[#7ee85a]" : "text-white/40"}>
              {showCursors ? "Shown" : "Hidden"}
            </span>
          </button>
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

      {/* Remote collaborator live cursors overlay */}
      {showCursors && activeCursors.length > 0 && (
        <div className="pointer-events-none fixed inset-0 z-50 overflow-hidden">
          {activeCursors.map((c) => (
            <div
              key={c.tabId}
              className="absolute left-0 top-0 transition-transform duration-75 ease-linear"
              style={{
                transform: `translate3d(${(c.xPct * 100).toFixed(2)}vw, ${(c.yPct * 100).toFixed(2)}vh, 0)`,
              }}
            >
              <MousePointer2
                className="h-4 w-4 -translate-x-0.5 -translate-y-0.5 drop-shadow-[0_1px_3px_rgba(0,0,0,0.85)]"
                style={{ color: c.color, fill: c.color }}
              />
              <span
                className="ml-2 inline-block whitespace-nowrap rounded-full px-2 py-0.5 text-[10px] font-semibold text-[#050505] shadow"
                style={{ backgroundColor: c.color }}
              >
                {c.name.split(" ")[0]}
              </span>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
