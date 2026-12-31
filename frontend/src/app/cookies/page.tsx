/**
 * Cookie Policy page for RoomY Studio.
 *
 * Describes essential, analytics, and marketing cookie categories and provides
 * a control to reopen the consent preferences dialog at any time.
 */

"use client";

import React from "react";
import Link from "next/link";
import { ArrowLeft, SlidersHorizontal } from "lucide-react";
import { openCookiePreferences } from "@/lib/consent";

/** Renders the Cookie Policy page with a button to manage saved consent preferences. */
export default function CookiesPolicyPage() {
  return (
    <div className="min-h-screen bg-[#050505] text-white">
      <main className="mx-auto max-w-3xl space-y-6 px-4 py-12 sm:px-8">
        <Link
          href="/"
          className="inline-flex items-center gap-2 text-xs font-medium text-white/60 transition hover:text-white"
        >
          <ArrowLeft className="h-4 w-4" />
          Back to RoomY Studio
        </Link>

        <div className="space-y-2 border-b border-white/10 pb-6">
          <p className="text-xs uppercase tracking-[0.2em] text-[#7ee85a]">Legal</p>
          <h1 className="text-3xl font-semibold tracking-tight">Cookie Policy</h1>
          <p className="text-xs text-white/50">Last updated: December 31, 2026</p>
        </div>

        <section className="space-y-3 text-sm leading-relaxed text-white/75">
          <h2 className="text-lg font-semibold text-white">Categories of cookies we use</h2>
          <ul className="list-disc space-y-2 pl-5">
            <li>
              <strong className="text-white">Essential (Always On):</strong> Supabase authentication
              session cookies and security tokens required for sign-in, MFA, and CSRF protection.
            </li>
            <li>
              <strong className="text-white">Analytics (Opt-In):</strong> Vercel Analytics and Speed
              Insights to help us understand page performance and reliability. These only load after
              you opt in.
            </li>
            <li>
              <strong className="text-white">Marketing (Opt-In):</strong> Optional product update or
              campaign attribution storage. Disabled by default.
            </li>
          </ul>
        </section>

        <div className="rounded-2xl border border-white/10 bg-[#0e0e0e] p-5">
          <p className="text-sm font-medium">Change your consent choices at any time</p>
          <p className="mt-1 text-xs text-white/55">
            Your preferences are saved in this browser and can be updated whenever you like.
          </p>
          <button
            type="button"
            onClick={openCookiePreferences}
            className="mt-4 inline-flex h-9 items-center gap-2 rounded-md bg-[#7ee85a] px-4 text-xs font-semibold text-[#000001] transition hover:bg-[#94f073]"
          >
            <SlidersHorizontal className="h-3.5 w-3.5" />
            Manage cookie preferences
          </button>
        </div>
      </main>
    </div>
  );
}
