"use client";

import React, { useCallback, useEffect, useState } from "react";
import { Box, ImagePlus, Layers, Link2, PanelLeftClose, Plus, ScanLine, Trash2, Video } from "lucide-react";
import { Button } from "@/components/ui/button";
import { CollapsibleSection } from "@/components/ui/CollapsibleSection";
import { useAuth } from "@/components/layout/AuthProvider";
import { api, pollJobUntilDone, resolveAssetUrl } from "@/lib/api";
import { supabase } from "@/lib/supabase";
import type { FlooringPattern } from "@/lib/types";
import { useSceneStore } from "@/store/useSceneStore";

interface SavedAsset {
  id: string;
  name: string;
  source_url?: string | null;
  image_url?: string | null;
  model_url?: string | null;
  width_m: number;
  depth_m: number;
  height_m: number;
  color?: string | null;
  category?: string | null;
}

interface SavedMaterial {
  id: string;
  name: string;
  pattern: string;
  base_color: string;
  grout_color?: string | null;
  plank_width_m?: number | null;
  plank_length_m?: number | null;
  albedo_url?: string | null;
  normal_url?: string | null;
  roughness_url?: string | null;
}

export function UploadPanel({ onCollapse }: { onCollapse?: () => void }) {
  const { user } = useAuth();
  const addWall = useSceneStore((s) => s.addWall);
  const addDivider = useSceneStore((s) => s.addDivider);
  const addFurniture = useSceneStore((s) => s.addFurniture);
  const setFlooring = useSceneStore((s) => s.setFlooring);
  const updateFlooring = useSceneStore((s) => s.updateFlooring);
  const updateFloorById = useSceneStore((s) => s.updateFloorById);
  const updateWall = useSceneStore((s) => s.updateWall);
  const updateDivider = useSceneStore((s) => s.updateDivider);
  const updateFurniture = useSceneStore((s) => s.updateFurniture);
  const addExtraFloor = useSceneStore((s) => s.addExtraFloor);
  const select = useSceneStore((s) => s.select);
  const currentFlooring = useSceneStore((s) => s.scene.flooring);
  const extraFloors = useSceneStore((s) => s.scene.floorings);
  const setScaleMode = useSceneStore((s) => s.setScaleMode);
  const libraryRevision = useSceneStore((s) => s.libraryRevision);

  const [productUrl, setProductUrl] = useState("");
  const [tripoTaskId, setTripoTaskId] = useState("");
  const [floorUrl, setFloorUrl] = useState("");
  const [statusMessage, setStatusMessage] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [savedAssets, setSavedAssets] = useState<SavedAsset[]>([]);
  const [savedMaterials, setSavedMaterials] = useState<SavedMaterial[]>([]);

  const refreshLibrary = useCallback(async () => {
    if (!supabase || !user) {
      setSavedAssets([]);
      setSavedMaterials([]);
      return;
    }
    const [assetsRes, matsRes] = await Promise.all([
      supabase
        .from("furniture_assets")
        .select("id, name, source_url, image_url, model_url, width_m, depth_m, height_m, color, category")
        .order("created_at", { ascending: false })
        .limit(20),
      supabase
        .from("flooring_materials")
        .select(
          "id, name, pattern, base_color, grout_color, plank_width_m, plank_length_m, albedo_url, normal_url, roughness_url"
        )
        .order("created_at", { ascending: false })
        .limit(20),
    ]);
    if (assetsRes.data) setSavedAssets(assetsRes.data as SavedAsset[]);
    if (matsRes.data) setSavedMaterials(matsRes.data as SavedMaterial[]);
  }, [user]);

  useEffect(() => {
    void refreshLibrary();
  }, [refreshLibrary, libraryRevision]);

  // Auto-dismiss transient success messages after 4 seconds (keep errors & active progress visible)
  useEffect(() => {
    if (!statusMessage) return;
    const isPersistent =
      /fail|error|unable|timed out|unavailable|generating 3d mesh|creating 3d model/i.test(statusMessage);
    if (isPersistent) return;
    const t = window.setTimeout(() => setStatusMessage(null), 4000);
    return () => window.clearTimeout(t);
  }, [statusMessage]);

  const handleQuickAddWall = () => {
    const id = `wall-${Date.now()}`;
    const offset = useSceneStore.getState().scene.walls.length * 0.5;
    addWall({
      id,
      x1: -2,
      z1: -1.5 + offset,
      x2: 2,
      z2: -1.5 + offset,
      height_m: 2.7,
      thickness_m: 0.15,
      color: "#e8e4dc",
      openings: [],
    });
  };

  const handleQuickAddDivider = () => {
    addDivider({
      id: `div-${Date.now()}`,
      x: 0,
      z: 0,
      width_m: 1.6,
      height_m: 2.1,
      thickness_m: 0.06,
      rotation_y_deg: 0,
      color: "#c9b8a3",
      opacity: 0.95,
      label: "Divider",
    });
  };

  const handleQuickAddFurniture = () => {
    addFurniture({
      id: `item-${Date.now()}`,
      name: "Furniture Block",
      width_m: 1.8,
      depth_m: 0.9,
      height_m: 0.8,
      x: 0,
      y: 0,
      z: 0,
      rotation_y_deg: 0,
      flip_h: false,
      flip_v: false,
      color: "#6b7f82",
      category: "furniture",
    });
  };

  const handlePlaceSavedAsset = (asset: SavedAsset) => {
    addFurniture({
      id: `asset-${Date.now()}`,
      name: asset.name,
      source_url: asset.source_url,
      image_url: asset.image_url,
      model_url: asset.model_url,
      width_m: asset.width_m || 1.2,
      depth_m: asset.depth_m || 0.75,
      height_m: asset.height_m || 0.8,
      x: 0,
      y: 0,
      z: 0,
      rotation_y_deg: 0,
      flip_h: false,
      flip_v: false,
      color: asset.color || "#7c8e94",
      category: asset.category || "imported",
    });
    setStatusMessage(null);
  };

  const handleDeleteAsset = async (asset: SavedAsset) => {
    if (!supabase || !user) return;
    const { error } = await supabase.from("furniture_assets").delete().eq("id", asset.id);
    if (error) {
      setStatusMessage(`Could not delete asset: ${error.message}`);
      return;
    }
    setSavedAssets((prev) => prev.filter((a) => a.id !== asset.id));
  };

  const handleDeleteMaterial = async (mat: SavedMaterial) => {
    if (!supabase || !user) return;
    // Also remove the backing image file from Supabase Storage (room-media) if present
    if (mat.albedo_url && mat.albedo_url.includes("/room-media/")) {
      try {
        const afterBucket = mat.albedo_url.split("/room-media/")[1]?.split("?")[0];
        if (afterBucket) {
          await supabase.storage.from("room-media").remove([decodeURIComponent(afterBucket)]);
        }
      } catch {
        // Proceed with deleting DB row even if file was already removed
      }
    }
    const { error } = await supabase.from("flooring_materials").delete().eq("id", mat.id);
    if (error) {
      setStatusMessage(`Could not delete material: ${error.message}`);
      return;
    }
    setSavedMaterials((prev) => prev.filter((m) => m.id !== mat.id));
    if (currentFlooring?.id === mat.id || (mat.albedo_url && currentFlooring?.albedo_url === mat.albedo_url)) {
      updateFlooring({
        albedo_url: null,
        normal_url: null,
        roughness_url: null,
        base_color: "#b8956a",
      });
    }
  };

  const handleApplySavedMaterial = (mat: SavedMaterial) => {
    const state = useSceneStore.getState();
    const { selectedId, selectedType } = state;
    const matColor = mat.albedo_url ? "#ffffff" : mat.base_color || "#b8956a";

    if (selectedType === "wall" && selectedId) {
      updateWall(selectedId, {
        inner_texture_url: mat.albedo_url ?? null,
        outer_texture_url: mat.albedo_url ?? null,
        inner_color: mat.albedo_url ? "#ffffff" : mat.base_color || "#e8e4dc",
        outer_color: mat.albedo_url ? "#ffffff" : mat.base_color || "#e8e4dc",
        color: mat.base_color || "#e8e4dc",
      });
      setStatusMessage(`Applied "${mat.name}" to wall.`);
      return;
    }

    if (selectedType === "divider" && selectedId) {
      updateDivider(selectedId, { color: mat.base_color || "#c9b8a3" });
      setStatusMessage(`Applied "${mat.name}" to divider.`);
      return;
    }

    if (selectedType === "furniture" && selectedId) {
      updateFurniture(selectedId, { color: mat.base_color || "#b8956a" });
      setStatusMessage(`Applied "${mat.name}" to item.`);
      return;
    }

    if (selectedType === "floor" && selectedId) {
      updateFloorById(selectedId, {
        pattern: (mat.pattern || "straight") as FlooringPattern,
        plank_width_m: mat.plank_width_m || 0.18,
        plank_length_m: mat.plank_length_m || 1.2,
        grout_color: mat.grout_color || "#5b554c",
        base_color: matColor,
        albedo_url: mat.albedo_url ?? null,
        normal_url: mat.normal_url ?? null,
        roughness_url: mat.roughness_url ?? null,
      });
      setStatusMessage(`Applied "${mat.name}" to selected floor.`);
      return;
    }

    // Nothing selected — apply to existing primary floor or create a new floor slab
    if (currentFlooring) {
      updateFloorById(currentFlooring.id, {
        pattern: (mat.pattern || "straight") as FlooringPattern,
        plank_width_m: mat.plank_width_m || 0.18,
        plank_length_m: mat.plank_length_m || 1.2,
        grout_color: mat.grout_color || "#5b554c",
        base_color: matColor,
        albedo_url: mat.albedo_url ?? null,
        normal_url: mat.normal_url ?? null,
        roughness_url: mat.roughness_url ?? null,
      });
      setStatusMessage(`Applied "${mat.name}" to floor.`);
    } else {
      const id = `floor-${Date.now()}`;
      setFlooring({
        id,
        name: "Level 1",
        pattern: (mat.pattern || "straight") as FlooringPattern,
        rotation_deg: 0,
        plank_width_m: mat.plank_width_m || 0.18,
        plank_length_m: mat.plank_length_m || 1.2,
        grout_width_m: 0.004,
        grout_color: mat.grout_color || "#5b554c",
        base_color: matColor,
        albedo_url: mat.albedo_url,
        normal_url: mat.normal_url,
        roughness_url: mat.roughness_url,
        roughness: 0.65,
        metalness: 0.0,
        width_m: 8,
        depth_m: 8,
        thickness_m: 0.04,
        x: 0,
        y: 0,
        z: 0,
      });
      select(id, "floor");
      setStatusMessage(`Applied "${mat.name}" to new floor.`);
    }
  };

  const persistGlbToSupabase = async (modelUrl: string, label: string): Promise<string> => {
    const resolved = resolveAssetUrl(modelUrl);
    if (!supabase || !user || !resolved) return modelUrl;
    try {
      const resp = await fetch(resolved);
      if (!resp.ok) return modelUrl;
      const blob = await resp.blob();
      const safeName = label
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, "-")
        .replace(/^-|-$/g, "")
        .slice(0, 40) || "model";
      const storagePath = `${user.id}/models/${Date.now()}_${safeName}.glb`;
      const { error: uploadErr } = await supabase.storage
        .from("room-media")
        .upload(storagePath, blob, {
          contentType: "model/gltf-binary",
          upsert: false,
        });
      if (uploadErr) {
        return modelUrl;
      }
      const { data } = supabase.storage.from("room-media").getPublicUrl(storagePath);
      return data?.publicUrl || modelUrl;
    } catch {
      return modelUrl;
    }
  };

  const handleRecoverTripoTask = async (e: React.FormEvent) => {
    e.preventDefault();
    const id = tripoTaskId.trim();
    if (!id) return;
    setBusy("recover");
    setStatusMessage(`Fetching Tripo task ${id}...`);
    try {
      const poll = await api.pollTripoTask(id);
      if (poll.status !== "completed" || !poll.model_url) {
        setStatusMessage(poll.message || `Task status: ${poll.status}`);
        return;
      }
      const name = `Tripo Model (${id.slice(0, 8)})`;
      setStatusMessage("Saving 3D mesh to your library...");
      const permanentUrl = await persistGlbToSupabase(poll.model_url, name);
      addFurniture({
        id: `tripo-${Date.now()}`,
        name,
        model_url: permanentUrl,
        width_m: 1.6,
        depth_m: 1.2,
        height_m: 0.9,
        x: 0,
        y: 0,
        z: 0,
        rotation_y_deg: 0,
        flip_h: false,
        flip_v: false,
        color: "#7c8e94",
        category: "imported",
      });
      if (supabase && user) {
        const { error: dbErr } = await supabase.from("furniture_assets").insert({
          user_id: user.id,
          name,
          model_url: permanentUrl,
          width_m: 1.6,
          depth_m: 1.2,
          height_m: 0.9,
          color: "#7c8e94",
          category: "imported",
        });
        if (dbErr) {
          setStatusMessage(`Model placed, but could not save to Assets: ${dbErr.message}`);
          return;
        }
        void refreshLibrary();
      }
      setTripoTaskId("");
      setStatusMessage(`Recovered "${name}" and saved to your Assets library!`);
    } catch (err) {
      setStatusMessage(err instanceof Error ? err.message : "Could not recover Tripo task.");
    } finally {
      setBusy(null);
    }
  };

  const handleScrapeUrl = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!productUrl.trim()) return;
    setBusy("scrape");
    setStatusMessage(null);
    try {
      const res = await api.scrapeFurniture(productUrl.trim(), true);
      const p = res.product;
      const newAsset = {
        name: p.name,
        source_url: p.source_url,
        image_url: p.image_url,
        model_url: res.mesh?.model_url || null,
        width_m: p.width_m || 1.2,
        depth_m: p.depth_m || 0.75,
        height_m: p.height_m || 0.8,
        color: "#7c8e94",
        category: "imported",
      };
      const furnId = `furn-${Date.now()}`;
      const meshTask = res.mesh as { provider?: string; task_id?: string; message?: string; status?: string } | null;
      const shouldWaitForTripo = meshTask?.provider === "tripo" && Boolean(meshTask?.task_id);

      if (shouldWaitForTripo) {
        const taskId = meshTask!.task_id!;
        setStatusMessage(`Creating 3D model for "${p.name}"... 0%`);
        setProductUrl("");
        // Poll Tripo v3 asynchronously — do NOT drop a proxy block while generating!
        void (async () => {
          for (let attempt = 0; attempt < 90; attempt++) {
            await new Promise((r) => window.setTimeout(r, 2500));
            try {
              const poll = await api.pollTripoTask(taskId);
              if (poll.status === "completed" && poll.model_url) {
                setStatusMessage(`Saving 3D mesh for "${p.name}"...`);
                const permanentUrl = await persistGlbToSupabase(poll.model_url, p.name);
                const completedAsset = { ...newAsset, model_url: permanentUrl };
                addFurniture({
                  id: furnId,
                  ...completedAsset,
                  price: p.price,
                  currency: p.currency,
                  x: 0,
                  y: 0,
                  z: 0,
                  rotation_y_deg: 0,
                  flip_h: false,
                  flip_v: false,
                });
                if (supabase && user) {
                  await supabase.from("furniture_assets").insert({
                    user_id: user.id,
                    name: completedAsset.name,
                    source_url: completedAsset.source_url,
                    image_url: completedAsset.image_url,
                    model_url: completedAsset.model_url,
                    width_m: completedAsset.width_m,
                    depth_m: completedAsset.depth_m,
                    height_m: completedAsset.height_m,
                    color: completedAsset.color,
                    category: completedAsset.category,
                  });
                  void refreshLibrary();
                }
                setStatusMessage(`3D mesh loaded for "${p.name}"!`);
                return;
              }
              if (poll.status === "failed" || poll.status === "unavailable") {
                setStatusMessage(poll.message);
                return;
              }
              setStatusMessage(poll.message);
            } catch (pollErr) {
              setStatusMessage(
                pollErr instanceof Error ? `3D polling error: ${pollErr.message}` : "3D polling failed."
              );
              return;
            }
          }
          setStatusMessage("Timed out waiting for Tripo 3D mesh.");
        })();
      } else {
        // No async 3D generation running — surface explicit status (and only place if a real .glb exists)
        if (newAsset.model_url) {
          addFurniture({
            id: furnId,
            ...newAsset,
            price: p.price,
            currency: p.currency,
            x: 0,
            y: 0,
            z: 0,
            rotation_y_deg: 0,
            flip_h: false,
            flip_v: false,
          });
          if (supabase && user) {
            await supabase.from("furniture_assets").insert({
              user_id: user.id,
              name: newAsset.name,
              source_url: newAsset.source_url,
              image_url: newAsset.image_url,
              model_url: newAsset.model_url,
              width_m: newAsset.width_m,
              depth_m: newAsset.depth_m,
              height_m: newAsset.height_m,
              color: newAsset.color,
              category: newAsset.category,
            });
            void refreshLibrary();
          }
        }
        setStatusMessage(
          meshTask?.message ||
            (p.dimensions_detected
              ? `Imported "${p.name}" with detected dimensions.`
              : `Imported "${p.name}". Dimensions were not found — adjust in Inspector.`)
        );
        setProductUrl("");
      }
    } catch (err) {
      setStatusMessage(err instanceof Error ? err.message : "Failed to scrape product URL.");
    } finally {
      setBusy(null);
    }
  };

  const handleGlbUpload = async (file: File | null) => {
    if (!file) return;
    setBusy("glb");
    setStatusMessage(null);
    try {
      const res = await api.uploadGlb(file);
      const name = file.name.replace(/\.(glb|gltf)$/i, "");
      const permanentUrl = await persistGlbToSupabase(res.model_url, name);
      addFurniture({
        id: `glb-${Date.now()}`,
        name,
        model_url: permanentUrl,
        width_m: 1.0,
        depth_m: 1.0,
        height_m: 1.0,
        x: 0,
        y: 0,
        z: 0,
        rotation_y_deg: 0,
        flip_h: false,
        flip_v: false,
        color: "#7c8e94",
      });
      if (supabase && user) {
        await supabase.from("furniture_assets").insert({
          user_id: user.id,
          name,
          model_url: permanentUrl,
          width_m: 1.0,
          depth_m: 1.0,
          height_m: 1.0,
          color: "#7c8e94",
          category: "uploaded",
        });
        void refreshLibrary();
      }
      setStatusMessage(`Uploaded ${res.filename} and placed in scene.`);
    } catch (err) {
      setStatusMessage(err instanceof Error ? err.message : "GLB upload failed.");
    } finally {
      setBusy(null);
    }
  };

  const handleFlooringSource = async (params: { file?: File; source_url?: string }) => {
    setBusy("flooring");
    setStatusMessage(null);
    try {
      const res = await api.flooringFromSource({ ...params, name: "Custom Swatch" });
      setFlooring({
        id: res.id,
        name: res.name,
        source_url: res.source_url,
        pattern: "straight",
        rotation_deg: 0,
        plank_width_m: 0.18,
        plank_length_m: 1.2,
        grout_width_m: 0.004,
        grout_color: "#5b554c",
        base_color: res.base_color,
        albedo_url: res.albedo_url,
        normal_url: res.normal_url,
        roughness_url: res.roughness_url,
        roughness: 0.65,
        metalness: 0.0,
      });
      if (supabase && user) {
        await supabase.from("flooring_materials").insert({
          user_id: user.id,
          name: res.name,
          pattern: "straight",
          base_color: res.base_color,
          grout_color: "#5b554c",
          plank_width_m: 0.18,
          plank_length_m: 1.2,
          albedo_url: res.albedo_url,
          normal_url: res.normal_url,
          roughness_url: res.roughness_url,
        });
        void refreshLibrary();
      }
      setFloorUrl("");
      setStatusMessage("Seamless PBR flooring maps generated and applied.");
    } catch (err) {
      setStatusMessage(err instanceof Error ? err.message : "Flooring generation failed.");
    } finally {
      setBusy(null);
    }
  };

  const handleFloorplanUpload = async (file: File | null) => {
    if (!file) return;
    setBusy("floorplan");
    setStatusMessage(null);
    try {
      const res = await api.parseFloorplan(file);
      if (res.walls.length > 0) {
        res.walls.forEach((w) => addWall(w));
        setScaleMode("design", res.scale_confidence_margin_pct ?? 12);
      }
      setStatusMessage(res.message);
    } catch (err) {
      setStatusMessage(err instanceof Error ? err.message : "Floorplan upload failed.");
    } finally {
      setBusy(null);
    }
  };

  const handleRoomPhotoUpload = async (file: File | null) => {
    if (!file) return;
    setBusy("photo");
    setStatusMessage(null);
    try {
      const res = await api.reconstructRoom(file);
      setStatusMessage(`${res.depth_and_scale.message} ${res.segmentation.message}`);
    } catch (err) {
      setStatusMessage(err instanceof Error ? err.message : "Room photo reconstruction failed.");
    } finally {
      setBusy(null);
    }
  };

  const handleVideoUpload = async (file: File | null) => {
    if (!file) return;
    setBusy("video");
    setStatusMessage("Uploading walkthrough video...");
    try {
      const job = await api.reconstructVideo(file);
      await pollJobUntilDone(job.id, (updated) => {
        setStatusMessage(`[${updated.status} · ${updated.progress}%] ${updated.message}`);
      });
    } catch (err) {
      setStatusMessage(err instanceof Error ? err.message : "Video job failed.");
    } finally {
      setBusy(null);
    }
  };

  return (
    <aside className="flex h-full w-72 shrink-0 flex-col gap-2.5 overflow-y-auto border-r bg-card p-3 text-xs">
      <div className="flex items-center justify-between px-0.5">
        <span className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
          Studio Build
        </span>
        {onCollapse && (
          <button
            type="button"
            onClick={onCollapse}
            title="Collapse Build panel"
            aria-label="Collapse Build panel"
            className="flex h-7 w-7 items-center justify-center rounded-md text-muted-foreground transition-colors duration-200 hover:bg-white/10 hover:text-[#7ee85a]"
          >
            <PanelLeftClose className="h-4 w-4" />
          </button>
        )}
      </div>
      <CollapsibleSection title="Build" defaultOpen>
        <div className="grid grid-cols-2 gap-1.5">
          <Button variant="outline" size="sm" onClick={handleQuickAddWall} className="h-8 gap-1 px-1.5 text-[11px]">
            <Plus className="h-3 w-3" /> Wall
          </Button>
          <Button
            variant="outline"
            size="sm"
            onClick={() => {
              const id = `floor-${Date.now()}`;
              const existingCount = (currentFlooring ? 1 : 0) + (extraFloors?.length || 0);
              const newSlab = {
                id,
                name: existingCount === 0 ? "Floor 1" : `Floor ${existingCount + 1}`,
                pattern: "herringbone" as FlooringPattern,
                rotation_deg: 0,
                plank_width_m: 0.16,
                plank_length_m: 0.9,
                grout_width_m: 0.004,
                grout_color: "#5b554c",
                base_color: "#b8956a",
                roughness: 0.65,
                metalness: 0.0,
                width_m: 6,
                depth_m: 6,
                thickness_m: 0.04,
                x: existingCount * 1.2,
                y: 0,
                z: 0,
              };
              if (!currentFlooring) {
                setFlooring(newSlab);
                select(id, "floor");
              } else {
                addExtraFloor(newSlab);
              }
            }}
            className="h-8 gap-1 px-1.5 text-[11px]"
          >
            <Plus className="h-3 w-3" /> Floor
          </Button>
          <Button variant="outline" size="sm" onClick={handleQuickAddDivider} className="h-8 gap-1 px-1.5 text-[11px]">
            <Plus className="h-3 w-3" /> Divider
          </Button>
          <Button variant="outline" size="sm" onClick={handleQuickAddFurniture} className="h-8 gap-1 px-1.5 text-[11px]">
            <Plus className="h-3 w-3" /> Block
          </Button>
          <Button
            variant="outline"
            size="sm"
            onClick={() => {
              const all = [
                ...(currentFlooring ? [currentFlooring] : []),
                ...(extraFloors || []),
              ];
              const maxElev = all.length > 0 ? Math.max(...all.map((f) => f.y ?? 0)) : -2.7;
              const baseFloor = all[all.length - 1];
              const id = `floor-lvl-${Date.now()}`;
              const nextY = Number((maxElev + 2.7).toFixed(2));
              // Pick the lowest unused Level number (Level 2, Level 3, ...) so it never skips!
              const usedNames = new Set(all.map((f) => (f.name || "").trim().toLowerCase()));
              let lvlNum = 2;
              while (usedNames.has(`level ${lvlNum}`)) lvlNum++;
              const upperSlab = {
                id,
                name: all.length === 0 ? "Level 1" : `Level ${lvlNum}`,
                pattern: (baseFloor?.pattern || "herringbone") as FlooringPattern,
                rotation_deg: 0,
                plank_width_m: baseFloor?.plank_width_m ?? 0.16,
                plank_length_m: baseFloor?.plank_length_m ?? 0.9,
                grout_width_m: 0.004,
                grout_color: baseFloor?.grout_color || "#5b554c",
                base_color: baseFloor?.base_color || "#b8956a",
                roughness: 0.65,
                metalness: 0.0,
                width_m: baseFloor?.width_m ?? 6,
                depth_m: baseFloor?.depth_m ?? 6,
                thickness_m: baseFloor?.thickness_m ?? 0.08,
                x: baseFloor?.x ?? 0,
                y: nextY,
                z: baseFloor?.z ?? 0,
              };
              if (!currentFlooring) {
                setFlooring({ ...upperSlab, y: 0, name: "Level 1" });
                select(id, "floor");
              } else {
                addExtraFloor(upperSlab);
              }
            }}
            className="col-span-2 h-8 gap-1 border-[#7ee85a]/40 px-2 text-[11px] text-[#7ee85a] hover:bg-[#7ee85a]/10"
          >
            <Plus className="h-3 w-3" /> Upper Level (Stack Floor)
          </Button>
        </div>
      </CollapsibleSection>

      <CollapsibleSection title="Stock Assets" icon={<Box className="h-3.5 w-3.5" />} defaultOpen>
        <div className="grid grid-cols-2 gap-1.5">
          {[
            { name: "Stairs", shape: "stairs" as const, w: 1.0, d: 2.8, h: 2.7, color: "#9c8266", curve: 0 },
            { name: "Spiral Stairs", shape: "stairs" as const, w: 1.4, d: 1.4, h: 2.7, color: "#8c7258", curve: 360 },
            { name: "Column", shape: "column" as const, w: 0.35, d: 0.35, h: 2.7, color: "#d6d1c7", curve: 0 },
            { name: "Arch Block", shape: "arch_block" as const, w: 1.2, d: 0.45, h: 2.1, color: "#cbbba7", curve: 0 },
          ].map((preset) => (
            <Button
              key={preset.name}
              type="button"
              variant="outline"
              size="sm"
              className="h-8 justify-start gap-1.5 px-2 text-[10px]"
              onClick={() => {
                const state = useSceneStore.getState().scene;
                let autoHeight = preset.h;
                if (preset.shape === "stairs") {
                  const all = [
                    ...(state.flooring ? [state.flooring] : []),
                    ...(state.floorings || []),
                  ];
                  const upper = all
                    .filter((fl) => (fl.y ?? 0) > 0.15)
                    .sort((a, b) => (a.y ?? 0) - (b.y ?? 0))[0];
                  if (upper) {
                    autoHeight = Number((upper.y ?? 2.7).toFixed(3));
                  } else if (state.walls.length > 0) {
                    autoHeight = Number(state.walls[0].height_m.toFixed(3));
                  }
                }
                addFurniture({
                  id: `${preset.shape}-${Date.now()}`,
                  name: preset.name,
                  shape: preset.shape,
                  stair_curve_deg: preset.curve || undefined,
                  stair_steps: preset.curve ? 14 : undefined,
                  width_m: preset.w,
                  depth_m: preset.d,
                  height_m: autoHeight,
                  x: 0,
                  y: 0,
                  z: 0,
                  rotation_y_deg: 0,
                  flip_h: false,
                  flip_v: false,
                  color: preset.color,
                  category: "stock",
                });
              }}
            >
              <Plus className="h-3 w-3 shrink-0 text-[#7ee85a]" />
              <span className="truncate">{preset.name}</span>
            </Button>
          ))}
        </div>
      </CollapsibleSection>

      <CollapsibleSection
        title="Assets"
        icon={<Box className="h-3.5 w-3.5" />}
        defaultOpen
        badge={
          <span className="ml-auto rounded bg-white/10 px-1.5 py-0.5 text-[9px] text-muted-foreground">
            {savedAssets.length}
          </span>
        }
      >
        {savedAssets.length === 0 ? (
          <p className="text-[10px] leading-snug text-muted-foreground">
            No saved furniture assets yet. Import a product URL or upload a .glb/.gltf to save it here.
          </p>
        ) : (
          <div className="grid grid-cols-1 gap-1">
            {savedAssets.map((a) => (
              <div
                key={a.id}
                className="flex items-center gap-1 rounded border border-white/10 bg-background/60 pl-2 pr-1 py-1 text-[11px] transition hover:border-[#7ee85a]/60 hover:bg-secondary"
              >
                <button
                  type="button"
                  onClick={() => handlePlaceSavedAsset(a)}
                  className="flex min-w-0 flex-1 items-center gap-2 text-left"
                >
                  <Box className="h-3.5 w-3.5 shrink-0 text-[#7ee85a]" />
                  <span className="flex-1 truncate">{a.name}</span>
                  <span className="text-[9px] text-muted-foreground">+ Place</span>
                </button>
                <Button
                  type="button"
                  size="icon"
                  variant="ghost"
                  title="Delete asset"
                  className="h-6 w-6 shrink-0 text-destructive"
                  onClick={() => void handleDeleteAsset(a)}
                >
                  <Trash2 className="h-3 w-3" />
                </Button>
              </div>
            ))}
          </div>
        )}
      </CollapsibleSection>

      <CollapsibleSection
        title="Materials"
        icon={<Layers className="h-3.5 w-3.5" />}
        defaultOpen
        badge={
          <span className="ml-auto rounded bg-white/10 px-1.5 py-0.5 text-[9px] text-muted-foreground">
            {savedMaterials.length}
          </span>
        }
      >
        {savedMaterials.length === 0 ? (
          <p className="text-[10px] leading-snug text-muted-foreground">
            No saved flooring materials yet. Upload a texture or generate one below to save it here.
          </p>
        ) : (
          <div className="grid grid-cols-1 gap-1">
            {savedMaterials.map((m) => (
              <div
                key={m.id}
                className="flex items-center gap-1 rounded border border-white/10 bg-background/60 pl-2 pr-1 py-1 text-[11px] transition hover:border-[#7ee85a]/60 hover:bg-secondary"
              >
                <button
                  type="button"
                  onClick={() => handleApplySavedMaterial(m)}
                  className="flex min-w-0 flex-1 items-center gap-2 text-left"
                >
                  {m.albedo_url ? (
                    <img
                      src={m.albedo_url}
                      alt={m.name}
                      className="h-5 w-5 shrink-0 rounded border border-white/20 object-cover"
                    />
                  ) : (
                    <span
                      className="h-5 w-5 shrink-0 rounded border border-white/20"
                      style={{ backgroundColor: m.base_color || "#b8956a" }}
                    />
                  )}
                  <span className="flex-1 truncate">{m.name}</span>
                  <span className="text-[9px] font-medium text-[#7ee85a]">Apply</span>
                </button>
                <Button
                  type="button"
                  size="icon"
                  variant="ghost"
                  title="Delete material and image"
                  className="h-6 w-6 shrink-0 text-destructive"
                  onClick={() => void handleDeleteMaterial(m)}
                >
                  <Trash2 className="h-3 w-3" />
                </Button>
              </div>
            ))}
          </div>
        )}
      </CollapsibleSection>

      <CollapsibleSection
        title="URL-to-Furniture"
        icon={<Link2 className="h-3.5 w-3.5" />}
        defaultOpen
      >
        <form onSubmit={handleScrapeUrl} className="space-y-1.5">
          <input
            type="url"
            placeholder="Paste furniture product URL..."
            value={productUrl}
            onChange={(e) => setProductUrl(e.target.value)}
            className="h-8 w-full rounded border bg-background px-2 text-xs"
          />
          <Button type="submit" size="sm" className="h-8 w-full text-xs" disabled={busy === "scrape"}>
            {busy === "scrape" ? "Scraping..." : "Import Product"}
          </Button>
        </form>
        <label className="flex h-8 cursor-pointer items-center justify-center rounded border border-dashed text-[11px] text-muted-foreground hover:bg-secondary">
          Upload .glb / .gltf directly
          <input
            type="file"
            accept=".glb,.gltf"
            className="hidden"
            onChange={(e) => handleGlbUpload(e.target.files?.[0] || null)}
          />
        </label>
        <form onSubmit={handleRecoverTripoTask} className="space-y-1.5 border-t border-white/10 pt-2">
          <p className="text-[10px] leading-snug text-muted-foreground">
            Recover a paid Tripo model for free using its task ID:
          </p>
          <div className="flex gap-1.5">
            <input
              type="text"
              placeholder="Tripo task ID..."
              value={tripoTaskId}
              onChange={(e) => setTripoTaskId(e.target.value)}
              className="h-8 min-w-0 flex-1 rounded border bg-background px-2 text-xs"
            />
            <Button
              type="submit"
              size="sm"
              variant="outline"
              className="h-8 shrink-0 px-2.5 text-[11px]"
              disabled={busy === "recover" || !tripoTaskId.trim()}
            >
              {busy === "recover" ? "..." : "Recover"}
            </Button>
          </div>
        </form>
      </CollapsibleSection>

      <CollapsibleSection
        title="Flooring & Materials"
        icon={<Layers className="h-3.5 w-3.5" />}
        defaultOpen
      >
        <p className="text-[10px] leading-snug text-muted-foreground">
          Paste a floor image URL or upload a photo to generate a seamless tiled floor texture.
        </p>
        <div className="flex gap-1.5">
          <input
            type="url"
            placeholder="Swatch image URL..."
            value={floorUrl}
            onChange={(e) => setFloorUrl(e.target.value)}
            className="h-8 flex-1 rounded border bg-background px-2 text-xs"
          />
          <Button
            size="sm"
            variant="outline"
            className="h-8 px-2 text-xs"
            disabled={busy === "flooring" || !floorUrl.trim()}
            onClick={() => handleFlooringSource({ source_url: floorUrl.trim() })}
          >
            Go
          </Button>
        </div>
        <div className="grid grid-cols-2 gap-1.5">
          <label className="flex h-8 cursor-pointer items-center justify-center rounded border border-dashed text-[11px] text-muted-foreground hover:bg-secondary">
            Upload Floor Image
            <input
              type="file"
              accept="image/*"
              className="hidden"
              onChange={(e) => handleFlooringSource({ file: e.target.files?.[0] })}
            />
          </label>
          <Button
            size="sm"
            variant="secondary"
            className="h-8 text-[11px]"
            onClick={() =>
              setFlooring({
                id: `floor-${Date.now()}`,
                name: "Natural Oak",
                pattern: "herringbone",
                rotation_deg: 0,
                plank_width_m: 0.16,
                plank_length_m: 0.9,
                grout_width_m: 0.004,
                grout_color: "#5b554c",
                base_color: "#b8956a",
                roughness: 0.65,
                metalness: 0.0,
                width_m: 8,
                depth_m: 8,
                thickness_m: 0.04,
                x: 0,
                z: 0,
              })
            }
          >
            Quick Pattern
          </Button>
        </div>
      </CollapsibleSection>

      <CollapsibleSection
        title="2D to 3D Room Upload"
        icon={<ScanLine className="h-3.5 w-3.5" />}
        defaultOpen
      >
        <label className="flex h-9 cursor-pointer items-center gap-2 rounded border border-dashed px-2.5 text-[11px] hover:bg-secondary">
          <ScanLine className="h-3.5 w-3.5 shrink-0 text-muted-foreground" />
          <span>Floorplan Image → 3D Walls</span>
          <input
            type="file"
            accept="image/*"
            className="hidden"
            onChange={(e) => handleFloorplanUpload(e.target.files?.[0] || null)}
          />
        </label>
        <label className="flex h-9 cursor-pointer items-center gap-2 rounded border border-dashed px-2.5 text-[11px] hover:bg-secondary">
          <ImagePlus className="h-3.5 w-3.5 shrink-0 text-muted-foreground" />
          <span>Room Photo → 3D Scene</span>
          <input
            type="file"
            accept="image/*"
            className="hidden"
            onChange={(e) => handleRoomPhotoUpload(e.target.files?.[0] || null)}
          />
        </label>
        <label className="flex h-9 cursor-pointer items-center gap-2 rounded border border-dashed px-2.5 text-[11px] hover:bg-secondary">
          <Video className="h-3.5 w-3.5 shrink-0 text-muted-foreground" />
          <span>Walkthrough Video (.mp4/.mov)</span>
          <input
            type="file"
            accept="video/*"
            className="hidden"
            onChange={(e) => handleVideoUpload(e.target.files?.[0] || null)}
          />
        </label>
      </CollapsibleSection>

      {statusMessage && (
        <div className="mt-auto rounded-md border bg-secondary/70 p-2.5 text-[11px] leading-relaxed text-foreground">
          {statusMessage}
        </div>
      )}
    </aside>
  );
}
