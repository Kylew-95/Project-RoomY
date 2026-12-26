"use client";

import React, { useState } from "react";
import { CheckCircle2, Ruler } from "lucide-react";
import { Button } from "@/components/ui/button";
import { useSceneStore } from "@/store/useSceneStore";

export function ScaleBadge() {
  const scaleMode = useSceneStore((s) => s.scene.scale_mode);
  const marginPct = useSceneStore((s) => s.scene.scale_confidence_margin_pct);
  const setScaleMode = useSceneStore((s) => s.setScaleMode);
  const addCalibrationReference = useSceneStore((s) => s.addCalibrationReference);

  const [open, setOpen] = useState(false);
  const [label, setLabel] = useState("Main doorway width");
  const [measuredM, setMeasuredM] = useState("0.90");

  const handleLockExactFit = (e: React.FormEvent) => {
    e.preventDefault();
    const val = parseFloat(measuredM);
    if (!Number.isFinite(val) || val <= 0) return;
    addCalibrationReference({
      id: `ref-${Date.now()}`,
      label: label.trim() || "Reference measurement",
      measured_m: val,
      source: "user_manual",
    });
    setScaleMode("exact", 0);
    setOpen(false);
  };

  return (
    <div className="relative">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-xs font-medium transition-colors ${
          scaleMode === "exact"
            ? "border-emerald-300 bg-emerald-50 text-emerald-800"
            : "border-amber-300 bg-amber-50 text-amber-900"
        }`}
      >
        {scaleMode === "exact" ? (
          <>
            <CheckCircle2 className="h-3.5 w-3.5" />
            Exact Fit (Verified)
          </>
        ) : (
          <>
            <Ruler className="h-3.5 w-3.5" />
            Design Mode (±{marginPct ?? 10}%)
          </>
        )}
      </button>

      {open && (
        <div className="absolute right-0 top-9 z-50 w-72 rounded-lg border bg-card p-3 shadow-lg">
          <div className="mb-2 flex items-center justify-between">
            <span className="text-xs font-semibold">Scale Calibration</span>
            <button
              type="button"
              className="text-xs text-muted-foreground hover:text-foreground"
              onClick={() => setScaleMode(scaleMode === "exact" ? "design" : "exact")}
            >
              Switch to {scaleMode === "exact" ? "Design" : "Exact Fit"}
            </button>
          </div>
          <p className="mb-3 text-[11px] leading-relaxed text-muted-foreground">
            Design Mode auto-scales from detected references (doors, sockets, counters) with ±5–15% margin.
            Enter a real-world measurement below to lock Exact Fit.
          </p>
          <form onSubmit={handleLockExactFit} className="space-y-2">
            <input
              type="text"
              value={label}
              onChange={(e) => setLabel(e.target.value)}
              placeholder="Reference label"
              className="h-8 w-full rounded border bg-background px-2 text-xs"
            />
            <div className="flex gap-2">
              <input
                type="number"
                step="0.01"
                min="0.05"
                value={measuredM}
                onChange={(e) => setMeasuredM(e.target.value)}
                placeholder="Meters"
                className="h-8 flex-1 rounded border bg-background px-2 text-xs"
              />
              <Button type="submit" size="sm" className="h-8 text-xs">
                Lock
              </Button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
