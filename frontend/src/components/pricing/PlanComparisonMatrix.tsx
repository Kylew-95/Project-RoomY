/**
 * Supabase-style grouped "Compare Plans" feature matrix (`#compare-plans`).
 *
 * Objective:
 *   Renders a sticky-header, categorized comparison table across all five
 *   RoomY plan tiers (Starter, Pro, Team / Studio, Team Plus, Business) with
 *   per-seat/mo pricing, green checkmarks, dashes, concise value cells, and
 *   per-plan action links.
 */

"use client";

import React, { useState } from "react";
import {
  Box,
  Check,
  ChevronDown,
  ChevronRight,
  FolderUp,
  Minus,
  ShieldCheck,
  Sparkles,
} from "lucide-react";
import {
  TEAM_PLUS_PLATFORM_FEE_ANNUAL_MONTHLY_GBP,
  TEAM_PLUS_PLATFORM_FEE_MONTHLY_GBP,
} from "@/lib/plans";

type CellValue = boolean | string;

interface ComparisonRow {
  label: string;
  starter: CellValue;
  pro: CellValue;
  team: CellValue;
  teamPlus: CellValue;
  business: CellValue;
}

interface ComparisonSection {
  id: string;
  title: string;
  icon: React.ComponentType<{ className?: string }>;
  rows: ComparisonRow[];
}

const COMPARISON_SECTIONS: ComparisonSection[] = [
  {
    id: "studio",
    title: "Studio & 3D Modeling",
    icon: Box,
    rows: [
      { label: "2D Blueprint Editor (Planner 5D style)", starter: true, pro: true, team: true, teamPlus: true, business: true },
      { label: "3D Viewport & Side Elevations", starter: true, pro: true, team: true, teamPlus: true, business: true },
      { label: "Curved Walls, Windows & Floors", starter: true, pro: true, team: true, teamPlus: true, business: true },
      { label: "Physical Extendable 3D Ruler", starter: true, pro: true, team: true, teamPlus: true, business: true },
      { label: "Multi-Level Floors & Levels", starter: false, pro: "Up to 3 levels", team: "Unlimited", teamPlus: "Unlimited", business: "Unlimited" },
      { label: "Stock Interior & Exterior Assets", starter: "Core", pro: "Full Library", team: "Full Library", teamPlus: "Shared Library", business: "Full + Custom" },
      { label: "Procedural & Roofing Materials", starter: "Basic", pro: "All 15+", team: "All 15+", teamPlus: "Shared Library", business: "Shared Library" },
      { label: "Version History & Room Templates", starter: false, pro: false, team: false, teamPlus: true, business: true },
    ],
  },
  {
    id: "ai",
    title: "AI & Pipelines",
    icon: Sparkles,
    rows: [
      { label: "AI 3D Credits / month", starter: "0", pro: "15", team: "50 / seat", teamPlus: "50/seat + 100 pooled", business: "150+" },
      { label: "Pay-as-you-go Credit Top-Ups", starter: true, pro: true, team: true, teamPlus: true, business: true },
      { label: "BYOK AI Keys (Claude / OpenAI / Gemini)", starter: false, pro: false, team: false, teamPlus: true, business: true },
      { label: "AI Prompt → 3D Scene Builder", starter: false, pro: true, team: true, teamPlus: true, business: true },
      { label: "Floor Plan / Blueprint → 3D (Gemini)", starter: false, pro: true, team: true, teamPlus: true, business: true },
      { label: "2D Photo / URL → 3D Model", starter: false, pro: true, team: "Included", teamPlus: "Priority Queue", business: "Priority + API" },
      { label: "AI Renders", starter: false, pro: "HD", team: "4K", teamPlus: "4K Priority", business: "Unlimited 4K" },
      { label: "Timelapse Scene Build Playback", starter: false, pro: true, team: true, teamPlus: true, business: true },
    ],
  },
  {
    id: "collaboration",
    title: "Files, Exports & Collaboration",
    icon: FolderUp,
    rows: [
      { label: "Direct .glb Uploads / month", starter: "3", pro: "10", team: "50 / seat", teamPlus: "50 / seat", business: "200+" },
      { label: "Custom Texture & Material Uploads", starter: "Basic", pro: "Library", team: "Unlimited", teamPlus: "Shared Library", business: "Shared Library" },
      { label: "Team Workspaces & Seats", starter: false, pro: false, team: "2–25 seats", teamPlus: "2–25 seats", business: "Custom seats" },
      { label: "Role Permissions", starter: false, pro: false, team: "Owner / Member", teamPlus: "Admin / Designer / Viewer", business: "Custom RBAC" },
      { label: "Branded Moodboards & 360° Links", starter: false, pro: false, team: "Read-only", teamPlus: true, business: true },
      { label: "Live Collaboration", starter: false, pro: false, team: true, teamPlus: true, business: true },
    ],
  },
  {
    id: "security",
    title: "Security, Compliance & Support",
    icon: ShieldCheck,
    rows: [
      { label: "Google OAuth & Encrypted Sessions", starter: true, pro: true, team: true, teamPlus: true, business: true },
      { label: "GDPR Data Export & Account Deletion", starter: true, pro: true, team: true, teamPlus: true, business: true },
      { label: "PII-Redacted Security Audit Logs", starter: false, pro: false, team: true, teamPlus: true, business: true },
      { label: "Support", starter: "Community", pro: "Email", team: "Priority", teamPlus: "Priority + Onboarding", business: "Dedicated SLA" },
      { label: "Training Sessions", starter: false, pro: false, team: false, teamPlus: "Onboarding", business: "Included" },
    ],
  },
];

