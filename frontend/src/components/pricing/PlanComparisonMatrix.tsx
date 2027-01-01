/**
 * Supabase-style grouped "Compare Plans" feature matrix (`#compare-plans`).
 *
 * Objective:
 *   Renders a sticky-header, categorized comparison table across RoomY's plan
 *   tiers with green checkmarks, dashes, concise value cells, and per-plan
 *   action links so visitors can inspect every capability side by side.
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

type CellValue = boolean | string;

interface ComparisonRow {
  label: string;
  starter: CellValue;
  pro: CellValue;
  team: CellValue;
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
      { label: "2D Blueprint Editor (Planner 5D style)", starter: true, pro: true, team: true, business: true },
      { label: "3D Viewport & Side Elevations", starter: true, pro: true, team: true, business: true },
      { label: "Curved Walls, Windows & Floors", starter: true, pro: true, team: true, business: true },
      { label: "Physical Extendable 3D Ruler", starter: true, pro: true, team: true, business: true },
      { label: "Multi-Level Floors & Assemblies", starter: true, pro: true, team: true, business: true },
      { label: "Stock Interior & Exterior Assets", starter: "Core", pro: "Full Library", team: "Full Library", business: "Full + Custom" },
      { label: "Procedural & Roofing Materials", starter: "Basic", pro: "All 15+", team: "All 15+", business: "Shared Library" },
    ],
  },
  {
    id: "ai",
    title: "AI & Pipelines",
    icon: Sparkles,
    rows: [
      { label: "AI 3D Credits / month", starter: "0", pro: "15", team: "50 / seat", business: "150+" },
      { label: "Pay-as-you-go Credit Top-Ups", starter: true, pro: true, team: true, business: true },
      { label: "AI Prompt → 3D Scene Builder", starter: false, pro: true, team: true, business: true },
      { label: "Floor Plan / Blueprint → 3D (Gemini)", starter: false, pro: true, team: true, business: true },
      { label: "2D Photo / URL → 3D Model", starter: false, pro: true, team: "Priority", business: "Priority + API" },
      { label: "AI Renders", starter: false, pro: "HD", team: "4K", business: "Unlimited 4K" },
      { label: "Timelapse Scene Build Playback", starter: false, pro: true, team: true, business: true },
    ],
  },
  {
    id: "collaboration",
    title: "Files, Exports & Collaboration",
    icon: FolderUp,
    rows: [
      { label: "Direct .glb Uploads / month", starter: "3", pro: "10", team: "50", business: "200+" },
      { label: "Custom Texture & Material Uploads", starter: "Basic", pro: "Library", team: "Unlimited", business: "Shared Library" },
      { label: "Team Workspaces & Seat Management", starter: false, pro: false, team: "2–25 seats", business: "Custom seats" },
      { label: "Live Collaboration", starter: false, pro: false, team: "Planned", business: "Included (Planned)" },
      { label: "360° Panorama / Walkthrough", starter: false, pro: false, team: "Planned", business: "Included (Planned)" },
      { label: "Branded Profile & Moodboards", starter: false, pro: false, team: "Planned", business: "Included (Planned)" },
    ],
  },
  {
    id: "security",
    title: "Security, Compliance & Support",
    icon: ShieldCheck,
    rows: [
      { label: "Google OAuth & Encrypted Sessions", starter: true, pro: true, team: true, business: true },
      { label: "GDPR Data Export & Account Deletion", starter: true, pro: true, team: true, business: true },
      { label: "PII-Redacted Security Audit Logs", starter: false, pro: false, team: true, business: true },
      { label: "Support", starter: "Community", pro: "Email", team: "Priority", business: "Dedicated SLA" },
      { label: "Onboarding & Training Sessions", starter: false, pro: false, team: false, business: true },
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

  const columns = [
    {
      id: "free",
      name: "Starter",
      price: "£0",
      period: "/mo",
      cta: "Start free",
      highlight: false,
    },
    {
      id: "pro",
      name: "Pro",
      price: cycle === "annual" ? "£15" : "£19",
      period: "/mo",
      cta: "Get Pro",
      highlight: true,
    },
    {
      id: "team",
      name: "Team / Studio",
      price: cycle === "annual" ? "£39" : "£49",
      period: "/seat",
      cta: "Get Team",
      highlight: false,
    },
    {
      id: "business",
      name: "Business",
      price: "Custom",
      period: "",
      cta: "Contact us",
      highlight: false,
    },
  ];

  return (
    <section id="compare-plans" className="mt-20 scroll-mt-20">
      <div className="mb-8 text-center">
        <h2 className="text-2xl font-bold tracking-tight sm:text-3xl">Compare Plans</h2>
        <p className="mt-2 text-sm text-muted-foreground">
          Every feature side by side across Starter, Pro, Team / Studio, and Business.
        </p>
      </div>

      <div className="overflow-x-auto rounded-2xl border border-white/10 bg-[#0a0a0a]">
        <table className="w-full min-w-[740px] border-collapse text-left">
          {/* Sticky Plan Header */}
          <thead className="sticky top-0 z-10 border-b border-white/10 bg-[#0a0a0a]/95 backdrop-blur">
            <tr>
              <th className="w-[34%] px-5 py-5 align-bottom text-xs font-medium uppercase tracking-wider text-white/45">
                Features
              </th>
              {columns.map((col) => (
                <th
                  key={col.id}
                  className={`w-[16.5%] px-4 py-5 text-center align-top ${
                    col.highlight ? "bg-[#7ee85a]/[0.04]" : ""
                  }`}
                >
                  <div className="text-sm font-semibold text-white">{col.name}</div>
                  <div className="mt-1 flex items-baseline justify-center gap-0.5">
                    <span className={`text-lg font-bold ${col.highlight ? "text-[#7ee85a]" : "text-white"}`}>
                      {col.price}
                    </span>
                    {col.period && <span className="text-[11px] text-white/45">{col.period}</span>}
                  </div>
                  <button
                    type="button"
                    onClick={() => onSelectPlan(col.id)}
                    className={`mt-3 h-7 w-full rounded-md text-[11px] font-semibold transition ${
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
                    <td colSpan={5} className="px-5 py-3">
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
                        <td className="px-4 py-3 text-center">
                          <MatrixCell value={row.starter} />
                        </td>
                        <td className="bg-[#7ee85a]/[0.04] px-4 py-3 text-center">
                          <MatrixCell value={row.pro} highlight />
                        </td>
                        <td className="px-4 py-3 text-center">
                          <MatrixCell value={row.team} />
                        </td>
                        <td className="px-4 py-3 text-center">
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
