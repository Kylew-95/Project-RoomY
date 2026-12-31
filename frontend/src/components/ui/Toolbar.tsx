"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import { ArrowLeft, ChevronDown, ChevronLeft, ChevronRight, ChevronUp, Download, Orbit, Redo2, RotateCcw, Ruler, Save, Sparkles, Undo2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { AiSceneBuilderModal } from "./AiSceneBuilderModal";
import { ScaleBadge } from "./ScaleBadge";
import { TeamPresenceStack } from "@/components/team/TeamPresenceStack";
import { useSceneStore, type ViewMode } from "@/store/useSceneStore";

interface ToolbarProps {
  projectId?: string;
  projectName: string;
  saving: boolean;
  onSave: () => void;
  onExportGlb: () => void;
  onRenameProject?: (nextName: string) => Promise<void> | void;
}

const VIEW_MODES: { value: ViewMode; label: string }[] = [
  { value: "perspective", label: "3D" },
  { value: "top", label: "Top" },
];

export function Toolbar({ projectId, projectName, saving, onSave, onExportGlb, onRenameProject }: ToolbarProps) {
  const dirty = useSceneStore((s) => s.dirty);
  const [nameDraft, setNameDraft] = useState(projectName);
  const [renaming, setRenaming] = useState(false);
  const [aiModalOpen, setAiModalOpen] = useState(false);

  useEffect(() => {
    setNameDraft(projectName);
  }, [projectName]);

  const commitRename = async () => {
    const trimmed = nameDraft.trim();
    if (!trimmed || trimmed === projectName || !onRenameProject || renaming) {
      setNameDraft(projectName);
      return;
    }
    setRenaming(true);
    try {
      await onRenameProject(trimmed);
    } finally {
      setRenaming(false);
    }
  };
  const viewMode = useSceneStore((s) => s.viewMode);
  const setViewMode = useSceneStore((s) => s.setViewMode);
  const orbitMode = useSceneStore((s) => s.orbitMode);
  const toggleOrbitMode = useSceneStore((s) => s.toggleOrbitMode);
  const rulerMode = useSceneStore((s) => s.rulerMode);
  const toggleRulerMode = useSceneStore((s) => s.toggleRulerMode);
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
          {onRenameProject ? (
            <input
              type="text"
              value={nameDraft}
              onChange={(e) => setNameDraft(e.target.value)}
              onBlur={() => void commitRename()}
              onKeyDown={(e) => {
                if (e.key === "Enter") {
                  e.preventDefault();
                  e.currentTarget.blur();
                } else if (e.key === "Escape") {
                  setNameDraft(projectName);
                  e.currentTarget.blur();
                }
              }}
              aria-label="Project name"
              title="Click to rename (press Enter to save)"
              disabled={renaming}
              className="w-full max-w-[220px] truncate rounded border border-transparent bg-transparent px-1 -mx-1 text-sm font-semibold leading-tight text-foreground transition hover:border-white/15 focus:border-[#7ee85a]/60 focus:bg-background focus:outline-none sm:max-w-[280px]"
            />
          ) : (
            <p className="truncate text-sm font-semibold leading-tight">{projectName}</p>
          )}
          <p className="text-[11px] text-muted-foreground">
            {renaming ? "Saving name..." : dirty ? "Unsaved changes" : "All changes saved"}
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

        {/* Compact D-pad for Front / Back / Left / Right side elevations */}
        <div
          className="grid grid-cols-3 grid-rows-3 gap-px rounded-md border bg-background p-0.5"
          title="Side Elevation Views"
        >
          <span />
          <button
            type="button"
            onClick={() => setViewMode("back")}
            title="Back elevation"
            aria-label="Back elevation"
            className={`flex h-3.5 w-3.5 items-center justify-center rounded-sm transition ${
              viewMode === "back"
                ? "bg-[#7ee85a] text-[#000001]"
                : "text-muted-foreground hover:bg-white/10 hover:text-foreground"
            }`}
          >
            <ChevronUp className="h-3 w-3" />
          </button>
          <span />
          <button
            type="button"
            onClick={() => setViewMode("left")}
            title="Left elevation"
            aria-label="Left elevation"
            className={`flex h-3.5 w-3.5 items-center justify-center rounded-sm transition ${
              viewMode === "left"
                ? "bg-[#7ee85a] text-[#000001]"
                : "text-muted-foreground hover:bg-white/10 hover:text-foreground"
            }`}
          >
            <ChevronLeft className="h-3 w-3" />
          </button>
          <button
            type="button"
            onClick={() => setViewMode("top")}
            title="Top view"
            aria-label="Top view"
            className={`flex h-3.5 w-3.5 items-center justify-center rounded-sm transition ${
              viewMode === "top"
                ? "bg-[#7ee85a] text-[#000001]"
                : "text-muted-foreground hover:bg-white/10 hover:text-foreground"
            }`}
          >
            <span className="h-1 w-1 rounded-full bg-current" />
          </button>
          <button
            type="button"
            onClick={() => setViewMode("right")}
            title="Right elevation"
            aria-label="Right elevation"
            className={`flex h-3.5 w-3.5 items-center justify-center rounded-sm transition ${
              viewMode === "right"
                ? "bg-[#7ee85a] text-[#000001]"
                : "text-muted-foreground hover:bg-white/10 hover:text-foreground"
            }`}
          >
            <ChevronRight className="h-3 w-3" />
          </button>
          <span />
          <button
            type="button"
            onClick={() => setViewMode("front")}
            title="Front elevation"
            aria-label="Front elevation"
            className={`flex h-3.5 w-3.5 items-center justify-center rounded-sm transition ${
              viewMode === "front"
                ? "bg-[#7ee85a] text-[#000001]"
                : "text-muted-foreground hover:bg-white/10 hover:text-foreground"
            }`}
          >
            <ChevronDown className="h-3 w-3" />
          </button>
          <span />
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
          variant="outline"
          onClick={() => setAiModalOpen(true)}
          className="h-8 gap-1.5 border-[#7ee85a]/40 bg-[#7ee85a]/10 text-xs font-medium text-[#7ee85a] hover:bg-[#7ee85a] hover:text-[#000001]"
          title="Generate a 3D scene from a text prompt or blueprint"
        >
          <Sparkles className="h-3.5 w-3.5" />
          AI Build
        </Button>

        <Button
          size="sm"
          variant={rulerMode ? "default" : "outline"}
          onClick={toggleRulerMode}
          className={`h-8 gap-1.5 text-xs ${
            rulerMode
              ? "border-[#7ee85a] bg-[#7ee85a] font-semibold text-[#000001] hover:bg-[#7ee85a]/90"
              : "border-white/15 hover:border-[#7ee85a]/60 hover:text-[#7ee85a]"
          }`}
          title="Ruler tool — click two points in 3D to measure exact distance"
        >
          <Ruler className="h-3.5 w-3.5" />
          {rulerMode ? "Ruler ON" : "Ruler"}
        </Button>
      </div>

      <div className="flex items-center gap-2">
        <TeamPresenceStack projectId={projectId} />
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
      <AiSceneBuilderModal open={aiModalOpen} onClose={() => setAiModalOpen(false)} />
    </header>
  );
}
