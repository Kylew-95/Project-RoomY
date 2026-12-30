"use client";

import React, { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  CreditCard,
  LayoutDashboard,
  LogOut,
  User as UserIcon,
} from "lucide-react";
import { useAuth } from "@/components/layout/AuthProvider";

type UserPresenceStatus = "online" | "away" | "busy";

const STATUS_META: Record<UserPresenceStatus, { label: string; color: string }> = {
  online: { label: "Online", color: "#7ee85a" },
  away: { label: "Away", color: "#fbbf24" },
  busy: { label: "Busy", color: "#f43f5e" },
};

export function ProfileMenu() {
  const router = useRouter();
  const { user, logout } = useAuth();
  const [open, setOpen] = useState(false);
  const [imgError, setImgError] = useState(false);
  const [presenceStatus, setPresenceStatus] = useState<UserPresenceStatus>(() => {
    if (typeof window === "undefined") return "online";
    try {
      const saved = localStorage.getItem("roomy_user_status") as UserPresenceStatus | null;
      return saved && saved in STATUS_META ? saved : "online";
    } catch {
      return "online";
    }
  });
  const containerRef = useRef<HTMLDivElement>(null);

  const handleSetStatus = (next: UserPresenceStatus) => {
    setPresenceStatus(next);
    try {
      localStorage.setItem("roomy_user_status", next);
      window.dispatchEvent(new CustomEvent("roomy-status-change", { detail: next }));
    } catch {
      // ignore storage errors
    }
  };

  useEffect(() => {
    const onDocClick = (e: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setOpen(false);
    };
    document.addEventListener("mousedown", onDocClick);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onDocClick);
      document.removeEventListener("keydown", onKey);
    };
  }, []);

  if (!user) return null;

  const initials = (user.full_name || user.email || "R")
    .split(" ")
    .map((n) => n[0])
    .join("")
    .slice(0, 2)
    .toUpperCase();

  const showAvatar = Boolean(user.avatar_url) && !imgError;

  return (
    <div ref={containerRef} className="relative">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        className="relative flex h-9 w-9 items-center justify-center rounded-full bg-[#d2e6d1] text-xs font-bold text-[#000001] ring-1 ring-white/15 transition hover:ring-[#7ee85a]"
        aria-label="Open profile menu"
        aria-expanded={open}
      >
        {showAvatar ? (
          <img
            src={user.avatar_url!}
            alt={user.full_name}
            referrerPolicy="no-referrer"
            onError={() => setImgError(true)}
            className="h-full w-full rounded-full object-cover"
          />
        ) : (
          initials
        )}
        <span
          className="absolute bottom-0 right-0 h-2.5 w-2.5 rounded-full border-2 border-[#080808]"
          style={{ backgroundColor: STATUS_META[presenceStatus].color }}
          title={STATUS_META[presenceStatus].label}
        />
      </button>

      {open && (
        <div className="absolute right-0 top-12 z-50 w-64 overflow-hidden rounded-2xl border border-white/15 bg-[#101010] p-2 text-white shadow-[0_24px_60px_rgba(0,0,0,0.75)]">
          {/* Header */}
          <div className="flex items-center gap-3 px-2.5 py-2.5">
            <div className="relative flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-[#d2e6d1] text-sm font-bold text-[#000001]">
              {showAvatar ? (
                <img
                  src={user.avatar_url!}
                  alt={user.full_name}
                  referrerPolicy="no-referrer"
                  onError={() => setImgError(true)}
                  className="h-full w-full rounded-full object-cover"
                />
              ) : (
                initials
              )}
              <span
                className="absolute bottom-0 right-0 h-2.5 w-2.5 rounded-full border-2 border-[#101010]"
                style={{ backgroundColor: STATUS_META[presenceStatus].color }}
              />
            </div>
            <div className="min-w-0">
              <p className="truncate text-sm font-semibold text-white">{user.full_name}</p>
              <p className="truncate text-xs text-white/50">{user.email}</p>
            </div>
          </div>

          <div className="mb-1.5 flex items-center gap-1 rounded-lg border border-white/10 bg-[#161616] p-1">
            {(["online", "away", "busy"] as const).map((st) => (
              <button
                key={st}
                type="button"
                onClick={() => handleSetStatus(st)}
                className={`flex flex-1 items-center justify-center gap-1 rounded px-1.5 py-1 text-[10px] font-medium transition-colors ${
                  presenceStatus === st ? "bg-white/10 text-white" : "text-white/50 hover:text-white/85"
                }`}
              >
                <span
                  className="h-1.5 w-1.5 rounded-full"
                  style={{ backgroundColor: STATUS_META[st].color }}
                />
                {STATUS_META[st].label}
              </button>
            ))}
          </div>

          <div className="my-1.5 h-px bg-white/10" />

          {/* Account group */}
          <div className="space-y-0.5">
            <Link
              href="/profile"
              onClick={() => setOpen(false)}
              className="flex items-center gap-2.5 rounded-lg px-2.5 py-2 text-sm text-white/85 transition hover:bg-[#7ee85a]/10 hover:text-[#7ee85a]"
            >
              <UserIcon className="h-4 w-4 opacity-80" />
              View Profile
            </Link>
            <Link
              href="/billing"
              onClick={() => setOpen(false)}
              className="flex items-center gap-2.5 rounded-lg px-2.5 py-2 text-sm text-white/85 transition hover:bg-[#7ee85a]/10 hover:text-[#7ee85a]"
            >
              <CreditCard className="h-4 w-4 opacity-80" />
              Subscription
            </Link>
          </div>

          <div className="my-1.5 h-px bg-white/10" />

          {/* Workspace group */}
          <div className="space-y-0.5">
            <Link
              href="/dashboard"
              onClick={() => setOpen(false)}
              className="flex items-center gap-2.5 rounded-lg px-2.5 py-2 text-sm text-white/85 transition hover:bg-white/5 hover:text-white"
            >
              <LayoutDashboard className="h-4 w-4 opacity-80" />
              Dashboard
            </Link>
          </div>

          <div className="my-1.5 h-px bg-white/10" />

          <button
            type="button"
            onClick={() => {
              setOpen(false);
              void logout();
            }}
            className="flex w-full items-center gap-2.5 rounded-lg px-2.5 py-2 text-sm text-white/85 transition hover:bg-rose-500/10 hover:text-rose-400"
          >
            <LogOut className="h-4 w-4 opacity-80" />
            Sign Out
          </button>
        </div>
      )}
    </div>
  );
}
