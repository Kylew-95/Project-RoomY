"use client";

import React, { useCallback, useEffect, useState } from "react";
import { KeyRound, Trash2 } from "lucide-react";
import { supabase } from "@/lib/supabase";

type ProviderId = "anthropic" | "openai" | "google";

interface SavedKeyRow {
  provider: ProviderId;
  key_hint: string;
  updated_at: string;
}

const PROVIDERS: { id: ProviderId; label: string; placeholder: string }[] = [
  { id: "anthropic", label: "Claude (Anthropic)", placeholder: "sk-ant-api03-..." },
  { id: "openai", label: "OpenAI", placeholder: "sk-proj-..." },
  { id: "google", label: "Gemini (Google)", placeholder: "AIza..." },
];

export function TeamAiKeysSection({ teamId }: { teamId: string }) {
  const [savedKeys, setSavedKeys] = useState<Record<string, SavedKeyRow>>({});
  const [drafts, setDrafts] = useState<Record<ProviderId, string>>({
    anthropic: "",
    openai: "",
    google: "",
  });
  const [busyProvider, setBusyProvider] = useState<ProviderId | null>(null);
  const [status, setStatus] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const loadKeys = useCallback(async () => {
    const sb = supabase;
    if (!sb) return;
    const { data, error: rpcErr } = await sb.rpc("list_team_ai_keys", {
      p_team_id: teamId,
    });
    if (rpcErr) return;
    const map: Record<string, SavedKeyRow> = {};
    for (const row of (data as SavedKeyRow[]) || []) {
      map[row.provider] = row;
    }
    setSavedKeys(map);
  }, [teamId]);

  useEffect(() => {
    void loadKeys();
  }, [loadKeys]);

  const handleSave = async (provider: ProviderId) => {
    const sb = supabase;
    const val = drafts[provider].trim();
    if (!sb || !val) return;
    setBusyProvider(provider);
    setError(null);
    setStatus(null);
    try {
      const { error: rpcErr } = await sb.rpc("set_team_ai_key", {
        p_team_id: teamId,
        p_provider: provider,
        p_api_key: val,
      });
      if (rpcErr) throw rpcErr;
      setDrafts((prev) => ({ ...prev, [provider]: "" }));
      setStatus("API key saved securely. Full key values are never shown again.");
      await loadKeys();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not save API key.");
    } finally {
      setBusyProvider(null);
    }
  };

  const handleDelete = async (provider: ProviderId) => {
    const sb = supabase;
    if (!sb) return;
    setBusyProvider(provider);
    setError(null);
    setStatus(null);
    try {
      const { error: rpcErr } = await sb.rpc("delete_team_ai_key", {
        p_team_id: teamId,
        p_provider: provider,
      });
      if (rpcErr) throw rpcErr;
      setStatus("API key removed.");
      await loadKeys();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not remove API key.");
    } finally {
      setBusyProvider(null);
    }
  };

  return (
    <div className="space-y-3 border-t border-white/10 pt-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <KeyRound className="h-4 w-4 text-[#7ee85a]" />
          <p className="text-[11px] font-semibold uppercase tracking-wider text-white/75">
            BYOK AI Keys (Team Plus)
          </p>
        </div>
        <span className="text-[10px] text-white/45">
          Write-only · masked after save · Owner only
        </span>
      </div>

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

      <div className="space-y-2.5">
        {PROVIDERS.map(({ id, label, placeholder }) => {
          const existing = savedKeys[id];
          return (
            <div
              key={id}
              className="space-y-2 rounded-lg border border-white/10 bg-[#141414] p-3"
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <p className="text-xs font-medium text-white">{label}</p>
                {existing ? (
                  <div className="flex items-center gap-2">
                    <span className="rounded bg-[#7ee85a]/10 px-2 py-0.5 font-mono text-[10px] text-[#7ee85a]">
                      {existing.key_hint}
                    </span>
                    <button
                      type="button"
                      disabled={busyProvider === id}
                      onClick={() => void handleDelete(id)}
                      className="inline-flex items-center gap-1 rounded border border-white/15 px-2 py-0.5 text-[10px] text-white/65 hover:border-rose-400/50 hover:text-rose-200 disabled:opacity-50"
                    >
                      <Trash2 className="h-3 w-3" />
                      Remove
                    </button>
                  </div>
                ) : (
                  <span className="text-[10px] text-white/40">Not configured</span>
                )}
              </div>
              <div className="flex flex-wrap gap-2">
                <input
                  type="password"
                  autoComplete="off"
                  value={drafts[id]}
                  onChange={(e) => setDrafts((prev) => ({ ...prev, [id]: e.target.value }))}
                  placeholder={existing ? "Paste a new key to replace…" : placeholder}
                  className="h-8 min-w-[180px] flex-1 rounded-md border border-white/15 bg-[#1b1b1b] px-2.5 text-xs text-white placeholder-white/30 outline-none focus:border-[#7ee85a]"
                />
                <button
                  type="button"
                  disabled={busyProvider === id || drafts[id].trim().length < 12}
                  onClick={() => void handleSave(id)}
                  className="h-8 rounded-md bg-[#7ee85a] px-3 text-xs font-semibold text-[#050505] hover:bg-[#94f073] disabled:opacity-50"
                >
                  {busyProvider === id ? "Saving…" : existing ? "Replace" : "Save Key"}
                </button>
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}
