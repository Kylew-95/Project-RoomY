export type AudienceTab = "my_plan" | "team" | "business";
export type BillingCycle = "monthly" | "annual";
export type PlanId = "free" | "pro" | "studio" | "team" | "team_plus" | "business";

export interface PlanDef {
  id: PlanId;
  name: string;
  monthlyGbp: number;
  annualMonthlyGbp: number;
  description: string;
  highlighted?: boolean;
  cta?: string;
  features: string[];
}

export const TEAM_PLUS_PLATFORM_FEE_MONTHLY_GBP = 200;
export const TEAM_PLUS_PLATFORM_FEE_ANNUAL_MONTHLY_GBP = 160;
export const TEAM_PLUS_PLATFORM_FEE_LABEL =
  "Includes +100 pooled AI 3D credits/mo, BYOK AI keys (Claude/OpenAI/Gemini), shared team library, roles & priority queue";

export const AUDIENCE_TABS: { id: AudienceTab; label: string; subtitle: string }[] = [
  { id: "my_plan", label: "My Plan", subtitle: "Personal projects & solo designers" },
  { id: "team", label: "Team Plan", subtitle: "Small studios collaborating on client rooms" },
  { id: "business", label: "Business Plan", subtitle: "Agencies, showrooms & custom volume" },
];

export const PLANS_BY_TAB: Record<AudienceTab, PlanDef[]> = {
  my_plan: [
    {
      id: "free",
      name: "Starter",
      monthlyGbp: 0,
      annualMonthlyGbp: 0,
      description: "Explore the blank-canvas 3D studio and parametric walls.",
      features: [
        "Unlimited blank-canvas 2D & 3D editing",
        "3 direct .glb uploads / month",
        "0 AI 3D conversions (manual only)",
        "Live PBR flooring & .glb export",
      ],
    },
    {
      id: "pro",
      name: "Pro",
      monthlyGbp: 19,
      annualMonthlyGbp: 15,
      description: "For homeowners and solo renovators planning full rooms.",
      highlighted: true,
      features: [
        "Everything in Starter",
        "15 AI 3D credits / month",
        "10 direct .glb uploads / month",
        "URL-to-furniture, floorplan & Exact Fit locks",
        "Saved material library (carpet, wood, tile)",
        "HD AI renders via Replicate",
      ],
    },
    {
      id: "studio",
      name: "Studio",
      monthlyGbp: 49,
      annualMonthlyGbp: 39,
      description: "For interior designers handling multiple client spaces.",
      features: [
        "Everything in Pro",
        "50 AI 3D credits / month",
        "50 direct .glb uploads / month",
        "Walkthrough video-to-3D & priority queues",
        "4K AI renders & custom textures",
        "Saved group assemblies (coming soon)",
      ],
    },
  ],
  team: [
    {
      id: "team",
      name: "RoomY Team Studio",
      monthlyGbp: 49,
      annualMonthlyGbp: 39,
      description: "Core collaborative workspace for freelance duos & boutique design teams.",
      highlighted: false,
      features: [
        "Everything in solo Studio",
        "Shared team workspace & collaborative projects",
        "50 AI 3D credits / seat / month",
        "50 direct .glb uploads / seat / month",
        "Basic team roles (Owner / Member)",
        "Standard read-only share links",
        "Centralized team billing",
      ],
    },
    {
      id: "team_plus",
      name: "RoomY Team Plus",
      monthlyGbp: 54,
      annualMonthlyGbp: 43,
      description: `£54/seat/mo + £${TEAM_PLUS_PLATFORM_FEE_MONTHLY_GBP}/mo team platform fee for full libraries, roles, BYOK AI & priority queue.`,
      highlighted: true,
      cta: "Choose Team Plus",
      features: [
        "Everything in RoomY Team Studio",
        "+100 pooled bonus AI 3D credits / month (capped)",
        "Bring your own AI API keys (Claude, OpenAI, Gemini)",
        "Shared team asset & material library",
        "Granular role permissions (Admin / Designer / Viewer)",
        "Branded client moodboards & 360° share links",
        "Version history & reusable room templates",
        "Priority conversion queue & team onboarding",
      ],
    },
  ],
  business: [
    {
      id: "business",
      name: "Business",
      monthlyGbp: 0,
      annualMonthlyGbp: 0,
      description: "Full commercial setup for interior agencies & furniture showrooms.",
      highlighted: true,
      cta: "Contact Sales Team",
      features: [
        "Everything in Team Studio",
        "Multi-seat collaboration & shared library (planned)",
        "API access for catalog-to-3D pipelines (planned)",
        "360° panorama & walkthrough exports (planned)",
        "Branded client presentation profiles (planned)",
        "Priority support & training sessions",
      ],
    },
  ],
};

export function getPlatformFee(planId: PlanId, cycle: BillingCycle): number {
  if (planId !== "team_plus") return 0;
  return cycle === "annual"
    ? TEAM_PLUS_PLATFORM_FEE_ANNUAL_MONTHLY_GBP
    : TEAM_PLUS_PLATFORM_FEE_MONTHLY_GBP;
}

export function computePlanTotals(plan: PlanDef, cycle: BillingCycle, teamSeats: number) {
  const isTeam = plan.id === "team" || plan.id === "team_plus";
  const seatMult = isTeam ? teamSeats : 1;
  const seatMonthly = cycle === "annual" ? plan.annualMonthlyGbp : plan.monthlyGbp;
  const platformFeeMonthly = getPlatformFee(plan.id, cycle);
  const monthlyTotal = seatMonthly * seatMult + platformFeeMonthly;

  const annualPlatformFee =
    plan.id === "team_plus" ? TEAM_PLUS_PLATFORM_FEE_ANNUAL_MONTHLY_GBP * 12 : 0;
  const annualPlatformSavings =
    plan.id === "team_plus"
      ? (TEAM_PLUS_PLATFORM_FEE_MONTHLY_GBP - TEAM_PLUS_PLATFORM_FEE_ANNUAL_MONTHLY_GBP) * 12
      : 0;
  const annualTotal = plan.annualMonthlyGbp * 12 * seatMult + annualPlatformFee;
  const annualSavings =
    (plan.monthlyGbp - plan.annualMonthlyGbp) * 12 * seatMult + annualPlatformSavings;

  return {
    isTeam,
    seatMult,
    seatMonthly,
    platformFeeMonthly,
    monthlyTotal,
    annualTotal,
    annualSavings,
  };
}
