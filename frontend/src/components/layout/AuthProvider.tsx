"use client";

import React, { createContext, useCallback, useContext, useEffect, useState } from "react";
import type { User as SupabaseUser } from "@supabase/supabase-js";
import { api } from "@/lib/api";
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

  const syncWithBackend = useCallback(async (sbUser: SupabaseUser | null) => {
    if (!sbUser) {
      setUser(null);
      setLoading(false);
      return;
    }
    try {
      const profile = await api.me();
      setUser(profile);
    } catch {
      // Keep Supabase session active even if backend is temporarily unreachable
      setUser(fallbackProfileFromSupabase(sbUser));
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
    await syncWithBackend(data.user ?? null);
  }, [syncWithBackend]);

  useEffect(() => {
    if (!supabase) {
      setLoading(false);
      return;
    }

    void supabase.auth.getSession().then(({ data }) => {
      void syncWithBackend(data.session?.user ?? null);
    });

    const { data: listener } = supabase.auth.onAuthStateChange((_event, session) => {
      void syncWithBackend(session?.user ?? null);
    });

    return () => {
      listener.subscription.unsubscribe();
    };
  }, [syncWithBackend]);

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
        try {
          const profile = await api.me();
          setUser(profile);
          return profile;
        } catch {
          const fallback = fallbackProfileFromSupabase(data.user);
          setUser(fallback);
          return fallback;
        }
      }
      return null;
    },
    []
  );

  const signup = useCallback(async (email: string, fullName: string, password: string) => {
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

    // If email confirmations are enabled, Supabase returns no active session yet
    if (!data.session || !data.user) {
      return { user: null, needsEmailConfirmation: true };
    }

    try {
      const profile = await api.me();
      setUser(profile);
      return { user: profile, needsEmailConfirmation: false };
    } catch {
      const fallback = fallbackProfileFromSupabase(data.user);
      setUser(fallback);
      return { user: fallback, needsEmailConfirmation: false };
    }
  }, []);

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

  const logout = useCallback(async () => {
    if (supabase) {
      await supabase.auth.signOut();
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
