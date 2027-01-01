/**
 * Live System Announcement Banner rendered across the RoomY app.
 *
 * Fetches the active announcement from `GET /api/admin/announcement` (managed
 * from the standalone `/admin` console) and displays headline, optional extra
 * description, and tone styling with per-message dismissal.
 */

"use client";

import React, { useEffect, useState } from "react";
import { AlertTriangle, CheckCircle2, Info, X } from "lucide-react";
import { API_BASE_URL } from "@/lib/api";

interface AnnouncementPayload {
  enabled: boolean;
  message: string;
  description?: string;
  tone?: "info" | "success" | "warning";
  updated_at?: string | null;
}

const DISMISS_KEY = "roomy_dismissed_banner_id";

/** Displays the currently enabled RoomY system banner above the navbar. */
export function SystemAnnouncementBanner() {
  const [banner, setBanner] = useState<AnnouncementPayload | null>(null);
  const [dismissed, setDismissed] = useState(false);

  useEffect(() => {
    let active = true;
    fetch(`${API_BASE_URL}/api/admin/announcement`, { cache: "no-store" })
      .then((res) => (res.ok ? res.json() : null))
      .then((data: AnnouncementPayload | null) => {
        if (!active || !data || !data.enabled || !data.message?.trim()) return;
        const id = `${data.updated_at || ""}:${data.message}`;
        try {
          if (sessionStorage.getItem(DISMISS_KEY) === id) {
            setDismissed(true);
            return;
          }
        } catch {}
        setBanner(data);
      })
      .catch(() => {
        // Silent fail so the app never breaks if backend is briefly unreachable
      });
    return () => {
      active = false;
    };
  }, []);

  if (!banner || dismissed) return null;

  const tone = banner.tone || "info";
  const styles =
    tone === "warning"
      ? "border-amber-400/35 bg-amber-950/90 text-amber-100"
      : tone === "success"
        ? "border-[#7ee85a]/40 bg-[#0d1f0a] text-[#d9f9cd]"
        : "border-white/15 bg-[#0f172a] text-white";

  const Icon =
    tone === "warning" ? AlertTriangle : tone === "success" ? CheckCircle2 : Info;

  const handleDismiss = () => {
    const id = `${banner.updated_at || ""}:${banner.message}`;
    try {
      sessionStorage.setItem(DISMISS_KEY, id);
    } catch {}
    setDismissed(true);
  };

  return (
    <div className={`relative z-50 border-b px-4 py-2 text-xs ${styles}`}>
      <div className="mx-auto flex max-w-7xl items-start justify-between gap-3 sm:items-center">
        <div className="flex items-start gap-2 sm:items-center">
          <Icon className="mt-0.5 h-3.5 w-3.5 shrink-0 sm:mt-0" />
          <div className="flex flex-wrap items-baseline gap-x-2 gap-y-0.5">
            <span className="font-semibold">{banner.message}</span>
            {banner.description?.trim() && (
              <span className="text-[11px] opacity-80">{banner.description}</span>
            )}
          </div>
        </div>
        <button
          type="button"
          onClick={handleDismiss}
          aria-label="Dismiss announcement"
          className="rounded p-0.5 opacity-70 transition hover:bg-white/10 hover:opacity-100"
        >
          <X className="h-3.5 w-3.5" />
        </button>
      </div>
    </div>
  );
}
