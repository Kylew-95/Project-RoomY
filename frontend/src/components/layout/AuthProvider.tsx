"use client";

import React, { createContext, useCallback, useContext, useEffect, useState } from "react";
import type { User as SupabaseUser } from "@supabase/supabase-js";
import { isSupabaseConfigured, supabase } from "@/lib/supabase";
import type { User } from "@/lib/types";

interface AuthContextValue {
  user: User | null;
  loading: boolean;
  supabaseConfigured: boolean;
  login: (email: string, password: string) => Promise<User | null>;
  loginWithGoogle: (nextPath?: string) => Promise<void>;
  signup: (
    email: string,
    fullName: string,
    password: string
  ) => Promise<{ user: User | null; needsEmailConfirmation: boolean }>;
  logout: () => Promise<void>;
  refreshUser: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

function extractAvatarUrl(sbUser: SupabaseUser): string | null {
  const meta = sbUser.user_metadata;
  const raw = meta?.avatar_url || meta?.picture;
  return typeof raw === "string" && raw.trim() ? raw.trim() : null;
}

function fallbackProfileFromSupabase(sbUser: SupabaseUser): User {
  const email = sbUser.email || "";
  const fullName =
    (sbUser.user_metadata?.full_name as string | undefined) ||
    (sbUser.user_metadata?.name as string | undefined) ||
    email.split("@")[0] ||
    "User";
  const now = new Date().toISOString();
  return {
    id: sbUser.id,
    email,
    full_name: fullName,
    avatar_url: extractAvatarUrl(sbUser),
    plan: "free",
    subscription_status: "inactive",
    stripe_customer_id: null,
    created_at: sbUser.created_at || now,
    updated_at: sbUser.updated_at || now,
  };
}

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [loading, setLoading] = useState(true);
  const [mfaFactorId, setMfaFactorId] = useState<string | null>(null);
  const [mfaCode, setMfaCode] = useState("");
  const [mfaError, setMfaError] = useState<string | null>(null);
  const [mfaBusy, setMfaBusy] = useState(false);
  const signingOutRef = React.useRef(false);

  const checkMfaGate = useCallback(async () => {
    if (!supabase) return false;
    try {
      const { data: aal } = await supabase.auth.mfa.getAuthenticatorAssuranceLevel();
      if (aal && aal.nextLevel === "aal2" && aal.currentLevel !== "aal2") {
        const { data: factors } = await supabase.auth.mfa.listFactors();
        const verified = (factors?.totp || []).find((f) => f.status === "verified");
        if (verified) {
          setMfaFactorId(verified.id);
          return true;
        }
      }
      setMfaFactorId(null);
      return false;
    } catch {
      return false;
    }
  }, []);

  const syncWithSupabase = useCallback(async (sbUser: SupabaseUser | null) => {
    if (signingOutRef.current) return;
    if (!sbUser) {
      setUser(null);
      setMfaFactorId(null);
      setLoading(false);
      return;
    }
    const needsMfa = await checkMfaGate();
    if (needsMfa) {
      setUser(null);
      setLoading(false);
      return;
    }
    const base = fallbackProfileFromSupabase(sbUser);
    if (!supabase) {
      setUser(base);
      setLoading(false);
      return;
    }
    try {
      const [{ data: profile }, { data: sub }, { data: memberships }] = await Promise.all([
        supabase
          .from("profiles")
          .select("full_name, avatar_url, created_at, updated_at")
          .eq("id", sbUser.id)
          .maybeSingle(),
        supabase
          .from("subscriptions")
          .select("plan, status, stripe_customer_id")
          .eq("user_id", sbUser.id)
          .maybeSingle(),
        supabase
          .from("team_members")
          .select("role, status, teams(plan)")
          .eq("user_id", sbUser.id)
          .eq("status", "accepted")
          .limit(1),
      ]);

      const activeSeat = (memberships as { role?: string; teams?: { plan?: string } | { plan?: string }[] | null }[] | null)?.[0];
      const seatTeam = Array.isArray(activeSeat?.teams) ? activeSeat?.teams[0] : activeSeat?.teams;
      const personalPlan = sub?.plan || "free";
      const effectivePlan =
        personalPlan === "free" && seatTeam?.plan ? seatTeam.plan : personalPlan;
      const effectiveStatus =
        personalPlan === "free" && activeSeat?.role
          ? `${activeSeat.role} seat`
          : sub?.status || "inactive";

      setUser({
        ...base,
        full_name: profile?.full_name?.trim() || base.full_name,
        avatar_url: profile?.avatar_url || base.avatar_url,
        plan: effectivePlan,
        subscription_status: effectiveStatus,
        stripe_customer_id: sub?.stripe_customer_id || null,
        created_at: profile?.created_at || base.created_at,
        updated_at: profile?.updated_at || base.updated_at,
      });
    } catch {
      setUser(base);
    } finally {
      setLoading(false);
    }
  }, [checkMfaGate]);

