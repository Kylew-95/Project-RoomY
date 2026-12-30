"use client";

import React, { useCallback, useEffect, useRef, useState } from "react";
import { useParams } from "next/navigation";
import dynamic from "next/dynamic";
import { PanelLeftOpen, PanelRightOpen } from "lucide-react";
import { Toolbar } from "@/components/ui/Toolbar";
import { UploadPanel } from "@/components/ui/UploadPanel";
import { InspectorPanel } from "@/components/ui/InspectorPanel";
import { useAuth } from "@/components/layout/AuthProvider";
import { supabase } from "@/lib/supabase";
import type { SceneState } from "@/lib/types";
import { EMPTY_SCENE_STATE, useSceneStore } from "@/store/useSceneStore";

const SceneCanvas = dynamic(
  () => import("@/components/canvas/SceneCanvas").then((mod) => mod.SceneCanvas),
  { ssr: false }
);

function computeCompletion(scene: SceneState): { pct: number; step: string } {
  const hasWalls = scene.walls.length > 0;
  const hasFlooring = scene.flooring !== null;
  const hasFurniture = scene.furniture.length > 0;
  const hasCalibration = scene.scale_mode === "exact";

  let pct = 20;
  if (hasWalls) pct += 20;
  if (hasFlooring) pct += 20;
  if (hasFurniture) pct += 20;
  if (hasCalibration) pct += 20;

  let step = "setup";
  if (!hasWalls && !hasFlooring && !hasFurniture) step = "setup";
  else if (hasCalibration) step = "export";
  else if (hasFurniture) step = "calibration";
  else if (hasWalls && hasFlooring) step = "furniture";
  else if (hasFlooring) step = "architecture";
  else if (hasWalls) step = "flooring";

  return { pct: Math.min(100, pct), step };
}

