"use client";

import React, { useCallback, useEffect, useState } from "react";
import { ShieldCheck, ShieldOff } from "lucide-react";
import { supabase } from "@/lib/supabase";

interface MfaFactor {
  id: string;
  friendly_name?: string;
  factor_type: string;
  status: string;
}

export function TwoFactorCard() {
  const [factors, setFactors] = useState<MfaFactor[]>([]);
  const [loading, setLoading] = useState(true);
  const [qrCode, setQrCode] = useState<string | null>(null);
  const [secret, setSecret] = useState<string | null>(null);
  const [enrollingFactorId, setEnrollingFactorId] = useState<string | null>(null);
  const [appLabel, setAppLabel] = useState("Google Authenticator");
  const [code, setCode] = useState("");
  const [status, setStatus] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const loadFactors = useCallback(async () => {
    if (!supabase) {
      setLoading(false);
      return;
    }
    try {
      const { data, error: listErr } = await supabase.auth.mfa.listFactors();
      if (listErr) throw listErr;
      setFactors((data?.totp || []) as MfaFactor[]);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not check 2FA status.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadFactors();
  }, [loadFactors]);

  const handleStartEnroll = async () => {
    if (!supabase) return;
    setError(null);
    setStatus(null);
    setBusy(true);
    try {
      const { data, error: enrollErr } = await supabase.auth.mfa.enroll({
        factorType: "totp",
        issuer: "ROOMY",
        friendlyName: appLabel.trim() || "Authenticator App",
      });
      if (enrollErr) throw enrollErr;
      setEnrollingFactorId(data.id);
      setQrCode(data.totp.qr_code);
      setSecret(data.totp.secret);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not start 2FA setup.");
    } finally {
      setBusy(false);
    }
  };

  const handleVerify = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!supabase || !enrollingFactorId || code.trim().length < 6) return;
    setError(null);
    setBusy(true);
    try {
      const { error: verifyErr } = await supabase.auth.mfa.challengeAndVerify({
        factorId: enrollingFactorId,
        code: code.trim(),
      });
      if (verifyErr) throw verifyErr;
      setQrCode(null);
      setSecret(null);
      setEnrollingFactorId(null);
      setCode("");
      setStatus("Two-factor authentication enabled.");
      await loadFactors();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Invalid verification code.");
    } finally {
      setBusy(false);
    }
  };

  const handleUnenroll = async (factorId: string) => {
    if (!supabase) return;
    setError(null);
    setStatus(null);
    setBusy(true);
    try {
      const { error: unErr } = await supabase.auth.mfa.unenroll({ factorId });
      if (unErr) throw unErr;
      setStatus("Two-factor authentication turned off.");
      await loadFactors();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not disable 2FA.");
    } finally {
      setBusy(false);
    }
  };

  const verifiedFactors = factors.filter((f) => f.status === "verified");
  const enabled = verifiedFactors.length > 0;

  return (
    <div className="space-y-4 rounded-2xl border border-white/10 bg-[#0e0e0e] p-6">
      <div className="flex items-center justify-between gap-3">
        <div className="flex items-center gap-2">
          {enabled ? (
            <ShieldCheck className="h-5 w-5 text-[#7ee85a]" />
          ) : (
            <ShieldOff className="h-5 w-5 text-white/50" />
          )}
          <h2 className="text-lg font-semibold">Two-Factor Authentication</h2>
        </div>
        <span
          className={`rounded-full px-2.5 py-0.5 text-[10px] font-medium ${
            enabled ? "bg-[#7ee85a]/15 text-[#7ee85a]" : "bg-white/10 text-white/55"
          }`}
        >
          {loading ? "Checking..." : enabled ? "Enabled" : "Off"}
        </span>
      </div>

      <p className="text-xs text-white/60">
        Protect your account with an authenticator app (Google Authenticator, 1Password, Authy, etc.).
      </p>

      {status && (
        <div className="rounded-lg border border-emerald-400/40 bg-emerald-500/10 px-3 py-2 text-xs text-emerald-200">
          {status}
        </div>
      )}
      {error && (
        <div className="rounded-lg border border-rose-400/40 bg-rose-500/10 px-3 py-2 text-xs text-rose-200">
          {error}
        </div>
      )}

      {!enabled && !qrCode && (
        <div className="space-y-3">
          <div className="space-y-1.5">
            <span className="text-[11px] text-white/60">Which app will you scan with?</span>
            <div className="flex flex-wrap gap-1.5">
              {["Google Authenticator", "Microsoft Authenticator", "Apple Passwords", "1Password", "Authy"].map(
                (opt) => (
                  <button
                    key={opt}
                    type="button"
                    onClick={() => setAppLabel(opt)}
                    className={`rounded-full border px-2.5 py-1 text-[10px] font-medium transition ${
                      appLabel === opt
                        ? "border-[#7ee85a] bg-[#7ee85a]/15 text-[#7ee85a]"
                        : "border-white/15 text-white/65 hover:bg-white/10"
                    }`}
                  >
                    {opt}
                  </button>
                )
              )}
            </div>
            <input
              type="text"
              value={appLabel}
              onChange={(e) => setAppLabel(e.target.value)}
              placeholder="Custom app or device label"
              className="h-8 w-full max-w-xs rounded-md border border-white/15 bg-[#0a0a0a] px-2.5 text-xs text-white outline-none focus:border-[#7ee85a]"
            />
          </div>
          <button
            type="button"
            disabled={busy || loading}
            onClick={() => void handleStartEnroll()}
            className="inline-flex h-9 items-center rounded-md bg-[#7ee85a] px-4 text-xs font-semibold text-[#000001] hover:bg-[#94f073] disabled:opacity-50"
          >
            {busy ? "Starting..." : "Enable Authenticator App"}
          </button>
        </div>
      )}

      {qrCode && (
        <form onSubmit={handleVerify} className="space-y-3 rounded-xl border border-white/10 bg-[#141414] p-4">
          <p className="text-xs text-white/75">
            1. Scan this QR code in your authenticator app (or enter the key manually).
          </p>
          <div className="flex flex-wrap items-center gap-4">
            <img
              src={qrCode}
              alt="2FA QR Code"
              className="h-36 w-36 rounded-lg bg-white p-1.5"
            />
            {secret && (
              <div className="space-y-1 text-xs">
                <span className="text-white/50">Manual setup key</span>
                <p className="break-all rounded bg-black/50 px-2.5 py-1.5 font-mono text-[11px] text-[#7ee85a]">
                  {secret}
                </p>
              </div>
            )}
          </div>
          <div className="space-y-1.5">
            <label className="text-xs text-white/75" htmlFor="mfaCode">
              2. Enter the 6-digit code from your app
            </label>
            <div className="flex gap-2">
              <input
                id="mfaCode"
                type="text"
                inputMode="numeric"
                maxLength={6}
                placeholder="123456"
                value={code}
                onChange={(e) => setCode(e.target.value.replace(/\D/g, "").slice(0, 6))}
                className="h-10 w-36 rounded-md border border-white/15 bg-[#0a0a0a] px-3 font-mono text-sm tracking-widest text-white outline-none focus:border-[#7ee85a]"
              />
              <button
                type="submit"
                disabled={busy || code.length < 6}
                className="h-10 rounded-md bg-[#7ee85a] px-4 text-xs font-semibold text-[#000001] hover:bg-[#94f073] disabled:opacity-50"
              >
                {busy ? "Verifying..." : "Verify & Enable"}
              </button>
              <button
                type="button"
                onClick={() => {
                  setQrCode(null);
                  setSecret(null);
                  setEnrollingFactorId(null);
                  setCode("");
                }}
                className="h-10 rounded-md border border-white/15 px-3 text-xs text-white/70 hover:bg-white/10"
              >
                Cancel
              </button>
            </div>
          </div>
        </form>
      )}

      {enabled && (
        <div className="space-y-2">
          {verifiedFactors.map((f) => (
            <div
              key={f.id}
              className="flex items-center justify-between rounded-lg border border-white/10 bg-[#141414] px-3 py-2 text-xs"
            >
              <span>
                Authenticated with{" "}
                <strong className="text-white">
                  {f.friendly_name && f.friendly_name.toUpperCase() !== "ROOMY"
                    ? f.friendly_name
                    : "Authenticator App"}
                </strong>
              </span>
              <button
                type="button"
                disabled={busy}
                onClick={() => void handleUnenroll(f.id)}
                className="rounded border border-rose-500/40 px-2.5 py-1 text-[11px] text-rose-300 hover:bg-rose-500/15 disabled:opacity-50"
              >
                Turn off
              </button>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
