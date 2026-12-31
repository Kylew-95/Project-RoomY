"use client";

import React, { useCallback, useEffect, useState } from "react";
import { Box, ImagePlus, Layers, Link2, PanelLeftClose, Plus, ScanLine, Trash2, Video } from "lucide-react";
import { Button } from "@/components/ui/button";
import { CollapsibleSection } from "@/components/ui/CollapsibleSection";
import { MaterialMapsModal } from "@/components/ui/MaterialMapsModal";
import { useAuth } from "@/components/layout/AuthProvider";
import { api, pollJobUntilDone, resolveAssetUrl } from "@/lib/api";
import { supabase } from "@/lib/supabase";
import type { FlooringPattern } from "@/lib/types";
import { STOCK_ASSEMBLIES } from "@/lib/stockAssemblies";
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
  displacement_url?: string | null;
  ao_url?: string | null;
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
  const [floorUrl, setFloorUrl] = useState("");
  const [statusMessage, setStatusMessage] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [savedAssets, setSavedAssets] = useState<SavedAsset[]>([]);
  const [savedMaterials, setSavedMaterials] = useState<SavedMaterial[]>([]);
  const [materialModalOpen, setMaterialModalOpen] = useState(false);
  const [importTab, setImportTab] = useState<"furniture" | "materials" | "scan">("furniture");
  const [stockTab, setStockTab] = useState<"interior" | "exterior">("interior");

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
        .neq("category", "deleted")
        .order("created_at", { ascending: false })
        .limit(20),
      supabase
        .from("flooring_materials")
        .select(
          "id, name, pattern, base_color, grout_color, plank_width_m, plank_length_m, albedo_url, normal_url, roughness_url, displacement_url, ao_url"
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
    // Soft-delete so the model and thumbnail remain recoverable in Dashboard -> Assets
    const { error } = await supabase
      .from("furniture_assets")
      .update({ category: "deleted" })
      .eq("id", asset.id);
    if (error) {
      setStatusMessage(`Could not remove asset: ${error.message}`);
      return;
    }
    setSavedAssets((prev) => prev.filter((a) => a.id !== asset.id));
    setStatusMessage(`Removed "${asset.name}" — restore or re-download it anytime in Dashboard → Assets.`);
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
      state.updateDivider(selectedId, {
        texture_url: mat.albedo_url ?? null,
        color: mat.albedo_url ? "#ffffff" : mat.base_color || "#e2e8f0",
        material_style: "default",
        opacity: 1,
      });
      setStatusMessage(`Applied "${mat.name}" to divider / cutout ring.`);
      return;
    }

    if (selectedType === "divider" && selectedId) {
      updateDivider(selectedId, { color: mat.base_color || "#c9b8a3" });
      setStatusMessage(`Applied "${mat.name}" to divider.`);
      return;
    }

    if (selectedType === "furniture" && selectedId) {
      const selItem = state.scene.furniture.find((f) => f.id === selectedId);
      if (selItem?.shape === "stairs") {
        updateFurniture(selectedId, {
          stair_texture_url: mat.albedo_url ?? null,
          stair_material: "default",
          color: mat.albedo_url ? "#ffffff" : mat.base_color || "#b8956a",
        });
        setStatusMessage(`Applied "${mat.name}" to stairs.`);
        return;
      }
      updateFurniture(selectedId, { color: mat.base_color || "#b8956a" });
      setStatusMessage(`Applied "${mat.name}" to item.`);
      return;
    }

    if (selectedType === "floor" && selectedId) {
      updateFloorById(selectedId, {
        grout_color: mat.grout_color || "#5b554c",
        base_color: matColor,
        albedo_url: mat.albedo_url ?? null,
        normal_url: mat.normal_url ?? null,
        roughness_url: mat.roughness_url ?? null,
        ...(mat.albedo_url ? {} : { pattern: (mat.pattern || "straight") as FlooringPattern }),
      });
      setStatusMessage(`Applied "${mat.name}" to selected floor.`);
      return;
    }

    // Nothing explicitly selected — target the floor on the active level first before falling back to Level 1
    const activeFloorMatch = state.scene.floorings?.find(
      (fl) => Math.abs((fl.y ?? 0) - state.activeLevelY) < 0.05
    );
    const targetFloor = activeFloorMatch || currentFlooring;
    if (targetFloor) {
      updateFloorById(targetFloor.id, {
        grout_color: mat.grout_color || "#5b554c",
        base_color: matColor,
        albedo_url: mat.albedo_url ?? null,
        normal_url: mat.normal_url ?? null,
        roughness_url: mat.roughness_url ?? null,
        ...(mat.albedo_url ? {} : { pattern: (mat.pattern || "straight") as FlooringPattern }),
      });
      setStatusMessage(`Applied "${mat.name}" to ${targetFloor.name || "floor"}.`);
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
        .from("room-models")
        .upload(storagePath, blob, {
          contentType: "model/gltf-binary",
          upsert: false,
        });
      if (uploadErr) {
        return modelUrl;
      }
      const { data } = supabase.storage.from("room-models").getPublicUrl(storagePath);
      return data?.publicUrl || modelUrl;
    } catch {
      return modelUrl;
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
                const completedAsset = {
                  ...newAsset,
                  model_url: poll.model_url,
                  image_url: poll.image_url || newAsset.image_url,
                };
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
      const modelUrl = res.model_url;
      addFurniture({
        id: `glb-${Date.now()}`,
        name,
        model_url: modelUrl,
        width_m: 2.0,
        depth_m: 1.2,
        height_m: 0.9,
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
          model_url: modelUrl,
          width_m: 2.0,
          depth_m: 1.2,
          height_m: 0.9,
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
    const derivedName = params.file?.name
      ? params.file.name.replace(/\.[^.]+$/, "")
      : params.source_url
        ? decodeURIComponent(params.source_url.split("/").pop()?.split("?")[0] || "Material").replace(/\.[^.]+$/, "")
        : "Custom Material";
    try {
      const res = await api.flooringFromSource({ ...params, name: derivedName });
      let persistentAlbedo = res.albedo_url;
      // Upload directly to Supabase Storage so textures NEVER disappear on refresh or Railway redeploy
      if (supabase && user && params.file) {
        try {
          const safeName = params.file.name.replace(/[^a-zA-Z0-9._-]/g, "_");
          const storagePath = `${user.id}/materials/${Date.now()}_${safeName}`;
          const { error: upErr } = await supabase.storage
            .from("room-media")
            .upload(storagePath, params.file, { upsert: true, contentType: params.file.type || "image/png" });
          if (!upErr) {
            const { data: signed } = await supabase.storage
              .from("room-media")
              .createSignedUrl(storagePath, 60 * 60 * 24 * 365);
            if (signed?.signedUrl) {
              persistentAlbedo = signed.signedUrl;
            }
          }
        } catch {
          // Fall back to backend URL if storage upload fails
        }
      }
      // Only save to the Textures & Materials library — NEVER overwrite Level 1's shape/cutouts/position!
      // Users click "Apply" on the saved swatch to apply it to any selected Wall, Floor (Top/Bottom), Stair, or Divider.
      if (supabase && user) {
        await supabase.from("flooring_materials").insert({
          user_id: user.id,
          name: derivedName,
          pattern: "straight",
          base_color: res.base_color,
          grout_color: "#5b554c",
          plank_width_m: 0.18,
          plank_length_m: 1.2,
          albedo_url: persistentAlbedo,
          normal_url: res.normal_url,
          roughness_url: res.roughness_url,
        });
        void refreshLibrary();
      }
      setFloorUrl("");
      setStatusMessage(`Saved "${derivedName}" to Textures & Materials. Click Apply to use it on any surface.`);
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
                y: useSceneStore.getState().activeLevelY,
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
        <div className="space-y-2.5">
          {/* Interior / Exterior category switch */}
          <div className="grid grid-cols-2 gap-1 rounded-lg bg-black/50 p-1">
            {(
              [
                { id: "interior" as const, label: "Interior" },
                { id: "exterior" as const, label: "Exterior" },
              ]
            ).map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => setStockTab(tab.id)}
                className={`h-7 rounded-md text-[10px] font-semibold transition ${
                  stockTab === tab.id
                    ? "bg-[#7ee85a]/15 text-[#7ee85a] ring-1 ring-[#7ee85a]/35"
                    : "text-white/55 hover:bg-white/5 hover:text-white"
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>

          {(stockTab === "interior"
            ? [
                {
                  group: "Circulation",
                  items: [
                    { name: "Stairs", shape: "stairs" as const, w: 1.0, d: 2.8, h: 2.7, color: "#9c8266", curve: 0 },
                    { name: "Spiral Stairs", shape: "stairs" as const, w: 1.4, d: 1.4, h: 2.7, color: "#8c7258", curve: 360 },
                    { name: "Grand Stairs", shape: "stairs" as const, w: 2.8, d: 4.2, h: 3.2, color: "#cfc6b8", curve: 0 },
                    { name: "Mezzanine Slab", shape: "box" as const, w: 4.0, d: 2.5, h: 0.18, color: "#b8a898", curve: 0 },
                  ],
                },
                {
                  group: "Arches & Columns",
                  items: [
                    { name: "Tall Column", shape: "column" as const, w: 0.65, d: 0.65, h: 6.5, color: "#e5dfd3", curve: 0 },
                    { name: "Wide Arch", shape: "arch_block" as const, w: 2.8, d: 0.6, h: 4.5, color: "#d8cec0", curve: 0 },
                    { name: "Tall Pillar", shape: "box" as const, w: 0.9, d: 0.9, h: 8.0, color: "#dfd7ca", curve: 0 },
                    { name: "Wall Trim", shape: "box" as const, w: 0.45, d: 0.16, h: 5.5, color: "#eae3d7", curve: 0 },
                    { name: "Arch Rib", shape: "arch_block" as const, w: 5.0, d: 0.35, h: 2.4, color: "#e2dacb", curve: 0 },
                    { name: "Top Beam", shape: "box" as const, w: 4.0, d: 0.4, h: 0.32, color: "#d6cdbe", curve: 0 },
                    { name: "Platform Block", shape: "box" as const, w: 2.8, d: 1.4, h: 0.95, color: "#c9beb0", curve: 0 },
                    { name: "Stand", shape: "cylinder" as const, w: 0.55, d: 0.55, h: 1.1, color: "#e6e0d6", curve: 0 },
                  ],
                },
                {
                  group: "Structure & Trim",
                  items: [
                    { name: "Column", shape: "column" as const, w: 0.35, d: 0.35, h: 2.7, color: "#d6d1c7", curve: 0 },
                    { name: "Arch Block", shape: "arch_block" as const, w: 1.2, d: 0.45, h: 2.1, color: "#cbbba7", curve: 0 },
                    { name: "Hollow Block", shape: "hollow_box" as const, w: 1.4, d: 1.4, h: 2.7, color: "#cbd5e1", curve: 0 },
                    { name: "L-Corner", shape: "l_shape" as const, w: 1.6, d: 1.6, h: 2.7, color: "#d1cbc2", curve: 0 },
                  ],
                },
                {
                  group: "Furniture Sets",
                  items: [
                    { name: "Sofa", shape: "box" as const, w: 2.2, d: 0.9, h: 0.8, color: "#64748b", curve: 0 },
                    { name: "Dining Table", shape: "box" as const, w: 2.0, d: 1.0, h: 0.78, color: "#9c7a54", curve: 0 },
                    { name: "Bed", shape: "box" as const, w: 1.8, d: 2.1, h: 1.1, color: "#5c4631", curve: 0 },
                    { name: "Kitchen Island", shape: "box" as const, w: 2.4, d: 1.0, h: 0.9, color: "#d6d3cd", curve: 0 },
                    { name: "Bookshelf", shape: "box" as const, w: 1.2, d: 0.35, h: 2.2, color: "#6b543c", curve: 0 },
                    { name: "Wardrobe", shape: "box" as const, w: 1.6, d: 0.6, h: 2.3, color: "#c2b9ae", curve: 0 },
                    { name: "Bench", shape: "box" as const, w: 1.8, d: 0.45, h: 0.48, color: "#7d6044", curve: 0 },
                    { name: "Coffee Table", shape: "cylinder" as const, w: 0.95, d: 0.95, h: 0.42, color: "#917254", curve: 0 },
                  ],
                },
              ]
            : [
                {
                  group: "Walk-in Structures",
                  items: [
                    { name: "Tower Core", shape: "hollow_box" as const, w: 6.0, d: 6.0, h: 3.2, color: "#94a3b8", curve: 0 },
                    { name: "Elevator Shaft", shape: "hollow_box" as const, w: 2.4, d: 2.4, h: 3.2, color: "#475569", curve: 0 },
                    { name: "Skybridge", shape: "hollow_box" as const, w: 8.0, d: 2.6, h: 2.6, color: "#cbd5e1", curve: 0 },
                    { name: "Penthouse Room", shape: "box" as const, w: 6.0, d: 5.0, h: 3.0, color: "#e2e8f0", curve: 0 },
                    { name: "Revolving Door", shape: "revolving_door" as const, w: 2.4, d: 2.4, h: 2.6, color: "#475569", curve: 0 },
                    { name: "Automatic Door", shape: "auto_door" as const, w: 2.8, d: 0.25, h: 2.4, color: "#334155", curve: 0 },
                  ],
                },
                {
                  group: "Roofing & Tops",
                  items: [
                    { name: "Pergola", shape: "box" as const, w: 4.5, d: 3.2, h: 2.6, color: "#7a5b3e", curve: 0 },
                    { name: "Flat Roof Cap", shape: "box" as const, w: 6.0, d: 6.0, h: 0.24, color: "#4b5563", curve: 0 },
                    { name: "Parapet Wall", shape: "box" as const, w: 6.0, d: 0.28, h: 0.9, color: "#9ca3af", curve: 0 },
                    { name: "Roof Spire", shape: "cylinder" as const, w: 0.5, d: 0.5, h: 7.5, color: "#cbd5e1", curve: 0 },
                    { name: "Dome Base", shape: "cylinder" as const, w: 5.0, d: 5.0, h: 1.6, color: "#d6cfc2", curve: 0 },
                    { name: "Skylight Frame", shape: "hollow_box" as const, w: 2.6, d: 1.8, h: 0.35, color: "#64748b", curve: 0 },
                    { name: "Chimney Stack", shape: "box" as const, w: 0.75, d: 0.75, h: 2.6, color: "#9f3a2c", curve: 0 },
                    { name: "Entry Canopy", shape: "box" as const, w: 3.4, d: 1.6, h: 0.14, color: "#334155", curve: 0 },
                  ],
                },
                {
                  group: "Grounds & Landscape",
                  items: [
                    { name: "Garden Planter", shape: "box" as const, w: 1.8, d: 0.7, h: 0.55, color: "#78716c", curve: 0 },
                    { name: "Boundary Wall", shape: "box" as const, w: 5.0, d: 0.24, h: 1.8, color: "#b5aaa0", curve: 0 },
                    { name: "Retaining Block", shape: "box" as const, w: 3.0, d: 0.45, h: 1.2, color: "#8c857b", curve: 0 },
                    { name: "Stone Bollard", shape: "cylinder" as const, w: 0.28, d: 0.28, h: 0.9, color: "#9ca3af", curve: 0 },
                    { name: "Fountain Basin", shape: "cylinder" as const, w: 2.4, d: 2.4, h: 0.55, color: "#cbd5e1", curve: 0 },
                    { name: "Patio Step", shape: "box" as const, w: 3.0, d: 0.6, h: 0.18, color: "#a8a29e", curve: 0 },
                  ],
                },
              ]
          ).map(({ group, items }) => (
            <div key={group} className="space-y-1">
              <p className="text-[10px] font-medium uppercase tracking-wider text-muted-foreground">
                {group}
              </p>
              <div className="grid grid-cols-2 gap-1.5">
                {items.map((preset) => (
                  <Button
                    key={preset.name}
                    type="button"
                    variant="outline"
                    size="sm"
                    className="h-8 justify-start gap-1.5 px-2 text-[10px]"
                    onClick={() => {
                      const assemblyBuilder = STOCK_ASSEMBLIES[preset.name];
                      if (assemblyBuilder) {
                        const built = assemblyBuilder();
                        const store = useSceneStore.getState();
                        const memberIds: string[] = [];
                        built.walls.forEach((w) => {
                          store.addWall(w);
                          memberIds.push(w.id);
                        });
                        built.floorings.forEach((fl) => {
                          store.addExtraFloor(fl);
                          memberIds.push(fl.id);
                        });
                        built.furniture.forEach((item) => {
                          store.addFurniture(item);
                          memberIds.push(item.id);
                        });
                        if (memberIds.length > 1) {
                          const grpId = store.addGroup(built.name);
                          memberIds.forEach((mid) => store.toggleItemInGroup(grpId, mid));
                        }
                        return;
                      }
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
            </div>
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
                  {a.image_url ? (
                    <img
                      src={a.image_url}
                      alt={a.name}
                      className="h-6 w-6 shrink-0 rounded border border-white/20 bg-black/40 object-cover"
                    />
                  ) : (
                    <Box className="h-3.5 w-3.5 shrink-0 text-[#7ee85a]" />
                  )}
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
            No saved textures or materials yet. Upload an asset below to save it here.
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

      {/* Compact Tabbed Import Hub */}
      <div className="space-y-3 rounded-xl border border-white/10 bg-[#0d0d0d]/90 p-2.5">
        <div className="grid grid-cols-3 gap-1 rounded-lg bg-black/50 p-1">
          {[
            { id: "furniture" as const, label: "Furniture", icon: Link2 },
            { id: "materials" as const, label: "Materials", icon: Layers },
            { id: "scan" as const, label: "2D → 3D", icon: ScanLine },
          ].map((tabItem) => {
            const Icon = tabItem.icon;
            const active = importTab === tabItem.id;
            return (
              <button
                key={tabItem.id}
                type="button"
                onClick={() => setImportTab(tabItem.id)}
                className={`flex h-7 items-center justify-center gap-1 rounded-md text-[10px] font-medium transition ${
                  active
                    ? "bg-[#7ee85a]/15 text-[#7ee85a] ring-1 ring-[#7ee85a]/35"
                    : "text-white/55 hover:bg-white/5 hover:text-white"
                }`}
              >
                <Icon className="h-3 w-3 shrink-0" />
                <span className="truncate">{tabItem.label}</span>
              </button>
            );
          })}
        </div>

        {importTab === "furniture" && (
          <div className="space-y-2">
            <form onSubmit={handleScrapeUrl} className="flex gap-1.5">
              <input
                type="url"
                placeholder="Paste product URL..."
                value={productUrl}
                onChange={(e) => setProductUrl(e.target.value)}
                className="h-8 min-w-0 flex-1 rounded-lg border border-white/10 bg-[#151515] px-2.5 text-xs text-white placeholder-white/35 outline-none transition focus:border-[#7ee85a]"
              />
              <Button
                type="submit"
                size="sm"
                className="h-8 shrink-0 rounded-lg bg-[#7ee85a] px-3 text-[11px] font-semibold text-[#000001] hover:bg-[#94f073]"
                disabled={busy === "scrape"}
              >
                {busy === "scrape" ? "..." : "Import"}
              </Button>
            </form>
            <label className="flex h-9 cursor-pointer items-center justify-center gap-1.5 rounded-lg border border-dashed border-white/15 bg-white/[0.02] text-[11px] text-white/65 transition hover:border-[#7ee85a]/40 hover:bg-white/[0.05] hover:text-white">
              <ImagePlus className="h-3.5 w-3.5 text-[#7ee85a]" />
              <span>Upload .glb / .gltf model</span>
              <input
                type="file"
                accept=".glb,.gltf"
                className="hidden"
                onChange={(e) => handleGlbUpload(e.target.files?.[0] || null)}
              />
            </label>
          </div>
        )}

        {importTab === "materials" && (
          <div className="space-y-2">
            <div className="flex gap-1.5">
              <input
                type="url"
                placeholder="Swatch image URL..."
                value={floorUrl}
                onChange={(e) => setFloorUrl(e.target.value)}
                className="h-8 min-w-0 flex-1 rounded-lg border border-white/10 bg-[#151515] px-2.5 text-xs text-white placeholder-white/35 outline-none transition focus:border-[#7ee85a]"
              />
              <Button
                size="sm"
                variant="outline"
                className="h-8 shrink-0 rounded-lg border-white/15 px-3 text-[11px] hover:border-[#7ee85a]/50 hover:text-[#7ee85a]"
                disabled={busy === "flooring" || !floorUrl.trim()}
                onClick={() => handleFlooringSource({ source_url: floorUrl.trim() })}
              >
                Apply
              </Button>
            </div>
            <div className="grid grid-cols-2 gap-1.5">
              <button
                type="button"
                onClick={() => setMaterialModalOpen(true)}
                className="flex h-9 cursor-pointer items-center justify-center gap-1.5 rounded-lg border border-dashed border-white/15 bg-white/[0.02] text-[11px] text-white/70 transition hover:border-[#7ee85a]/40 hover:bg-white/[0.05] hover:text-white"
              >
                <Layers className="h-3.5 w-3.5 text-[#7ee85a]" />
                <span>Upload Map</span>
              </button>
              <Button
                size="sm"
                variant="secondary"
                className="h-9 rounded-lg border border-white/10 bg-white/5 text-[11px] text-white hover:bg-white/10"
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
                Quick Oak
              </Button>
            </div>
          </div>
        )}

        {importTab === "scan" && (
          <div className="grid grid-cols-3 gap-1.5">
            <label className="flex cursor-pointer flex-col items-center justify-center gap-1 rounded-lg border border-white/10 bg-[#151515] px-1.5 py-2.5 text-center transition hover:border-[#7ee85a]/45 hover:bg-white/[0.06]">
              <ScanLine className="h-4 w-4 text-[#7ee85a]" />
              <span className="text-[10px] font-medium leading-tight text-white/85">Floorplan</span>
              <input
                type="file"
                accept="image/*"
                className="hidden"
                onChange={(e) => handleFloorplanUpload(e.target.files?.[0] || null)}
              />
            </label>
            <label className="flex cursor-pointer flex-col items-center justify-center gap-1 rounded-lg border border-white/10 bg-[#151515] px-1.5 py-2.5 text-center transition hover:border-[#7ee85a]/45 hover:bg-white/[0.06]">
              <ImagePlus className="h-4 w-4 text-[#7ee85a]" />
              <span className="text-[10px] font-medium leading-tight text-white/85">Room Photo</span>
              <input
                type="file"
                accept="image/*"
                className="hidden"
                onChange={(e) => handleRoomPhotoUpload(e.target.files?.[0] || null)}
              />
            </label>
            <label className="flex cursor-pointer flex-col items-center justify-center gap-1 rounded-lg border border-white/10 bg-[#151515] px-1.5 py-2.5 text-center transition hover:border-[#7ee85a]/45 hover:bg-white/[0.06]">
              <Video className="h-4 w-4 text-[#7ee85a]" />
              <span className="text-[10px] font-medium leading-tight text-white/85">Video</span>
              <input
                type="file"
                accept="video/*"
                className="hidden"
                onChange={(e) => handleVideoUpload(e.target.files?.[0] || null)}
              />
            </label>
          </div>
        )}
      </div>

      {statusMessage && (
        <div className="mt-auto rounded-md border bg-secondary/70 p-2.5 text-[11px] leading-relaxed text-foreground">
          {statusMessage}
        </div>
      )}
      {materialModalOpen && user?.id && (
        <MaterialMapsModal
          material={null}
          userId={user.id}
          activeTeamId={null}
          onClose={() => setMaterialModalOpen(false)}
          onSaved={(saved) => {
            setSavedMaterials((prev) => [saved, ...prev]);
            setStatusMessage(`Saved "${saved.name}" to Textures & Materials.`);
          }}
        />
      )}
    </aside>
  );
}
