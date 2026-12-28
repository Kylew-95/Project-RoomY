"use client";

import React, { useEffect } from "react";
import Link from "next/link";
import { ArrowLeft, Download, Grid3X3, Magnet, Orbit, Redo2, RotateCcw, Save, Undo2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { ScaleBadge } from "./ScaleBadge";
import { useSceneStore, type ViewMode } from "@/store/useSceneStore";

interface ToolbarProps {
  projectName: string;
  saving: boolean;
  onSave: () => void;
  onExportGlb: () => void;
}

const VIEW_MODES: { value: ViewMode; label: string }[] = [
  { value: "perspective", label: "3D" },
  { value: "top", label: "Top" },
  { value: "front", label: "Front" },
];

export function Toolbar({ projectName, saving, onSave, onExportGlb }: ToolbarProps) {
  const dirty = useSceneStore((s) => s.dirty);
  const viewMode = useSceneStore((s) => s.viewMode);
  const setViewMode = useSceneStore((s) => s.setViewMode);
  const orbitMode = useSceneStore((s) => s.orbitMode);
  const toggleOrbitMode = useSceneStore((s) => s.toggleOrbitMode);
  const snapSettings = useSceneStore((s) => s.snapSettings);
  const toggleSnap = useSceneStore((s) => s.toggleSnap);
  const resetScene = useSceneStore((s) => s.resetScene);
  const undo = useSceneStore((s) => s.undo);
  const redo = useSceneStore((s) => s.redo);
  const canUndo = useSceneStore((s) => s.past.length > 0);
  const canRedo = useSceneStore((s) => s.future.length > 0);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "z") {
        e.preventDefault();
        if (e.shiftKey) redo();
        else undo();
      } else if (e.key === "Escape" && useSceneStore.getState().orbitMode) {
        toggleOrbitMode();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [undo, redo, toggleOrbitMode]);

  return (
    <header className="flex h-14 shrink-0 items-center justify-between border-b bg-card px-3 sm:px-4">
      <div className="flex min-w-0 items-center gap-2.5">
        <Button variant="ghost" size="icon" asChild aria-label="Back to Dashboard">
          <Link href="/dashboard">
            <ArrowLeft className="h-4 w-4" />
          </Link>
        </Button>
        <div className="min-w-0">
          <p className="truncate text-sm font-semibold leading-tight">{projectName}</p>
          <p className="text-[11px] text-muted-foreground">
            {dirty ? "Unsaved changes" : "All changes saved"}
          </p>
        </div>
      </div>

      {/* View & Snap controls */}
      <div className="hidden items-center gap-2 md:flex">
        <div className="flex rounded-md border bg-background p-0.5">
          {VIEW_MODES.map((m) => (
            <button
              key={m.value}
              type="button"
              onClick={() => setViewMode(m.value)}
              className={`rounded px-2.5 py-1 text-xs font-medium transition-colors ${
                viewMode === m.value
                  ? "bg-primary text-primary-foreground"
                  : "text-muted-foreground hover:text-foreground"
              }`}
            >
              {m.label}
            </button>
          ))}
        </div>

        <Button
          size="sm"
          variant={orbitMode ? "default" : "outline"}
          onClick={toggleOrbitMode}
          className={`h-8 gap-1.5 text-xs ${
            orbitMode
              ? "border-[#7ee85a] bg-[#7ee85a] font-semibold text-[#000001] hover:bg-[#7ee85a]/90"
              : "border-white/15 hover:border-[#7ee85a]/60 hover:text-[#7ee85a]"
          }`}
          title="Orbit 360 Walkthrough — lock all items so you can look around, walk with WASD, pan & zoom (Esc to exit)"
        >
          <Orbit className="h-3.5 w-3.5" />
          {orbitMode ? "Orbit 360 ON" : "Orbit 360"}
        </Button>

        <Button
          size="sm"
          variant={snapSettings.grid ? "secondary" : "ghost"}
          onClick={() => toggleSnap("grid")}
          className="h-8 gap-1.5 text-xs"
          title="Grid snap (5 cm) — Hold Shift/Alt while dragging to bypass"
        >
          <Grid3X3 className="h-3.5 w-3.5" />
          Grid
        </Button>
        <Button
          size="sm"
          variant={snapSettings.objects ? "secondary" : "ghost"}
          onClick={() => toggleSnap("objects")}
          className="h-8 gap-1.5 text-xs"
          title="Object magnetic flush snap (9 cm)"
        >
          <Magnet className="h-3.5 w-3.5" />
          Obj
        </Button>
        <Button
          size="sm"
          variant={snapSettings.walls ? "secondary" : "ghost"}
          onClick={() => toggleSnap("walls")}
          className="h-8 gap-1.5 text-xs"
          title="Wall magnetic flush snap (10 cm)"
        >
          Wall
        </Button>
      </div>

      <div className="flex items-center gap-2">
        <Button variant="ghost" size="icon" onClick={undo} disabled={!canUndo} title="Undo (Ctrl+Z)">
          <Undo2 className="h-4 w-4" />
        </Button>
        <Button variant="ghost" size="icon" onClick={redo} disabled={!canRedo} title="Redo (Ctrl+Shift+Z)">
          <Redo2 className="h-4 w-4" />
        </Button>
        <ScaleBadge />
        <Button variant="ghost" size="icon" onClick={resetScene} title="Clear blank canvas">
          <RotateCcw className="h-4 w-4" />
        </Button>
        <Button variant="outline" size="sm" onClick={onExportGlb} className="h-8 gap-1.5 text-xs">
          <Download className="h-3.5 w-3.5" />
          <span className="hidden sm:inline">.glb</span>
        </Button>
        <Button size="sm" onClick={onSave} disabled={saving} className="h-8 gap-1.5 text-xs">
          <Save className="h-3.5 w-3.5" />
          {saving ? "Saving..." : "Save"}
        </Button>
      </div>
    </header>
  );
}