  const refreshUser = useCallback(async () => {
    if (!supabase) {
      setUser(null);
      setLoading(false);
      return;
    }
    const { data } = await supabase.auth.getUser();
    await syncWithSupabase(data.user ?? null);
  }, [syncWithSupabase]);

  useEffect(() => {
    if (!supabase) {
      setLoading(false);
      return;
    }

    void supabase.auth.getSession().then(({ data }) => {
      void syncWithSupabase(data.session?.user ?? null);
    });

    const { data: listener } = supabase.auth.onAuthStateChange((event, session) => {
      if (signingOutRef.current || event === "SIGNED_OUT") {
        if (signingOutRef.current) return;
      }
      void syncWithSupabase(session?.user ?? null);
    });

    return () => {
      listener.subscription.unsubscribe();
    };
  }, [syncWithSupabase]);

  const login = useCallback(
    async (email: string, password: string) => {
      if (!supabase) {
        throw new Error(
          "Supabase is not configured. Set NEXT_PUBLIC_SUPABASE_URL and NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY in frontend/.env.local."
        );
      }
      const { data, error } = await supabase.auth.signInWithPassword({ email, password });
      if (error) throw new Error(error.message);
      if (data.user) {
        await syncWithSupabase(data.user);
        return fallbackProfileFromSupabase(data.user);
      }
      return null;
    },
    [syncWithSupabase]
  );

