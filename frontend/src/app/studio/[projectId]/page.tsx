"use client";

import React, { useCallback, useEffect, useRef, useState } from "react";
import { useParams } from "next/navigation";
import dynamic from "next/dynamic";
import { Toolbar } from "@/components/ui/Toolbar";
import { UploadPanel } from "@/components/ui/UploadPanel";
import { InspectorPanel } from "@/components/ui/InspectorPanel";
import { api } from "@/lib/api";
import { EMPTY_SCENE_STATE, useSceneStore } from "@/store/useSceneStore";

const SceneCanvas = dynamic(
  () => import("@/components/canvas/SceneCanvas").then((mod) => mod.SceneCanvas),
  { ssr: false }
);

export default function StudioPage() {
  const params = useParams<{ projectId: string }>();
  const projectId = params?.projectId;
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
    // Always initialize with a truly empty canvas while loading
    setScene(EMPTY_SCENE_STATE);

    if (!projectId) {
      setLoading(false);
      return;
    }

    api
      .getProject(projectId)
      .then((proj) => {
        if (!active) return;
        setProjectName(proj.name);
        setScene(proj.scene);
      })
      .catch((err) => {
        if (!active) return;
        setError(err instanceof Error ? err.message : "Could not load project — opening blank canvas.");
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    return () => {
      active = false;
    };
  }, [projectId, setScene]);

  const handleSave = async () => {
    if (!projectId) return;
    setSaving(true);
    setError(null);
    try {
      const currentScene = useSceneStore.getState().scene;
      await api.updateProject(projectId, { scene: currentScene });
      markSaved();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to save project.");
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
        <div className="border-b border-amber-300 bg-amber-50 px-4 py-1.5 text-xs text-amber-900">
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
