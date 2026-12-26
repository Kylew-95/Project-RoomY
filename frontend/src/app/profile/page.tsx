"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import { CreditCard, Info } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardFooter, CardHeader, CardTitle } from "@/components/ui/card";
import { useAuth } from "@/components/layout/AuthProvider";
import { api } from "@/lib/api";
import { supabase } from "@/lib/supabase";
import { openBillingPortal } from "@/lib/stripe";

export default function ProfilePage() {
  const { user, loading, refreshUser } = useAuth();
  const [fullName, setFullName] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [statusMsg, setStatusMsg] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [billingMsg, setBillingMsg] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (user) {
      setFullName(user.full_name);
    }
  }, [user]);

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setStatusMsg(null);
    setErrorMsg(null);
    setSaving(true);
    try {
      await api.updateProfile({ full_name: fullName.trim() });
      if (supabase && newPassword) {
        const { error } = await supabase.auth.updateUser({
          password: newPassword,
          data: { full_name: fullName.trim() },
        });
        if (error) throw new Error(error.message);
      } else if (supabase) {
        await supabase.auth.updateUser({ data: { full_name: fullName.trim() } });
      }
      setNewPassword("");
      await refreshUser();
      setStatusMsg("Profile updated.");
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "Failed to update profile.");
    } finally {
      setSaving(false);
    }
  };

  const handleOpenPortal = async () => {
    setBillingMsg(null);
    try {
      const res = await openBillingPortal();
      if (!res.redirected) setBillingMsg(res.message);
    } catch (err) {
      setBillingMsg(err instanceof Error ? err.message : "Unable to open billing portal.");
    }
  };

  if (!loading && !user) {
    return (
      <div className="mx-auto max-w-xl px-4 py-20 text-center">
        <h1 className="text-2xl font-bold">Sign in to manage your profile</h1>
        <Button className="mt-6" asChild>
          <Link href="/auth/login">Sign in</Link>
        </Button>
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-2xl space-y-6 px-4 py-10 sm:px-6">
      <div>
        <h1 className="text-3xl font-bold tracking-tight">Profile & Settings</h1>
        <p className="mt-1 text-sm text-muted-foreground">
          Update your account details, password (via Supabase Auth), and billing settings.
        </p>
      </div>

      <Card>
        <CardHeader>
          <CardTitle>Account Details</CardTitle>
          <CardDescription>{user?.email}</CardDescription>
        </CardHeader>
        <form onSubmit={handleSave}>
          <CardContent className="space-y-4">
            {statusMsg && (
              <div className="rounded-md border border-emerald-300 bg-emerald-50 px-3 py-2 text-sm text-emerald-800">
                {statusMsg}
              </div>
            )}
            {errorMsg && (
              <div className="rounded-md border border-destructive/40 bg-destructive/10 px-3 py-2 text-sm text-destructive">
                {errorMsg}
              </div>
            )}
            <div className="space-y-1.5">
              <label className="text-sm font-medium" htmlFor="fullName">
                Full name
              </label>
              <input
                id="fullName"
                type="text"
                value={fullName}
                onChange={(e) => setFullName(e.target.value)}
                className="flex h-10 w-full rounded-md border border-input bg-background px-3 py-2 text-sm outline-none focus:ring-2 focus:ring-ring"
              />
            </div>
            <div className="space-y-1.5">
              <label className="text-sm font-medium" htmlFor="newPassword">
                New password (optional)
              </label>
              <input
                id="newPassword"
                type="password"
                minLength={8}
                value={newPassword}
                onChange={(e) => setNewPassword(e.target.value)}
                placeholder="Min 8 characters — updated via Supabase Auth"
                className="flex h-10 w-full rounded-md border border-input bg-background px-3 py-2 text-sm outline-none focus:ring-2 focus:ring-ring"
              />
            </div>
          </CardContent>
          <CardFooter>
            <Button type="submit" disabled={saving}>
              {saving ? "Saving..." : "Save changes"}
            </Button>
          </CardFooter>
        </form>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <CreditCard className="h-5 w-5" />
            Subscription & Billing
          </CardTitle>
          <CardDescription>
            Current plan: <span className="font-medium capitalize text-foreground">{user?.plan || "free"}</span>{" "}
            · Status: <span className="capitalize">{user?.subscription_status || "inactive"}</span>
          </CardDescription>
        </CardHeader>
        <CardContent>
          {billingMsg && (
            <div className="flex items-start gap-2 rounded-md border border-amber-300 bg-amber-50 p-3 text-sm text-amber-900">
              <Info className="mt-0.5 h-4 w-4 shrink-0" />
              <span>{billingMsg}</span>
            </div>
          )}
        </CardContent>
        <CardFooter className="gap-3">
          <Button variant="outline" onClick={handleOpenPortal}>
            Open Stripe Billing Portal
          </Button>
          <Button variant="ghost" asChild>
            <Link href="/pricing">View plans</Link>
          </Button>
        </CardFooter>
      </Card>
    </div>
  );
}