  const loginWithGoogle = useCallback(async (nextPath?: string) => {
    const sb = supabase;
    if (!sb) {
      throw new Error(
        "Supabase is not configured. Set NEXT_PUBLIC_SUPABASE_URL and NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY."
      );
    }
    const safeNext =
      nextPath && nextPath.startsWith("/") && !nextPath.startsWith("//")
        ? nextPath
        : "/dashboard";

    // IMPORTANT: Open popup synchronously inside the click gesture (BEFORE any await)
    // so Chrome/Edge/Safari popup blockers never suppress it!
    // Guard against in-app webviews / extensions where window.open may be unavailable.
    let popup: Window | null = null;
    if (typeof window !== "undefined" && typeof window.open === "function") {
      try {
        const width = 500;
        const height = 620;
        const left = Math.max(0, window.screenX + (window.outerWidth - width) / 2);
        const top = Math.max(0, window.screenY + (window.outerHeight - height) / 2);
        popup = window.open(
          "about:blank",
          "roomy-google-oauth",
          `width=${width},height=${height},left=${Math.round(left)},top=${Math.round(top)},menubar=no,toolbar=no,status=no,resizable=yes,scrollbars=yes`
        );
      } catch {
        popup = null;
      }
    }
    if (popup) {
      try {
        popup.document.write(
          `<!doctype html><html><head><title>Connecting to Google…</title></head><body style="background:#050505;color:#fff;font-family:system-ui;display:flex;align-items:center;justify-content:center;height:100vh;margin:0"><p style="font-size:13px;opacity:.75">Opening Google Sign-In…</p></body></html>`
        );
        popup.document.close();
      } catch {
        // Ignore cross-origin write errors
      }
    }

    const redirectTo = `${window.location.origin}/auth/callback?next=${encodeURIComponent(safeNext)}${popup ? "&popup=1" : ""}`;
    const { data, error } = await sb.auth.signInWithOAuth({
      provider: "google",
      options: { redirectTo, skipBrowserRedirect: Boolean(popup) },
    });
    if (error) {
      popup?.close();
      throw new Error(error.message);
    }
    if (!popup) return;
    if (!data?.url) {
      popup.close();
      throw new Error("Could not start Google sign-in.");
    }

    popup.location.href = data.url;

    await new Promise<void>((resolve, reject) => {
      let settled = false;
      const bc =
        typeof BroadcastChannel !== "undefined" ? new BroadcastChannel("roomy_oauth") : null;

      const finish = async (payload: { type?: string; next?: string; error?: string } | null) => {
        if (settled || !payload) return;
        if (payload.type !== "ROOMY_OAUTH_DONE" && payload.type !== "ROOMY_OAUTH_ERROR") return;
        settled = true;
        cleanup();
        try {
          popup.close();
        } catch {}
        if (payload.type === "ROOMY_OAUTH_ERROR") {
          reject(new Error(payload.error || "Google sign-in failed."));
          return;
        }
        await refreshUser();
        const dest =
          payload.next && payload.next.startsWith("/") && !payload.next.startsWith("//")
            ? payload.next
            : safeNext;
        window.location.replace(dest);
        resolve();
      };

      const onMessage = (event: MessageEvent) => {
        if (event.origin !== window.location.origin) return;
        void finish(event.data as { type?: string; next?: string; error?: string } | null);
      };

      const onStorage = (event: StorageEvent) => {
        if (event.key !== "roomy_oauth_event" || !event.newValue) return;
        try {
          const parsed = JSON.parse(event.newValue) as { type?: string; next?: string; error?: string };
          void finish(parsed);
        } catch {}
      };

      const onBroadcast = (event: MessageEvent) => {
        void finish(event.data as { type?: string; next?: string; error?: string } | null);
      };

      const cleanup = () => {
        window.removeEventListener("message", onMessage);
        window.removeEventListener("storage", onStorage);
        if (bc) {
          bc.removeEventListener("message", onBroadcast);
          bc.close();
        }
        window.clearInterval(pollTimer);
      };

      window.addEventListener("message", onMessage);
      window.addEventListener("storage", onStorage);
      if (bc) bc.addEventListener("message", onBroadcast);

      const pollTimer = window.setInterval(() => {
        if (popup.closed && !settled) {
          settled = true;
          cleanup();
          // Even if COOP severed window.opener, check if Supabase session cookies were set
          void sb.auth.getSession().then(async ({ data: sessionData }) => {
            if (sessionData.session?.user) {
              await refreshUser();
              window.location.replace(safeNext);
            }
            resolve();
          });
        }
      }, 300);
    });
  }, [refreshUser]);

  const signup = useCallback(
    async (email: string, fullName: string, password: string) => {
      if (!supabase) {
        throw new Error(
          "Supabase is not configured. Set NEXT_PUBLIC_SUPABASE_URL and NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY in frontend/.env.local."
        );
      }
      const { data, error } = await supabase.auth.signUp({
        email,
        password,
        options: {
          data: { full_name: fullName.trim() },
        },
      });
      if (error) throw new Error(error.message);

      if (!data.session || !data.user) {
        return { user: null, needsEmailConfirmation: true };
      }

      await syncWithSupabase(data.user);
      return { user: fallbackProfileFromSupabase(data.user), needsEmailConfirmation: false };
    },
    [syncWithSupabase]
  );

