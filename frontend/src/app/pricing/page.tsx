"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Check, Info } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardFooter, CardHeader, CardTitle } from "@/components/ui/card";
import { api } from "@/lib/api";
import {
  AUDIENCE_TABS,
  PLANS_BY_TAB,
  TEAM_PLUS_PLATFORM_FEE_ANNUAL_MONTHLY_GBP,
  TEAM_PLUS_PLATFORM_FEE_LABEL,
  TEAM_PLUS_PLATFORM_FEE_MONTHLY_GBP,
  computePlanTotals,
  type AudienceTab,
  type BillingCycle,
} from "@/lib/plans";
import { startCheckout } from "@/lib/stripe";
import { useAuth } from "@/components/layout/AuthProvider";

const TIERS_BY_TAB = PLANS_BY_TAB;

const COMPARISON_ROWS: { feature: string; starter: string; pro: string; studio: string; business: string }[] = [
  { feature: "2D / 3D Parametric Studio", starter: "Included", pro: "Included", studio: "Included", business: "Included" },
  { feature: "AI 3D Credits / mo", starter: "0", pro: "15", studio: "50", business: "150+" },
  { feature: "Direct .glb Uploads / mo", starter: "3", pro: "10", studio: "50", business: "200+" },
  { feature: "AI Renders (Replicate)", starter: "—", pro: "HD", studio: "4K", business: "Unlimited 4K" },
  { feature: "Plan Upload → 3D (Gemini)", starter: "—", pro: "Included", studio: "Included", business: "Included" },
  { feature: "Custom Materials & Textures", starter: "Basic", pro: "Library", studio: "Unlimited", business: "Shared Library" },
  { feature: "URL → 3D Product Conversion", starter: "—", pro: "Included", studio: "Priority", business: "Priority + API" },
  { feature: "Live Collaboration", starter: "—", pro: "—", studio: "Planned", business: "Included (Planned)" },
  { feature: "360° Panorama / Walkthrough", starter: "—", pro: "—", studio: "Planned", business: "Included (Planned)" },
  { feature: "Branded Profile & Moodboards", starter: "—", pro: "—", studio: "Planned", business: "Included (Planned)" },
  { feature: "Training Sessions", starter: "—", pro: "—", studio: "—", business: "Included" },
];

