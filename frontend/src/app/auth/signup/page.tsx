"use client";

import React, { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Eye, EyeOff } from "lucide-react";
import { AuthCardShell, AppleIcon, GoogleIcon } from "@/components/layout/AuthCardShell";
import { useAuth } from "@/components/layout/AuthProvider";

export default function SignupPage() {
  const router = useRouter();
  const { signup, loginWithGoogle, supabaseConfigured } = useAuth();
  const [firstName, setFirstName] = useState("");
  const [lastName, setLastName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [agreed, setAgreed] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [confirmationMsg, setConfirmationMsg] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [googleLoading, setGoogleLoading] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setConfirmationMsg(null);
    if (!agreed) {
      setError("Please agree to the Terms & Conditions.");
      return;
    }
    if (password.length < 8) {
      setError("Password must be at least 8 characters.");
      return;
    }
    setSubmitting(true);
    try {
      const fullName = `${firstName.trim()} ${lastName.trim()}`.trim();
      const res = await signup(email, fullName, password);
      if (res.needsEmailConfirmation) {
        setConfirmationMsg(
          "Account created! Check your email inbox to confirm your address before signing in."
        );
      } else {
        router.push("/dashboard");
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not create account.");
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
    } finally {
      setGoogleLoading(false);
    }
  };

  return (
    <AuthCardShell>
      <div className="w-full space-y-6">
        <div className="space-y-2">
          <h1 className="text-3xl font-semibold tracking-tight text-white sm:text-[36px]">
            Create an account
          </h1>
          <p className="text-sm text-[#9e9e9e]">
            Already have an account?{" "}
            <Link href="/auth/login" className="text-[#7ee85a] underline underline-offset-4 hover:text-white">
              Log in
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
        {confirmationMsg && (
          <div className="rounded-lg border border-emerald-400/40 bg-emerald-500/15 px-3 py-2.5 text-sm text-emerald-200">
            {confirmationMsg}
          </div>
        )}
        {error && (
          <div className="rounded-lg border border-rose-400/40 bg-rose-500/15 px-3 py-2.5 text-sm text-rose-200">
            {error}
          </div>
        )}

        <form onSubmit={handleSubmit} className="space-y-3.5">
          <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2">
            <input
              type="text"
              required
              autoComplete="given-name"
              value={firstName}
              onChange={(e) => setFirstName(e.target.value)}
              placeholder="First name"
              className="h-12 w-full rounded-sm border border-white/10 bg-[#171717] px-4 text-sm text-white placeholder-[#737373] outline-none transition focus:border-[#7ee85a] focus:ring-1 focus:ring-[#7ee85a]/40"
            />
            <input
              type="text"
              required
              autoComplete="family-name"
              value={lastName}
              onChange={(e) => setLastName(e.target.value)}
              placeholder="Last name"
              className="h-12 w-full rounded-sm border border-white/10 bg-[#171717] px-4 text-sm text-white placeholder-[#737373] outline-none transition focus:border-[#7ee85a] focus:ring-1 focus:ring-[#7ee85a]/40"
            />
          </div>

          <input
            type="email"
            required
            autoComplete="email"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            placeholder="Email"
            className="h-12 w-full rounded-sm border border-white/10 bg-[#171717] px-4 text-sm text-white placeholder-[#737373] outline-none transition focus:border-[#7ee85a] focus:ring-1 focus:ring-[#7ee85a]/40"
          />

          <div className="relative">
            <input
              type={showPassword ? "text" : "password"}
              required
              minLength={8}
              autoComplete="new-password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="Enter your password"
              className="h-12 w-full rounded-sm border border-white/10 bg-[#171717] pl-4 pr-11 text-sm text-white placeholder-[#737373] outline-none transition focus:border-[#7ee85a] focus:ring-1 focus:ring-[#7ee85a]/40"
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

          <label className="flex cursor-pointer items-center gap-2.5 pt-1 text-xs text-[#b7b0c9]">
            <input
              type="checkbox"
              checked={agreed}
              onChange={(e) => setAgreed(e.target.checked)}
              className="h-4 w-4 rounded border-white/20 bg-white accent-[#6e54b5]"
            />
            <span>
              I agree to the{" "}
              <Link
                href="/terms"
                target="_blank"
                rel="noopener noreferrer"
                className="text-[#7ee85a] underline underline-offset-2 hover:text-white"
              >
                Terms &amp; Conditions
              </Link>{" "}
              and{" "}
              <Link
                href="/privacy"
                target="_blank"
                rel="noopener noreferrer"
                className="text-[#7ee85a] underline underline-offset-2 hover:text-white"
              >
                Privacy Policy
              </Link>
            </span>
          </label>

          <button
            type="submit"
            disabled={submitting || googleLoading}
            className="mt-1 h-12 w-full rounded-sm bg-[#7ee85a] text-sm font-semibold text-[#000001] transition hover:bg-[#94f073] disabled:opacity-60"
          >
            {submitting ? "Creating account..." : "Create account"}
          </button>
        </form>

        <div className="relative flex items-center py-1">
          <div className="flex-grow border-t border-white/10" />
          <span className="mx-3 text-xs text-[#8e88a1]">Or register with</span>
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
            onClick={() => setError("Apple sign-in is coming soon.")}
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