  const logout = useCallback(async () => {
    signingOutRef.current = true;
    if (supabase) {
      try {
        await supabase.auth.signOut();
      } catch {
        // Proceed with redirect even if signOut request fails
      }
    }
    if (typeof window !== "undefined") {
      window.location.replace("/");
      return;
    }
    setUser(null);
    setMfaFactorId(null);
    signingOutRef.current = false;
  }, []);

  const handleVerifyMfa = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!supabase || !mfaFactorId || mfaCode.trim().length < 6) return;
    setMfaError(null);
    setMfaBusy(true);
    try {
      const { error } = await supabase.auth.mfa.challengeAndVerify({
        factorId: mfaFactorId,
        code: mfaCode.trim(),
      });
      if (error) throw error;
      setMfaFactorId(null);
      setMfaCode("");
      await refreshUser();
      if (typeof window !== "undefined") {
        const path = window.location.pathname;
        if (path === "/" || path.startsWith("/auth/")) {
          window.location.replace("/dashboard");
          return;
        }
      }
    } catch (err) {
      setMfaError(err instanceof Error ? err.message : "Invalid 6-digit code. Try again.");
    } finally {
      setMfaBusy(false);
    }
  };

  return (
    <AuthContext.Provider
      value={{
        user,
        loading,
        supabaseConfigured: isSupabaseConfigured,
        login,
        loginWithGoogle,
        signup,
        logout,
        refreshUser,
      }}
    >
      {loading ? (
        <div className="fixed inset-0 z-[100] flex min-h-screen items-center justify-center bg-[#050505]">
          <span className="animate-pulse text-sm font-semibold tracking-[0.28em] text-white/60">
            ROOMY STUDIO
          </span>
        </div>
      ) : mfaFactorId ? (
        <div className="fixed inset-0 z-[100] flex min-h-screen flex-col items-center justify-center bg-[#050505] px-4 text-white">
          <div className="mb-8 text-center">
            <span className="text-lg font-semibold tracking-[0.28em] text-white">ROOMY STUDIO</span>
          </div>
          <form
            onSubmit={(e) => void handleVerifyMfa(e)}
            className="w-full max-w-sm space-y-5 rounded-2xl border border-white/10 bg-[#0d0d0d] p-7 shadow-2xl"
          >
            <div className="space-y-1.5 text-center">
              <h1 className="text-xl font-semibold tracking-tight text-white">Verify your sign-in</h1>
              <p className="text-xs leading-relaxed text-white/55">
                Enter the 6-digit code from your authenticator app to continue to your account.
              </p>
            </div>
            {mfaError && (
              <div className="rounded-lg border border-rose-400/40 bg-rose-500/10 px-3 py-2 text-center text-xs text-rose-200">
                {mfaError}
              </div>
            )}
            <input
              type="text"
              inputMode="numeric"
              autoComplete="one-time-code"
              autoFocus
              maxLength={6}
              placeholder="000000"
              value={mfaCode}
              onChange={(e) => setMfaCode(e.target.value.replace(/\D/g, "").slice(0, 6))}
              className="h-12 w-full rounded-lg border border-white/15 bg-[#050505] px-3 text-center font-mono text-2xl tracking-[0.4em] text-white placeholder:text-white/20 outline-none transition focus:border-[#7ee85a]"
            />
            <button
              type="submit"
              disabled={mfaBusy || mfaCode.length < 6}
              className="h-10 w-full rounded-lg bg-[#7ee85a] text-xs font-semibold text-[#000001] transition hover:bg-[#94f073] disabled:opacity-40"
            >
              {mfaBusy ? "Verifying..." : "Verify & Continue"}
            </button>
            <button
              type="button"
              onClick={() => void logout()}
              className="w-full text-center text-xs text-white/45 transition hover:text-white"
            >
              Cancel
            </button>
          </form>
        </div>
      ) : (
        children
      )}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error("useAuth must be used within AuthProvider");
  return ctx;
}