export default function PricingPage() {
  const router = useRouter();
  const { user, loading } = useAuth();
  const [audience, setAudience] = useState<AudienceTab>("my_plan");

  // Once signed in, redirect public /pricing to the authenticated /billing workspace view
  useEffect(() => {
    if (!loading && user) {
      router.replace("/billing");
    }
  }, [loading, user, router]);
  const [cycle, setCycle] = useState<BillingCycle>("annual");
  const [teamSeats, setTeamSeats] = useState<number>(3);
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

  const handleSelectPlan = async (plan: string) => {
    setNotice(null);
    if (plan === "business") {
      setNotice("Business plans are custom-priced — contact our sales team for agency seats and volume.");
      return;
    }
    const qty = plan === "team" || plan === "team_plus" ? teamSeats : 1;
    if (!user) {
      try {
        sessionStorage.setItem(
          "roomy_pending_checkout",
          JSON.stringify({ plan, seats: qty, cycle })
        );
      } catch {}
      router.push(`/auth/login?next=/billing&plan=${encodeURIComponent(plan)}&seats=${qty}&cycle=${cycle}`);
      return;
    }
    if ((user.plan || "free") === plan) {
      setNotice(`You are already on the ${plan} plan.`);
      return;
    }
    setLoadingPlan(plan);
    const qs = new URLSearchParams({ plan });
    if (plan === "team" || plan === "team_plus") {
      qs.set("seats", String(qty));
      qs.set("cycle", cycle);
    }
    window.location.href = `/billing/checkout?${qs.toString()}`;
  };

  const activeTiers = TIERS_BY_TAB[audience];
  const activeAudience = AUDIENCE_TABS.find((t) => t.id === audience)!;

  return (
    <div className="mx-auto max-w-6xl px-4 py-14 sm:px-6 lg:px-8">
      <div className="mx-auto max-w-2xl text-center">
        <h1 className="text-3xl font-bold tracking-tight sm:text-4xl">Simple, transparent plans</h1>
        <p className="mt-3 text-muted-foreground">{activeAudience.subtitle}</p>

        {/* Audience tabs: My Plan / Team Plan / Business Plan */}
        <div className="mt-6 inline-flex items-center gap-1 rounded-full border border-white/15 bg-card p-1">
          {AUDIENCE_TABS.map((tab) => {
            const active = audience === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => setAudience(tab.id)}
                className={`rounded-full px-4 py-1.5 text-xs font-semibold transition ${
                  active ? "bg-[#7ee85a] text-[#050505]" : "text-muted-foreground hover:text-foreground"
                }`}
              >
                {tab.label}
              </button>
            );
          })}
        </div>

        {/* Team Seats Slider — sits OUTSIDE above both cards so users see it controls both */}
        {audience === "team" && (
          <div className="mx-auto mt-5 max-w-md rounded-xl border border-[#7ee85a]/30 bg-[#0e120d] px-4 py-3 text-left">
            <div className="flex items-center justify-between text-xs">
              <span className="font-medium text-white/85">Team Seats (applies to both plans)</span>
              <span className="font-bold text-[#7ee85a]">{teamSeats} seats</span>
            </div>
            <input
              type="range"
              min={2}
              max={25}
              step={1}
              value={teamSeats}
              onChange={(e) => setTeamSeats(Number(e.target.value))}
              className="mt-2 w-full accent-[#7ee85a]"
            />
            <div className="mt-1 flex items-center justify-between text-[11px] text-white/55">
              <span>Team Studio: £{cycle === "annual" ? 39 : 49}/seat · Team Plus: £{cycle === "annual" ? 43 : 54}/seat</span>
              <span className="font-semibold text-white">
                +£{cycle === "annual" ? TEAM_PLUS_PLATFORM_FEE_ANNUAL_MONTHLY_GBP : TEAM_PLUS_PLATFORM_FEE_MONTHLY_GBP}/mo flat for Team Plus
              </span>
            </div>
            <p className="mt-1 text-[10px] text-white/45">{TEAM_PLUS_PLATFORM_FEE_LABEL}</p>
          </div>
        )}

        {/* Monthly / Annual billing cycle toggle */}
        <div className="mt-4 flex items-center justify-center gap-3 text-sm">
          <button
            type="button"
            onClick={() => setCycle("monthly")}
            className={`font-medium transition ${
              cycle === "monthly" ? "text-foreground" : "text-muted-foreground hover:text-foreground"
            }`}
          >
            Monthly
          </button>
          <button
            type="button"
            role="switch"
            aria-checked={cycle === "annual"}
            onClick={() => setCycle(cycle === "annual" ? "monthly" : "annual")}
            className={`relative h-6 w-11 rounded-full transition ${
              cycle === "annual" ? "bg-[#7ee85a]" : "bg-white/20"
            }`}
          >
            <span
              className={`absolute top-0.5 h-5 w-5 rounded-full bg-[#050505] transition ${
                cycle === "annual" ? "left-5" : "left-0.5"
              }`}
            />
          </button>
          <button
            type="button"
            onClick={() => setCycle("annual")}
            className={`flex items-center gap-1.5 font-medium transition ${
              cycle === "annual" ? "text-foreground" : "text-muted-foreground hover:text-foreground"
            }`}
          >
            <span>Annual</span>
            <span className="rounded-full bg-[#7ee85a]/15 px-2 py-0.5 text-[11px] font-semibold text-[#7ee85a]">
              Save 20%
            </span>
          </button>
        </div>
      </div>

      {notice && (
        <div className="mx-auto mt-6 flex max-w-2xl items-start gap-2.5 rounded-lg border border-amber-300 bg-amber-50 p-3.5 text-sm text-amber-900">
          <Info className="mt-0.5 h-4 w-4 shrink-0" />
          <span>{notice}</span>
        </div>
      )}

      <div
        className={`mt-10 grid gap-6 ${
          activeTiers.length === 1
            ? "mx-auto max-w-md"
            : activeTiers.length === 2
              ? "mx-auto max-w-3xl md:grid-cols-2"
              : "md:grid-cols-3"
        }`}
      >
        {activeTiers.map((tier) => {
          const live = cycle === "monthly" ? livePrices[tier.id] : undefined;
          const { seatMonthly, platformFeeMonthly, monthlyTotal, annualTotal, annualSavings } =
            computePlanTotals(tier, cycle, teamSeats);
          const isTeamStudio = tier.id === "team";
          const isTeamPlus = tier.id === "team_plus";
          const displayName = live?.name || tier.name;
          const displayDesc = live?.description || tier.description;
          const displayPrice = isTeamStudio || isTeamPlus
            ? `£${monthlyTotal.toLocaleString("en-GB")}`
            : live?.price_formatted || `£${seatMonthly}`;
          const displayPeriod = isTeamStudio
            ? `/mo total (£${seatMonthly}/seat × ${teamSeats})`
            : isTeamPlus
              ? `/mo total (£${seatMonthly}/seat × ${teamSeats} + £${platformFeeMonthly} platform fee)`
              : live?.interval
                ? `/${live.interval}`
                : "/month";
          return (
            <Card
              key={`${audience}-${tier.id}-${tier.name}`}
              className={tier.highlighted ? "flex flex-col border-[#7ee85a] shadow-md" : "flex flex-col"}
            >
              <CardHeader>
                <CardTitle className="flex items-center justify-between">
                  <span>{displayName}</span>
                  {tier.highlighted && (
                    <span className="rounded-full bg-[#7ee85a]/15 px-2.5 py-0.5 text-xs font-medium text-[#7ee85a]">
                      Popular
                    </span>
                  )}
                </CardTitle>
                <CardDescription>{displayDesc}</CardDescription>
                <div className="pt-3">
                  {tier.id === "business" && audience === "business" ? (
                    <span className="text-3xl font-bold">Custom</span>
                  ) : (
                    <>
                      <span className="text-4xl font-bold">{displayPrice}</span>
                      <span className="text-sm text-muted-foreground">{displayPeriod}</span>
                      {cycle === "annual" && tier.monthlyGbp > 0 && (
                        <p className="mt-1 text-xs text-[#7ee85a]">
                          £{annualTotal}/year · Save £{annualSavings}/yr vs monthly
                        </p>
                      )}
                    </>
                  )}
                </div>
              </CardHeader>
              <CardContent className="flex-1">
                <ul className="space-y-2.5 text-sm">
                  {tier.features.map((feat) => (
                    <li key={feat} className="flex items-start gap-2">
                      <Check className="mt-0.5 h-4 w-4 shrink-0 text-[#7ee85a]" />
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
                ) : user && (user.plan || "free") === tier.id && audience === "my_plan" ? (
                  <Button variant="outline" className="w-full" disabled>
                    Current Plan
                  </Button>
                ) : (
                  <Button
                    className="w-full"
                    variant={tier.highlighted ? "accent" : "default"}
                    disabled={loadingPlan === tier.id}
                    onClick={() => tier.id !== "free" && handleSelectPlan(tier.id)}
                  >
                    {loadingPlan === tier.id ? "Redirecting to Stripe..." : tier.cta || `Choose ${tier.name}`}
                  </Button>
                )}
              </CardFooter>
            </Card>
          );
        })}
      </div>

      <p className="mt-4 text-center text-xs text-muted-foreground">
        All prices shown exclude VAT. Applicable VAT / sales tax is calculated at checkout.
      </p>

      {/* Feature comparison table */}
      <div className="mt-16 overflow-x-auto rounded-xl border border-white/10 bg-card/50">
        <table className="w-full min-w-[640px] text-left text-sm">
          <thead>
            <tr className="border-b border-white/10 text-xs uppercase tracking-wider text-muted-foreground">
              <th className="px-4 py-3 font-medium">Tools & Features</th>
              <th className="px-4 py-3 font-medium">Starter</th>
              <th className="px-4 py-3 font-medium text-[#7ee85a]">Pro</th>
              <th className="px-4 py-3 font-medium">Studio / Team</th>
              <th className="px-4 py-3 font-medium">Business</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-white/5">
            {COMPARISON_ROWS.map((row) => (
              <tr key={row.feature}>
                <td className="px-4 py-2.5 font-medium">{row.feature}</td>
                <td className="px-4 py-2.5 text-muted-foreground">{row.starter}</td>
                <td className="px-4 py-2.5 font-medium text-foreground">{row.pro}</td>
                <td className="px-4 py-2.5 text-muted-foreground">{row.studio}</td>
                <td className="px-4 py-2.5 text-muted-foreground">{row.business}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
