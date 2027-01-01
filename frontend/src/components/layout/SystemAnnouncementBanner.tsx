/**
 * Live System Announcement Banner rendered across the RoomY app.
 *
 * Fetches the active announcement from `GET /api/admin/announcement` (managed
 * from the standalone `/admin` console) and renders a sticky, smoothly
 * scrolling ticker using `react-fast-marquee` with headline, optional extra
 * description, tone styling, and an edge-aligned dismiss button.
 */

"use client";

import React, { useEffect, useState } from "react";
import Marquee from "react-fast-marquee";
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

/** Displays the currently enabled RoomY system banner pinned above the navbar. */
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
      ? "border-amber-400/35 bg-amber-950/95 text-amber-100"
      : tone === "success"
        ? "border-[#7ee85a]/40 bg-[#0d1f0a]/95 text-[#d9f9cd]"
        : "border-white/15 bg-[#0f172a]/95 text-white";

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
    <div className={`sticky top-0 z-50 flex w-full items-center overflow-hidden border-b py-2 text-xs backdrop-blur ${styles}`}>
      <div className="min-w-0 flex-1 overflow-hidden">
        <Marquee autoFill pauseOnHover speed={42} gradient={false}>
          <span className="inline-flex items-center gap-2 pr-14 whitespace-nowrap">
            <Icon className="h-3.5 w-3.5 shrink-0" />
            <span className="font-semibold">{banner.message}</span>
            {banner.description?.trim() && (
              <span className="text-[11px] opacity-80">{banner.description}</span>
            )}
          </span>
        </Marquee>
      </div>
      <button
        type="button"
        onClick={handleDismiss}
        aria-label="Dismiss announcement"
        className="ml-2 mr-1.5 flex h-6 w-6 shrink-0 items-center justify-center rounded opacity-75 transition hover:bg-white/15 hover:opacity-100"
      >
        <X className="h-3.5 w-3.5" />
      </button>
    </div>
  );
}
