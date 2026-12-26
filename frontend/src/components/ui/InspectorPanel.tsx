"use client";

import React from "react";
import { FlipHorizontal2, FlipVertical2, RotateCw, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { snapRotationDeg } from "@/lib/snapping";
import type { FlooringPattern } from "@/lib/types";
import { useSceneStore } from "@/store/useSceneStore";

const PATTERNS: FlooringPattern[] = ["straight", "herringbone", "chevron", "grid", "brick"];

export function InspectorPanel() {
  const scene = useSceneStore((s) => s.scene);
  const selectedId = useSceneStore((s) => s.selectedId);
  const selectedType = useSceneStore((s) => s.selectedType);

  const updateFurniture = useSceneStore((s) => s.updateFurniture);
  const removeFurniture = useSceneStore((s) => s.removeFurniture);
  const flipFurniture = useSceneStore((s) => s.flipFurniture);

  const updateWall = useSceneStore((s) => s.updateWall);
  const removeWall = useSceneStore((s) => s.removeWall);
  const addOpeningToWall = useSceneStore((s) => s.addOpeningToWall);

  const updateDivider = useSceneStore((s) => s.updateDivider);
  const removeDivider = useSceneStore((s) => s.removeDivider);

  const updateFlooring = useSceneStore((s) => s.updateFlooring);
  const setFlooring = useSceneStore((s) => s.setFlooring);

  const selectedFurniture =
    selectedType === "furniture" ? scene.furniture.find((f) => f.id === selectedId) : null;
  const selectedWall = selectedType === "wall" ? scene.walls.find((w) => w.id === selectedId) : null;
  const selectedDivider =
    selectedType === "divider" ? scene.dividers.find((d) => d.id === selectedId) : null;

  return (
    <aside className="flex w-72 shrink-0 flex-col gap-4 overflow-y-auto border-l bg-card p-3.5 text-xs">
      <h2 className="font-semibold uppercase tracking-wider text-muted-foreground">Inspector</h2>

      {selectedFurniture && (
        <div className="space-y-3">
          <div className="flex items-center justify-between">
            <span className="truncate font-semibold">{selectedFurniture.name}</span>
            <Button
              size="icon"
              variant="ghost"
              className="h-7 w-7 text-destructive"
              onClick={() => removeFurniture(selectedFurniture.id)}
            >
              <Trash2 className="h-3.5 w-3.5" />
            </Button>
          </div>

          <div className="grid grid-cols-3 gap-2">
            {(["width_m", "depth_m", "height_m"] as const).map((field) => (
              <label key={field} className="space-y-1">
                <span className="text-[10px] uppercase text-muted-foreground">
                  {field.replace("_m", " (m)")}
                </span>
                <input
                  type="number"
                  step="0.05"
                  min="0.05"
                  value={selectedFurniture[field]}
                  onChange={(e) =>
                    updateFurniture(selectedFurniture.id, {
                      [field]: Math.max(0.05, parseFloat(e.target.value) || 0.1),
                    })
                  }
                  className="h-8 w-full rounded border bg-background px-1.5 text-xs"
                />
              </label>
            ))}
          </div>

          <div className="grid grid-cols-3 gap-1.5">
            <Button
              size="sm"
              variant="outline"
              className="h-8 gap-1 px-1 text-[11px]"
              onClick={() =>
                updateFurniture(selectedFurniture.id, {
                  rotation_y_deg: snapRotationDeg(selectedFurniture.rotation_y_deg + 15, 15),
                })
              }
            >
              <RotateCw className="h-3 w-3" /> +15°
            </Button>
            <Button
              size="sm"
              variant={selectedFurniture.flip_h ? "secondary" : "outline"}
              className="h-8 gap-1 px-1 text-[11px]"
              onClick={() => flipFurniture(selectedFurniture.id, "h")}
            >
              <FlipHorizontal2 className="h-3 w-3" /> Flip H
            </Button>
            <Button
              size="sm"
              variant={selectedFurniture.flip_v ? "secondary" : "outline"}
              className="h-8 gap-1 px-1 text-[11px]"
              onClick={() => flipFurniture(selectedFurniture.id, "v")}
            >
              <FlipVertical2 className="h-3 w-3" /> Flip V
            </Button>
          </div>
          <p className="text-[11px] text-muted-foreground">
            Drag items on the floor plane. Hold <kbd className="rounded border px-1">Shift</kbd> or{" "}
            <kbd className="rounded border px-1">Alt</kbd> to bypass snapping.
          </p>
        </div>
      )}

      {selectedWall && (
        <div className="space-y-3">
          <div className="flex items-center justify-between">
            <span className="font-semibold">Wall Segment</span>
            <Button
              size="icon"
              variant="ghost"
              className="h-7 w-7 text-destructive"
              onClick={() => removeWall(selectedWall.id)}
            >
              <Trash2 className="h-3.5 w-3.5" />
            </Button>
          </div>
          <div className="grid grid-cols-2 gap-2">
            <label className="space-y-1">
              <span className="text-[10px] text-muted-foreground">Height (m)</span>
              <input
                type="number"
                step="0.05"
                min="0.5"
                value={selectedWall.height_m}
                onChange={(e) =>
                  updateWall(selectedWall.id, { height_m: Math.max(0.5, parseFloat(e.target.value) || 2.7) })
                }
                className="h-8 w-full rounded border bg-background px-2"
              />
            </label>
            <label className="space-y-1">
              <span className="text-[10px] text-muted-foreground">Thickness (m)</span>
              <input
                type="number"
                step="0.01"
                min="0.05"
                value={selectedWall.thickness_m}
                onChange={(e) =>
                  updateWall(selectedWall.id, {
                    thickness_m: Math.max(0.05, parseFloat(e.target.value) || 0.15),
                  })
                }
                className="h-8 w-full rounded border bg-background px-2"
              />
            </label>
          </div>
          <div className="grid grid-cols-2 gap-1.5">
            <Button
              size="sm"
              variant="outline"
              className="h-8 text-[11px]"
              onClick={() =>
                addOpeningToWall(selectedWall.id, {
                  id: `op-${Date.now()}`,
                  type: "door",
                  offset_m: 0.6,
                  width_m: 0.9,
                  height_m: 2.1,
                  sill_height_m: 0,
                })
              }
            >
              + Door Cutout
            </Button>
            <Button
              size="sm"
              variant="outline"
              className="h-8 text-[11px]"
              onClick={() =>
                addOpeningToWall(selectedWall.id, {
                  id: `op-${Date.now()}`,
                  type: "window",
                  offset_m: 2.0,
                  width_m: 1.2,
                  height_m: 1.2,
                  sill_height_m: 0.9,
                })
              }
            >
              + Window Cutout
            </Button>
          </div>
        </div>
      )}

      {selectedDivider && (
        <div className="space-y-3">
          <div className="flex items-center justify-between">
            <span className="font-semibold">{selectedDivider.label}</span>
            <Button
              size="icon"
              variant="ghost"
              className="h-7 w-7 text-destructive"
              onClick={() => removeDivider(selectedDivider.id)}
            >
              <Trash2 className="h-3.5 w-3.5" />
            </Button>
          </div>
          <div className="grid grid-cols-2 gap-2">
            <label className="space-y-1">
              <span className="text-[10px] text-muted-foreground">Width (m)</span>
              <input
                type="number"
                step="0.05"
                value={selectedDivider.width_m}
                onChange={(e) =>
                  updateDivider(selectedDivider.id, { width_m: Math.max(0.2, parseFloat(e.target.value) || 1) })
                }
                className="h-8 w-full rounded border bg-background px-2"
              />
            </label>
            <label className="space-y-1">
              <span className="text-[10px] text-muted-foreground">Rotation (°)</span>
              <input
                type="number"
                step="15"
                value={selectedDivider.rotation_y_deg}
                onChange={(e) =>
                  updateDivider(selectedDivider.id, { rotation_y_deg: parseFloat(e.target.value) || 0 })
                }
                className="h-8 w-full rounded border bg-background px-2"
              />
            </label>
          </div>
        </div>
      )}

      {!selectedFurniture && !selectedWall && !selectedDivider && (
        <p className="text-[11px] text-muted-foreground">
          Select a wall, divider, or furniture item in the 3D viewport to edit its dimensions, rotation, or
          mirroring.
        </p>
      )}

      {/* Live Flooring controls */}
      {scene.flooring && (
        <div className="space-y-2.5 border-t pt-3">
          <div className="flex items-center justify-between">
            <span className="font-semibold">Flooring</span>
            <button
              type="button"
              className="text-[11px] text-muted-foreground hover:text-destructive"
              onClick={() => setFlooring(null)}
            >
              Remove
            </button>
          </div>
          <div className="grid grid-cols-3 gap-1">
            {PATTERNS.map((p) => (
              <button
                key={p}
                type="button"
                onClick={() => updateFlooring({ pattern: p })}
                className={`rounded border px-1.5 py-1 text-[10px] capitalize ${
                  scene.flooring?.pattern === p
                    ? "border-primary bg-primary text-primary-foreground"
                    : "hover:bg-secondary"
                }`}
              >
                {p}
              </button>
            ))}
          </div>
          <label className="block space-y-1">
            <div className="flex justify-between text-[10px] text-muted-foreground">
              <span>Rotation</span>
              <span>{scene.flooring.rotation_deg}°</span>
            </div>
            <input
              type="range"
              min={0}
              max={360}
              value={scene.flooring.rotation_deg}
              onChange={(e) => updateFlooring({ rotation_deg: Number(e.target.value) })}
              className="w-full"
            />
          </label>
          <label className="flex items-center justify-between gap-2 text-[11px]">
            <span className="text-muted-foreground">Base Color</span>
            <input
              type="color"
              value={scene.flooring.base_color}
              onChange={(e) => updateFlooring({ base_color: e.target.value })}
              className="h-6 w-10 cursor-pointer rounded border"
            />
          </label>
        </div>
      )}
    </aside>
  );
}
