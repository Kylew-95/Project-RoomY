"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Eye, EyeOff } from "lucide-react";
import { AuthCardShell, AppleIcon, GoogleIcon } from "@/components/layout/AuthCardShell";
import { useAuth } from "@/components/layout/AuthProvider";

export default function LoginPage() {
  const router = useRouter();
  const { login, loginWithGoogle, supabaseConfigured } = useAuth();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [googleLoading, setGoogleLoading] = useState(false);

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const err = params.get("error");
    if (err) setError(err);
  }, []);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setSubmitting(true);
    try {
      await login(email, password);
      router.push("/dashboard");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Sign in failed.");
    } finally {
      setSubmitting(false);
    }
  };

  const handleGoogle = async () => {
    setError(null);
    setGoogleLoading(true);
    try {
      await loginWithGoogle();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Google sign-in failed.");
      setGoogleLoading(false);
    }
  };

  return (
    <AuthCardShell>
      <div className="w-full space-y-6">
        <div className="space-y-2">
          <h1 className="text-3xl font-semibold tracking-tight text-white sm:text-[36px]">
            Log in
          </h1>
          <p className="text-sm text-[#9e97b0]">
            Don&apos;t have an account?{" "}
            <Link href="/auth/signup" className="text-[#a89cf0] underline underline-offset-4 hover:text-white">
              Create one
            </Link>
          </p>
        </div>

        {!supabaseConfigured && (
          <div className="rounded-lg border border-amber-400/40 bg-amber-500/15 px-3 py-2 text-xs text-amber-200">
            Supabase keys are not configured yet. Add{" "}
            <code>NEXT_PUBLIC_SUPABASE_URL</code> and{" "}
            <code>NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY</code> to <code>frontend/.env.local</code>.
          </div>
        )}
        {error && (
          <div className="rounded-lg border border-rose-400/40 bg-rose-500/15 px-3 py-2.5 text-sm text-rose-200">
            {error}
          </div>
        )}

        <form onSubmit={handleSubmit} className="space-y-4">
          <input
            id="email"
            type="email"
            required
            autoComplete="email"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            placeholder="Email"
            className="h-12 w-full rounded-lg border border-transparent bg-[#3b364c] px-4 text-sm text-white placeholder-[#8e88a1] outline-none transition focus:border-[#7c6ae6] focus:ring-2 focus:ring-[#7c6ae6]/40"
          />

          <div className="relative">
            <input
              id="password"
              type={showPassword ? "text" : "password"}
              required
              autoComplete="current-password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="Enter your password"
              className="h-12 w-full rounded-lg border border-transparent bg-[#3b364c] pl-4 pr-11 text-sm text-white placeholder-[#8e88a1] outline-none transition focus:border-[#7c6ae6] focus:ring-2 focus:ring-[#7c6ae6]/40"
            />
            <button
              type="button"
              aria-label={showPassword ? "Hide password" : "Show password"}
              onClick={() => setShowPassword((v) => !v)}
              className="absolute right-3.5 top-1/2 -translate-y-1/2 text-[#8e88a1] transition hover:text-white"
            >
              {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
            </button>
          </div>

          <button
            type="submit"
            disabled={submitting || googleLoading}
            className="mt-2 h-12 w-full rounded-lg bg-[#6e54b5] text-sm font-medium text-white transition hover:bg-[#7d63c4] disabled:opacity-60"
          >
            {submitting ? "Signing in..." : "Log in"}
          </button>
        </form>

        <div className="relative flex items-center py-1">
          <div className="flex-grow border-t border-white/10" />
          <span className="mx-3 text-xs text-[#8e88a1]">Or continue with</span>
          <div className="flex-grow border-t border-white/10" />
        </div>

        <div className="grid grid-cols-2 gap-3">
          <button
            type="button"
            disabled={googleLoading || submitting}
            onClick={handleGoogle}
            className="flex h-11 items-center justify-center gap-2 rounded-lg border border-white/15 bg-transparent text-sm font-medium text-white transition hover:bg-white/5 disabled:opacity-60"
          >
            <GoogleIcon />
            {googleLoading ? "Connecting..." : "Google"}
          </button>
          <button
            type="button"
            onClick={() => setError("Apple sign-in will be enabled once configured in Supabase Auth.")}
            className="flex h-11 items-center justify-center gap-2 rounded-lg border border-white/15 bg-transparent text-sm font-medium text-white transition hover:bg-white/5"
          >
            <AppleIcon />
            Apple
          </button>
        </div>
      </div>
    </AuthCardShell>
  );
}
