"use client";

import React, { useCallback, useEffect, useState } from "react";
import { KeyRound, Trash2 } from "lucide-react";
import { supabase } from "@/lib/supabase";

const PROVIDERS = [
  { id: "anthropic", label: "Claude (Anthropic)", placeholder: "sk-ant-api03-..." },
  { id: "openai", label: "OpenAI", placeholder: "sk-proj-..." },
  { id: "google", label: "Gemini (Google)", placeholder: "AIza..." },
  { id: "mistral", label: "Mistral AI", placeholder: "Paste Mistral API key..." },
  { id: "xai", label: "xAI (Grok)", placeholder: "xai-..." },
  { id: "cohere", label: "Cohere", placeholder: "Paste Cohere API key..." },
  { id: "groq", label: "Groq", placeholder: "gsk_..." },
  { id: "perplexity", label: "Perplexity", placeholder: "pplx-..." },
  { id: "deepseek", label: "DeepSeek", placeholder: "sk-..." },
  { id: "openrouter", label: "OpenRouter", placeholder: "sk-or-v1-..." },
  { id: "together", label: "Together AI", placeholder: "Paste Together API key..." },
  { id: "custom", label: "Custom / OpenAI-compatible", placeholder: "Paste custom API key..." },
] as const;

type ProviderId = (typeof PROVIDERS)[number]["id"];

interface SavedKeyRow {
  provider: ProviderId;
  key_hint: string;
  updated_at: string;
}

const PROVIDER_LABELS = new Map<string, string>(PROVIDERS.map((p) => [p.id, p.label]));

export function TeamAiKeysSection({ teamId }: { teamId: string }) {
  const [selectedProvider, setSelectedProvider] = useState<ProviderId>("anthropic");
  const [apiKeyInput, setApiKeyInput] = useState("");
  const [savedKeys, setSavedKeys] = useState<SavedKeyRow[]>([]);
  const [busy, setBusy] = useState(false);
  const [busyDelete, setBusyDelete] = useState<string | null>(null);
  const [status, setStatus] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const loadKeys = useCallback(async () => {
    const sb = supabase;
    if (!sb) return;
    const { data, error: rpcErr } = await sb.rpc("list_team_ai_keys", {
      p_team_id: teamId,
    });
    if (rpcErr) return;
    setSavedKeys((data as SavedKeyRow[]) || []);
  }, [teamId]);

  useEffect(() => {
    void loadKeys();
  }, [loadKeys]);

  const activeProvider = PROVIDERS.find((p) => p.id === selectedProvider) || PROVIDERS[0];
  const alreadySaved = savedKeys.some((k) => k.provider === selectedProvider);

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    const sb = supabase;
    const val = apiKeyInput.trim();
    if (!sb || val.length < 12) return;
    setBusy(true);
    setError(null);
    setStatus(null);
    try {
      const { error: rpcErr } = await sb.rpc("set_team_ai_key", {
        p_team_id: teamId,
        p_provider: selectedProvider,
        p_api_key: val,
      });
      if (rpcErr) throw rpcErr;
      setApiKeyInput("");
      setStatus(`${activeProvider.label} key saved securely. Full key values are never shown again.`);
      await loadKeys();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not save API key.");
    } finally {
      setBusy(false);
    }
  };

  const handleDelete = async (provider: ProviderId) => {
    const sb = supabase;
    if (!sb) return;
    setBusyDelete(provider);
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
      setBusyDelete(null);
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

      {/* Single provider dropdown + single masked key input */}
      <form onSubmit={handleSave} className="flex flex-wrap gap-2">
        <select
          value={selectedProvider}
          onChange={(e) => setSelectedProvider(e.target.value as ProviderId)}
          aria-label="AI Provider"
          className="h-9 rounded-md border border-white/15 bg-[#161616] px-2.5 text-xs text-white outline-none focus:border-[#7ee85a]"
        >
          {PROVIDERS.map((p) => (
            <option key={p.id} value={p.id}>
              {p.label}
            </option>
          ))}
        </select>
        <input
          type="password"
          autoComplete="off"
          value={apiKeyInput}
          onChange={(e) => setApiKeyInput(e.target.value)}
          placeholder={alreadySaved ? "Paste a new key to replace…" : activeProvider.placeholder}
          className="h-9 min-w-[200px] flex-1 rounded-md border border-white/15 bg-[#161616] px-3 text-xs text-white placeholder-white/35 outline-none focus:border-[#7ee85a]"
        />
        <button
          type="submit"
          disabled={busy || apiKeyInput.trim().length < 12}
          className="h-9 rounded-md bg-[#7ee85a] px-4 text-xs font-semibold text-[#050505] hover:bg-[#94f073] disabled:opacity-50"
        >
          {busy ? "Saving…" : alreadySaved ? "Replace Key" : "Save Key"}
        </button>
      </form>

      {/* Saved keys list (masked hints only) */}
      {savedKeys.length > 0 && (
        <div className="divide-y divide-white/10 rounded-lg border border-white/10 bg-[#141414]">
          {savedKeys.map((row) => (
            <div key={row.provider} className="flex flex-wrap items-center justify-between gap-2 px-3 py-2">
              <span className="text-xs font-medium text-white">
                {PROVIDER_LABELS.get(row.provider) || row.provider}
              </span>
              <div className="flex items-center gap-2">
                <span className="rounded bg-[#7ee85a]/10 px-2 py-0.5 font-mono text-[10px] text-[#7ee85a]">
                  {row.key_hint}
                </span>
                <button
                  type="button"
                  disabled={busyDelete === row.provider}
                  onClick={() => void handleDelete(row.provider)}
                  className="inline-flex items-center gap-1 rounded border border-white/15 px-2 py-0.5 text-[10px] text-white/65 hover:border-rose-400/50 hover:text-rose-200 disabled:opacity-50"
                >
                  <Trash2 className="h-3 w-3" />
                  Remove
                </button>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
