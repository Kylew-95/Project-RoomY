/**
 * Profile settings card for global privacy and Data Subject Rights (DSR).
 *
 * Lets signed-in users download a JSON export of their personal data, reopen
 * cookie consent preferences, view legal policies, or permanently delete
 * their account after explicit DELETE confirmation.
 */

"use client";

import React, { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Download, Shield, SlidersHorizontal, Trash2 } from "lucide-react";
import { api } from "@/lib/api";
import { openCookiePreferences } from "@/lib/consent";
import { supabase } from "@/lib/supabase";

/** Renders the Privacy & Data Rights controls on the user profile page. */
export function PrivacyDataCard() {
  const router = useRouter();
  const [exporting, setExporting] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [confirmText, setConfirmText] = useState("");
  const [statusMsg, setStatusMsg] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const handleExport = async () => {
    setStatusMsg(null);
    setErrorMsg(null);
    setExporting(true);
    try {
      const data = await api.exportMyData();
      const blob = new Blob([JSON.stringify(data, null, 2)], { type: "application/json" });
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = `roomy-data-export-${new Date().toISOString().slice(0, 10)}.json`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);
      setStatusMsg("Your data export has been downloaded.");
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "Failed to export your data.");
    } finally {
      setExporting(false);
    }
  };

  const handleDelete = async () => {
    if (confirmText.trim().toUpperCase() !== "DELETE") {
      setErrorMsg("Type DELETE to permanently remove your account.");
      return;
    }
    setStatusMsg(null);
    setErrorMsg(null);
    setDeleting(true);
    try {
      await api.deleteMyAccount("DELETE");
      if (supabase) {
        await supabase.auth.signOut();
      }
      router.push("/");
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "Failed to delete account.");
      setDeleting(false);
    }
  };

  return (
    <div className="space-y-4 rounded-2xl border border-white/10 bg-[#0e0e0e] p-6">
      <div className="flex items-center gap-2">
        <Shield className="h-5 w-5 text-[#7ee85a]" />
        <h2 className="text-lg font-semibold">Privacy &amp; Data Rights</h2>
      </div>
      <p className="text-xs text-white/60">
        Exercise your GDPR, UK GDPR, CCPA, and global privacy rights: download a copy of your data,
        update cookie consent, or permanently delete your account.
      </p>

      {statusMsg && (
        <div className="rounded-lg border border-emerald-400/40 bg-emerald-500/10 px-3 py-2 text-xs text-emerald-200">
          {statusMsg}
        </div>
      )}
      {errorMsg && (
        <div className="rounded-lg border border-rose-400/40 bg-rose-500/10 px-3 py-2 text-xs text-rose-200">
          {errorMsg}
        </div>
      )}

      <div className="flex flex-wrap gap-3">
        <button
          type="button"
          onClick={handleExport}
          disabled={exporting}
          className="inline-flex h-9 items-center gap-2 rounded-md border border-white/15 px-4 text-xs font-medium text-white transition hover:bg-white/10 disabled:opacity-50"
        >
          <Download className="h-3.5 w-3.5" />
          {exporting ? "Preparing export..." : "Download my data"}
        </button>
        <button
          type="button"
          onClick={openCookiePreferences}
          className="inline-flex h-9 items-center gap-2 rounded-md border border-white/15 px-4 text-xs font-medium text-white transition hover:bg-white/10"
        >
          <SlidersHorizontal className="h-3.5 w-3.5" />
          Cookie preferences
        </button>
        <button
          type="button"
          onClick={() => {
            setConfirmOpen((v) => !v);
            setConfirmText("");
            setErrorMsg(null);
          }}
          className="inline-flex h-9 items-center gap-2 rounded-md border border-rose-500/40 bg-rose-500/10 px-4 text-xs font-medium text-rose-200 transition hover:bg-rose-500/20"
        >
          <Trash2 className="h-3.5 w-3.5" />
          Delete account
        </button>
      </div>

      {confirmOpen && (
        <div className="space-y-3 rounded-xl border border-rose-500/30 bg-rose-950/20 p-4">
          <p className="text-xs text-rose-200">
            This permanently deletes your RoomY projects, jobs, and profile. Type{" "}
            <strong className="font-semibold text-white">DELETE</strong> to confirm.
          </p>
          <div className="flex flex-wrap items-center gap-2">
            <input
              type="text"
              value={confirmText}
              onChange={(e) => setConfirmText(e.target.value)}
              placeholder="DELETE"
              className="h-9 w-40 rounded-md border border-rose-400/30 bg-[#141414] px-3 text-xs text-white outline-none focus:border-rose-400"
            />
            <button
              type="button"
              onClick={handleDelete}
              disabled={deleting || confirmText.trim().toUpperCase() !== "DELETE"}
              className="inline-flex h-9 items-center rounded-md bg-rose-500 px-4 text-xs font-semibold text-white transition hover:bg-rose-400 disabled:opacity-50"
            >
              {deleting ? "Deleting..." : "Confirm permanent deletion"}
            </button>
          </div>
        </div>
      )}

      <div className="flex flex-wrap gap-4 border-t border-white/10 pt-3 text-[11px] text-white/50">
        <Link href="/privacy" className="underline underline-offset-2 hover:text-white">
          Privacy Policy
        </Link>
        <Link href="/terms" className="underline underline-offset-2 hover:text-white">
          Terms &amp; Conditions
        </Link>
        <Link href="/cookies" className="underline underline-offset-2 hover:text-white">
          Cookie Policy
        </Link>
      </div>
    </div>
  );
}