export default function StudioPage() {
  const params = useParams<{ projectId: string }>();
  const projectId = params?.projectId;
  const { user, loading: authLoading } = useAuth();
  const setScene = useSceneStore((s) => s.setScene);
  const markSaved = useSceneStore((s) => s.markSaved);

  const [projectName, setProjectName] = useState("Untitled Room");
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [savedNotice, setSavedNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [leftOpen, setLeftOpen] = useState(true);
  const [rightOpen, setRightOpen] = useState(true);
  const exportFnRef = useRef<(() => void) | null>(null);

  const handleRegisterExport = useCallback((fn: () => void) => {
    exportFnRef.current = fn;
  }, []);

  useEffect(() => {
    if (authLoading) return;
    let active = true;
    setLoading(true);
    setError(null);

    if (!projectId || !supabase) {
      setScene(EMPTY_SCENE_STATE);
      setLoading(false);
      return;
    }

    if (!user) {
      setScene(EMPTY_SCENE_STATE);
      setError("Sign in to load and save your room.");
      setLoading(false);
      return;
    }

    const sb = supabase;

    const load = async () => {
      try {
        const { data: project, error: projErr } = await sb
          .from("projects")
          .select("id, name")
          .eq("id", projectId)
          .single();

        if (projErr) throw projErr;
        if (!active) return;
        setProjectName(project.name || "Untitled Room");

        // Load latest scene version from room_scenes (most recently updated)
        const { data: sceneRow, error: sceneErr } = await sb
          .from("room_scenes")
          .select("scene_json, version, updated_at")
          .eq("project_id", projectId)
          .order("updated_at", { ascending: false })
          .limit(1)
          .maybeSingle();

        if (sceneErr) {
          if (active) setError(`Could not load saved scene: ${sceneErr.message}`);
        } else if (active && sceneRow?.scene_json) {
          setScene(sceneRow.scene_json as SceneState);
        } else if (active) {
          setScene(EMPTY_SCENE_STATE);
        }

        // Update last_opened_at quietly
        void sb
          .from("projects")
          .update({ last_opened_at: new Date().toISOString() })
          .eq("id", projectId);
      } catch (err) {
        if (!active) return;
        setError(
          err instanceof Error
            ? err.message
            : "Could not load project from Supabase — opening blank canvas."
        );
      } finally {
        if (active) setLoading(false);
      }
    };

    void load();

    return () => {
      active = false;
    };
  }, [projectId, user?.id, authLoading, setScene]);

  const handleSave = async () => {
    if (!projectId || !supabase || !user) {
      setError("Sign in to save your room to Supabase.");
      return;
    }
    setSaving(true);
    setError(null);
    setSavedNotice(null);
    try {
      const currentScene = useSceneStore.getState().scene;
      const { pct, step } = computeCompletion(currentScene);

      const { error: sceneErr } = await supabase.from("room_scenes").upsert(
        {
          project_id: projectId,
          user_id: user.id,
          version: 1,
          label: "Current",
          is_current: true,
          scene_json: currentScene,
        },
        { onConflict: "project_id,version" }
      );
      if (sceneErr) throw sceneErr;

      const { error: projErr } = await supabase
        .from("projects")
        .update({
          completion_pct: pct,
          current_step: step,
          scale_mode: currentScene.scale_mode,
          scale_confidence_margin_pct: currentScene.scale_confidence_margin_pct,
        })
        .eq("id", projectId);
      if (projErr) throw projErr;

      markSaved();
      setSavedNotice("File saved");
      window.setTimeout(() => setSavedNotice(null), 2200);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to save room to Supabase.");
    } finally {
      setSaving(false);
    }
  };

  const handleRenameProject = async (nextName: string) => {
    const trimmed = nextName.trim();
    if (!trimmed || trimmed === projectName) return;
    if (!supabase) return;
    const prevName = projectName;
    setProjectName(trimmed);
    setError(null);
    const { error: renErr } = await supabase
      .from("projects")
      .update({ name: trimmed, updated_at: new Date().toISOString() })
      .eq("id", projectId);
    if (renErr) {
      setProjectName(prevName);
      setError(renErr.message || "Could not rename project.");
      return;
    }
    setSavedNotice("Project renamed");
    window.setTimeout(() => setSavedNotice(null), 1800);
  };

  return (
    <div className="flex h-screen flex-col overflow-hidden bg-background">
      <Toolbar
        projectId={projectId}
        projectName={loading ? "Loading..." : projectName}
        saving={saving}
        onSave={handleSave}
        onExportGlb={() => exportFnRef.current?.()}
        onRenameProject={loading ? undefined : handleRenameProject}
      />
      {error && (
        <div className="border-b border-amber-400/40 bg-amber-500/15 px-4 py-1.5 text-xs text-amber-200">
          {error}
        </div>
      )}
      <div className="relative flex min-h-0 flex-1 overflow-hidden">
        <div
          className={`shrink-0 overflow-hidden transition-[width,opacity] duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] ${
            leftOpen ? "w-72 opacity-100" : "w-0 opacity-0"
          }`}
          aria-hidden={!leftOpen}
        >
          <UploadPanel onCollapse={() => setLeftOpen(false)} />
        </div>
        <div className="relative min-w-0 flex-1">
          {savedNotice && !error && (
            <div className="pointer-events-none absolute left-1/2 top-3 z-30 -translate-x-1/2 rounded-full border border-[#7ee85a]/40 bg-[#0d0d0d]/90 px-3.5 py-1 text-[11px] font-medium text-[#7ee85a] shadow-lg backdrop-blur transition-opacity duration-300">
              {savedNotice}
            </div>
          )}
          <button
            type="button"
            onClick={() => setLeftOpen(true)}
            title="Show Build panel"
            aria-label="Show Build panel"
            className={`absolute left-3 top-3 z-20 flex h-8 w-8 items-center justify-center rounded-md border border-white/15 bg-[#0d0d0d]/85 text-white/80 backdrop-blur transition-all duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] hover:border-[#7ee85a] hover:text-[#7ee85a] ${
              leftOpen ? "pointer-events-none -translate-x-2 opacity-0" : "translate-x-0 opacity-100"
            }`}
          >
            <PanelLeftOpen className="h-4 w-4" />
          </button>
          <button
            type="button"
            onClick={() => setRightOpen(true)}
            title="Show Inspector panel"
            aria-label="Show Inspector panel"
            className={`absolute right-3 top-3 z-20 flex h-8 w-8 items-center justify-center rounded-md border border-white/15 bg-[#0d0d0d]/85 text-white/80 backdrop-blur transition-all duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] hover:border-[#7ee85a] hover:text-[#7ee85a] ${
              rightOpen ? "pointer-events-none translate-x-2 opacity-0" : "translate-x-0 opacity-100"
            }`}
          >
            <PanelRightOpen className="h-4 w-4" />
          </button>
          <SceneCanvas onRegisterExport={handleRegisterExport} />
        </div>
        <div
          className={`shrink-0 overflow-hidden transition-[width,opacity] duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] ${
            rightOpen ? "w-80 opacity-100" : "w-0 opacity-0"
          }`}
          aria-hidden={!rightOpen}
        >
          <InspectorPanel onCollapse={() => setRightOpen(false)} />
        </div>
      </div>
    </div>
  );
}
