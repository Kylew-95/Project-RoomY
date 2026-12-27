"use client";

import React, { useCallback, useEffect, useRef, useState } from "react";
import { useParams } from "next/navigation";
import dynamic from "next/dynamic";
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

  let step = "architecture";
  if (hasWalls && !hasFlooring) step = "flooring";
  else if (hasWalls && hasFlooring && !hasFurniture) step = "furniture";
  else if (hasFurniture && !hasCalibration) step = "calibration";
  else if (hasCalibration) step = "export";

  return { pct: Math.min(100, pct), step };
}

export default function StudioPage() {
  const params = useParams<{ projectId: string }>();
  const projectId = params?.projectId;
  const { user } = useAuth();
  const setScene = useSceneStore((s) => s.setScene);
  const markSaved = useSceneStore((s) => s.markSaved);

  const [projectName, setProjectName] = useState("Untitled Room");
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const exportFnRef = useRef<(() => void) | null>(null);

  const handleRegisterExport = useCallback((fn: () => void) => {
    exportFnRef.current = fn;
  }, []);

  useEffect(() => {
    let active = true;
    // Always initialize with a truly empty blank canvas while loading
    setScene(EMPTY_SCENE_STATE);

    if (!projectId || !supabase) {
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

        // Load latest scene version from room_scenes (if any)
        const { data: sceneRow } = await sb
          .from("room_scenes")
          .select("scene_json")
          .eq("project_id", projectId)
          .eq("is_current", true)
          .order("version", { ascending: false })
          .limit(1)
          .maybeSingle();

        if (active && sceneRow?.scene_json) {
          setScene(sceneRow.scene_json as SceneState);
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
  }, [projectId, setScene]);

  const handleSave = async () => {
    if (!projectId || !supabase || !user) {
      setError("Sign in to save your room to Supabase.");
      return;
    }
    setSaving(true);
    setError(null);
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
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to save room to Supabase.");
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="flex h-screen flex-col overflow-hidden bg-background">
      <Toolbar
        projectName={loading ? "Loading..." : projectName}
        saving={saving}
        onSave={handleSave}
        onExportGlb={() => exportFnRef.current?.()}
      />
      {error && (
        <div className="border-b border-amber-400/40 bg-amber-500/15 px-4 py-1.5 text-xs text-amber-200">
          {error}
        </div>
      )}
      <div className="flex min-h-0 flex-1 overflow-hidden">
        <UploadPanel />
        <div className="min-w-0 flex-1">
          <SceneCanvas onRegisterExport={handleRegisterExport} />
        </div>
        <InspectorPanel />
      </div>
    </div>
  );
}