interface PlanComparisonMatrixProps {
  onSelectPlan: (planId: string) => void;
  cycle: "monthly" | "annual";
}

/** Renders a boolean checkmark, dash, or formatted label inside a comparison cell. */
function MatrixCell({ value, highlight = false }: { value: CellValue; highlight?: boolean }) {
  if (typeof value === "boolean") {
    return value ? (
      <span className="inline-flex h-5 w-5 items-center justify-center rounded-full bg-[#7ee85a]/15 text-[#7ee85a]">
        <Check className="h-3.5 w-3.5" />
      </span>
    ) : (
      <span className="inline-flex items-center justify-center text-white/25">
        <Minus className="h-4 w-4" />
      </span>
    );
  }
  return (
    <span className={highlight ? "text-xs font-medium text-white" : "text-xs text-white/65"}>
      {value}
    </span>
  );
}

/** Renders the full grouped `#compare-plans` comparison matrix with sticky plan headers. */
export function PlanComparisonMatrix({ onSelectPlan, cycle }: PlanComparisonMatrixProps) {
  const [collapsed, setCollapsed] = useState<Record<string, boolean>>({});

  const toggleSection = (id: string) => {
    setCollapsed((prev) => ({ ...prev, [id]: !prev[id] }));
  };

  const teamPlusFee =
    cycle === "annual"
      ? TEAM_PLUS_PLATFORM_FEE_ANNUAL_MONTHLY_GBP
      : TEAM_PLUS_PLATFORM_FEE_MONTHLY_GBP;

  const columns = [
    {
      id: "free",
      name: "Starter",
      price: "£0",
      period: "/mo",
      sub: "",
      cta: "Start free",
      highlight: false,
    },
    {
      id: "pro",
      name: "Pro",
      price: cycle === "annual" ? "£15" : "£19",
      period: "/mo",
      sub: "",
      cta: "Get Pro",
      highlight: false,
    },
    {
      id: "team",
      name: "Team / Studio",
      price: cycle === "annual" ? "£39" : "£49",
      period: "/seat/mo",
      sub: "2–25 seats",
      cta: "Get Team",
      highlight: false,
    },
    {
      id: "team_plus",
      name: "Team Plus",
      price: cycle === "annual" ? "£43" : "£54",
      period: "/seat/mo",
      sub: `+ £${teamPlusFee}/mo fee`,
      cta: "Get Team Plus",
      highlight: true,
    },
    {
      id: "business",
      name: "Business",
      price: "Custom",
      period: "",
      sub: "Tailored volume",
      cta: "Contact us",
      highlight: false,
    },
  ];

  return (
    <section id="compare-plans" className="mt-20 scroll-mt-20">
      <div className="mb-8 text-center">
        <h2 className="text-2xl font-bold tracking-tight sm:text-3xl">Compare Plans</h2>
        <p className="mt-2 text-sm text-muted-foreground">
          Every feature side by side across Starter, Pro, Team / Studio, Team Plus, and Business.
        </p>
      </div>

      <div className="overflow-x-auto rounded-2xl border border-white/10 bg-[#0a0a0a]">
        <table className="w-full min-w-[860px] border-collapse text-left">
          {/* Sticky Plan Header */}
          <thead className="sticky top-0 z-10 border-b border-white/10 bg-[#0a0a0a]/95 backdrop-blur">
            <tr>
              <th className="w-[26%] px-5 py-5 align-bottom text-xs font-medium uppercase tracking-wider text-white/45">
                Features
              </th>
              {columns.map((col) => (
                <th
                  key={col.id}
                  className={`w-[14.8%] px-3 py-5 text-center align-top ${
                    col.highlight ? "bg-[#7ee85a]/[0.05]" : ""
                  }`}
                >
                  <div className="text-sm font-semibold text-white">{col.name}</div>
                  <div className="mt-1 flex flex-wrap items-baseline justify-center gap-0.5">
                    <span className={`text-lg font-bold ${col.highlight ? "text-[#7ee85a]" : "text-white"}`}>
                      {col.price}
                    </span>
                    {col.period && <span className="text-[11px] text-white/50">{col.period}</span>}
                  </div>
                  <div className="mt-0.5 min-h-[14px] text-[10px] text-white/45">{col.sub}</div>
                  <button
                    type="button"
                    onClick={() => onSelectPlan(col.id)}
                    className={`mt-2.5 h-7 w-full rounded-md text-[11px] font-semibold transition ${
                      col.highlight
                        ? "bg-[#7ee85a] text-[#050505] hover:brightness-105"
                        : "border border-white/15 bg-white/5 text-white/85 hover:bg-white/15"
                    }`}
                  >
                    {col.cta}
                  </button>
                </th>
              ))}
            </tr>
          </thead>

          <tbody>
            {COMPARISON_SECTIONS.map((section) => {
              const Icon = section.icon;
              const isCollapsed = Boolean(collapsed[section.id]);
              return (
                <React.Fragment key={section.id}>
                  {/* Category Header Row */}
                  <tr className="border-t border-white/10 bg-white/[0.03]">
                    <td colSpan={6} className="px-5 py-3">
                      <button
                        type="button"
                        onClick={() => toggleSection(section.id)}
                        className="flex w-full items-center gap-2 text-left text-xs font-semibold uppercase tracking-wider text-white/85 hover:text-white"
                      >
                        {isCollapsed ? (
                          <ChevronRight className="h-3.5 w-3.5 text-white/45" />
                        ) : (
                          <ChevronDown className="h-3.5 w-3.5 text-white/45" />
                        )}
                        <Icon className="h-3.5 w-3.5 text-[#7ee85a]" />
                        <span>{section.title}</span>
                      </button>
                    </td>
                  </tr>

                  {/* Category Feature Rows */}
                  {!isCollapsed &&
                    section.rows.map((row) => (
                      <tr
                        key={`${section.id}-${row.label}`}
                        className="border-t border-white/[0.06] transition hover:bg-white/[0.02]"
                      >
                        <td className="px-5 py-3 text-xs text-white/80">{row.label}</td>
                        <td className="px-3 py-3 text-center">
                          <MatrixCell value={row.starter} />
                        </td>
                        <td className="px-3 py-3 text-center">
                          <MatrixCell value={row.pro} />
                        </td>
                        <td className="px-3 py-3 text-center">
                          <MatrixCell value={row.team} />
                        </td>
                        <td className="bg-[#7ee85a]/[0.05] px-3 py-3 text-center">
                          <MatrixCell value={row.teamPlus} highlight />
                        </td>
                        <td className="px-3 py-3 text-center">
                          <MatrixCell value={row.business} />
                        </td>
                      </tr>
                    ))}
                </React.Fragment>
              );
            })}
          </tbody>
        </table>
      </div>
    </section>
  );
}
