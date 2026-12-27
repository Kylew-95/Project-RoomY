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
  loginWithGoogle: () => Promise<void>;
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

  const syncWithSupabase = useCallback(async (sbUser: SupabaseUser | null) => {
    if (!sbUser) {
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
      const [{ data: profile }, { data: sub }] = await Promise.all([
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
      ]);

      setUser({
        ...base,
        full_name: profile?.full_name?.trim() || base.full_name,
        avatar_url: profile?.avatar_url || base.avatar_url,
        plan: sub?.plan || "free",
        subscription_status: sub?.status || "inactive",
        stripe_customer_id: sub?.stripe_customer_id || null,
        created_at: profile?.created_at || base.created_at,
        updated_at: profile?.updated_at || base.updated_at,
      });
    } catch {
      setUser(base);
    } finally {
      setLoading(false);
    }
  }, []);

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

    const { data: listener } = supabase.auth.onAuthStateChange((_event, session) => {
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

  const loginWithGoogle = useCallback(async () => {
    if (!supabase) {
      throw new Error(
        "Supabase is not configured. Set NEXT_PUBLIC_SUPABASE_URL and NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY."
      );
    }
    const redirectTo = `${window.location.origin}/auth/callback?next=/dashboard`;
    const { error } = await supabase.auth.signInWithOAuth({
      provider: "google",
      options: { redirectTo },
    });
    if (error) throw new Error(error.message);
  }, []);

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
    if (supabase) {
      await supabase.auth.signOut();
    }
    // Redirect directly to home before clearing local state so protected pages never flash a sign-in screen
    if (typeof window !== "undefined") {
      window.location.replace("/");
      return;
    }
    setUser(null);
  }, []);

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
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error("useAuth must be used within AuthProvider");
  return ctx;
}
