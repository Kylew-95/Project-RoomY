"use client";

import React, { useState } from "react";
import { ImagePlus, Layers, Link2, Plus, ScanLine, Video } from "lucide-react";
import { Button } from "@/components/ui/button";
import { api, pollJobUntilDone } from "@/lib/api";
import { useSceneStore } from "@/store/useSceneStore";

export function UploadPanel() {
  const addWall = useSceneStore((s) => s.addWall);
  const addDivider = useSceneStore((s) => s.addDivider);
  const addFurniture = useSceneStore((s) => s.addFurniture);
  const setFlooring = useSceneStore((s) => s.setFlooring);
  const setScaleMode = useSceneStore((s) => s.setScaleMode);

  const [productUrl, setProductUrl] = useState("");
  const [floorUrl, setFloorUrl] = useState("");
  const [statusMessage, setStatusMessage] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);

  const handleQuickAddWall = () => {
    const id = `wall-${Date.now()}`;
    const offset = useSceneStore.getState().scene.walls.length * 0.4;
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

  const handleScrapeUrl = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!productUrl.trim()) return;
    setBusy("scrape");
    setStatusMessage(null);
    try {
      const res = await api.scrapeFurniture(productUrl.trim(), true);
      const p = res.product;
      addFurniture({
        id: `furn-${Date.now()}`,
        name: p.name,
        source_url: p.source_url,
        image_url: p.image_url,
        model_url: res.mesh?.model_url || null,
        price: p.price,
        currency: p.currency,
        width_m: p.width_m || 1.2,
        depth_m: p.depth_m || 0.75,
        height_m: p.height_m || 0.8,
        x: 0,
        y: 0,
        z: 0,
        rotation_y_deg: 0,
        flip_h: false,
        flip_v: false,
        color: "#7c8e94",
        category: "imported",
      });
      setStatusMessage(
        res.mesh?.message ||
          (p.dimensions_detected
            ? `Imported "${p.name}" with detected dimensions.`
            : `Imported "${p.name}". Dimensions were not found — adjust in Inspector.`)
      );
      setProductUrl("");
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
      addFurniture({
        id: `glb-${Date.now()}`,
        name: file.name.replace(/\.(glb|gltf)$/i, ""),
        model_url: res.model_url,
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
    <aside className="flex w-72 shrink-0 flex-col gap-4 overflow-y-auto border-r bg-card p-3.5 text-xs">
      <div>
        <h2 className="mb-2 font-semibold uppercase tracking-wider text-muted-foreground">
          Build Manually
        </h2>
        <div className="grid grid-cols-3 gap-1.5">
          <Button variant="outline" size="sm" onClick={handleQuickAddWall} className="h-8 gap-1 px-1.5 text-[11px]">
            <Plus className="h-3 w-3" /> Wall
          </Button>
          <Button variant="outline" size="sm" onClick={handleQuickAddDivider} className="h-8 gap-1 px-1.5 text-[11px]">
            <Plus className="h-3 w-3" /> Divider
          </Button>
          <Button variant="outline" size="sm" onClick={handleQuickAddFurniture} className="h-8 gap-1 px-1.5 text-[11px]">
            <Plus className="h-3 w-3" /> Item
          </Button>
        </div>
      </div>

      {/* URL-to-Furniture */}
      <div className="space-y-2 border-t pt-3">
        <div className="flex items-center gap-1.5 font-semibold">
          <Link2 className="h-3.5 w-3.5" />
          URL-to-Furniture
        </div>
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
      </div>

      {/* Assets & Materials */}
      <div className="space-y-2 border-t pt-3">
        <div className="flex items-center gap-1.5 font-semibold">
          <Layers className="h-3.5 w-3.5" />
          Flooring &amp; Materials
        </div>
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
              })
            }
          >
            Quick Pattern
          </Button>
        </div>
      </div>

      {/* 2D to 3D Room Upload */}
      <div className="space-y-2 border-t pt-3">
        <div className="flex items-center gap-1.5 font-semibold">
          <ScanLine className="h-3.5 w-3.5" />
          2D to 3D Room Upload
        </div>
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
      </div>

      {statusMessage && (
        <div className="mt-auto rounded-md border bg-secondary/70 p-2.5 text-[11px] leading-relaxed text-foreground">
          {statusMessage}
        </div>
      )}
    </aside>
  );
}
