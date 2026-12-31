/**
 * Global cookie and privacy consent banner component.
 *
 * Displays on first visit (or when reopened from settings/policy pages) and
 * allows users to accept all cookies, reject non-essential categories, or
 * customize analytics and marketing preferences individually.
 */

"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import { ShieldCheck, SlidersHorizontal, X } from "lucide-react";
import {
  OPEN_CONSENT_EVENT,
  readCookieConsent,
  writeCookieConsent,
} from "@/lib/consent";

/** Renders the interactive cookie consent banner and handles saving user preferences. */
export function CookieConsentBanner() {
  const [visible, setVisible] = useState(false);
  const [customizing, setCustomizing] = useState(false);
  const [analytics, setAnalytics] = useState(false);
  const [marketing, setMarketing] = useState(false);

  useEffect(() => {
    const existing = readCookieConsent();
    if (!existing) {
      setVisible(true);
    } else {
      setAnalytics(existing.analytics);
      setMarketing(existing.marketing);
    }

    const handleOpen = () => {
      const current = readCookieConsent();
      if (current) {
        setAnalytics(current.analytics);
        setMarketing(current.marketing);
      }
      setCustomizing(true);
      setVisible(true);
    };

    window.addEventListener(OPEN_CONSENT_EVENT, handleOpen);
    return () => window.removeEventListener(OPEN_CONSENT_EVENT, handleOpen);
  }, []);

  if (!visible) return null;

  const handleSave = (nextAnalytics: boolean, nextMarketing: boolean) => {
    writeCookieConsent({ analytics: nextAnalytics, marketing: nextMarketing });
    setAnalytics(nextAnalytics);
    setMarketing(nextMarketing);
    setCustomizing(false);
    setVisible(false);
  };

  return (
    <div
      role="dialog"
      aria-live="polite"
      aria-label="Cookie and privacy preferences"
      className="fixed inset-x-0 bottom-0 z-50 p-3 sm:p-5"
    >
      <div className="mx-auto max-w-4xl rounded-2xl border border-white/15 bg-[#0d0d0d]/95 p-4 text-white shadow-2xl backdrop-blur-md sm:p-5">
        <div className="flex items-start justify-between gap-4">
          <div className="flex items-start gap-3">
            <ShieldCheck className="mt-0.5 h-5 w-5 shrink-0 text-[#7ee85a]" />
            <div className="space-y-1">
              <h2 className="text-sm font-semibold">Your privacy choices</h2>
              <p className="text-xs leading-relaxed text-white/65">
                RoomY Studio uses essential cookies to keep you signed in and protect your account.
                With your permission, we also use optional analytics to improve performance. Read our{" "}
                <Link href="/privacy" className="text-[#7ee85a] underline underline-offset-2 hover:text-white">
                  Privacy Policy
                </Link>{" "}
                and{" "}
                <Link href="/cookies" className="text-[#7ee85a] underline underline-offset-2 hover:text-white">
                  Cookie Policy
                </Link>
                .
              </p>
            </div>
          </div>
          {readCookieConsent() && (
            <button
              type="button"
              onClick={() => setVisible(false)}
              aria-label="Close cookie preferences"
              className="rounded-md p-1 text-white/50 transition hover:bg-white/10 hover:text-white"
            >
              <X className="h-4 w-4" />
            </button>
          )}
        </div>

        {customizing && (
          <div className="mt-4 grid gap-2.5 border-t border-white/10 pt-4 sm:grid-cols-3">
            <div className="rounded-xl border border-white/10 bg-[#151515] p-3">
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold">Essential</span>
                <span className="text-[11px] text-[#7ee85a]">Always on</span>
              </div>
              <p className="mt-1 text-[11px] text-white/55">
                Required for login sessions, security, and MFA.
              </p>
            </div>

            <label className="flex cursor-pointer flex-col justify-between rounded-xl border border-white/10 bg-[#151515] p-3">
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold">Analytics</span>
                <input
                  type="checkbox"
                  checked={analytics}
                  onChange={(e) => setAnalytics(e.target.checked)}
                  className="h-4 w-4 accent-[#7ee85a]"
                />
              </div>
              <p className="mt-1 text-[11px] text-white/55">
                Privacy-focused usage and speed metrics (Vercel Analytics).
              </p>
            </label>

            <label className="flex cursor-pointer flex-col justify-between rounded-xl border border-white/10 bg-[#151515] p-3">
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold">Marketing</span>
                <input
                  type="checkbox"
                  checked={marketing}
                  onChange={(e) => setMarketing(e.target.checked)}
                  className="h-4 w-4 accent-[#7ee85a]"
                />
              </div>
              <p className="mt-1 text-[11px] text-white/55">
                Optional product updates and campaign attribution.
              </p>
            </label>
          </div>
        )}

        <div className="mt-4 flex flex-wrap items-center justify-end gap-2">
          <button
            type="button"
            onClick={() => setCustomizing((v) => !v)}
            className="inline-flex h-9 items-center gap-1.5 rounded-md border border-white/15 px-3.5 text-xs font-medium text-white/85 transition hover:bg-white/10"
          >
            <SlidersHorizontal className="h-3.5 w-3.5" />
            {customizing ? "Hide options" : "Customize"}
          </button>
          <button
            type="button"
            onClick={() => handleSave(false, false)}
            className="inline-flex h-9 items-center rounded-md border border-white/15 px-3.5 text-xs font-medium text-white transition hover:bg-white/10"
          >
            Reject non-essential
          </button>
          {customizing ? (
            <button
              type="button"
              onClick={() => handleSave(analytics, marketing)}
              className="inline-flex h-9 items-center rounded-md bg-[#7ee85a] px-4 text-xs font-semibold text-[#000001] transition hover:bg-[#94f073]"
            >
              Save preferences
            </button>
          ) : (
            <button
              type="button"
              onClick={() => handleSave(true, true)}
              className="inline-flex h-9 items-center rounded-md bg-[#7ee85a] px-4 text-xs font-semibold text-[#000001] transition hover:bg-[#94f073]"
            >
              Accept all
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
