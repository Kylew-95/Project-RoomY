"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Check, Info } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardFooter, CardHeader, CardTitle } from "@/components/ui/card";
import { api } from "@/lib/api";
import { startCheckout } from "@/lib/stripe";
import { useAuth } from "@/components/layout/AuthProvider";

const TIERS = [
  {
    id: "free" as const,
    name: "Starter",
    price: "£0",
    period: "/month",
    description: "Explore the blank-canvas 3D studio and parametric walls.",
    features: [
      "Unlimited blank-canvas editing",
      "3 direct .glb uploads / month",
      "0 AI 3D conversions (manual only)",
      "Live PBR flooring & .glb export",
    ],
  },
  {
    id: "pro" as const,
    name: "Pro",
    price: "£19",
    period: "/month",
    description: "For homeowners and renovators planning full rooms.",
    highlighted: true,
    features: [
      "Everything in Starter",
      "15 AI 3D credits / month",
      "10 direct .glb uploads / month",
      "URL-to-furniture, floorplan & Exact Fit locks",
    ],
  },
  {
    id: "studio" as const,
    name: "Studio",
    price: "£49",
    period: "/month",
    description: "For interior designers handling multiple client spaces.",
    features: [
      "Everything in Pro",
      "50 AI 3D credits / month",
      "50 direct .glb uploads / month",
      "Walkthrough video-to-3D & priority queues",
    ],
  },
];

export default function PricingPage() {
  const router = useRouter();
  const { user } = useAuth();
  const [notice, setNotice] = useState<string | null>(null);
  const [loadingPlan, setLoadingPlan] = useState<string | null>(null);
  const [livePrices, setLivePrices] = useState<
    Record<string, { name: string; description: string; price_formatted: string; interval: string | null }>
  >({});

  useEffect(() => {
    api
      .billingCatalog()
      .then((res) => {
        if (!res.stripe_enabled || !res.items?.length) return;
        const next: Record<
          string,
          { name: string; description: string; price_formatted: string; interval: string | null }
        > = {};
        for (const item of res.items) {
          next[item.id] = {
            name: item.name,
            description: item.description,
            price_formatted: item.price_formatted,
            interval: item.interval,
          };
        }
        setLivePrices(next);
      })
      .catch(() => {
        // Keep GBP fallback display if backend is unreachable
      });
  }, []);

  const handleSelectPlan = async (plan: "pro" | "studio") => {
    setNotice(null);
    if (!user) {
      router.push(`/auth/login?next=/billing&plan=${plan}`);
      return;
    }
    if ((user.plan || "free") === plan) {
      setNotice(`You are already on the ${plan === "pro" ? "Pro" : "Studio"} plan.`);
      return;
    }
    setLoadingPlan(plan);
    try {
      const res = await startCheckout(plan);
      if (!res.redirected) {
        setNotice(res.message);
      }
    } catch (err) {
      setNotice(err instanceof Error ? err.message : "Could not start Stripe checkout.");
    } finally {
      setLoadingPlan(null);
    }
  };

  return (
    <div className="mx-auto max-w-6xl px-4 py-14 sm:px-6 lg:px-8">
      <div className="mx-auto max-w-2xl text-center">
        <h1 className="text-3xl font-bold tracking-tight sm:text-4xl">Simple, transparent plans</h1>
        <p className="mt-3 text-muted-foreground">
          Stripe billing is intentionally deferred and will be activated at a later date. All studio features
          can be built and tested locally right now.
        </p>
      </div>

      {notice && (
        <div className="mx-auto mt-6 flex max-w-2xl items-start gap-2.5 rounded-lg border border-amber-300 bg-amber-50 p-3.5 text-sm text-amber-900">
          <Info className="mt-0.5 h-4 w-4 shrink-0" />
          <span>{notice}</span>
        </div>
      )}

      <div className="mt-10 grid gap-6 md:grid-cols-3">
        {TIERS.map((tier) => {
          const live = livePrices[tier.id];
          const displayName = live?.name || tier.name;
          const displayDesc = live?.description || tier.description;
          const displayPrice = live?.price_formatted || tier.price;
          const displayPeriod = live?.interval ? `/${live.interval}` : tier.period;
          return (
          <Card
            key={tier.id}
            className={tier.highlighted ? "flex flex-col border-accent shadow-md" : "flex flex-col"}
          >
            <CardHeader>
              <CardTitle className="flex items-center justify-between">
                <span>{displayName}</span>
                {tier.highlighted && (
                  <span className="rounded-full bg-accent/15 px-2.5 py-0.5 text-xs font-medium text-accent">
                    Popular
                  </span>
                )}
              </CardTitle>
              <CardDescription>{displayDesc}</CardDescription>
              <div className="pt-3">
                <span className="text-4xl font-bold">{displayPrice}</span>
                <span className="text-sm text-muted-foreground">{displayPeriod}</span>
              </div>
            </CardHeader>
            <CardContent className="flex-1">
              <ul className="space-y-2.5 text-sm">
                {tier.features.map((feat) => (
                  <li key={feat} className="flex items-start gap-2">
                    <Check className="mt-0.5 h-4 w-4 shrink-0 text-accent" />
                    <span>{feat}</span>
                  </li>
                ))}
              </ul>
            </CardContent>
            <CardFooter>
              {tier.id === "free" ? (
                <Button variant="outline" className="w-full" asChild>
                  <Link href={user ? "/dashboard" : "/auth/signup"}>
                    {user ? "Go to Dashboard" : "Get started free"}
                  </Link>
                </Button>
              ) : user && (user.plan || "free") === tier.id ? (
                <Button variant="outline" className="w-full" disabled>
                  Current Plan
                </Button>
              ) : (
                <Button
                  className="w-full"
                  variant={tier.highlighted ? "accent" : "default"}
                  disabled={loadingPlan === tier.id}
                  onClick={() => handleSelectPlan(tier.id)}
                >
                  {loadingPlan === tier.id ? "Redirecting to Stripe..." : `Choose ${tier.name}`}
                </Button>
              )}
            </CardFooter>
          </Card>
          );
        })}
      </div>
    </div>
  );
}
