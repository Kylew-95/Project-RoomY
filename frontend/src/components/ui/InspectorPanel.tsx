"use client";

import React from "react";
import {
  Copy,
  Eye,
  EyeOff,
  FlipHorizontal2,
  FlipVertical2,
  Grid3X3,
  Link2,
  Lock,
  Magnet,
  PanelRightClose,
  RotateCcw,
  RotateCw,
  Trash2,
  Ungroup,
  Unlink2,
  Unlock,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { CollapsibleSection } from "@/components/ui/CollapsibleSection";
import { TextureTransformControls } from "@/components/ui/TextureTransformControls";
import { getDistinctLevels } from "@/lib/levels";
import { api } from "@/lib/api";
import { snapRotationDeg } from "@/lib/snapping";
import { supabase } from "@/lib/supabase";
import { useAuth } from "@/components/layout/AuthProvider";
import type { FlooringPattern } from "@/lib/types";
import { useSceneStore } from "@/store/useSceneStore";

const PATTERNS: { id: FlooringPattern; label: string }[] = [
  { id: "straight", label: "Straight" },
  { id: "herringbone", label: "Herringbone" },
  { id: "herringbone_zigzag", label: "Zig-Zag HB" },
  { id: "double_herringbone", label: "Double HB" },
  { id: "chevron", label: "Chevron" },
  { id: "basketweave", label: "Crisscross" },
  { id: "parquet", label: "Parquet" },
  { id: "diagonal", label: "Diagonal" },
  { id: "grid", label: "Grid" },
  { id: "brick", label: "Brick" },
  { id: "roof_slate", label: "Roof Slate" },
  { id: "roof_terracotta", label: "Terracotta Roof" },
  { id: "roof_shingle", label: "Roof Shingle" },
  { id: "roof_metal", label: "Metal Standing Seam" },
  { id: "stone_cobble", label: "Exterior Cobble" },
];

// Standardized Inspector typography hierarchy
const ITEM_TITLE = "truncate text-sm font-semibold text-foreground";
const SUB_HEADER = "text-[10px] font-semibold uppercase tracking-wider text-muted-foreground";
const CTRL_LABEL = "text-[10px] font-medium text-muted-foreground";
const HINT_TEXT = "text-[10px] text-muted-foreground/80";

function NumInput({
  label,
  value,
  step = 0.05,
  min,
  max,
  onChange,
}: {
  label: string;
  value: number;
  step?: number;
  min?: number;
  max?: number;
  onChange: (val: number) => void;
}) {
  return (
    <label className="space-y-1">
      <span className={`block ${CTRL_LABEL}`}>{label}</span>
      <input
        type="number"
        step={step}
        min={min}
        max={max}
        value={Number.isFinite(value) ? Number(value.toFixed(2)) : 0}
        onChange={(e) => {
          const parsed = parseFloat(e.target.value);
          if (Number.isFinite(parsed)) onChange(parsed);
        }}
        className="h-8 w-full rounded border border-white/15 bg-background px-1.5 text-xs outline-none focus:border-[#7ee85a]"
      />
    </label>
  );
}

export function InspectorPanel({ onCollapse }: { onCollapse?: () => void }) {
  const { user } = useAuth();
  const [texStatus, setTexStatus] = React.useState<string | null>(null);
  const [matPickerTarget, setMatPickerTarget] = React.useState<
    | { kind: "floor"; id: string; side: "top" | "bottom" }
    | { kind: "divider"; id: string }
    | { kind: "stairs"; id: string; side: "top" | "bottom" }
    | null
  >(null);
  const [pickerMaterials, setPickerMaterials] = React.useState<
    { id: string; name: string; base_color?: string | null; albedo_url?: string | null }[]
  >([]);
  const [pickerLoading, setPickerLoading] = React.useState(false);

  const openMaterialPicker = React.useCallback(
    async (
      target:
        | { kind: "floor"; id: string; side: "top" | "bottom" }
        | { kind: "divider"; id: string }
        | { kind: "stairs"; id: string; side: "top" | "bottom" }
    ) => {
      setMatPickerTarget(target);
      if (!supabase || !user) return;
      setPickerLoading(true);
      try {
        const { data } = await supabase
          .from("flooring_materials")
          .select("id, name, base_color, albedo_url")
          .order("created_at", { ascending: false });
        setPickerMaterials(data || []);
      } finally {
        setPickerLoading(false);
      }
    },
    [user]
  );
  const scene = useSceneStore((s) => s.scene);
  const selectedId = useSceneStore((s) => s.selectedId);
  const selectedType = useSceneStore((s) => s.selectedType);
  const select = useSceneStore((s) => s.select);
  const pickingGroupId = useSceneStore((s) => s.pickingGroupId);
  const setPickingGroupId = useSceneStore((s) => s.setPickingGroupId);
  const snapSettings = useSceneStore((s) => s.snapSettings);
  const toggleSnap = useSceneStore((s) => s.toggleSnap);

  const addFurniture = useSceneStore((s) => s.addFurniture);
  const updateFurniture = useSceneStore((s) => s.updateFurniture);
  const removeFurniture = useSceneStore((s) => s.removeFurniture);
  const flipFurniture = useSceneStore((s) => s.flipFurniture);

  const addWall = useSceneStore((s) => s.addWall);
  const updateWall = useSceneStore((s) => s.updateWall);
  const removeWall = useSceneStore((s) => s.removeWall);
  const addOpeningToWall = useSceneStore((s) => s.addOpeningToWall);

  const addDivider = useSceneStore((s) => s.addDivider);
  const updateDivider = useSceneStore((s) => s.updateDivider);
  const removeDivider = useSceneStore((s) => s.removeDivider);

  const [linkPlanks, setLinkPlanks] = React.useState(true);
  const [linkFloor, setLinkFloor] = React.useState(true);
  const [shiftHeld, setShiftHeld] = React.useState(false);

  React.useEffect(() => {
    const onDown = (e: KeyboardEvent) => {
      if (e.key === "Shift") setShiftHeld(true);
    };
    const onUp = (e: KeyboardEvent) => {
      if (e.key === "Shift") setShiftHeld(false);
    };
    const onBlur = () => setShiftHeld(false);
    window.addEventListener("keydown", onDown);
    window.addEventListener("keyup", onUp);
    window.addEventListener("blur", onBlur);
    return () => {
      window.removeEventListener("keydown", onDown);
      window.removeEventListener("keyup", onUp);
      window.removeEventListener("blur", onBlur);
    };
  }, []);
  const updateFlooring = useSceneStore((s) => s.updateFlooring);
  const updateFloorById = useSceneStore((s) => s.updateFloorById);
  const setFlooring = useSceneStore((s) => s.setFlooring);
  const addExtraFloor = useSceneStore((s) => s.addExtraFloor);
  const removeExtraFloor = useSceneStore((s) => s.removeExtraFloor);
  const removeFloorById = useSceneStore((s) => s.removeFloorById);
  const bumpLibraryRevision = useSceneStore((s) => s.bumpLibraryRevision);
  const addGroup = useSceneStore((s) => s.addGroup);
  const renameGroup = useSceneStore((s) => s.renameGroup);
  const removeGroup = useSceneStore((s) => s.removeGroup);
  const ungroupGroup = useSceneStore((s) => s.ungroupGroup);
  const toggleItemInGroup = useSceneStore((s) => s.toggleItemInGroup);
  const moveGroup = useSceneStore((s) => s.moveGroup);
  const moveGroupY = useSceneStore((s) => s.moveGroupY);
  const duplicateGroup = useSceneStore((s) => s.duplicateGroup);
  const [expandedGroupId, setExpandedGroupId] = React.useState<string | null>(null);

  const allFloors = React.useMemo(() => {
    const list = [];
    if (scene.flooring) list.push(scene.flooring);
    if (scene.floorings && scene.floorings.length > 0) {
      for (const f of scene.floorings) {
        if (!list.some((existing) => existing.id === f.id)) list.push(f);
      }
    }
    return list;
  }, [scene.flooring, scene.floorings]);

  const selectedFloor =
    selectedType === "floor" ? allFloors.find((f) => f.id === selectedId) ?? null : null;
  const activeFloor = selectedFloor ?? scene.flooring ?? allFloors[0] ?? null;
  const updateActiveFloor = (patch: Partial<NonNullable<typeof activeFloor>>) => {
    if (!activeFloor) return;
    updateFloorById(activeFloor.id, patch);
  };

  const selectedFurniture =
    selectedType === "furniture" ? scene.furniture.find((f) => f.id === selectedId) : null;
  const selectedWall = selectedType === "wall" ? scene.walls.find((w) => w.id === selectedId) : null;
  const selectedDivider =
    selectedType === "divider" ? scene.dividers.find((d) => d.id === selectedId) : null;

  const wallMetrics = selectedWall
    ? (() => {
        const dx = selectedWall.x2 - selectedWall.x1;
        const dz = selectedWall.z2 - selectedWall.z1;
        const length = Math.max(0.1, Math.sqrt(dx * dx + dz * dz));
        const angleDeg = ((Math.atan2(dz, dx) * 180) / Math.PI + 360) % 360;
        const midX = (selectedWall.x1 + selectedWall.x2) / 2;
        const midZ = (selectedWall.z1 + selectedWall.z2) / 2;
        return { length, angleDeg, midX, midZ };
      })()
    : null;

  const updateWallTransform = (newMidX: number, newMidZ: number, newLen: number, newAngleDeg: number) => {
    if (!selectedWall) return;
    const rad = (newAngleDeg * Math.PI) / 180;
    const hx = (Math.cos(rad) * newLen) / 2;
    const hz = (Math.sin(rad) * newLen) / 2;
    updateWall(selectedWall.id, {
      x1: newMidX - hx,
      z1: newMidZ - hz,
      x2: newMidX + hx,
      z2: newMidZ + hz,
    });
  };

  return (
    <aside className="flex h-full w-80 shrink-0 flex-col gap-4 overflow-y-auto border-l bg-card p-3.5 text-xs">
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-2">
          {onCollapse && (
            <button
              type="button"
              onClick={onCollapse}
              title="Collapse Inspector panel"
              aria-label="Collapse Inspector panel"
              className="flex h-7 w-7 items-center justify-center rounded-md text-muted-foreground transition-colors duration-200 hover:bg-white/10 hover:text-[#7ee85a]"
            >
              <PanelRightClose className="h-4 w-4" />
            </button>
          )}
          <h2 className="text-xs font-bold uppercase tracking-wider text-foreground">Inspector</h2>
        </div>
        {selectedType && (
          <span className="rounded bg-[#7ee85a]/15 px-2 py-0.5 text-[10px] font-medium capitalize text-[#7ee85a]">
            {selectedType}
          </span>
        )}
      </div>

      {/* Dedicated Levels section — clear Level 1 / Level 2 / Level 3 elevation & visibility */}
      <CollapsibleSection
        title="Levels"
        defaultOpen
        badge={
          <span className="ml-auto rounded bg-white/10 px-1.5 py-0.5 text-[9px] text-muted-foreground">
            {getDistinctLevels([...allFloors].sort((a, b) => (a.y ?? 0) - (b.y ?? 0))).length}
          </span>
        }
        headerAction={
          <button
            type="button"
            onClick={() => {
              const sorted = [...allFloors].sort((a, b) => (a.y ?? 0) - (b.y ?? 0));
              const levels = getDistinctLevels(sorted);
              const maxElev = levels.length > 0 ? Math.max(...levels.map((l) => l.y)) : -2.7;
              const baseFloor = sorted[sorted.length - 1];
              const lvlNum = levels.length + 1;
              const nextY = levels.length === 0 ? 0 : Number((maxElev + 2.7).toFixed(2));
              const newSlab = {
                id: `floor-lvl-${Date.now()}`,
                name: `Floor ${allFloors.length + 1}`,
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
              if (!scene.flooring) {
                setFlooring(newSlab);
                select(newSlab.id, "floor");
              } else {
                addExtraFloor(newSlab);
              }
            }}
            className="rounded border border-[#7ee85a]/50 px-1.5 py-0.5 text-[10px] font-medium text-[#7ee85a] hover:bg-[#7ee85a]/10"
          >
            + Level
          </button>
        }
      >
        {allFloors.length === 0 ? (
          <p className="text-[10px] leading-snug text-muted-foreground">
            Click <strong>+ Level</strong> to add Level 1 (ground floor), then stack Level 2, Level 3, etc. above it.
          </p>
        ) : (
          <div className="space-y-1.5">
            {getDistinctLevels([...allFloors].sort((a, b) => (a.y ?? 0) - (b.y ?? 0))).map((lvl) => {
              const fl = lvl.primaryFloor;
              const active =
                selectedType === "floor" &&
                lvl.floors.some((f) => f.id === selectedId);
              const displayLevel = `Level ${lvl.levelNum}`;
              return (
                <div
                  key={`level-${lvl.levelNum}-${lvl.y}`}
                  className={`flex items-center gap-1.5 rounded border px-2 py-1 text-[11px] transition ${
                    active
                      ? "border-[#7ee85a]/60 bg-[#7ee85a]/10 text-[#7ee85a]"
                      : "border-white/10 bg-background/50 hover:bg-secondary"
                  }`}
                >
                  <button
                    type="button"
                    onClick={() => select(fl.id, "floor")}
                    className={`min-w-0 flex-1 truncate text-left font-medium ${
                      lvl.allHidden ? "line-through opacity-50" : ""
                    }`}
                  >
                    {displayLevel}
                    {lvl.floors.length > 1 && (
                      <span className="ml-1 text-[9px] font-normal text-muted-foreground">
                        ({lvl.floors.length} floors)
                      </span>
                    )}
                  </button>
                  <label className="flex items-center gap-1 text-[9px] text-muted-foreground">
                    <span>Y</span>
                    <input
                      type="number"
                      step={0.1}
                      value={lvl.y}
                      onChange={(e) => {
                        const parsed = parseFloat(e.target.value);
                        if (Number.isFinite(parsed)) {
                          for (const member of lvl.floors) {
                            updateFloorById(member.id, { y: parsed });
                          }
                        }
                      }}
                      className="h-6 w-12 rounded border border-white/15 bg-background px-1 text-center text-[10px] text-foreground outline-none focus:border-[#7ee85a]"
                      aria-label={`${displayLevel} elevation Y`}
                    />
                  </label>
                  <Button
                    type="button"
                    size="icon"
                    variant="ghost"
                    title={lvl.allHidden ? "Show level" : "Hide level"}
                    className={`h-6 w-6 shrink-0 ${lvl.allHidden ? "text-muted-foreground" : "text-[#7ee85a]"}`}
                    onClick={() => {
                      const nextHidden = !lvl.allHidden;
                      for (const member of lvl.floors) {
                        updateFloorById(member.id, { hidden: nextHidden });
                      }
                    }}
                  >
                    {lvl.allHidden ? <EyeOff className="h-3 w-3" /> : <Eye className="h-3 w-3" />}
                  </Button>
                  <Button
                    type="button"
                    size="icon"
                    variant="ghost"
                    title="Delete level"
                    className="h-6 w-6 shrink-0 text-destructive"
                    onClick={() => {
                      for (const member of lvl.floors) {
                        removeFloorById(member.id);
                      }
                    }}
                  >
                    <Trash2 className="h-3 w-3" />
                  </Button>
                </div>
              );
            })}
          </div>
        )}
      </CollapsibleSection>

      {/* User-created, renameable Groups (rooms/collections) */}
      <CollapsibleSection
        title="Groups"
        defaultOpen
        headerAction={
          <button
            type="button"
            onClick={() => {
              const id = addGroup();
              setExpandedGroupId(id);
            }}
            className="rounded border border-white/15 px-1.5 py-0.5 text-[10px] font-medium text-[#7ee85a] hover:border-[#7ee85a]/60 hover:bg-[#7ee85a]/10"
          >
            + Group
          </button>
        }
      >
        {(scene.groups || []).length === 0 ? (
          <p className="text-[10px] leading-snug text-muted-foreground">
            Create a group (e.g. Living Room, En-suite) to assign walls, floor, or blocks and move or duplicate them together.
          </p>
        ) : (
          <div className="space-y-2">
            {(scene.groups || []).map((grp) => {
              const isExpanded = expandedGroupId === grp.id;
              const allItems: { id: string; label: string }[] = [
                ...scene.walls.map((w, i) => ({ id: w.id, label: w.name || `Wall ${i + 1}` })),
                ...scene.dividers.map((d, i) => ({ id: d.id, label: d.label || `Divider ${i + 1}` })),
                ...scene.furniture.map((f) => ({ id: f.id, label: f.name })),
                ...allFloors.map((fl, i) => ({ id: fl.id, label: `Floor · ${fl.name || `Floor ${i + 1}`}` })),
              ];
              return (
                <div key={grp.id} className="space-y-1.5 rounded-md border border-white/10 bg-background/50 p-2">
                  <div className="flex items-center gap-1">
                    <input
                      type="text"
                      value={grp.name}
                      onChange={(e) => renameGroup(grp.id, e.target.value)}
                      className="h-6 min-w-0 flex-1 rounded border border-transparent bg-transparent px-1 text-[11px] font-semibold text-foreground outline-none focus:border-[#7ee85a] focus:bg-background"
                      aria-label="Group name"
                    />
                    <button
                      type="button"
                      onClick={() =>
                        setPickingGroupId(pickingGroupId === grp.id ? null : grp.id)
                      }
                      className={`rounded border px-1.5 py-0.5 text-[9px] font-medium transition ${
                        pickingGroupId === grp.id
                          ? "border-[#7ee85a] bg-[#7ee85a] text-[#000001]"
                          : "border-[#7ee85a]/40 text-[#7ee85a] hover:bg-[#7ee85a]/10"
                      }`}
                    >
                      {pickingGroupId === grp.id ? "Picking..." : "Pick in 3D"}
                    </button>
                    <button
                      type="button"
                      onClick={() => setExpandedGroupId(isExpanded ? null : grp.id)}
                      className="rounded px-1.5 py-0.5 text-[9px] text-muted-foreground hover:bg-secondary hover:text-foreground"
                    >
                      {isExpanded ? "Done" : `Items (${grp.memberIds.length})`}
                    </button>
                    <Button
                      type="button"
                      size="icon"
                      variant="ghost"
                      title="Duplicate group"
                      className="h-6 w-6 shrink-0"
                      onClick={() => duplicateGroup(grp.id)}
                    >
                      <Copy className="h-3 w-3" />
                    </Button>
                    <Button
                      type="button"
                      size="icon"
                      variant="ghost"
                      title="Ungroup (keep all items)"
                      className="h-6 w-6 shrink-0"
                      onClick={() => {
                        ungroupGroup(grp.id);
                        if (expandedGroupId === grp.id) setExpandedGroupId(null);
                      }}
                    >
                      <Ungroup className="h-3 w-3" />
                    </Button>
                    <Button
                      type="button"
                      size="icon"
                      variant="ghost"
                      title="Delete room & all items inside"
                      className="h-6 w-6 shrink-0 text-destructive"
                      onClick={() => removeGroup(grp.id)}
                    >
                      <Trash2 className="h-3 w-3" />
                    </Button>
                  </div>
                  {/* Quick move whole group controls (X, Z, and Level Y elevation) */}
                  {grp.memberIds.length > 0 && (
                    <div className="space-y-1">
                      <div className="grid grid-cols-4 gap-1">
                        <Button size="sm" variant="outline" className="h-6 px-1 text-[9px]" onClick={() => moveGroup(grp.id, -0.5, 0)}>
                          ← X
                        </Button>
                        <Button size="sm" variant="outline" className="h-6 px-1 text-[9px]" onClick={() => moveGroup(grp.id, 0.5, 0)}>
                          X →
                        </Button>
                        <Button size="sm" variant="outline" className="h-6 px-1 text-[9px]" onClick={() => moveGroup(grp.id, 0, -0.5)}>
                          ↑ Z
                        </Button>
                        <Button size="sm" variant="outline" className="h-6 px-1 text-[9px]" onClick={() => moveGroup(grp.id, 0, 0.5)}>
                          Z ↓
                        </Button>
                      </div>
                      <div className="grid grid-cols-2 gap-1">
                        <Button size="sm" variant="outline" className="h-6 px-1 text-[9px]" onClick={() => moveGroupY(grp.id, -0.1)}>
                          ↓ Level Y (-0.1m)
                        </Button>
                        <Button size="sm" variant="outline" className="h-6 px-1 text-[9px]" onClick={() => moveGroupY(grp.id, 0.1)}>
                          ↑ Level Y (+0.1m)
                        </Button>
                      </div>
                    </div>
                  )}
                  {isExpanded && (
                    <div className="max-h-36 space-y-1 overflow-y-auto border-t border-white/10 pt-1.5">
                      {allItems.length === 0 ? (
                        <p className="text-[10px] text-muted-foreground">Add walls or blocks first.</p>
                      ) : (
                        allItems.map((it) => {
                          const checked = grp.memberIds.includes(it.id);
                          return (
                            <label
                              key={it.id}
                              className="flex cursor-pointer items-center gap-1.5 rounded px-1 py-0.5 text-[10px] hover:bg-secondary"
                            >
                              <input
                                type="checkbox"
                                checked={checked}
                                onChange={() => toggleItemInGroup(grp.id, it.id)}
                                className="accent-[#7ee85a]"
                              />
                              <span className="truncate">{it.label}</span>
                            </label>
                          );
                        })
                      )}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </CollapsibleSection>

      {/* Scene Layers — Photoshop-style quick selection & delete */}
      {(scene.walls.length > 0 ||
        scene.dividers.length > 0 ||
        scene.furniture.length > 0 ||
        allFloors.length > 0) && (
        <CollapsibleSection
          title="Layers"
          defaultOpen
          badge={
            <span className="ml-auto rounded bg-white/10 px-1.5 py-0.5 text-[9px] text-muted-foreground">
              {scene.walls.length +
                scene.dividers.length +
                scene.furniture.length +
                allFloors.length}
            </span>
          }
        >
          <div className="max-h-72 space-y-1.5 overflow-y-auto pr-0.5">
            {(() => {
              const levels = getDistinctLevels([...allFloors].sort((a, b) => (a.y ?? 0) - (b.y ?? 0)));
              const pickLevelNum = (y: number): number => {
                if (levels.length === 0) return 1;
                let best = levels[0];
                let bestDist = Math.abs(y - best.y);
                for (const lvl of levels) {
                  const d = Math.abs(y - lvl.y);
                  if (d < bestDist) {
                    bestDist = d;
                    best = lvl;
                  }
                }
                return best.levelNum;
              };

              const groups =
                levels.length > 0
                  ? levels.map((lvl) => ({ levelNum: lvl.levelNum, y: lvl.y }))
                  : [{ levelNum: 1, y: 0 }];

              const renderRow = (
                key: string,
                active: boolean,
                color: string,
                label: string,
                hidden: boolean,
                locked: boolean,
                onSelect: () => void,
                onToggleLock: () => void,
                onToggleHide: () => void,
                onDelete: () => void,
                kindTitle: string
              ) => (
                <div
                  key={key}
                  className={`flex items-center gap-1.5 rounded border px-2 py-1 text-[11px] transition ${
                    active
                      ? "border-[#7ee85a]/60 bg-[#7ee85a]/10 text-[#7ee85a]"
                      : "border-white/10 bg-background/50 hover:bg-secondary"
                  }`}
                >
                  <button
                    type="button"
                    onClick={onSelect}
                    className="flex min-w-0 flex-1 items-center gap-1.5 text-left"
                  >
                    <span
                      className="h-2.5 w-2.5 shrink-0 rounded-sm border border-white/25"
                      style={{ backgroundColor: color }}
                    />
                    <span className={`truncate ${hidden ? "line-through opacity-50" : ""}`}>
                      {label}
                    </span>
                  </button>
                  <Button
                    type="button"
                    size="icon"
                    variant="ghost"
                    title={locked ? `Unlock ${kindTitle}` : `Lock ${kindTitle}`}
                    className={`h-6 w-6 shrink-0 ${locked ? "text-amber-400" : "text-muted-foreground"}`}
                    onClick={onToggleLock}
                  >
                    {locked ? <Lock className="h-3 w-3" /> : <Unlock className="h-3 w-3" />}
                  </Button>
                  <Button
                    type="button"
                    size="icon"
                    variant="ghost"
                    title={hidden ? `Show ${kindTitle}` : `Hide ${kindTitle}`}
                    className={`h-6 w-6 shrink-0 ${hidden ? "text-muted-foreground" : "text-[#7ee85a]"}`}
                    onClick={onToggleHide}
                  >
                    {hidden ? <EyeOff className="h-3 w-3" /> : <Eye className="h-3 w-3" />}
                  </Button>
                  <Button
                    type="button"
                    size="icon"
                    variant="ghost"
                    title={`Delete ${kindTitle}`}
                    className="h-6 w-6 shrink-0 text-destructive"
                    onClick={onDelete}
                  >
                    <Trash2 className="h-3 w-3" />
                  </Button>
                </div>
              );

              return groups.map((grp) => {
                const lvlFloors = allFloors
                  .map((fl, idx) => ({ fl, idx }))
                  .filter(({ fl }) => pickLevelNum(fl.y ?? 0) === grp.levelNum);
                const lvlWalls = scene.walls
                  .map((w, idx) => ({ w, idx }))
                  .filter(({ w }) => pickLevelNum(w.y ?? 0) === grp.levelNum);
                const lvlDividers = scene.dividers
                  .map((d, idx) => ({ d, idx }))
                  .filter(({ d }) => pickLevelNum(d.y ?? 0) === grp.levelNum);
                const lvlFurniture = scene.furniture.filter(
                  (f) => pickLevelNum(f.y ?? 0) === grp.levelNum
                );
                const total =
                  lvlFloors.length + lvlWalls.length + lvlDividers.length + lvlFurniture.length;
                if (total === 0 && levels.length > 1) return null;

                return (
                  <CollapsibleSection
                    key={`layer-lvl-${grp.levelNum}`}
                    title={`Level ${grp.levelNum}${grp.y !== 0 ? ` (${grp.y.toFixed(1)}m)` : ""}`}
                    defaultOpen
                    badge={
                      <span className="ml-auto rounded bg-white/10 px-1.5 py-0.5 text-[9px] text-muted-foreground">
                        {total}
                      </span>
                    }
                  >
                    <div className="space-y-1 pl-1">
                      {lvlFloors.map(({ fl, idx }) =>
                        renderRow(
                          fl.id,
                          selectedType === "floor" && selectedId === fl.id,
                          fl.base_color || "#b8956a",
                          !fl.name || /^level\s+\d+$/i.test(fl.name.trim()) ? `Floor ${idx + 1}` : fl.name,
                          Boolean(fl.hidden),
                          Boolean(fl.locked),
                          () => select(fl.id, "floor"),
                          () => updateFloorById(fl.id, { locked: !fl.locked }),
                          () => updateFloorById(fl.id, { hidden: !fl.hidden }),
                          () => removeFloorById(fl.id),
                          "floor"
                        )
                      )}
                      {lvlWalls.map(({ w, idx }) =>
                        renderRow(
                          w.id,
                          selectedType === "wall" && selectedId === w.id,
                          w.color,
                          w.name || `Wall ${idx + 1}`,
                          Boolean(w.hidden),
                          Boolean(w.locked),
                          () => select(w.id, "wall"),
                          () => updateWall(w.id, { locked: !w.locked }),
                          () => updateWall(w.id, { hidden: !w.hidden }),
                          () => removeWall(w.id),
                          "wall"
                        )
                      )}
                      {lvlDividers.map(({ d, idx }) =>
                        renderRow(
                          d.id,
                          selectedType === "divider" && selectedId === d.id,
                          d.color,
                          d.label || `Divider ${idx + 1}`,
                          Boolean(d.hidden),
                          Boolean(d.locked),
                          () => select(d.id, "divider"),
                          () => updateDivider(d.id, { locked: !d.locked }),
                          () => updateDivider(d.id, { hidden: !d.hidden }),
                          () => removeDivider(d.id),
                          "divider"
                        )
                      )}
                      {lvlFurniture.map((f) =>
                        renderRow(
                          f.id,
                          selectedType === "furniture" && selectedId === f.id,
                          f.color,
                          f.name,
                          Boolean(f.hidden),
                          Boolean(f.locked),
                          () => select(f.id, "furniture"),
                          () => updateFurniture(f.id, { locked: !f.locked }),
                          () => updateFurniture(f.id, { hidden: !f.hidden }),
                          () => removeFurniture(f.id),
                          "item"
                        )
                      )}
                    </div>
                  </CollapsibleSection>
                );
              });
            })()}
          </div>
        </CollapsibleSection>
      )}

      {/* Snapping Controls — collapsible */}
      <CollapsibleSection
        title="Snapping"
        icon={<Magnet className="h-3 w-3" />}
        defaultOpen
        headerAction={<span className="text-[9px] text-muted-foreground">Shift/Alt</span>}
      >
        <div className="grid grid-cols-2 gap-1.5">
          <button
            type="button"
            onClick={() => toggleSnap("grid")}
            className={`flex h-7 items-center gap-1.5 rounded border px-2 text-[11px] transition ${
              snapSettings.grid
                ? "border-[#7ee85a]/50 bg-[#7ee85a]/15 text-[#7ee85a]"
                : "border-white/10 text-muted-foreground hover:bg-secondary"
            }`}
          >
            <Grid3X3 className="h-3 w-3" /> Grid (5 cm)
          </button>
          <button
            type="button"
            onClick={() => toggleSnap("objects")}
            className={`flex h-7 items-center gap-1.5 rounded border px-2 text-[11px] transition ${
              snapSettings.objects
                ? "border-[#7ee85a]/50 bg-[#7ee85a]/15 text-[#7ee85a]"
                : "border-white/10 text-muted-foreground hover:bg-secondary"
            }`}
          >
            <Magnet className="h-3 w-3" /> Objects (12 cm)
          </button>
          <button
            type="button"
            onClick={() => toggleSnap("walls")}
            className={`flex h-7 items-center gap-1.5 rounded border px-2 text-[11px] transition ${
              snapSettings.walls
                ? "border-[#7ee85a]/50 bg-[#7ee85a]/15 text-[#7ee85a]"
                : "border-white/10 text-muted-foreground hover:bg-secondary"
            }`}
          >
            <Magnet className="h-3 w-3" /> Walls (15 cm)
          </button>
          <button
            type="button"
            onClick={() => toggleSnap("rotation")}
            className={`flex h-7 items-center gap-1.5 rounded border px-2 text-[11px] transition ${
              snapSettings.rotation
                ? "border-[#7ee85a]/50 bg-[#7ee85a]/15 text-[#7ee85a]"
                : "border-white/10 text-muted-foreground hover:bg-secondary"
            }`}
          >
            <RotateCw className="h-3 w-3" /> Angle (15°/90°)
          </button>
        </div>
      </CollapsibleSection>

      {/* Selected Furniture */}
      {selectedFurniture && (
        <div className="space-y-3 border-t pt-3">
          {/* 1. Identity Header */}
          <div className="space-y-2">
            <div className="flex items-center justify-between gap-2">
              <div className="flex min-w-0 items-center gap-1.5">
                <span className={ITEM_TITLE}>{selectedFurniture.name}</span>
                {(() => {
                  const lvls = getDistinctLevels(allFloors);
                  const match = lvls.find((l) => Math.abs(l.y - (selectedFurniture.y ?? 0)) < 0.25);
                  return (
                    <span className="shrink-0 rounded bg-[#7ee85a]/15 px-1.5 py-0.5 text-[9px] font-semibold text-[#7ee85a]">
                      {match ? `Level ${match.levelNum}` : `${(selectedFurniture.y ?? 0).toFixed(1)}m`}
                    </span>
                  );
                })()}
              </div>
              <div className="flex items-center gap-1">
                <Button
                  size="icon"
                  variant="ghost"
                  className="h-7 w-7"
                  title={selectedFurniture.locked ? "Unlock" : "Lock"}
                  onClick={() =>
                    updateFurniture(selectedFurniture.id, { locked: !selectedFurniture.locked })
                  }
                >
                  {selectedFurniture.locked ? (
                    <Lock className="h-3.5 w-3.5 text-amber-400" />
                  ) : (
                    <Unlock className="h-3.5 w-3.5" />
                  )}
                </Button>
                <Button
                  size="icon"
                  variant="ghost"
                  className="h-7 w-7"
                  title="Duplicate"
                  onClick={() =>
                    addFurniture({
                      ...selectedFurniture,
                      id: `item-${Date.now()}`,
                      x: selectedFurniture.x + 0.35,
                      z: selectedFurniture.z + 0.35,
                    })
                  }
                >
                  <Copy className="h-3.5 w-3.5" />
                </Button>
                <Button
                  size="icon"
                  variant="ghost"
                  className="h-7 w-7 text-destructive"
                  title="Delete"
                  onClick={() => removeFurniture(selectedFurniture.id)}
                >
                  <Trash2 className="h-3.5 w-3.5" />
                </Button>
              </div>
            </div>

            <label className="block space-y-1">
              <span className={`block ${CTRL_LABEL}`}>Name</span>
              <input
                type="text"
                value={selectedFurniture.name}
                onChange={(e) => updateFurniture(selectedFurniture.id, { name: e.target.value })}
                className="h-8 w-full rounded border border-white/15 bg-background px-2 text-xs outline-none focus:border-[#7ee85a]"
              />
            </label>
          </div>

          {/* 2. Transform (Position, Size, Rotation, Quick Scale, Flip, Height Options) */}
          <CollapsibleSection title="Transform" storageKey="inspector_transform" defaultOpen>
            <div className="space-y-1.5">
              <span className={`block ${SUB_HEADER}`}>Position</span>
              <div className="grid grid-cols-3 gap-2">
                <NumInput
                  label="X (m)"
                  value={selectedFurniture.x}
                  onChange={(v) => updateFurniture(selectedFurniture.id, { x: v })}
                />
                <NumInput
                  label="Y (m)"
                  value={selectedFurniture.y}
                  onChange={(v) => updateFurniture(selectedFurniture.id, { y: Math.max(0, v) })}
                />
                <NumInput
                  label="Z (m)"
                  value={selectedFurniture.z}
                  onChange={(v) => updateFurniture(selectedFurniture.id, { z: v })}
                />
              </div>
            </div>

            <div className="space-y-1.5 border-t border-white/10 pt-2">
              <span className={`block ${SUB_HEADER}`}>Size</span>
              <div className="grid grid-cols-3 gap-2">
                <NumInput
                  label="Width (m)"
                  value={selectedFurniture.width_m}
                  min={0.05}
                  onChange={(v) => updateFurniture(selectedFurniture.id, { width_m: Math.max(0.05, v) })}
                />
                <NumInput
                  label="Depth (m)"
                  value={selectedFurniture.depth_m}
                  min={0.05}
                  onChange={(v) => updateFurniture(selectedFurniture.id, { depth_m: Math.max(0.05, v) })}
                />
                <NumInput
                  label="Height (m)"
                  value={selectedFurniture.height_m}
                  min={0.05}
                  onChange={(v) => updateFurniture(selectedFurniture.id, { height_m: Math.max(0.05, v) })}
                />
              </div>
            </div>

            <div className="space-y-1.5 border-t border-white/10 pt-2">
              <div className="flex items-center justify-between">
                <span className={SUB_HEADER}>Rotation</span>
                <div className="flex items-center gap-1 text-[10px] text-muted-foreground">
                  <input
                    type="number"
                    min={0}
                    max={360}
                    step={0.1}
                    value={Number(selectedFurniture.rotation_y_deg.toFixed(1))}
                    onChange={(e) => {
                      const v = Number(e.target.value);
                      if (!Number.isFinite(v)) return;
                      updateFurniture(selectedFurniture.id, { rotation_y_deg: Math.max(0, Math.min(360, v)) });
                    }}
                    className="h-5 w-14 rounded border border-white/15 bg-background px-1 text-right text-[10px] text-foreground"
                  />
                  <span>°</span>
                </div>
              </div>
              <input
                type="range"
                min={0}
                max={360}
                step={0.1}
                value={selectedFurniture.rotation_y_deg}
                onChange={(e) => {
                  updateFurniture(selectedFurniture.id, { rotation_y_deg: Number(e.target.value) });
                }}
                className="w-full accent-[#7ee85a]"
              />
              <div className="grid grid-cols-4 gap-1">
                {[-90, -15, 15, 90].map((delta) => (
                  <Button
                    key={delta}
                    size="sm"
                    variant="outline"
                    className="h-7 px-1 text-[10px]"
                    onClick={() =>
                      updateFurniture(selectedFurniture.id, {
                        rotation_y_deg: snapRotationDeg(
                          selectedFurniture.rotation_y_deg + delta,
                          15,
                          !snapSettings.rotation
                        ),
                      })
                    }
                  >
                    {delta > 0 ? `+${delta}°` : `${delta}°`}
                  </Button>
                ))}
              </div>
              <div className="space-y-1.5 pt-1">
                {(
                  [
                    { label: "Tilt X", key: "rotation_x_deg" as const },
                    { label: "Roll Z", key: "rotation_z_deg" as const },
                  ] as const
                ).map(({ label, key }) => {
                  const val = selectedFurniture[key] ?? 0;
                  return (
                    <div key={key} className="flex items-center justify-between gap-1.5">
                      <span className={`w-10 shrink-0 ${CTRL_LABEL}`}>{label}</span>
                      <input
                        type="number"
                        min={-180}
                        max={180}
                        step={1}
                        value={Number(val.toFixed(1))}
                        onChange={(e) => {
                          const v = Number(e.target.value);
                          if (!Number.isFinite(v)) return;
                          updateFurniture(selectedFurniture.id, {
                            [key]: Math.max(-180, Math.min(180, v)),
                          });
                        }}
                        className="h-6 w-14 rounded border border-white/15 bg-background px-1 text-right text-[10px] text-foreground"
                      />
                      <div className="grid flex-1 grid-cols-3 gap-1">
                        {[-90, 0, 90].map((deg) => (
                          <Button
                            key={deg}
                            type="button"
                            size="sm"
                            variant="outline"
                            className="h-6 px-1 text-[10px]"
                            onClick={() =>
                              updateFurniture(selectedFurniture.id, {
                                [key]: deg === 0 ? 0 : (((val + deg + 180) % 360) + 360) % 360 - 180,
                              })
                            }
                          >
                            {deg === 0 ? "0°" : deg > 0 ? `+${deg}°` : `${deg}°`}
                          </Button>
                        ))}
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>

            <div className="space-y-1.5 border-t border-white/10 pt-2">
              <span className={`block ${SUB_HEADER}`}>Quick Scale &amp; Flip</span>
              <div className="grid grid-cols-4 gap-1">
                {[0.75, 1.15, 1.25, 1.5].map((factor) => (
                  <Button
                    key={factor}
                    type="button"
                    size="sm"
                    variant="outline"
                    className="h-7 px-1 text-[10px]"
                    onClick={() =>
                      updateFurniture(selectedFurniture.id, {
                        width_m: Number(Math.max(0.05, selectedFurniture.width_m * factor).toFixed(2)),
                        depth_m: Number(Math.max(0.05, selectedFurniture.depth_m * factor).toFixed(2)),
                        height_m: Number(Math.max(0.05, selectedFurniture.height_m * factor).toFixed(2)),
                      })
                    }
                  >
                    {factor}×
                  </Button>
                ))}
              </div>
              <div className="grid grid-cols-2 gap-1.5">
                <Button
                  size="sm"
                  variant={selectedFurniture.flip_h ? "secondary" : "outline"}
                  className="h-7 gap-1 text-[10px]"
                  onClick={() => flipFurniture(selectedFurniture.id, "h")}
                >
                  <FlipHorizontal2 className="h-3 w-3" /> Flip H
                </Button>
                <Button
                  size="sm"
                  variant={selectedFurniture.flip_v ? "secondary" : "outline"}
                  className="h-7 gap-1 text-[10px]"
                  onClick={() => flipFurniture(selectedFurniture.id, "v")}
                >
                  <FlipVertical2 className="h-3 w-3" /> Flip V
                </Button>
              </div>
            </div>

            <div className="space-y-1.5 border-t border-white/10 pt-2">
              <span className={`block ${SUB_HEADER}`}>Height Options</span>
              <div className="grid grid-cols-2 gap-1">
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  className="h-7 px-1 text-[10px] text-[#7ee85a] border-[#7ee85a]/40 hover:bg-[#7ee85a]/10"
                  onClick={() => {
                    const above = allFloors
                      .filter((fl) => (fl.y ?? 0) > selectedFurniture.y + 0.15)
                      .sort((a, b) => (a.y ?? 0) - (b.y ?? 0))[0];
                    if (!above) return;
                    updateFurniture(selectedFurniture.id, {
                      height_m: Number(((above.y ?? 0) - selectedFurniture.y).toFixed(3)),
                    });
                  }}
                  disabled={!allFloors.some((fl) => (fl.y ?? 0) > selectedFurniture.y + 0.15)}
                >
                  Match Floor Height
                </Button>
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  className="h-7 px-1 text-[10px]"
                  onClick={() => {
                    const sameLevelWall = scene.walls.find(
                      (w) => Math.abs((w.y ?? 0) - selectedFurniture.y) < 0.8
                    );
                    if (!sameLevelWall) return;
                    updateFurniture(selectedFurniture.id, {
                      height_m: Number(sameLevelWall.height_m.toFixed(3)),
                    });
                  }}
                  disabled={
                    !scene.walls.some((w) => Math.abs((w.y ?? 0) - selectedFurniture.y) < 0.8)
                  }
                >
                  Match Wall Height
                </Button>
              </div>
            </div>
          </CollapsibleSection>

          {/* 3. Shape & Geometry (Type-specific controls grouped together) */}
          <CollapsibleSection title="Shape & Geometry" storageKey="inspector_furn_shape" defaultOpen>
            <div className="space-y-1.5">
              <span className={`block ${SUB_HEADER}`}>Shape</span>
              <div className="grid grid-cols-3 gap-1">
                {(
                  [
                    { id: "box", label: "Box" },
                    { id: "cylinder", label: "Cylinder" },
                    { id: "l_shape", label: "L-Shape" },
                    { id: "arch_block", label: "Arch" },
                    { id: "stairs", label: "Stairs" },
                    { id: "column", label: "Column" },
                    { id: "hollow_box", label: "Hollow / Lift" },
                  ] as const
                ).map((sh) => {
                  const active = (selectedFurniture.shape || "box") === sh.id;
                  return (
                    <button
                      key={sh.id}
                      type="button"
                      onClick={() => updateFurniture(selectedFurniture.id, { shape: sh.id })}
                      className={`flex h-7 items-center justify-center rounded border text-[10px] font-medium transition ${
                        active
                          ? "border-[#7ee85a]/60 bg-[#7ee85a]/15 text-[#7ee85a]"
                          : "border-white/10 text-muted-foreground hover:bg-secondary"
                      }`}
                    >
                      {sh.label}
                    </button>
                  );
                })}
              </div>
            </div>

            {selectedFurniture.shape === "stairs" && (() => {
              const curSteps = Math.max(2, Math.min(60, Math.round(selectedFurniture.stair_steps ?? 10)));
              const setSteps = (n: number) => {
                const nextSteps = Math.max(2, Math.min(60, Math.round(n)));
                if (nextSteps === curSteps) return;
                const stepH = selectedFurniture.height_m / curSteps;
                const stepD = selectedFurniture.depth_m / curSteps;
                const nextH = Number(Math.max(0.1, stepH * nextSteps).toFixed(3));
                const nextD = Number(Math.max(0.2, stepD * nextSteps).toFixed(3));
                const rotRad = (selectedFurniture.rotation_y_deg * Math.PI) / 180;
                const deltaHalfD = (nextD - selectedFurniture.depth_m) / 2;
                const nextX = Number((selectedFurniture.x + Math.sin(rotRad) * deltaHalfD).toFixed(3));
                const nextZ = Number((selectedFurniture.z + Math.cos(rotRad) * deltaHalfD).toFixed(3));
                updateFurniture(selectedFurniture.id, {
                  stair_steps: nextSteps,
                  height_m: nextH,
                  depth_m: nextD,
                  x: nextX,
                  z: nextZ,
                });
              };
              return (
                <div className="space-y-3 border-t border-white/10 pt-2">
                  {/* Steps & Curve */}
                  <div className="space-y-1.5">
                    <span className={`block ${SUB_HEADER}`}>Stairs</span>
                    <div className="flex items-center justify-between">
                      <span className={CTRL_LABEL}>Steps</span>
                      <div className="flex items-center gap-1">
                        <button
                          type="button"
                          onClick={() => setSteps(curSteps - 1)}
                          aria-label="Remove step"
                          className="flex h-5 w-5 items-center justify-center rounded border border-white/15 bg-background text-xs text-foreground hover:border-[#7ee85a] hover:text-[#7ee85a]"
                        >
                          −
                        </button>
                        <input
                          type="number"
                          min={2}
                          max={60}
                          step={1}
                          value={curSteps}
                          onChange={(e) => {
                            const parsed = parseInt(e.target.value, 10);
                            if (Number.isFinite(parsed)) setSteps(parsed);
                          }}
                          className="h-5 w-10 rounded border border-white/15 bg-background px-1 text-center text-[11px] text-foreground outline-none focus:border-[#7ee85a]"
                        />
                        <button
                          type="button"
                          onClick={() => setSteps(curSteps + 1)}
                          aria-label="Add step"
                          className="flex h-5 w-5 items-center justify-center rounded border border-white/15 bg-background text-xs text-foreground hover:border-[#7ee85a] hover:text-[#7ee85a]"
                        >
                          +
                        </button>
                      </div>
                    </div>
                    <input
                      type="range"
                      min={2}
                      max={60}
                      step={1}
                      value={curSteps}
                      onChange={(e) => setSteps(Number(e.target.value))}
                      className="w-full accent-[#7ee85a]"
                    />
                    <div className="space-y-1 pt-1">
                      <div className="flex items-center justify-between">
                        <span className={CTRL_LABEL}>Curve / Spiral</span>
                        <span className={CTRL_LABEL}>{Math.round(selectedFurniture.stair_curve_deg ?? 0)}°</span>
                      </div>
                      <input
                        type="range"
                        min={-360}
                        max={360}
                        step={1}
                        value={selectedFurniture.stair_curve_deg ?? 0}
                        onChange={(e) =>
                          updateFurniture(selectedFurniture.id, { stair_curve_deg: Number(e.target.value) })
                        }
                        className="w-full accent-[#7ee85a]"
                      />
                      <div className="grid grid-cols-4 gap-1">
                        {[
                          { label: "Flat", deg: 0 },
                          { label: "90°", deg: 90 },
                          { label: "180°", deg: 180 },
                          { label: "360°", deg: 360 },
                        ].map((opt) => (
                          <Button
                            key={opt.deg}
                            type="button"
                            size="sm"
                            variant={(selectedFurniture.stair_curve_deg ?? 0) === opt.deg ? "secondary" : "outline"}
                            className="h-6 px-1 text-[10px]"
                            onClick={() => updateFurniture(selectedFurniture.id, { stair_curve_deg: opt.deg })}
                          >
                            {opt.label}
                          </Button>
                        ))}
                      </div>
                    </div>
                    {Math.abs(selectedFurniture.stair_curve_deg ?? 0) >= 1 && (
                      <div className="space-y-2 pt-1">
                        <label className="block space-y-1">
                          <div className="flex items-center justify-between">
                            <span className={CTRL_LABEL}>Spiral Radius</span>
                            <span className={CTRL_LABEL}>{(selectedFurniture.stair_radius_m ?? 0.25).toFixed(2)} m</span>
                          </div>
                          <input
                            type="range"
                            min={0.05}
                            max={4.0}
                            step={0.01}
                            value={selectedFurniture.stair_radius_m ?? 0.25}
                            onChange={(e) =>
                              updateFurniture(selectedFurniture.id, { stair_radius_m: Number(e.target.value) })
                            }
                            className="w-full accent-[#7ee85a]"
                          />
                        </label>
                        <div className="grid grid-cols-2 gap-1">
                          <Button
                            type="button"
                            size="sm"
                            variant={selectedFurniture.stair_curved_treads ? "default" : "outline"}
                            className="h-6 px-1 text-[10px]"
                            onClick={() =>
                              updateFurniture(selectedFurniture.id, {
                                stair_curved_treads: !selectedFurniture.stair_curved_treads,
                              })
                            }
                          >
                            {selectedFurniture.stair_curved_treads ? "Curved Treads: ON" : "Curved Treads"}
                          </Button>
                          <Button
                            type="button"
                            size="sm"
                            variant={selectedFurniture.stair_open_riser ? "default" : "outline"}
                            className="h-6 px-1 text-[10px]"
                            onClick={() =>
                              updateFurniture(selectedFurniture.id, {
                                stair_open_riser: !selectedFurniture.stair_open_riser,
                              })
                            }
                          >
                            {selectedFurniture.stair_open_riser ? "Floating Gap: ON" : "Open / Floating"}
                          </Button>
                        </div>
                        {selectedFurniture.stair_open_riser && (
                          <label className="block space-y-1">
                            <div className="flex items-center justify-between">
                              <span className={CTRL_LABEL}>Tread Thickness</span>
                              <span className={CTRL_LABEL}>{(selectedFurniture.stair_tread_thick_m ?? 0.05).toFixed(2)} m</span>
                            </div>
                            <input
                              type="range"
                              min={0.03}
                              max={0.22}
                              step={0.01}
                              value={selectedFurniture.stair_tread_thick_m ?? 0.05}
                              onChange={(e) =>
                                updateFurniture(selectedFurniture.id, {
                                  stair_tread_thick_m: Number(e.target.value),
                                })
                              }
                              className="w-full accent-[#7ee85a]"
                            />
                          </label>
                        )}
                      </div>
                    )}
                  </div>

                  {/* Terminal Step Tuning */}
                  <div className="space-y-1.5 border-t border-white/10 pt-2">
                    <span className={`block ${SUB_HEADER}`}>Terminal Steps</span>
                    <div className="grid grid-cols-2 gap-1">
                      <Button
                        type="button"
                        size="sm"
                        variant={selectedFurniture.edit_top_step ? "default" : "outline"}
                        className="h-6 px-1 text-[10px]"
                        onClick={() =>
                          updateFurniture(selectedFurniture.id, {
                            edit_top_step: !selectedFurniture.edit_top_step,
                          })
                        }
                      >
                        {selectedFurniture.edit_top_step ? "Top Step: On" : "Edit Top Step"}
                      </Button>
                      <Button
                        type="button"
                        size="sm"
                        variant={selectedFurniture.edit_bottom_step ? "default" : "outline"}
                        className="h-6 px-1 text-[10px]"
                        onClick={() =>
                          updateFurniture(selectedFurniture.id, {
                            edit_bottom_step: !selectedFurniture.edit_bottom_step,
                          })
                        }
                      >
                        {selectedFurniture.edit_bottom_step ? "Bottom Step: On" : "Edit Bottom Step"}
                      </Button>
                    </div>
                    {selectedFurniture.edit_top_step && (
                      <div className="space-y-1 rounded border border-[#7ee85a]/30 bg-background/40 p-2">
                        <label className="block space-y-0.5">
                          <div className={`flex justify-between ${CTRL_LABEL}`}>
                            <span>Top Extend (Out)</span>
                            <span>{(selectedFurniture.top_step_extend_m ?? 0).toFixed(2)} m</span>
                          </div>
                          <input
                            type="range"
                            min={-0.3}
                            max={3.0}
                            step={0.01}
                            value={selectedFurniture.top_step_extend_m ?? 0}
                            onChange={(e) =>
                              updateFurniture(selectedFurniture.id, {
                                top_step_extend_m: Number(e.target.value),
                                top_step_corners: undefined,
                              })
                            }
                            className="w-full accent-[#7ee85a]"
                          />
                        </label>
                        <label className="block space-y-0.5">
                          <div className={`flex justify-between ${CTRL_LABEL}`}>
                            <span>Top Extend (In)</span>
                            <span>{(selectedFurniture.top_step_extend_inner_m ?? 0).toFixed(2)} m</span>
                          </div>
                          <input
                            type="range"
                            min={-0.3}
                            max={3.0}
                            step={0.01}
                            value={selectedFurniture.top_step_extend_inner_m ?? 0}
                            onChange={(e) =>
                              updateFurniture(selectedFurniture.id, {
                                top_step_extend_inner_m: Number(e.target.value),
                                top_step_corners: undefined,
                              })
                            }
                            className="w-full accent-[#7ee85a]"
                          />
                        </label>
                        <label className="block space-y-0.5">
                          <div className={`flex justify-between ${CTRL_LABEL}`}>
                            <span>Top Step Width</span>
                            <span>{Math.round((selectedFurniture.top_step_width_scale ?? 1) * 100)}%</span>
                          </div>
                          <input
                            type="range"
                            min={0.5}
                            max={5.0}
                            step={0.01}
                            value={selectedFurniture.top_step_width_scale ?? 1}
                            onChange={(e) =>
                              updateFurniture(selectedFurniture.id, {
                                top_step_width_scale: Number(e.target.value),
                                top_step_corners: undefined,
                              })
                            }
                            className="w-full accent-[#7ee85a]"
                          />
                        </label>
                        <label className="block space-y-0.5">
                          <div className={`flex justify-between ${CTRL_LABEL}`}>
                            <span>Top Step Rotate</span>
                            <span>{Math.round(selectedFurniture.top_step_rotate_deg ?? 0)}°</span>
                          </div>
                          <input
                            type="range"
                            min={-90}
                            max={90}
                            step={1}
                            value={selectedFurniture.top_step_rotate_deg ?? 0}
                            onChange={(e) =>
                              updateFurniture(selectedFurniture.id, {
                                top_step_rotate_deg: Number(e.target.value),
                                top_step_corners: undefined,
                              })
                            }
                            className="w-full accent-[#7ee85a]"
                          />
                        </label>
                        <div className={`flex items-center justify-between pt-0.5 ${HINT_TEXT}`}>
                          <span>Drag the 4 green corner spheres in 3D</span>
                          {selectedFurniture.top_step_corners && (
                            <button
                              type="button"
                              onClick={() => updateFurniture(selectedFurniture.id, { top_step_corners: undefined })}
                              className="rounded border border-white/15 px-1.5 py-0.5 text-[9px] text-foreground hover:bg-secondary"
                            >
                              Reset
                            </button>
                          )}
                        </div>
                      </div>
                    )}
                    {selectedFurniture.edit_bottom_step && (
                      <div className="space-y-1 rounded border border-[#7ee85a]/30 bg-background/40 p-2">
                        <label className="block space-y-0.5">
                          <div className={`flex justify-between ${CTRL_LABEL}`}>
                            <span>Bottom Extend (Out)</span>
                            <span>{(selectedFurniture.bottom_step_extend_m ?? 0).toFixed(2)} m</span>
                          </div>
                          <input
                            type="range"
                            min={-0.3}
                            max={3.0}
                            step={0.01}
                            value={selectedFurniture.bottom_step_extend_m ?? 0}
                            onChange={(e) =>
                              updateFurniture(selectedFurniture.id, { bottom_step_extend_m: Number(e.target.value) })
                            }
                            className="w-full accent-[#7ee85a]"
                          />
                        </label>
                        <label className="block space-y-0.5">
                          <div className={`flex justify-between ${CTRL_LABEL}`}>
                            <span>Bottom Extend (In)</span>
                            <span>{(selectedFurniture.bottom_step_extend_inner_m ?? 0).toFixed(2)} m</span>
                          </div>
                          <input
                            type="range"
                            min={-0.3}
                            max={3.0}
                            step={0.01}
                            value={selectedFurniture.bottom_step_extend_inner_m ?? 0}
                            onChange={(e) =>
                              updateFurniture(selectedFurniture.id, {
                                bottom_step_extend_inner_m: Number(e.target.value),
                              })
                            }
                            className="w-full accent-[#7ee85a]"
                          />
                        </label>
                        <label className="block space-y-0.5">
                          <div className={`flex justify-between ${CTRL_LABEL}`}>
                            <span>Bottom Step Width</span>
                            <span>{Math.round((selectedFurniture.bottom_step_width_scale ?? 1) * 100)}%</span>
                          </div>
                          <input
                            type="range"
                            min={0.5}
                            max={5.0}
                            step={0.01}
                            value={selectedFurniture.bottom_step_width_scale ?? 1}
                            onChange={(e) =>
                              updateFurniture(selectedFurniture.id, { bottom_step_width_scale: Number(e.target.value) })
                            }
                            className="w-full accent-[#7ee85a]"
                          />
                        </label>
                        <label className="block space-y-0.5">
                          <div className={`flex justify-between ${CTRL_LABEL}`}>
                            <span>Bottom Step Rotate</span>
                            <span>{Math.round(selectedFurniture.bottom_step_rotate_deg ?? 0)}°</span>
                          </div>
                          <input
                            type="range"
                            min={-90}
                            max={90}
                            step={1}
                            value={selectedFurniture.bottom_step_rotate_deg ?? 0}
                            onChange={(e) =>
                              updateFurniture(selectedFurniture.id, { bottom_step_rotate_deg: Number(e.target.value) })
                            }
                            className="w-full accent-[#7ee85a]"
                          />
                        </label>
                        <div className={`flex items-center justify-between pt-0.5 ${HINT_TEXT}`}>
                          <span>Drag the 4 blue corner spheres in 3D</span>
                          {selectedFurniture.bottom_step_corners && (
                            <button
                              type="button"
                              onClick={() => updateFurniture(selectedFurniture.id, { bottom_step_corners: undefined })}
                              className="rounded border border-white/15 px-1.5 py-0.5 text-[9px] text-foreground hover:bg-secondary"
                            >
                              Reset
                            </button>
                          )}
                        </div>
                      </div>
                    )}
                  </div>

                  {/* Top Landing */}
                  <div className="space-y-1.5 border-t border-white/10 pt-2">
                    <div className="flex items-center justify-between">
                      <span className={SUB_HEADER}>Top Landing</span>
                      <Button
                        type="button"
                        size="sm"
                        variant={selectedFurniture.stair_landing ? "default" : "outline"}
                        className="h-6 px-2 text-[10px]"
                        onClick={() =>
                          updateFurniture(selectedFurniture.id, {
                            stair_landing: !selectedFurniture.stair_landing,
                            stair_landing_arc_deg: selectedFurniture.stair_landing_arc_deg ?? 90,
                            stair_landing_depth_m:
                              selectedFurniture.stair_landing_depth_m ??
                              ((selectedFurniture.stair_curve_deg ?? 0) === 0 ? 1.0 : 0.25),
                          })
                        }
                      >
                        {selectedFurniture.stair_landing ? "Landing: On" : "Add Landing"}
                      </Button>
                    </div>
                    {selectedFurniture.stair_landing && (
                      <div className="space-y-1 rounded border border-white/10 bg-black/20 p-2">
                        {Math.abs(selectedFurniture.stair_curve_deg ?? 0) >= 1 ? (
                          <>
                            <label className="block space-y-0.5">
                              <div className={`flex items-center justify-between ${CTRL_LABEL}`}>
                                <span>Landing Arc</span>
                                <span>{Math.round(selectedFurniture.stair_landing_arc_deg ?? 90)}°</span>
                              </div>
                              <input
                                type="range"
                                min={15}
                                max={360}
                                step={1}
                                value={selectedFurniture.stair_landing_arc_deg ?? 90}
                                onChange={(e) =>
                                  updateFurniture(selectedFurniture.id, {
                                    stair_landing_arc_deg: Number(e.target.value),
                                  })
                                }
                                className="w-full accent-[#7ee85a]"
                              />
                            </label>
                            <label className="block space-y-0.5">
                              <div className={`flex items-center justify-between ${CTRL_LABEL}`}>
                                <span>Extend Outward</span>
                                <span>{(selectedFurniture.stair_landing_depth_m ?? 0.25).toFixed(2)} m</span>
                              </div>
                              <input
                                type="range"
                                min={0}
                                max={2.5}
                                step={0.01}
                                value={selectedFurniture.stair_landing_depth_m ?? 0.25}
                                onChange={(e) =>
                                  updateFurniture(selectedFurniture.id, {
                                    stair_landing_depth_m: Number(e.target.value),
                                  })
                                }
                                className="w-full accent-[#7ee85a]"
                              />
                            </label>
                          </>
                        ) : (
                          <>
                            <label className="block space-y-0.5">
                              <div className={`flex items-center justify-between ${CTRL_LABEL}`}>
                                <span>Landing Depth</span>
                                <span>{(selectedFurniture.stair_landing_depth_m ?? 1.0).toFixed(2)} m</span>
                              </div>
                              <input
                                type="range"
                                min={0.3}
                                max={4.0}
                                step={0.01}
                                value={selectedFurniture.stair_landing_depth_m ?? 1.0}
                                onChange={(e) =>
                                  updateFurniture(selectedFurniture.id, {
                                    stair_landing_depth_m: Number(e.target.value),
                                  })
                                }
                                className="w-full accent-[#7ee85a]"
                              />
                            </label>
                            <label className="block space-y-0.5">
                              <div className={`flex items-center justify-between ${CTRL_LABEL}`}>
                                <span>Landing Width</span>
                                <span>
                                  {(selectedFurniture.stair_landing_width_m ?? selectedFurniture.width_m).toFixed(2)} m
                                </span>
                              </div>
                              <input
                                type="range"
                                min={0.5}
                                max={6.0}
                                step={0.01}
                                value={selectedFurniture.stair_landing_width_m ?? selectedFurniture.width_m}
                                onChange={(e) =>
                                  updateFurniture(selectedFurniture.id, {
                                    stair_landing_width_m: Number(e.target.value),
                                  })
                                }
                                className="w-full accent-[#7ee85a]"
                              />
                            </label>
                          </>
                        )}
                      </div>
                    )}
                  </div>

                  {/* Handrails (grouped with stair geometry) */}
                  <div className="space-y-1.5 border-t border-white/10 pt-2">
                    <span className={`block ${SUB_HEADER}`}>Handrails</span>
                    <div className="grid grid-cols-4 gap-1">
                      {(
                        [
                          { id: "none", label: "None" },
                          { id: "outer", label: "Outer" },
                          { id: "inner", label: "Inner" },
                          { id: "both", label: "Both" },
                        ] as const
                      ).map((opt) => (
                        <Button
                          key={opt.id}
                          type="button"
                          size="sm"
                          variant={(selectedFurniture.stair_rails || "none") === opt.id ? "default" : "outline"}
                          className="h-6 px-1 text-[10px]"
                          onClick={() => updateFurniture(selectedFurniture.id, { stair_rails: opt.id })}
                        >
                          {opt.label}
                        </Button>
                      ))}
                    </div>
                    {(selectedFurniture.stair_rails || "none") !== "none" && (
                      <div className="space-y-1.5 pt-1">
                        <label className="block space-y-0.5">
                          <div className={`flex items-center justify-between ${CTRL_LABEL}`}>
                            <span>Rail Height</span>
                            <span>{(selectedFurniture.stair_rail_height_m ?? 0.95).toFixed(2)} m</span>
                          </div>
                          <input
                            type="range"
                            min={0.6}
                            max={1.4}
                            step={0.01}
                            value={selectedFurniture.stair_rail_height_m ?? 0.95}
                            onChange={(e) =>
                              updateFurniture(selectedFurniture.id, { stair_rail_height_m: Number(e.target.value) })
                            }
                            className="w-full accent-[#7ee85a]"
                          />
                        </label>
                        {(selectedFurniture.stair_rails === "outer" || selectedFurniture.stair_rails === "both") && (
                          <div className="space-y-1">
                            <span className={`block ${CTRL_LABEL}`}>Outer Rail Style</span>
                            <div className="grid grid-cols-3 gap-1">
                              {(
                                [
                                  { id: "metal", label: "Metal" },
                                  { id: "solid_metal", label: "Solid Metal" },
                                  { id: "wood", label: "Wood" },
                                  { id: "glass", label: "Glass" },
                                  { id: "brick", label: "Brick" },
                                ] as const
                              ).map((opt) => (
                                <Button
                                  key={opt.id}
                                  type="button"
                                  size="sm"
                                  variant={(selectedFurniture.stair_rail_style || "metal") === opt.id ? "default" : "outline"}
                                  className="h-6 px-1 text-[9px]"
                                  onClick={() => updateFurniture(selectedFurniture.id, { stair_rail_style: opt.id })}
                                >
                                  {opt.label}
                                </Button>
                              ))}
                            </div>
                          </div>
                        )}
                        {(selectedFurniture.stair_rails === "inner" || selectedFurniture.stair_rails === "both") && (
                          <div className="space-y-1">
                            <span className={`block ${CTRL_LABEL}`}>Inner Rail Style</span>
                            <div className="grid grid-cols-3 gap-1">
                              {(
                                [
                                  { id: "metal", label: "Metal" },
                                  { id: "solid_metal", label: "Solid Metal" },
                                  { id: "wood", label: "Wood" },
                                  { id: "glass", label: "Glass" },
                                  { id: "brick", label: "Brick" },
                                ] as const
                              ).map((opt) => (
                                <Button
                                  key={opt.id}
                                  type="button"
                                  size="sm"
                                  variant={
                                    (selectedFurniture.stair_inner_rail_style ||
                                      selectedFurniture.stair_rail_style ||
                                      "metal") === opt.id
                                      ? "default"
                                      : "outline"
                                  }
                                  className="h-6 px-1 text-[9px]"
                                  onClick={() =>
                                    updateFurniture(selectedFurniture.id, { stair_inner_rail_style: opt.id })
                                  }
                                >
                                  {opt.label}
                                </Button>
                              ))}
                            </div>
                          </div>
                        )}
                      </div>
                    )}
                  </div>
                </div>
              );
            })()}

            {/* Hollow Block / Lift Shaft controls */}
            {selectedFurniture.shape === "hollow_box" && (
              <div className="space-y-2 border-t border-white/10 pt-2">
                <span className={`block ${SUB_HEADER}`}>Hollow Block / Lift Doors</span>
                <label className="block space-y-0.5">
                  <div className={`flex items-center justify-between ${CTRL_LABEL}`}>
                    <span>Wall Thickness</span>
                    <span>{(selectedFurniture.hollow_wall_m ?? 0.12).toFixed(2)} m</span>
                  </div>
                  <input
                    type="range"
                    min={0.04}
                    max={0.4}
                    step={0.01}
                    value={selectedFurniture.hollow_wall_m ?? 0.12}
                    onChange={(e) =>
                      updateFurniture(selectedFurniture.id, { hollow_wall_m: Number(e.target.value) })
                    }
                    className="w-full accent-[#7ee85a]"
                  />
                </label>
                <div className="flex items-center justify-between">
                  <span className={CTRL_LABEL}>Sliding Lift Doors</span>
                  <Button
                    type="button"
                    size="sm"
                    variant={selectedFurniture.lift_has_doors ? "default" : "outline"}
                    className="h-6 px-2 text-[10px]"
                    onClick={() =>
                      updateFurniture(selectedFurniture.id, {
                        lift_has_doors: !selectedFurniture.lift_has_doors,
                        lift_door_open: selectedFurniture.lift_door_open ?? 0,
                      })
                    }
                  >
                    {selectedFurniture.lift_has_doors ? "Doors: On" : "Add Doors"}
                  </Button>
                </div>
                {selectedFurniture.lift_has_doors && (
                  <div className="space-y-1.5">
                    <label className="block space-y-0.5">
                      <div className={`flex items-center justify-between ${CTRL_LABEL}`}>
                        <span>Door Open</span>
                        <span>{Math.round((selectedFurniture.lift_door_open ?? 0) * 100)}%</span>
                      </div>
                      <input
                        type="range"
                        min={0}
                        max={1}
                        step={0.01}
                        value={selectedFurniture.lift_door_open ?? 0}
                        onChange={(e) =>
                          updateFurniture(selectedFurniture.id, { lift_door_open: Number(e.target.value) })
                        }
                        className="w-full accent-[#7ee85a]"
                      />
                    </label>
                    <label className="flex items-center justify-between text-[11px]">
                      <span className={CTRL_LABEL}>Lift Door Color</span>
                      <input
                        type="color"
                        value={selectedFurniture.lift_door_color || "#94a3b8"}
                        onChange={(e) =>
                          updateFurniture(selectedFurniture.id, { lift_door_color: e.target.value })
                        }
                        className="h-5 w-8 cursor-pointer rounded border"
                      />
                    </label>
                  </div>
                )}
              </div>
            )}
          </CollapsibleSection>

          {/* 4. Surfaces & Tint (Always at the bottom) */}
          <CollapsibleSection title="Surfaces & Tint" storageKey="inspector_surfaces" defaultOpen>
            {selectedFurniture.shape === "stairs" && (
              <div className="space-y-2">
                <div className="space-y-1.5">
                  <span className={`block ${SUB_HEADER}`}>Top (Steps)</span>
                  <div className="grid grid-cols-3 gap-1">
                    {(
                      [
                        { id: "default", label: "Color" },
                        { id: "wood", label: "Wood" },
                        { id: "glass", label: "Glass" },
                        { id: "brick", label: "Brick" },
                        { id: "mortar", label: "Mortar" },
                        { id: "carpet", label: "Carpet" },
                      ] as const
                    ).map((opt) => (
                      <Button
                        key={opt.id}
                        type="button"
                        size="sm"
                        variant={(selectedFurniture.stair_material || "default") === opt.id ? "default" : "outline"}
                        className="h-6 px-1 text-[9px]"
                        onClick={() => updateFurniture(selectedFurniture.id, { stair_material: opt.id })}
                      >
                        {opt.label}
                      </Button>
                    ))}
                  </div>
                  {selectedFurniture.stair_texture_url && (
                    <div className="space-y-1.5 pt-0.5">
                      <div className="flex justify-end">
                        <button
                          type="button"
                          onClick={() =>
                            updateFurniture(selectedFurniture.id, {
                              stair_texture_url: null,
                              stair_texture_transform: undefined,
                            })
                          }
                          className="rounded border border-white/15 px-1.5 py-0.5 text-[9px] text-muted-foreground hover:text-foreground"
                        >
                          Clear Material
                        </button>
                      </div>
                      <TextureTransformControls
                        label="Stair Top Texture Transform"
                        value={selectedFurniture.stair_texture_transform}
                        onChange={(next) =>
                          updateFurniture(selectedFurniture.id, { stair_texture_transform: next })
                        }
                        onReset={() =>
                          updateFurniture(selectedFurniture.id, { stair_texture_transform: undefined })
                        }
                      />
                    </div>
                  )}
                </div>

                <div className="space-y-1.5 border-t border-white/10 pt-2">
                  <div className="flex items-center justify-between">
                    <span className={SUB_HEADER}>Bottom (Underside)</span>
                    <input
                      type="color"
                      value={selectedFurniture.stair_bottom_color || selectedFurniture.color || "#b8956a"}
                      onChange={(e) =>
                        updateFurniture(selectedFurniture.id, { stair_bottom_color: e.target.value })
                      }
                      className="h-5 w-8 cursor-pointer rounded border"
                    />
                  </div>
                  <div className="flex items-center gap-1">
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      className="h-7 flex-1 text-[10px]"
                      onClick={() =>
                        openMaterialPicker({ kind: "stairs", id: selectedFurniture.id, side: "bottom" })
                      }
                    >
                      {selectedFurniture.stair_bottom_texture_url
                        ? "Change Bottom (Materials)"
                        : "Select Bottom from Materials"}
                    </Button>
                    {selectedFurniture.stair_bottom_texture_url && (
                      <Button
                        type="button"
                        size="icon"
                        variant="ghost"
                        className="h-7 w-7 shrink-0 text-destructive"
                        onClick={() =>
                          updateFurniture(selectedFurniture.id, {
                            stair_bottom_texture_url: null,
                            stair_bottom_texture_transform: undefined,
                          })
                        }
                      >
                        <Trash2 className="h-3 w-3" />
                      </Button>
                    )}
                  </div>
                  {selectedFurniture.stair_bottom_texture_url && (
                    <TextureTransformControls
                      label="Stair Bottom Texture Transform"
                      value={selectedFurniture.stair_bottom_texture_transform}
                      onChange={(next) =>
                        updateFurniture(selectedFurniture.id, { stair_bottom_texture_transform: next })
                      }
                      onReset={() =>
                        updateFurniture(selectedFurniture.id, {
                          stair_bottom_texture_transform: undefined,
                        })
                      }
                    />
                  )}
                </div>
              </div>
            )}

            <label
              className={`flex items-center justify-between text-[11px] ${
                selectedFurniture.shape === "stairs" ? "border-t border-white/10 pt-2" : ""
              }`}
            >
              <span className={CTRL_LABEL}>Tint Color</span>
              <input
                type="color"
                value={selectedFurniture.color}
                onChange={(e) => updateFurniture(selectedFurniture.id, { color: e.target.value })}
                className="h-6 w-10 cursor-pointer rounded border"
              />
            </label>
          </CollapsibleSection>
        </div>
      )}

      {/* Selected Wall */}
      {selectedWall && wallMetrics && (
        <div className="space-y-3 border-t pt-3">
          {/* 1. Identity Header */}
          <div className="space-y-2">
            <div className="flex items-center justify-between gap-2">
              <div className="flex min-w-0 items-center gap-1.5">
                <span className={ITEM_TITLE}>{selectedWall.name || "Wall Segment"}</span>
                {(() => {
                  const lvls = getDistinctLevels(allFloors);
                  const match = lvls.find((l) => Math.abs(l.y - (selectedWall.y ?? 0)) < 0.25);
                  return (
                    <span className="shrink-0 rounded bg-[#7ee85a]/15 px-1.5 py-0.5 text-[9px] font-semibold text-[#7ee85a]">
                      {match ? `Level ${match.levelNum}` : `${(selectedWall.y ?? 0).toFixed(1)}m`}
                    </span>
                  );
                })()}
              </div>
              <div className="flex items-center gap-1">
                <Button
                  size="icon"
                  variant="ghost"
                  className="h-7 w-7"
                  title={selectedWall.locked ? "Unlock wall" : "Lock wall"}
                  onClick={() => updateWall(selectedWall.id, { locked: !selectedWall.locked })}
                >
                  {selectedWall.locked ? (
                    <Lock className="h-3.5 w-3.5 text-amber-400" />
                  ) : (
                    <Unlock className="h-3.5 w-3.5" />
                  )}
                </Button>
                <Button
                  size="icon"
                  variant="ghost"
                  className="h-7 w-7"
                  title="Duplicate wall"
                  onClick={() =>
                    addWall({
                      ...selectedWall,
                      id: `wall-${Date.now()}`,
                      z1: selectedWall.z1 + 0.6,
                      z2: selectedWall.z2 + 0.6,
                      openings: [],
                    })
                  }
                >
                  <Copy className="h-3.5 w-3.5" />
                </Button>
                <Button
                  size="icon"
                  variant="ghost"
                  className="h-7 w-7 text-destructive"
                  title="Delete wall"
                  onClick={() => removeWall(selectedWall.id)}
                >
                  <Trash2 className="h-3.5 w-3.5" />
                </Button>
              </div>
            </div>

            <label className="block space-y-1">
              <span className={`block ${CTRL_LABEL}`}>Name</span>
              <input
                type="text"
                value={selectedWall.name || ""}
                placeholder="Wall Segment"
                onChange={(e) => updateWall(selectedWall.id, { name: e.target.value })}
                className="h-8 w-full rounded border border-white/15 bg-background px-2 text-xs outline-none focus:border-[#7ee85a]"
              />
            </label>
          </div>

          {/* 2. Transform (Position, Size, Rotation, Snap/Join) */}
          <CollapsibleSection title="Transform" storageKey="inspector_transform" defaultOpen>
            <div className="space-y-1.5">
              <span className={`block ${SUB_HEADER}`}>Position</span>
              <div className="grid grid-cols-3 gap-2">
                <NumInput
                  label="Center X (m)"
                  value={wallMetrics.midX}
                  onChange={(v) =>
                    updateWallTransform(v, wallMetrics.midZ, wallMetrics.length, wallMetrics.angleDeg)
                  }
                />
                <NumInput
                  label="Base Y (m)"
                  value={selectedWall.y ?? 0}
                  step={0.1}
                  onChange={(v) => updateWall(selectedWall.id, { y: v })}
                />
                <NumInput
                  label="Center Z (m)"
                  value={wallMetrics.midZ}
                  onChange={(v) =>
                    updateWallTransform(wallMetrics.midX, v, wallMetrics.length, wallMetrics.angleDeg)
                  }
                />
              </div>
            </div>

            <div className="space-y-1.5 border-t border-white/10 pt-2">
              <span className={`block ${SUB_HEADER}`}>Size</span>
              <div className="grid grid-cols-3 gap-2">
                <NumInput
                  label="Length (m)"
                  value={wallMetrics.length}
                  min={0.2}
                  onChange={(v) =>
                    updateWallTransform(wallMetrics.midX, wallMetrics.midZ, Math.max(0.2, v), wallMetrics.angleDeg)
                  }
                />
                <NumInput
                  label="Height (m)"
                  value={selectedWall.height_m}
                  min={0.5}
                  onChange={(v) => updateWall(selectedWall.id, { height_m: Math.max(0.5, v) })}
                />
                <NumInput
                  label="Thick (m)"
                  value={selectedWall.thickness_m}
                  step={0.01}
                  min={0.05}
                  onChange={(v) => updateWall(selectedWall.id, { thickness_m: Math.max(0.05, v) })}
                />
              </div>
            </div>

            <div className="space-y-1.5 border-t border-white/10 pt-2">
              <div className="flex items-center justify-between">
                <span className={SUB_HEADER}>Rotation</span>
                <div className="flex items-center gap-1 text-[10px] text-muted-foreground">
                  <input
                    type="number"
                    min={0}
                    max={360}
                    step={0.1}
                    value={Number(wallMetrics.angleDeg.toFixed(1))}
                    onChange={(e) => {
                      const v = Number(e.target.value);
                      if (!Number.isFinite(v)) return;
                      updateWallTransform(wallMetrics.midX, wallMetrics.midZ, wallMetrics.length, Math.max(0, Math.min(360, v)));
                    }}
                    className="h-5 w-14 rounded border border-white/15 bg-background px-1 text-right text-[10px] text-foreground"
                  />
                  <span>°</span>
                </div>
              </div>
              <input
                type="range"
                min={0}
                max={360}
                step={0.1}
                value={wallMetrics.angleDeg}
                onChange={(e) => {
                  updateWallTransform(wallMetrics.midX, wallMetrics.midZ, wallMetrics.length, Number(e.target.value));
                }}
                className="w-full accent-[#7ee85a]"
              />
              <div className="grid grid-cols-4 gap-1">
                {[-90, -15, 15, 90].map((delta) => (
                  <Button
                    key={delta}
                    size="sm"
                    variant="outline"
                    className="h-7 px-1 text-[10px]"
                    onClick={() =>
                      updateWallTransform(
                        wallMetrics.midX,
                        wallMetrics.midZ,
                        wallMetrics.length,
                        snapRotationDeg(wallMetrics.angleDeg + delta, 15, !snapSettings.rotation)
                      )
                    }
                  >
                    {delta > 0 ? `+${delta}°` : `${delta}°`}
                  </Button>
                ))}
              </div>
              <Button
                type="button"
                size="sm"
                variant="outline"
                className="h-7 w-full border-[#7ee85a]/40 text-[10px] text-[#7ee85a] hover:bg-[#7ee85a]/10"
                onClick={() => {
                  const others = scene.walls.filter(
                    (w) => w.id !== selectedWall.id && Math.abs((w.y ?? 0) - (selectedWall.y ?? 0)) < 0.2
                  );
                  if (others.length === 0) return;
                  const SNAP_R = 0.55;
                  let nx1 = selectedWall.x1;
                  let nz1 = selectedWall.z1;
                  let nx2 = selectedWall.x2;
                  let nz2 = selectedWall.z2;
                  let bestD1 = SNAP_R;
                  let bestD2 = SNAP_R;
                  let matchedH: number | null = null;
                  let matchedT: number | null = null;
                  for (const ow of others) {
                    for (const [ox, oz] of [
                      [ow.x1, ow.z1],
                      [ow.x2, ow.z2],
                    ]) {
                      const d1 = Math.hypot(selectedWall.x1 - ox, selectedWall.z1 - oz);
                      if (d1 < bestD1) {
                        bestD1 = d1;
                        nx1 = ox;
                        nz1 = oz;
                        matchedH = ow.height_m;
                        matchedT = ow.thickness_m;
                      }
                      const d2 = Math.hypot(selectedWall.x2 - ox, selectedWall.z2 - oz);
                      if (d2 < bestD2) {
                        bestD2 = d2;
                        nx2 = ox;
                        nz2 = oz;
                        matchedH = ow.height_m;
                        matchedT = ow.thickness_m;
                      }
                    }
                  }
                  const patch: Partial<typeof selectedWall> = { x1: nx1, z1: nz1, x2: nx2, z2: nz2 };
                  if (matchedH !== null) patch.height_m = matchedH;
                  if (matchedT !== null) patch.thickness_m = matchedT;
                  updateWall(selectedWall.id, patch);
                }}
              >
                Join Ends &amp; Height to Nearby Walls
              </Button>
            </div>
          </CollapsibleSection>

          {/* 3. Shape & Openings */}
          <CollapsibleSection title="Shape & Openings" storageKey="inspector_wall_shape" defaultOpen>
            <div className="space-y-1.5">
              <span className={`block ${SUB_HEADER}`}>Wall Shape</span>
              <div className="grid grid-cols-3 gap-1">
                {(
                  [
                    { id: "straight", label: "Flat" },
                    { id: "curve", label: "Curve" },
                    { id: "s_curve", label: "S-Curve" },
                    { id: "wave", label: "Wave" },
                    { id: "zigzag", label: "Zigzag" },
                    { id: "polygon", label: "Polygon" },
                  ] as const
                ).map((sh) => {
                  const active = (selectedWall.shape || "straight") === sh.id;
                  return (
                    <button
                      key={sh.id}
                      type="button"
                      onClick={() =>
                        updateWall(selectedWall.id, {
                          shape: sh.id,
                          curve_m:
                            sh.id === "straight"
                              ? 0
                              : selectedWall.curve_m && Math.abs(selectedWall.curve_m) >= 0.05
                                ? selectedWall.curve_m
                                : 1.0,
                          ...(sh.id === "polygon" ? { polygon_sides: selectedWall.polygon_sides ?? 6 } : {}),
                          ...(sh.id === "wave" || sh.id === "s_curve" || sh.id === "zigzag"
                            ? {
                                wave_frequency:
                                  selectedWall.wave_frequency ?? (sh.id === "wave" ? 2 : sh.id === "zigzag" ? 4 : 1),
                              }
                            : {}),
                        })
                      }
                      className={`flex h-7 items-center justify-center rounded border px-1 text-[10px] font-medium transition ${
                        active
                          ? "border-[#7ee85a]/60 bg-[#7ee85a]/15 text-[#7ee85a]"
                          : "border-white/10 text-muted-foreground hover:bg-secondary"
                      }`}
                    >
                      {sh.label}
                    </button>
                  );
                })}
              </div>
              {(selectedWall.shape || "straight") !== "straight" && (
                <div className="space-y-2 pt-1">
                  <label className="block space-y-1">
                    <div className={`flex items-center justify-between ${CTRL_LABEL}`}>
                      <span>Curvature / Depth</span>
                      <div className="flex items-center gap-1.5">
                        <span>{(selectedWall.curve_m ?? 1.0).toFixed(2)} m</span>
                        <button
                          type="button"
                          onClick={() => updateWall(selectedWall.id, { shape: "straight", curve_m: 0 })}
                          className="text-[9px] text-[#7ee85a] hover:underline"
                        >
                          Reset
                        </button>
                      </div>
                    </div>
                    <input
                      type="range"
                      min={-3}
                      max={3}
                      step={0.01}
                      value={selectedWall.curve_m ?? 1.0}
                      onChange={(e) => updateWall(selectedWall.id, { curve_m: Number(e.target.value) })}
                      className="w-full accent-[#7ee85a]"
                    />
                  </label>

                  {selectedWall.shape === "polygon" && (() => {
                    const sides = Math.max(3, Math.min(12, Math.round(selectedWall.polygon_sides ?? 6)));
                    const names: Record<number, string> = {
                      3: "Triangle",
                      4: "Quad",
                      5: "Pentagon",
                      6: "Hexagon",
                      7: "Heptagon",
                      8: "Octagon",
                      9: "Nonagon",
                      10: "Decagon",
                      11: "Hendecagon",
                      12: "Dodecagon",
                    };
                    return (
                      <label className="block space-y-1">
                        <div className={`flex items-center justify-between ${CTRL_LABEL}`}>
                          <span>Polygon Sides</span>
                          <span>{`${names[sides] || "Polygon"} (${sides})`}</span>
                        </div>
                        <input
                          type="range"
                          min={3}
                          max={12}
                          step={1}
                          value={sides}
                          onChange={(e) => updateWall(selectedWall.id, { polygon_sides: Number(e.target.value) })}
                          className="w-full accent-[#7ee85a]"
                        />
                      </label>
                    );
                  })()}

                  {(selectedWall.shape === "wave" ||
                    selectedWall.shape === "s_curve" ||
                    selectedWall.shape === "zigzag") && (
                    <label className="block space-y-1">
                      <div className={`flex items-center justify-between ${CTRL_LABEL}`}>
                        <span>{selectedWall.shape === "zigzag" ? "Number of Peaks" : "Number of Waves"}</span>
                        <span>
                          {Math.max(
                            1,
                            Math.min(
                              12,
                              Math.round(
                                selectedWall.wave_frequency ??
                                  (selectedWall.shape === "wave" ? 2 : selectedWall.shape === "zigzag" ? 4 : 1)
                              )
                            )
                          )}
                        </span>
                      </div>
                      <input
                        type="range"
                        min={1}
                        max={12}
                        step={1}
                        value={
                          selectedWall.wave_frequency ??
                          (selectedWall.shape === "wave" ? 2 : selectedWall.shape === "zigzag" ? 4 : 1)
                        }
                        onChange={(e) => updateWall(selectedWall.id, { wave_frequency: Number(e.target.value) })}
                        className="w-full accent-[#7ee85a]"
                      />
                    </label>
                  )}
                </div>
              )}
            </div>

            <div className="space-y-1.5 border-t border-white/10 pt-2">
              <span className={`block ${SUB_HEADER}`}>Openings &amp; Extensions</span>
              <div className="grid grid-cols-3 gap-1.5">
                <Button
                  size="sm"
                  variant="outline"
                  className="h-7 text-[10px]"
                  onClick={() =>
                    addOpeningToWall(selectedWall.id, {
                      id: `op-${Date.now()}`,
                      type: "door",
                      offset_m: Math.max(0.1, wallMetrics.length / 2 - 0.45),
                      width_m: 0.9,
                      height_m: 2.1,
                      sill_height_m: 0,
                    })
                  }
                >
                  + Door
                </Button>
                <Button
                  size="sm"
                  variant="outline"
                  className="h-7 text-[10px]"
                  onClick={() =>
                    addOpeningToWall(selectedWall.id, {
                      id: `op-${Date.now()}`,
                      type: "window",
                      offset_m: Math.max(0.1, wallMetrics.length / 2 - 0.6),
                      width_m: 1.2,
                      height_m: 1.2,
                      sill_height_m: 0.9,
                    })
                  }
                >
                  + Window
                </Button>
                <Button
                  size="sm"
                  variant="outline"
                  className="h-7 border-[#7ee85a]/40 text-[10px] text-[#7ee85a] hover:bg-[#7ee85a]/10"
                  onClick={() =>
                    addOpeningToWall(selectedWall.id, {
                      id: `op-${Date.now()}`,
                      type: "door",
                      has_door: false,
                      offset_m: Math.max(0.1, wallMetrics.length / 2 - 0.6),
                      width_m: 1.2,
                      height_m: 2.1,
                      sill_height_m: 0,
                      shape: "rect",
                    })
                  }
                >
                  + Cutout
                </Button>
              </div>
              <Button
                size="sm"
                variant="secondary"
                className="h-7 w-full text-[10px]"
                onClick={() =>
                  addWall({
                    id: `wall-${Date.now()}`,
                    x1: selectedWall.x2,
                    z1: selectedWall.z2,
                    x2: selectedWall.x2,
                    z2: selectedWall.z2 + 3.0,
                    height_m: selectedWall.height_m,
                    thickness_m: selectedWall.thickness_m,
                    color: selectedWall.color,
                    openings: [],
                  })
                }
              >
                + Add Connected Wall
              </Button>
            </div>

            {selectedWall.openings.length > 0 && (
              <div className="space-y-2 border-t border-white/10 pt-2">
                <span className={`block ${SUB_HEADER}`}>Openings ({selectedWall.openings.length})</span>
                {selectedWall.openings.map((op, opIdx) => {
                  const isCutout = op.type === "door" && op.has_door === false;
                  const sameTypeBefore = selectedWall.openings
                    .slice(0, opIdx + 1)
                    .filter((o) =>
                      isCutout
                        ? o.type === "door" && o.has_door === false
                        : o.type === op.type && (op.type !== "door" || o.has_door !== false)
                    ).length;
                  const opLabel = `${isCutout ? "Cutout" : op.type === "door" ? "Door" : "Window"} ${sameTypeBefore}`;
                  const patchOpening = (patch: Partial<typeof op>) =>
                    updateWall(selectedWall.id, {
                      openings: selectedWall.openings.map((o) =>
                        o.id === op.id ? { ...o, ...patch } : o
                      ),
                    });
                  return (
                    <div
                      key={op.id}
                      className="space-y-2 rounded-md border border-white/10 bg-background/60 p-2"
                    >
                      <div className="flex items-center justify-between">
                        <span className="text-[11px] font-medium text-foreground/90">
                          {opLabel}
                        </span>
                        <Button
                          size="icon"
                          variant="ghost"
                          title={`Delete ${op.type}`}
                          className="h-6 w-6 text-destructive"
                          onClick={() =>
                            updateWall(selectedWall.id, {
                              openings: selectedWall.openings.filter((o) => o.id !== op.id),
                            })
                          }
                        >
                          <Trash2 className="h-3 w-3" />
                        </Button>
                      </div>
                      <div className="grid grid-cols-3 gap-1.5">
                        <NumInput
                          label="Pos (m)"
                          value={op.offset_m}
                          step={0.01}
                          onChange={(v) => patchOpening({ offset_m: v })}
                        />
                        <NumInput
                          label="Width"
                          value={op.width_m}
                          step={0.01}
                          min={0.3}
                          max={wallMetrics.length}
                          onChange={(v) => {
                            const w = Math.max(0.2, Math.min(wallMetrics.length, v));
                            patchOpening({ width_m: w });
                          }}
                        />
                        <NumInput
                          label="Height"
                          value={op.height_m}
                          step={0.01}
                          min={0.3}
                          max={selectedWall.height_m}
                          onChange={(v) =>
                            patchOpening({
                              height_m: Math.max(0.3, Math.min(selectedWall.height_m, v)),
                            })
                          }
                        />
                      </div>
                      {(op.type === "window" || isCutout) && (
                        <NumInput
                          label="Sill Height (m)"
                          value={op.sill_height_m}
                          step={0.01}
                          onChange={(v) => patchOpening({ sill_height_m: v })}
                        />
                      )}
                      {op.type === "window" && (
                        <div className="space-y-1 pt-0.5">
                          <span className={`block ${CTRL_LABEL}`}>Window Grille</span>
                          <div className="grid grid-cols-4 gap-1">
                            {(
                              [
                                { id: "none", label: "None" },
                                { id: "cross", label: "Cross" },
                                { id: "grid", label: "Grid" },
                                { id: "diagonal", label: "Crisscross" },
                              ] as const
                            ).map((g) => {
                              const active = (op.grille || "none") === g.id;
                              return (
                                <button
                                  key={g.id}
                                  type="button"
                                  onClick={() => patchOpening({ grille: g.id })}
                                  className={`flex h-6 items-center justify-center rounded border text-[9px] font-medium transition ${
                                    active
                                      ? "border-[#7ee85a]/60 bg-[#7ee85a]/15 text-[#7ee85a]"
                                      : "border-white/10 text-muted-foreground hover:bg-secondary"
                                  }`}
                                >
                                  {g.label}
                                </button>
                              );
                            })}
                          </div>
                        </div>
                      )}
                      <div className="space-y-1 pt-0.5">
                        <span className={`block ${CTRL_LABEL}`}>Shape</span>
                        <div className="grid grid-cols-4 gap-1">
                          {(
                            [
                              { id: "rect", label: "Rect" },
                              { id: "arch", label: "Arch" },
                              { id: "circle", label: "Circle" },
                              { id: "diamond", label: "Diamond" },
                            ] as const
                          ).map((s) => {
                            const currentShape = op.shape || (op.arched ? "arch" : "rect");
                            const active = currentShape === s.id;
                            return (
                              <button
                                key={s.id}
                                type="button"
                                onClick={() =>
                                  patchOpening({ shape: s.id, arched: s.id === "arch" })
                                }
                                className={`flex h-6 items-center justify-center rounded border text-[9px] font-medium transition ${
                                  active
                                    ? "border-[#7ee85a]/60 bg-[#7ee85a]/15 text-[#7ee85a]"
                                    : "border-white/10 text-muted-foreground hover:bg-secondary"
                                }`}
                              >
                                {s.label}
                              </button>
                            );
                          })}
                        </div>
                      </div>
                      {op.type === "door" && (
                        <div className="flex items-center gap-1.5 pt-0.5">
                          <button
                            type="button"
                            onClick={() =>
                              patchOpening({ has_door: op.has_door === false ? true : false })
                            }
                            className={`flex h-7 flex-1 items-center justify-center rounded border text-[10px] font-medium transition ${
                              op.has_door !== false
                                ? "border-[#7ee85a]/60 bg-[#7ee85a]/15 text-[#7ee85a]"
                                : "border-white/10 text-muted-foreground hover:bg-secondary"
                            }`}
                          >
                            {op.has_door !== false ? "Door Panel ✓" : "No Door"}
                          </button>
                          <button
                            type="button"
                            onClick={() => patchOpening({ flip_swing: !op.flip_swing })}
                            className="flex h-7 px-2 items-center justify-center rounded border border-white/10 text-[10px] text-muted-foreground transition hover:bg-secondary"
                            title="Flip hinge side"
                          >
                            Flip
                          </button>
                        </div>
                      )}
                      {op.type === "door" && op.has_door !== false && (
                        <div className="space-y-1.5 pt-0.5">
                          <div className="grid grid-cols-2 gap-1">
                            <button
                              type="button"
                              onClick={() => patchOpening({ swing_out: false })}
                              className={`flex h-6 items-center justify-center rounded border text-[10px] transition ${
                                !op.swing_out
                                  ? "border-[#7ee85a]/60 bg-[#7ee85a]/15 text-[#7ee85a]"
                                  : "border-white/10 text-muted-foreground hover:bg-secondary"
                              }`}
                            >
                              Inward
                            </button>
                            <button
                              type="button"
                              onClick={() => patchOpening({ swing_out: true })}
                              className={`flex h-6 items-center justify-center rounded border text-[10px] transition ${
                                op.swing_out
                                  ? "border-[#7ee85a]/60 bg-[#7ee85a]/15 text-[#7ee85a]"
                                  : "border-white/10 text-muted-foreground hover:bg-secondary"
                              }`}
                            >
                              Outward
                            </button>
                          </div>
                          <div className={`flex justify-between ${CTRL_LABEL}`}>
                            <span>Door Open</span>
                            <span>{Math.round(op.door_open_deg ?? 0)}°</span>
                          </div>
                          <input
                            type="range"
                            min={0}
                            max={120}
                            value={op.door_open_deg ?? 0}
                            onChange={(e) => patchOpening({ door_open_deg: Number(e.target.value) })}
                            className="w-full accent-[#7ee85a]"
                          />
                          <label className="flex items-center justify-between text-[10px]">
                            <span className={CTRL_LABEL}>Door Color</span>
                            <input
                              type="color"
                              value={op.door_color || "#8c6244"}
                              onChange={(e) => patchOpening({ door_color: e.target.value })}
                              className="h-5 w-8 cursor-pointer rounded border"
                            />
                          </label>
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </CollapsibleSection>

          {/* 4. Surfaces & Tint (Always at the bottom) */}
          <CollapsibleSection title="Surfaces & Tint" storageKey="inspector_surfaces" defaultOpen>
            {(["inner", "outer"] as const).map((side) => {
              const label = side === "inner" ? "Inside" : "Outside";
              const colorKey = side === "inner" ? "inner_color" : "outer_color";
              const texKey = side === "inner" ? "inner_texture_url" : "outer_texture_url";
              const currentColor = selectedWall[colorKey] || selectedWall.color;
              const currentTex = selectedWall[texKey];
              return (
                <div
                  key={side}
                  className={`space-y-1.5 ${side === "outer" ? "border-t border-white/10 pt-2" : ""}`}
                >
                  <div className="flex items-center justify-between">
                    <span className={SUB_HEADER}>{label}</span>
                    <input
                      type="color"
                      value={currentColor}
                      onChange={(e) => updateWall(selectedWall.id, { [colorKey]: e.target.value })}
                      className="h-5 w-8 cursor-pointer rounded border"
                    />
                  </div>
                  <div className="flex items-center gap-1.5">
                    <label className="flex h-7 flex-1 cursor-pointer items-center justify-center rounded border border-dashed border-white/20 px-2 text-[10px] text-white/80 hover:bg-secondary">
                      {currentTex ? `Change ${label} Texture` : `Upload ${label} Texture`}
                      <input
                        type="file"
                        accept="image/*"
                        className="hidden"
                        onChange={async (e) => {
                          const f = e.target.files?.[0];
                          if (!f) return;
                          const localUrl = URL.createObjectURL(f);
                          updateWall(selectedWall.id, { [texKey]: localUrl });
                          if (!supabase || !user) return;
                          try {
                            const safeName = f.name.replace(/[^a-zA-Z0-9._-]/g, "_");
                            const storagePath = `${user.id}/walls/${Date.now()}_${safeName}`;
                            const { error: upErr } = await supabase.storage
                              .from("room-media")
                              .upload(storagePath, f, { upsert: true, contentType: f.type });
                            if (upErr) throw upErr;
                            const { data: signed, error: signErr } = await supabase.storage
                              .from("room-media")
                              .createSignedUrl(storagePath, 60 * 60 * 24 * 365);
                            if (signErr || !signed?.signedUrl) throw signErr || new Error("Signed URL failed");
                            updateWall(selectedWall.id, { [texKey]: signed.signedUrl });
                          } catch (err) {
                            setTexStatus(err instanceof Error ? `Upload failed: ${err.message}` : "Wall texture upload failed.");
                          }
                        }}
                      />
                    </label>
                    {currentTex && (
                      <Button
                        type="button"
                        size="icon"
                        variant="ghost"
                        title={`Remove ${label} texture`}
                        className="h-7 w-7 shrink-0 text-destructive"
                        onClick={() =>
                          updateWall(selectedWall.id, {
                            [texKey]: null,
                            [side === "inner" ? "inner_texture_transform" : "outer_texture_transform"]: undefined,
                          })
                        }
                      >
                        <Trash2 className="h-3 w-3" />
                      </Button>
                    )}
                  </div>
                  {currentTex && (
                    <TextureTransformControls
                      label={`${label} Texture Transform`}
                      value={
                        side === "inner"
                          ? selectedWall.inner_texture_transform
                          : selectedWall.outer_texture_transform
                      }
                      onChange={(next) =>
                        updateWall(selectedWall.id, {
                          [side === "inner" ? "inner_texture_transform" : "outer_texture_transform"]: next,
                        })
                      }
                      onReset={() =>
                        updateWall(selectedWall.id, {
                          [side === "inner" ? "inner_texture_transform" : "outer_texture_transform"]: undefined,
                        })
                      }
                    />
                  )}
                </div>
              );
            })}

            <label className="flex items-center justify-between border-t border-white/10 pt-2 text-[11px]">
              <span className={CTRL_LABEL}>Edge / Trim Tint</span>
              <input
                type="color"
                value={selectedWall.color}
                onChange={(e) => updateWall(selectedWall.id, { color: e.target.value })}
                className="h-6 w-10 cursor-pointer rounded border"
              />
            </label>
          </CollapsibleSection>
        </div>
      )}

      {/* Selected Divider */}
      {selectedDivider && (
        <div className="space-y-3 border-t pt-3">
          {/* 1. Identity Header */}
          <div className="flex items-center justify-between gap-2">
            <div className="flex min-w-0 items-center gap-1.5">
              <span className={ITEM_TITLE}>{selectedDivider.label}</span>
              {(() => {
                const lvls = getDistinctLevels(allFloors);
                const match = lvls.find((l) => Math.abs(l.y - (selectedDivider.y ?? 0)) < 0.25);
                return (
                  <span className="shrink-0 rounded bg-[#7ee85a]/15 px-1.5 py-0.5 text-[9px] font-semibold text-[#7ee85a]">
                    {match ? `Level ${match.levelNum}` : `${(selectedDivider.y ?? 0).toFixed(1)}m`}
                  </span>
                );
              })()}
            </div>
            <div className="flex items-center gap-1">
              <Button
                size="icon"
                variant="ghost"
                className="h-7 w-7"
                title={selectedDivider.locked ? "Unlock divider" : "Lock divider"}
                onClick={() => updateDivider(selectedDivider.id, { locked: !selectedDivider.locked })}
              >
                {selectedDivider.locked ? (
                  <Lock className="h-3.5 w-3.5 text-amber-400" />
                ) : (
                  <Unlock className="h-3.5 w-3.5" />
                )}
              </Button>
              <Button
                size="icon"
                variant="ghost"
                className="h-7 w-7 text-destructive"
                title="Delete divider"
                onClick={() => removeDivider(selectedDivider.id)}
              >
                <Trash2 className="h-3.5 w-3.5" />
              </Button>
            </div>
          </div>

          {/* 2. Transform (Position, Size, Rotation) */}
          <CollapsibleSection title="Transform" storageKey="inspector_transform" defaultOpen>
            <div className="space-y-1.5">
              <span className={`block ${SUB_HEADER}`}>Position</span>
              <div className="grid grid-cols-3 gap-1.5">
                <NumInput
                  label="X (m)"
                  value={selectedDivider.x}
                  onChange={(v) => updateDivider(selectedDivider.id, { x: v })}
                />
                <NumInput
                  label="Y (m)"
                  value={selectedDivider.y ?? 0}
                  onChange={(v) => updateDivider(selectedDivider.id, { y: v })}
                />
                <NumInput
                  label="Z (m)"
                  value={selectedDivider.z}
                  onChange={(v) => updateDivider(selectedDivider.id, { z: v })}
                />
              </div>
            </div>

            <div className="space-y-1.5 border-t border-white/10 pt-2">
              <span className={`block ${SUB_HEADER}`}>Size</span>
              <div className="grid grid-cols-3 gap-2">
                <NumInput
                  label="Width (m)"
                  value={selectedDivider.width_m}
                  min={0.2}
                  onChange={(v) => updateDivider(selectedDivider.id, { width_m: Math.max(0.2, v) })}
                />
                <NumInput
                  label="Height (m)"
                  value={selectedDivider.height_m}
                  min={0.3}
                  onChange={(v) => updateDivider(selectedDivider.id, { height_m: Math.max(0.3, v) })}
                />
                <NumInput
                  label="Thick (m)"
                  value={selectedDivider.thickness_m}
                  step={0.01}
                  min={0.02}
                  onChange={(v) => updateDivider(selectedDivider.id, { thickness_m: Math.max(0.02, v) })}
                />
              </div>
            </div>

            <div className="space-y-1.5 border-t border-white/10 pt-2">
              <div className="flex items-center justify-between">
                <span className={SUB_HEADER}>Rotation</span>
                <div className="flex items-center gap-1 text-[10px] text-muted-foreground">
                  <input
                    type="number"
                    min={0}
                    max={360}
                    step={0.1}
                    value={Number(selectedDivider.rotation_y_deg.toFixed(1))}
                    onChange={(e) => {
                      const v = Number(e.target.value);
                      if (!Number.isFinite(v)) return;
                      updateDivider(selectedDivider.id, { rotation_y_deg: Math.max(0, Math.min(360, v)) });
                    }}
                    className="h-5 w-14 rounded border border-white/15 bg-background px-1 text-right text-[10px] text-foreground"
                  />
                  <span>°</span>
                </div>
              </div>
              <input
                type="range"
                min={0}
                max={360}
                step={0.1}
                value={selectedDivider.rotation_y_deg}
                onChange={(e) => {
                  updateDivider(selectedDivider.id, { rotation_y_deg: Number(e.target.value) });
                }}
                className="w-full accent-[#7ee85a]"
              />
              <div className="grid grid-cols-4 gap-1">
                {[-15, -1, 1, 15].map((delta) => (
                  <Button
                    key={delta}
                    size="sm"
                    variant="outline"
                    className="h-7 px-1 text-[10px]"
                    onClick={() =>
                      updateDivider(selectedDivider.id, {
                        rotation_y_deg: Math.max(0, Math.min(360, Number((selectedDivider.rotation_y_deg + delta).toFixed(1)))),
                      })
                    }
                  >
                    {delta > 0 ? `+${delta}°` : `${delta}°`}
                  </Button>
                ))}
              </div>
            </div>
          </CollapsibleSection>

          {/* 3. Curve & Alignment */}
          <CollapsibleSection title="Curve & Alignment" storageKey="inspector_divider_shape" defaultOpen>
            <div className="space-y-1.5">
              <div className="flex items-center justify-between">
                <span className={SUB_HEADER}>Curve / Cylinder</span>
                <span className={CTRL_LABEL}>{Math.round(selectedDivider.curve_deg ?? 0)}°</span>
              </div>
              <input
                type="range"
                min={0}
                max={360}
                step={1}
                value={selectedDivider.curve_deg ?? 0}
                onChange={(e) =>
                  updateDivider(selectedDivider.id, {
                    curve_deg: Number(e.target.value),
                    curve_start_deg: undefined,
                    curve_end_deg: undefined,
                  })
                }
                className="w-full accent-[#7ee85a]"
              />
              <div className="grid grid-cols-4 gap-1">
                {[
                  { label: "Flat", deg: 0 },
                  { label: "90°", deg: 90 },
                  { label: "180° Semi", deg: 180 },
                  { label: "360°", deg: 360 },
                ].map((opt) => (
                  <button
                    key={opt.deg}
                    type="button"
                    onClick={() =>
                      updateDivider(selectedDivider.id, {
                        curve_deg: opt.deg,
                        curve_start_deg: undefined,
                        curve_end_deg: undefined,
                      })
                    }
                    className={`rounded border px-1 py-0.5 text-[9px] font-medium transition ${
                      Math.round(selectedDivider.curve_deg ?? 0) === opt.deg
                        ? "border-[#7ee85a]/60 bg-[#7ee85a]/15 text-[#7ee85a]"
                        : "border-white/10 text-muted-foreground hover:bg-secondary"
                    }`}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>
              {(selectedDivider.curve_deg ?? 0) >= 1 && (
                <div className="space-y-1.5 pt-1">
                  <label className="block space-y-0.5">
                    <div className={`flex items-center justify-between ${CTRL_LABEL}`}>
                      <span>Radius X</span>
                      <span>{(selectedDivider.curve_radius_m ?? selectedDivider.width_m / 2).toFixed(2)} m</span>
                    </div>
                    <input
                      type="range"
                      min={0.25}
                      max={5}
                      step={0.01}
                      value={selectedDivider.curve_radius_m ?? selectedDivider.width_m / 2}
                      onChange={(e) => updateDivider(selectedDivider.id, { curve_radius_m: Number(e.target.value) })}
                      className="w-full accent-[#7ee85a]"
                    />
                  </label>
                  <label className="block space-y-0.5">
                    <div className={`flex items-center justify-between ${CTRL_LABEL}`}>
                      <span>Radius Z</span>
                      <span>
                        {(selectedDivider.curve_radius_z_m ?? selectedDivider.curve_radius_m ?? selectedDivider.width_m / 2).toFixed(2)} m
                      </span>
                    </div>
                    <input
                      type="range"
                      min={0.25}
                      max={5}
                      step={0.01}
                      value={selectedDivider.curve_radius_z_m ?? selectedDivider.curve_radius_m ?? selectedDivider.width_m / 2}
                      onChange={(e) => updateDivider(selectedDivider.id, { curve_radius_z_m: Number(e.target.value) })}
                      className="w-full accent-[#7ee85a]"
                    />
                  </label>
                </div>
              )}
              {(() => {
                const dividerGroups = (scene.groups || []).filter((g) => g.memberIds.includes(selectedDivider.id));
                const sharedMemberIds = new Set(dividerGroups.flatMap((g) => g.memberIds));
                const groupedStairs = scene.furniture.filter(
                  (f) => f.shape === "stairs" && sharedMemberIds.has(f.id)
                );
                return (
                  <div className="space-y-1.5 border-t border-white/10 pt-2">
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      className="h-7 w-full border-[#7ee85a]/40 text-[10px] text-[#7ee85a] hover:bg-[#7ee85a]/10"
                      disabled={groupedStairs.length === 0}
                      title={
                        groupedStairs.length === 0
                          ? "Add this divider and a staircase to the same Group first"
                          : "Match position, height, and curve to the grouped staircase"
                      }
                      onClick={() => {
                        const target = groupedStairs[0];
                        if (!target) return;
                        const isSpiral = Math.abs(target.stair_curve_deg ?? 0) >= 1;
                        if (isSpiral) {
                          const innerR = Math.max(0.05, target.stair_radius_m ?? 0.25);
                          const treadLen = Math.max(0.5, target.width_m * 0.75);
                          const outerR = innerR + treadLen + selectedDivider.thickness_m / 2;
                          const railStyle = target.stair_rail_style || "metal";
                          const railH = Math.max(0.6, Math.min(1.4, target.stair_rail_height_m ?? 0.95));
                          const endDeg =
                            (target.rotation_y_deg ?? 0) +
                            (target.stair_start_deg ?? 0) +
                            (target.stair_curve_deg ?? 0) +
                            (target.top_step_rotate_deg ?? 0);
                          updateDivider(selectedDivider.id, {
                            x: target.x,
                            y: target.y + target.height_m,
                            z: target.z,
                            height_m: railH,
                            curve_deg: Math.min(360, Math.max(180, selectedDivider.curve_deg ?? 270)),
                            curve_radius_m: Number(outerR.toFixed(2)),
                            curve_radius_z_m: Number(outerR.toFixed(2)),
                            rotation_y_deg: Math.round(endDeg + 180),
                            material_style: railStyle,
                            opacity: railStyle === "glass" ? 0.35 : 1,
                          });
                        } else {
                          const railStyle = target.stair_rail_style || "metal";
                          const railH = Math.max(0.6, Math.min(1.4, target.stair_rail_height_m ?? 0.95));
                          updateDivider(selectedDivider.id, {
                            x: target.x,
                            y: target.y + target.height_m,
                            z: target.z,
                            height_m: railH,
                            width_m: target.depth_m,
                            rotation_y_deg: target.rotation_y_deg,
                            material_style: railStyle,
                            opacity: railStyle === "glass" ? 0.35 : 1,
                          });
                        }
                      }}
                    >
                      {groupedStairs.length === 0 ? "Match Stairs (group first)" : "Match Stairs"}
                    </Button>
                    <Button
                      size="sm"
                      variant="secondary"
                      className="h-7 w-full text-[10px]"
                      onClick={() =>
                        addDivider({
                          ...selectedDivider,
                          id: `div-${Date.now()}`,
                          x: selectedDivider.x + 0.8,
                          z: selectedDivider.z + 0.4,
                        })
                      }
                    >
                      + Add Another Divider
                    </Button>
                  </div>
                );
              })()}
            </div>
          </CollapsibleSection>

          {/* 4. Surfaces & Tint (Always at the bottom) */}
          <CollapsibleSection title="Surfaces & Tint" storageKey="inspector_surfaces" defaultOpen>
            <div className="space-y-1.5">
              <span className={`block ${SUB_HEADER}`}>Material</span>
              <div className="grid grid-cols-3 gap-1">
                {(
                  [
                    { id: "default", label: "Default" },
                    { id: "metal", label: "Metal" },
                    { id: "solid_metal", label: "Solid Metal" },
                    { id: "wood", label: "Wood" },
                    { id: "glass", label: "Glass" },
                    { id: "brick", label: "Brick" },
                  ] as const
                ).map((opt) => (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => {
                      const presetColors: Record<string, string> = {
                        default: selectedDivider.color || "#e2e8f0",
                        metal: "#334155",
                        solid_metal: "#475569",
                        wood: "#9a6b3e",
                        glass: "#bae6fd",
                        brick: "#9f3a2c",
                      };
                      updateDivider(selectedDivider.id, {
                        material_style: opt.id,
                        color: presetColors[opt.id] || selectedDivider.color,
                        opacity: opt.id === "glass" ? 0.35 : 1,
                      });
                    }}
                    className={`rounded border px-1 py-0.5 text-[9px] font-medium transition ${
                      (selectedDivider.material_style || "default") === opt.id
                        ? "border-[#7ee85a]/60 bg-[#7ee85a]/15 text-[#7ee85a]"
                        : "border-white/10 text-muted-foreground hover:bg-secondary"
                    }`}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>
              <Button
                type="button"
                size="sm"
                variant="outline"
                className="h-7 w-full text-[10px]"
                onClick={() => openMaterialPicker({ kind: "divider", id: selectedDivider.id })}
              >
                {selectedDivider.texture_url ? "Change Texture from Materials" : "Choose from Materials"}
              </Button>
              {selectedDivider.texture_url && (
                <div className="space-y-1.5 pt-1">
                  <div className="flex justify-end">
                    <button
                      type="button"
                      onClick={() =>
                        updateDivider(selectedDivider.id, {
                          texture_url: null,
                          texture_transform: undefined,
                        })
                      }
                      className="rounded border border-white/15 px-1.5 py-0.5 text-[9px] text-muted-foreground hover:text-foreground"
                    >
                      Clear Texture
                    </button>
                  </div>
                  <TextureTransformControls
                    label="Surface Texture Transform"
                    value={selectedDivider.texture_transform}
                    onChange={(next) =>
                      updateDivider(selectedDivider.id, { texture_transform: next })
                    }
                    onReset={() =>
                      updateDivider(selectedDivider.id, { texture_transform: undefined })
                    }
                  />
                </div>
              )}
            </div>

            <label className="block space-y-1 border-t border-white/10 pt-2">
              <div className={`flex justify-between ${CTRL_LABEL}`}>
                <span>Opacity</span>
                <span>{Math.round(selectedDivider.opacity * 100)}%</span>
              </div>
              <input
                type="range"
                min={0.1}
                max={1}
                step={0.01}
                value={selectedDivider.opacity}
                onChange={(e) => updateDivider(selectedDivider.id, { opacity: Number(e.target.value) })}
                className="w-full accent-[#7ee85a]"
              />
            </label>

            <label className="flex items-center justify-between border-t border-white/10 pt-2 text-[11px]">
              <span className={CTRL_LABEL}>Tint Color</span>
              <input
                type="color"
                value={selectedDivider.color}
                onChange={(e) => updateDivider(selectedDivider.id, { color: e.target.value })}
                className="h-6 w-10 cursor-pointer rounded border"
              />
            </label>
          </CollapsibleSection>
        </div>
      )}

      {!selectedFurniture && !selectedWall && !selectedDivider && !selectedFloor && (
        <p className="rounded-lg border border-dashed border-white/10 p-3 text-[11px] leading-relaxed text-muted-foreground">
          Click any floor, wall, divider, or furniture piece in the 3D scene (or in Layers) to edit its
          position, size, rotation, materials, or cutouts.
        </p>
      )}

      {/* Live Flooring controls — ONLY shown when a floor layer is selected */}
      {selectedFloor && (
        <div key={selectedFloor.id} className="space-y-3 border-t pt-3">
          {/* 1. Identity Header */}
          <div className="space-y-2">
            <div className="flex items-center justify-between gap-2">
              <div className="flex min-w-0 items-center gap-1.5">
                <span className={ITEM_TITLE}>
                  {!selectedFloor.name || /^level\s+\d+$/i.test(selectedFloor.name.trim())
                    ? `Floor ${Math.max(1, allFloors.findIndex((f) => f.id === selectedFloor.id) + 1)}`
                    : selectedFloor.name}
                </span>
                {(() => {
                  const lvls = getDistinctLevels(allFloors);
                  const match = lvls.find((l) => l.floors.some((f) => f.id === selectedFloor.id));
                  return match ? (
                    <span className="shrink-0 rounded bg-[#7ee85a]/15 px-1.5 py-0.5 text-[9px] font-semibold text-[#7ee85a]">
                      {`Level ${match.levelNum}`}
                    </span>
                  ) : null;
                })()}
              </div>
              <div className="flex items-center gap-1">
                <Button
                  size="icon"
                  variant="ghost"
                  className="h-7 w-7"
                  title={activeFloor.locked ? "Unlock floor" : "Lock floor"}
                  onClick={() => updateActiveFloor({ locked: !activeFloor.locked })}
                >
                  {activeFloor.locked ? (
                    <Lock className="h-3.5 w-3.5 text-amber-400" />
                  ) : (
                    <Unlock className="h-3.5 w-3.5" />
                  )}
                </Button>
                <Button
                  size="icon"
                  variant="ghost"
                  className="h-7 w-7 text-destructive"
                  title="Delete this floor"
                  onClick={() => removeFloorById(activeFloor.id)}
                >
                  <Trash2 className="h-3.5 w-3.5" />
                </Button>
              </div>
            </div>

            <label className="block space-y-1">
              <span className={`block ${CTRL_LABEL}`}>Name</span>
              <input
                type="text"
                value={activeFloor.name}
                onChange={(e) => updateActiveFloor({ name: e.target.value })}
                className="h-8 w-full rounded border border-white/15 bg-background px-2 text-xs outline-none focus:border-[#7ee85a]"
              />
            </label>
          </div>

          {/* 2. Transform (Position, Size, Level Y, Rotation, Snap/Upper Level) */}
          <CollapsibleSection title="Transform" storageKey="inspector_transform" defaultOpen>
            <div className="space-y-1.5">
              <div className="flex items-center justify-between">
                <span className={SUB_HEADER}>Position</span>
                <span className={HINT_TEXT}>Right-click drag in 3D</span>
              </div>
              <div className="grid grid-cols-2 gap-2">
                <NumInput
                  label="X (m)"
                  value={activeFloor.x ?? 0}
                  step={0.1}
                  onChange={(v) => updateActiveFloor({ x: v })}
                />
                <NumInput
                  label="Z (m)"
                  value={activeFloor.z ?? 0}
                  step={0.1}
                  onChange={(v) => updateActiveFloor({ z: v })}
                />
              </div>
            </div>

            <div className="space-y-1.5 border-t border-white/10 pt-2">
              <span className={`block ${SUB_HEADER}`}>Size</span>
              <div className="grid grid-cols-[1fr_auto_1fr] items-end gap-1.5">
                <NumInput
                  label="Width (m)"
                  value={activeFloor.width_m ?? 8}
                  step={0.1}
                  min={0.5}
                  onChange={(v) => {
                    const nextW = Math.max(0.5, v);
                    const curW = activeFloor.width_m ?? 8;
                    const curD = activeFloor.depth_m ?? 8;
                    if (linkFloor && curW > 0) {
                      const ratio = curD / curW;
                      updateActiveFloor({
                        width_m: nextW,
                        depth_m: Math.max(0.5, Number((nextW * ratio).toFixed(2))),
                      });
                    } else {
                      updateActiveFloor({ width_m: nextW });
                    }
                  }}
                />
                <button
                  type="button"
                  onClick={() => setLinkFloor((v) => !v)}
                  aria-label={linkFloor ? "Unlink floor proportions" : "Link floor proportions"}
                  title={linkFloor ? "Unlink floor proportions" : "Link floor proportions"}
                  className={`mb-0.5 flex h-8 w-8 items-center justify-center rounded border transition ${
                    linkFloor
                      ? "border-[#7ee85a]/60 bg-[#7ee85a]/15 text-[#7ee85a]"
                      : "border-white/15 text-muted-foreground hover:bg-secondary"
                  }`}
                >
                  {linkFloor ? <Link2 className="h-3.5 w-3.5" /> : <Unlink2 className="h-3.5 w-3.5" />}
                </button>
                <NumInput
                  label="Length (m)"
                  value={activeFloor.depth_m ?? 8}
                  step={0.1}
                  min={0.5}
                  onChange={(v) => {
                    const nextD = Math.max(0.5, v);
                    const curW = activeFloor.width_m ?? 8;
                    const curD = activeFloor.depth_m ?? 8;
                    if (linkFloor && curD > 0) {
                      const ratio = curW / curD;
                      updateActiveFloor({
                        depth_m: nextD,
                        width_m: Math.max(0.5, Number((nextD * ratio).toFixed(2))),
                      });
                    } else {
                      updateActiveFloor({ depth_m: nextD });
                    }
                  }}
                />
              </div>
              <div className="grid grid-cols-2 gap-2 pt-1">
                <NumInput
                  label="Thickness (m)"
                  value={activeFloor.thickness_m ?? 0.04}
                  step={0.01}
                  min={0.01}
                  max={0.5}
                  onChange={(v) => updateActiveFloor({ thickness_m: Math.max(0.01, v) })}
                />
                <NumInput
                  label="Level Y / Elevation (m)"
                  value={activeFloor.y ?? 0}
                  step={0.1}
                  onChange={(v) => updateActiveFloor({ y: v })}
                />
              </div>
            </div>

            <div className="space-y-1.5 border-t border-white/10 pt-2">
              <div className="flex items-center justify-between">
                <span className={SUB_HEADER}>Rotation</span>
                <span className={CTRL_LABEL}>{activeFloor.rotation_deg}°</span>
              </div>
              <input
                type="range"
                min={0}
                max={360}
                value={activeFloor.rotation_deg}
                onChange={(e) => updateActiveFloor({ rotation_deg: Number(e.target.value) })}
                className="w-full accent-[#7ee85a]"
              />
              <div className="grid grid-cols-4 gap-1">
                {[0, 45, 90, 180].map((deg) => (
                  <Button
                    key={deg}
                    size="sm"
                    variant="outline"
                    className="h-6 px-1 text-[10px]"
                    onClick={() => updateActiveFloor({ rotation_deg: deg })}
                  >
                    {deg}°
                  </Button>
                ))}
              </div>
            </div>

            <div className="space-y-1.5 border-t border-white/10 pt-2">
              <Button
                size="sm"
                variant="secondary"
                className="h-7 w-full text-[10px]"
                onClick={() => {
                  const visibleWalls = scene.walls.filter((w) => !w.hidden);
                  if (visibleWalls.length > 0) {
                    const floorY = activeFloor.y ?? 0;
                    const levelWalls = visibleWalls.filter(
                      (w) => Math.abs((w.y ?? 0) - floorY) <= 1.5
                    );
                    const targetWalls = levelWalls.length > 0 ? levelWalls : visibleWalls;
                    let minX = Infinity;
                    let maxX = -Infinity;
                    let minZ = Infinity;
                    let maxZ = -Infinity;
                    for (const w of targetWalls) {
                      const dx = w.x2 - w.x1;
                      const dz = w.z2 - w.z1;
                      const len = Math.hypot(dx, dz) || 1;
                      const nx = -dz / len;
                      const nz = dx / len;
                      const wallShape = w.shape || "straight";
                      const curveAmp = w.curve_m ?? (wallShape === "straight" ? 0 : 1.0);
                      const freq = Math.max(
                        1,
                        Math.min(12, Math.round(w.wave_frequency ?? (wallShape === "wave" ? 2 : 1)))
                      );
                      const samples = wallShape === "straight" ? 1 : 32;
                      // Use wall centerline (not outer ±ht) so the floor stays tucked cleanly inside walls & rounded corners
                      for (let i = 0; i <= samples; i++) {
                        const t = i / samples;
                        let off = 0;
                        if (wallShape === "curve" || wallShape === "polygon") {
                          off = 4 * curveAmp * t * (1 - t);
                        } else if (wallShape === "s_curve" || wallShape === "wave") {
                          off = curveAmp * Math.sin(t * Math.PI * 2 * freq);
                        }
                        const px = w.x1 + t * dx + nx * off;
                        const pz = w.z1 + t * dz + nz * off;
                        minX = Math.min(minX, px);
                        maxX = Math.max(maxX, px);
                        minZ = Math.min(minZ, pz);
                        maxZ = Math.max(maxZ, pz);
                      }
                    }
                    const wallW = maxX - minX;
                    const wallD = maxZ - minZ;
                    updateActiveFloor({
                      x: Number(((minX + maxX) / 2).toFixed(3)),
                      z: Number(((minZ + maxZ) / 2).toFixed(3)),
                      width_m: wallW > 0.5 ? Number(wallW.toFixed(3)) : activeFloor.width_m,
                      depth_m: wallD > 0.5 ? Number(wallD.toFixed(3)) : activeFloor.depth_m,
                    });
                  } else {
                    updateActiveFloor({
                      x: Math.round((activeFloor.x ?? 0) / 0.5) * 0.5,
                      z: Math.round((activeFloor.z ?? 0) / 0.5) * 0.5,
                    });
                  }
                }}
              >
                Snap Floor to Walls (Exact Fit)
              </Button>
              <Button
                type="button"
                size="sm"
                variant="outline"
                className="h-7 w-full border-[#7ee85a]/40 text-[10px] text-[#7ee85a] hover:bg-[#7ee85a]/10"
                onClick={() => {
                  const nextY = Number(((activeFloor.y ?? 0) + 2.7).toFixed(2));
                  addExtraFloor({
                    ...activeFloor,
                    id: `floor-lvl-${Date.now()}`,
                    name: `Floor ${allFloors.length + 1}`,
                    y: nextY,
                    hidden: false,
                    cutouts: [],
                  });
                }}
              >
                + Upper Level Above (+2.7 m)
              </Button>
            </div>
          </CollapsibleSection>

          {/* 3. Shape, Cutouts & Pattern */}
          <CollapsibleSection title="Shape, Cutouts & Pattern" storageKey="inspector_floor_shape" defaultOpen>
            <div className="space-y-1.5 border-b border-white/10 pb-2">
              <span className={`block ${SUB_HEADER}`}>Shape</span>
              <div className="grid grid-cols-2 gap-1">
                {(
                  [
                    { id: "rect", label: "Rectangular" },
                    { id: "curved", label: "Curved / Spiral" },
                  ] as const
                ).map((opt) => {
                  const isActive = (activeFloor.floor_shape ?? "rect") === opt.id;
                  return (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() =>
                        updateActiveFloor({
                          floor_shape: opt.id,
                          ...(opt.id === "curved"
                            ? {
                                curve_deg: activeFloor.curve_deg ?? 90,
                                curve_inner_radius_m: activeFloor.curve_inner_radius_m ?? 2.0,
                                curve_width_m: activeFloor.curve_width_m ?? 3.0,
                                curve_rise_m: activeFloor.curve_rise_m ?? 0,
                              }
                            : {}),
                        })
                      }
                      className={`rounded border px-2 py-1 text-[10px] ${
                        isActive
                          ? "border-[#7ee85a] bg-[#7ee85a] font-semibold text-[#000001]"
                          : "border-white/10 hover:bg-secondary"
                      }`}
                    >
                      {opt.label}
                    </button>
                  );
                })}
              </div>

              {(activeFloor.floor_shape ?? "rect") === "curved" && (
                <div className="space-y-2 pt-1.5">
                  <div className="space-y-1">
                    <div className="flex items-center justify-between gap-2">
                      <span className={CTRL_LABEL}>
                        Curve / Sweep Angle{shiftHeld ? " (Fine 0.1°)" : ""}
                      </span>
                      <input
                        type="number"
                        min={-360}
                        max={360}
                        step={shiftHeld ? 0.1 : 0.5}
                        value={Number((activeFloor.curve_deg ?? 90).toFixed(1))}
                        onChange={(e) => {
                          const v = Number(e.target.value);
                          if (Number.isFinite(v)) {
                            updateActiveFloor({ curve_deg: Math.max(-360, Math.min(360, v)) });
                          }
                        }}
                        aria-label="Sweep angle in degrees"
                        className="h-6 w-16 rounded border border-white/15 bg-background px-1.5 text-right text-[10px] text-foreground outline-none focus:border-[#7ee85a]"
                      />
                    </div>
                    <input
                      type="range"
                      min={-360}
                      max={360}
                      step={shiftHeld ? 0.1 : 1}
                      value={activeFloor.curve_deg ?? 90}
                      onChange={(e) => updateActiveFloor({ curve_deg: Number(e.target.value) })}
                      className="w-full accent-[#7ee85a]"
                    />
                    <div className="grid grid-cols-4 gap-1">
                      {[45, 90, 180, 360].map((deg) => (
                        <button
                          key={deg}
                          type="button"
                          onClick={() => updateActiveFloor({ curve_deg: deg })}
                          className={`rounded border px-1 py-0.5 text-[9px] ${
                            Math.round(activeFloor.curve_deg ?? 90) === deg
                              ? "border-[#7ee85a] bg-[#7ee85a]/15 text-[#7ee85a]"
                              : "border-white/10 text-muted-foreground hover:bg-secondary"
                          }`}
                        >
                          {deg}°
                        </button>
                      ))}
                    </div>
                  </div>

                  <div className="grid grid-cols-2 gap-2">
                    <label className="block space-y-0.5">
                      <div className={`flex items-center justify-between ${CTRL_LABEL}`}>
                        <span>Inner Radius</span>
                        <span>{(activeFloor.curve_inner_radius_m ?? 2.0).toFixed(2)}m</span>
                      </div>
                      <input
                        type="range"
                        min={0.2}
                        max={12}
                        step={0.05}
                        value={activeFloor.curve_inner_radius_m ?? 2.0}
                        onChange={(e) => updateActiveFloor({ curve_inner_radius_m: Number(e.target.value) })}
                        className="w-full accent-[#7ee85a]"
                      />
                    </label>
                    <label className="block space-y-0.5">
                      <div className={`flex items-center justify-between ${CTRL_LABEL}`}>
                        <span>Width</span>
                        <span>{(activeFloor.curve_width_m ?? 3.0).toFixed(2)}m</span>
                      </div>
                      <input
                        type="range"
                        min={0.3}
                        max={10}
                        step={0.05}
                        value={activeFloor.curve_width_m ?? 3.0}
                        onChange={(e) => updateActiveFloor({ curve_width_m: Number(e.target.value) })}
                        className="w-full accent-[#7ee85a]"
                      />
                    </label>
                  </div>

                  <div className="space-y-1.5">
                    <div className="space-y-0.5">
                      <div className="flex items-center justify-between">
                        <span className={CTRL_LABEL}>Straight Lead-In</span>
                        <div className="flex items-center gap-1.5">
                          <span className={CTRL_LABEL}>{(activeFloor.curve_lead_m ?? 0).toFixed(2)}m</span>
                          {(activeFloor.curve_lead_m ?? 0) > 0 && (
                            <button
                              type="button"
                              onClick={() => updateActiveFloor({ curve_lead_m: 0 })}
                              className="rounded border border-white/15 px-1 text-[9px] text-foreground hover:bg-secondary"
                            >
                              None
                            </button>
                          )}
                        </div>
                      </div>
                      <input
                        type="range"
                        min={0}
                        max={16}
                        step={0.05}
                        value={activeFloor.curve_lead_m ?? 0}
                        onChange={(e) => updateActiveFloor({ curve_lead_m: Number(e.target.value) })}
                        className="w-full accent-[#7ee85a]"
                      />
                    </div>

                    <div className="space-y-0.5">
                      <div className="flex items-center justify-between">
                        <span className={CTRL_LABEL}>Straight Lead-Out</span>
                        <div className="flex items-center gap-1.5">
                          <span className={CTRL_LABEL}>{(activeFloor.curve_tail_m ?? 0).toFixed(2)}m</span>
                          {(activeFloor.curve_tail_m ?? 0) > 0 && (
                            <button
                              type="button"
                              onClick={() => updateActiveFloor({ curve_tail_m: 0 })}
                              className="rounded border border-white/15 px-1 text-[9px] text-foreground hover:bg-secondary"
                            >
                              None
                            </button>
                          )}
                        </div>
                      </div>
                      <input
                        type="range"
                        min={0}
                        max={16}
                        step={0.05}
                        value={activeFloor.curve_tail_m ?? 0}
                        onChange={(e) => updateActiveFloor({ curve_tail_m: Number(e.target.value) })}
                        className="w-full accent-[#7ee85a]"
                      />
                    </div>
                  </div>

                  {allFloors.length > 1 && (
                    <div className="grid grid-cols-2 gap-2 border-t border-white/10 pt-2">
                      <label className="block space-y-0.5">
                        <span className={CTRL_LABEL}>Start Floor / Level</span>
                        <select
                          value=""
                          onChange={(e) => {
                            const target = allFloors.find((f) => f.id === e.target.value);
                            if (!target) return;
                            const nextY = Number((target.y ?? 0).toFixed(3));
                            updateActiveFloor({ y: nextY });
                          }}
                          className="w-full rounded border border-white/15 bg-black/40 px-1.5 py-1 text-[10px] text-foreground"
                        >
                          <option value="">Snap start ({(activeFloor.y ?? 0).toFixed(2)}m)</option>
                          {allFloors
                            .filter((f) => f.id !== activeFloor.id)
                            .map((f, idx) => (
                              <option key={f.id} value={f.id}>
                                {f.name || `Floor ${idx + 1}`} ({(f.y ?? 0).toFixed(2)}m)
                              </option>
                            ))}
                        </select>
                      </label>
                      <label className="block space-y-0.5">
                        <span className={CTRL_LABEL}>Connect To Floor</span>
                        <select
                          value=""
                          onChange={(e) => {
                            const target = allFloors.find((f) => f.id === e.target.value);
                            if (!target) return;
                            const startY = activeFloor.y ?? 0;
                            const diff = Number(((target.y ?? 0) - startY).toFixed(3));
                            updateActiveFloor({ curve_rise_m: diff, flip_v: false });
                          }}
                          className="w-full rounded border border-white/15 bg-black/40 px-1.5 py-1 text-[10px] text-foreground"
                        >
                          <option value="">
                            Pick target ({((activeFloor.y ?? 0) + (activeFloor.curve_rise_m ?? 0)).toFixed(2)}m)
                          </option>
                          {allFloors
                            .filter((f) => f.id !== activeFloor.id)
                            .map((f, idx) => (
                              <option key={f.id} value={f.id}>
                                {f.name || `Floor ${idx + 1}`} ({(f.y ?? 0).toFixed(2)}m)
                              </option>
                            ))}
                        </select>
                      </label>
                    </div>
                  )}

                  <div className="grid grid-cols-3 gap-1.5">
                    <label className="block space-y-0.5">
                      <span className={CTRL_LABEL}>Start Y (m)</span>
                      <input
                        type="number"
                        step={0.05}
                        value={Number((activeFloor.y ?? 0).toFixed(3))}
                        onChange={(e) => {
                          const v = parseFloat(e.target.value);
                          if (!Number.isNaN(v)) updateActiveFloor({ y: v });
                        }}
                        className="w-full rounded border border-white/15 bg-black/40 px-1.5 py-1 text-[11px] text-foreground"
                      />
                    </label>
                    <label className="block space-y-0.5">
                      <span className={CTRL_LABEL}>Rise / Drop</span>
                      <input
                        type="number"
                        step={0.05}
                        min={-12}
                        max={12}
                        value={Number((activeFloor.curve_rise_m ?? 0).toFixed(3))}
                        onChange={(e) => {
                          const v = parseFloat(e.target.value);
                          if (!Number.isNaN(v)) updateActiveFloor({ curve_rise_m: v, flip_v: false });
                        }}
                        className="w-full rounded border border-white/15 bg-black/40 px-1.5 py-1 text-[11px] text-foreground"
                      />
                    </label>
                    <label className="block space-y-0.5">
                      <span className={CTRL_LABEL}>End Y (m)</span>
                      <input
                        type="number"
                        step={0.05}
                        value={Number(((activeFloor.y ?? 0) + (activeFloor.curve_rise_m ?? 0)).toFixed(3))}
                        onChange={(e) => {
                          const v = parseFloat(e.target.value);
                          if (!Number.isNaN(v)) {
                            updateActiveFloor({
                              curve_rise_m: Number((v - (activeFloor.y ?? 0)).toFixed(3)),
                              flip_v: false,
                            });
                          }
                        }}
                        className="w-full rounded border border-white/15 bg-black/40 px-1.5 py-1 text-[11px] text-foreground"
                      />
                    </label>
                  </div>

                  <div className="space-y-0.5">
                    <div className="flex items-center justify-between">
                      <span className={CTRL_LABEL}>Spiral Rise / Slope</span>
                      <div className="flex items-center gap-1.5">
                        <span className={CTRL_LABEL}>{(activeFloor.curve_rise_m ?? 0).toFixed(2)}m</span>
                        {(activeFloor.curve_rise_m ?? 0) !== 0 && (
                          <button
                            type="button"
                            onClick={() => updateActiveFloor({ curve_rise_m: 0, flip_v: false })}
                            className="rounded border border-white/15 px-1 text-[9px] text-foreground hover:bg-secondary"
                          >
                            Flat
                          </button>
                        )}
                      </div>
                    </div>
                    <input
                      type="range"
                      min={-6}
                      max={6}
                      step={0.05}
                      value={activeFloor.curve_rise_m ?? 0}
                      onChange={(e) => updateActiveFloor({ curve_rise_m: Number(e.target.value), flip_v: false })}
                      className="w-full accent-[#7ee85a]"
                    />
                  </div>

                  <div className="space-y-1">
                    <span className={`block ${CTRL_LABEL}`}>Slope Ease</span>
                    <div className="grid grid-cols-3 gap-1">
                      {(
                        [
                          { id: "linear", label: "Linear" },
                          { id: "ease_in_out", label: "Ease In/Out" },
                          { id: "ease_out", label: "Ease Out" },
                        ] as const
                      ).map((opt) => {
                        const isActive = (activeFloor.curve_ease ?? "ease_in_out") === opt.id;
                        return (
                          <button
                            key={opt.id}
                            type="button"
                            onClick={() => updateActiveFloor({ curve_ease: opt.id })}
                            className={`rounded border px-1.5 py-1 text-[9px] ${
                              isActive
                                ? "border-[#7ee85a] bg-[#7ee85a]/15 font-medium text-[#7ee85a]"
                                : "border-white/10 text-muted-foreground hover:bg-secondary"
                            }`}
                          >
                            {opt.label}
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  <div className="space-y-2 border-t border-white/10 pt-2">
                    <span className={`block ${CTRL_LABEL}`}>Retaining / Side Walls</span>
                    <div className="grid grid-cols-4 gap-1">
                      {(
                        [
                          { id: "none", label: "None" },
                          { id: "inner", label: "Inner" },
                          { id: "outer", label: "Outer" },
                          { id: "both", label: "Both" },
                        ] as const
                      ).map((opt) => {
                        const isActive = (activeFloor.curve_walls ?? "none") === opt.id;
                        return (
                          <button
                            key={opt.id}
                            type="button"
                            onClick={() => updateActiveFloor({ curve_walls: opt.id })}
                            className={`rounded border px-1 py-1 text-[9px] ${
                              isActive
                                ? "border-[#7ee85a] bg-[#7ee85a]/15 font-medium text-[#7ee85a]"
                                : "border-white/10 text-muted-foreground hover:bg-secondary"
                            }`}
                          >
                            {opt.label}
                          </button>
                        );
                      })}
                    </div>

                    {(activeFloor.curve_walls ?? "none") !== "none" && (
                      <div className="space-y-2 pt-0.5">
                        <div className="grid grid-cols-2 gap-1">
                          {(
                            [
                              { id: "level_top", label: "Level Top (Retaining)" },
                              { id: "follow", label: "Follow Slope" },
                            ] as const
                          ).map((opt) => {
                            const isActive = (activeFloor.curve_wall_mode ?? "level_top") === opt.id;
                            return (
                              <button
                                key={opt.id}
                                type="button"
                                onClick={() => updateActiveFloor({ curve_wall_mode: opt.id })}
                                className={`rounded border px-1.5 py-1 text-[9px] ${
                                  isActive
                                    ? "border-[#7ee85a] bg-[#7ee85a]/15 font-medium text-[#7ee85a]"
                                    : "border-white/10 text-muted-foreground hover:bg-secondary"
                                }`}
                              >
                                {opt.label}
                              </button>
                            );
                          })}
                        </div>

                        <div className="grid grid-cols-[1fr_1fr_auto] items-end gap-2">
                          <label className="block space-y-0.5">
                            <div className={`flex items-center justify-between ${CTRL_LABEL}`}>
                              <span>Height</span>
                              <span>{(activeFloor.curve_wall_height_m ?? 1.0).toFixed(2)}m</span>
                            </div>
                            <input
                              type="range"
                              min={-4}
                              max={8}
                              step={0.05}
                              value={activeFloor.curve_wall_height_m ?? 1.0}
                              onChange={(e) =>
                                updateActiveFloor({ curve_wall_height_m: Number(e.target.value) })
                              }
                              className="w-full accent-[#7ee85a]"
                            />
                          </label>
                          <label className="block space-y-0.5">
                            <div className={`flex items-center justify-between ${CTRL_LABEL}`}>
                              <span>Thick</span>
                              <span>{(activeFloor.curve_wall_thickness_m ?? 0.18).toFixed(2)}m</span>
                            </div>
                            <input
                              type="range"
                              min={0.06}
                              max={2.0}
                              step={0.02}
                              value={activeFloor.curve_wall_thickness_m ?? 0.18}
                              onChange={(e) =>
                                updateActiveFloor({ curve_wall_thickness_m: Number(e.target.value) })
                              }
                              className="w-full accent-[#7ee85a]"
                            />
                          </label>
                          <input
                            type="color"
                            value={activeFloor.curve_wall_color || "#8f857b"}
                            onChange={(e) => updateActiveFloor({ curve_wall_color: e.target.value })}
                            className="h-6 w-7 cursor-pointer rounded border border-white/15 bg-black/40 p-0.5"
                            title="Wall color"
                          />
                        </div>
                      </div>
                    )}
                  </div>

                  <div className="space-y-1.5 border-t border-white/10 pt-2">
                    <div className="flex items-center justify-between">
                      <span className={CTRL_LABEL}>Rotate Floor</span>
                      <span className={CTRL_LABEL}>{Math.round(activeFloor.rotation_y_deg ?? 0)}°</span>
                    </div>
                    <input
                      type="range"
                      min={0}
                      max={360}
                      step={1}
                      value={((activeFloor.rotation_y_deg ?? 0) % 360 + 360) % 360}
                      onChange={(e) => updateActiveFloor({ rotation_y_deg: Number(e.target.value) })}
                      className="w-full accent-[#7ee85a]"
                    />
                    <div className="grid grid-cols-4 gap-1">
                      <button
                        type="button"
                        onClick={() =>
                          updateActiveFloor({
                            rotation_y_deg: ((activeFloor.rotation_y_deg ?? 0) - 90 + 360) % 360,
                          })
                        }
                        className="rounded border border-white/10 px-1 py-0.5 text-[9px] text-muted-foreground hover:bg-secondary"
                      >
                        -90°
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          updateActiveFloor({
                            rotation_y_deg: ((activeFloor.rotation_y_deg ?? 0) + 90) % 360,
                          })
                        }
                        className="rounded border border-white/10 px-1 py-0.5 text-[9px] text-muted-foreground hover:bg-secondary"
                      >
                        +90°
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          updateActiveFloor({
                            flip_h: !activeFloor.flip_h,
                          })
                        }
                        className={`rounded border px-1 py-0.5 text-[9px] ${
                          activeFloor.flip_h
                            ? "border-[#7ee85a] bg-[#7ee85a]/15 text-[#7ee85a]"
                            : "border-white/10 text-muted-foreground hover:bg-secondary"
                        }`}
                      >
                        Flip L/R
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          updateActiveFloor({
                            curve_rise_m: -Number(((activeFloor.curve_rise_m ?? 0) * (activeFloor.flip_v ? -1 : 1)).toFixed(3)),
                            flip_v: false,
                          })
                        }
                        className={`rounded border px-1 py-0.5 text-[9px] ${
                          activeFloor.flip_v
                            ? "border-[#7ee85a] bg-[#7ee85a]/15 text-[#7ee85a]"
                            : "border-white/10 text-muted-foreground hover:bg-secondary"
                        }`}
                      >
                        Flip Slope
                      </button>
                    </div>
                  </div>
                </div>
              )}
            </div>

            <div className="space-y-1.5">
              <span className={`block ${SUB_HEADER}`}>Pattern</span>
              <div className="grid grid-cols-3 gap-1">
                {PATTERNS.map((p) => (
                  <button
                    key={p.id}
                    type="button"
                    onClick={() => updateActiveFloor({ pattern: p.id })}
                    className={`rounded border px-1.5 py-1 text-[10px] ${
                      activeFloor.pattern === p.id
                        ? "border-[#7ee85a] bg-[#7ee85a] font-semibold text-[#000001]"
                        : "border-white/10 hover:bg-secondary"
                    }`}
                  >
                    {p.label}
                  </button>
                ))}
              </div>
            </div>

            {(() => {
              const maxR = Number((Math.min(activeFloor.width_m ?? 8, activeFloor.depth_m ?? 8) / 2).toFixed(2));
              const baseR = Math.min(maxR, Math.max(0, activeFloor.corner_radius_m ?? 0));
              const radii: [number, number, number, number] = activeFloor.corner_radii_m
                ? [
                    Math.min(maxR, Math.max(0, activeFloor.corner_radii_m[0] ?? 0)),
                    Math.min(maxR, Math.max(0, activeFloor.corner_radii_m[1] ?? 0)),
                    Math.min(maxR, Math.max(0, activeFloor.corner_radii_m[2] ?? 0)),
                    Math.min(maxR, Math.max(0, activeFloor.corner_radii_m[3] ?? 0)),
                  ]
                : [baseR, baseR, baseR, baseR];
              const edges: [number, number, number, number] = activeFloor.edge_curves_m
                ? [
                    activeFloor.edge_curves_m[0] ?? 0,
                    activeFloor.edge_curves_m[1] ?? 0,
                    activeFloor.edge_curves_m[2] ?? 0,
                    activeFloor.edge_curves_m[3] ?? 0,
                  ]
                : [0, 0, 0, 0];
              const hasAnyCurve = radii.some((v) => v > 0) || edges.some((v) => Math.abs(v) > 0.005);

              return (
                <div className="space-y-1.5 border-t border-white/10 pt-2">
                  <div className="flex items-center justify-between">
                    <span className={SUB_HEADER}>Corner Curve (All)</span>
                    <div className="flex items-center gap-1.5 text-[10px] text-muted-foreground">
                      <span>{baseR.toFixed(2)} m</span>
                      {hasAnyCurve && (
                        <button
                          type="button"
                          onClick={() =>
                            updateActiveFloor({
                              corner_radius_m: 0,
                              corner_radii_m: [0, 0, 0, 0],
                              edge_curves_m: [0, 0, 0, 0],
                            })
                          }
                          className="rounded border border-white/15 px-1 text-[9px] text-foreground hover:bg-secondary"
                        >
                          Reset
                        </button>
                      )}
                    </div>
                  </div>
                  <input
                    type="range"
                    min={0}
                    max={maxR}
                    step={0.01}
                    value={baseR}
                    onChange={(e) => {
                      const next = Number(e.target.value);
                      updateActiveFloor({
                        corner_radius_m: next,
                        corner_radii_m: [next, next, next, next],
                      });
                    }}
                    className="w-full accent-[#7ee85a]"
                  />

                  <CollapsibleSection title="Per-Corner Radius" defaultOpen={false}>
                    <div className="grid grid-cols-2 gap-2">
                      {(["Top Left", "Top Right", "Bottom Right", "Bottom Left"] as const).map((label, idx) => (
                        <label key={label} className="block space-y-0.5">
                          <div className={`flex items-center justify-between ${CTRL_LABEL}`}>
                            <span>{label}</span>
                            <span>{radii[idx].toFixed(2)}m</span>
                          </div>
                          <input
                            type="range"
                            min={0}
                            max={maxR}
                            step={0.01}
                            value={radii[idx]}
                            onChange={(e) => {
                              const next: [number, number, number, number] = [...radii] as [number, number, number, number];
                              next[idx] = Number(e.target.value);
                              updateActiveFloor({ corner_radii_m: next });
                            }}
                            className="w-full accent-[#7ee85a]"
                          />
                        </label>
                      ))}
                    </div>
                  </CollapsibleSection>

                  <CollapsibleSection title="Edge Curves (Match Wall)" defaultOpen={false}>
                    <div className="space-y-2">
                      <button
                        type="button"
                        onClick={() => {
                          const fx = activeFloor.x ?? 0;
                          const fz = activeFloor.z ?? 0;
                          const hw = (activeFloor.width_m ?? 8) / 2;
                          const hd = (activeFloor.depth_m ?? 8) / 2;
                          const edgeCenters: [number, number][] = [
                            [fx, fz - hd], // Back (-Z)
                            [fx + hw, fz], // Right (+X)
                            [fx, fz + hd], // Front (+Z)
                            [fx - hw, fz], // Left (-X)
                          ];
                          const next: [number, number, number, number] = [...edges] as [
                            number,
                            number,
                            number,
                            number,
                          ];
                          const curvedWalls = scene.walls.filter(
                            (w) => (w.shape || "straight") !== "straight" && Math.abs(w.curve_m ?? 0) >= 0.01
                          );
                          let matched = false;
                          edgeCenters.forEach(([ex, ez], idx) => {
                            let bestWall: (typeof curvedWalls)[number] | null = null;
                            let bestDist = 2.0;
                            for (const w of curvedWalls) {
                              const mx = (w.x1 + w.x2) / 2;
                              const mz = (w.z1 + w.z2) / 2;
                              const d = Math.hypot(mx - ex, mz - ez);
                              if (d < bestDist) {
                                bestDist = d;
                                bestWall = w;
                              }
                            }
                            if (bestWall) {
                              next[idx] = Number((bestWall.curve_m ?? 0).toFixed(3));
                              matched = true;
                            }
                          });
                          if (matched) {
                            updateActiveFloor({ edge_curves_m: next });
                          }
                        }}
                        className="flex h-8 w-full items-center justify-center rounded-md border border-[#7ee85a]/50 bg-[#7ee85a]/10 px-3 text-[11px] font-semibold text-[#7ee85a] transition hover:bg-[#7ee85a] hover:text-[#000001]"
                      >
                        Match curvature of the wall
                      </button>
                      {(["Back Edge (-Z)", "Right Edge (+X)", "Front Edge (+Z)", "Left Edge (-X)"] as const).map(
                        (label, idx) => (
                          <label key={label} className="block space-y-0.5">
                            <div className={`flex items-center justify-between ${CTRL_LABEL}`}>
                              <span>{label}</span>
                              <span>{edges[idx].toFixed(2)}m</span>
                            </div>
                            <input
                              type="range"
                              min={-3}
                              max={3}
                              step={0.01}
                              value={edges[idx]}
                              onChange={(e) => {
                                const next: [number, number, number, number] = [...edges] as [
                                  number,
                                  number,
                                  number,
                                  number,
                                ];
                                next[idx] = Number(e.target.value);
                                updateActiveFloor({ edge_curves_m: next });
                              }}
                              className="w-full accent-[#7ee85a]"
                            />
                          </label>
                        )
                      )}
                    </div>
                  </CollapsibleSection>
                </div>
              );
            })()}

            <div className="border-t border-white/10 pt-2">
              <CollapsibleSection
                title="Floor Cutouts"
                defaultOpen
                badge={
                  <span className="ml-auto rounded bg-white/10 px-1.5 py-0.5 text-[9px] text-muted-foreground">
                    {(activeFloor.cutouts || []).length}
                  </span>
                }
                headerAction={
                  <button
                    type="button"
                    onClick={() => {
                      const existing = activeFloor.cutouts || [];
                      updateActiveFloor({
                        cutouts: [
                          ...existing,
                          {
                            id: `cut-${Date.now()}`,
                            x: 0,
                            z: 0,
                            width_m: 1.2,
                            depth_m: 2.8,
                            shape: "rect",
                          },
                        ],
                      });
                    }}
                    className="rounded border border-[#7ee85a]/50 bg-[#7ee85a]/10 px-1.5 py-0.5 text-[10px] font-medium text-[#7ee85a] hover:bg-[#7ee85a]/20"
                  >
                    + Cutout
                  </button>
                }
              >
                <div className="grid grid-cols-2 gap-1.5 pb-1">
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    className="h-7 text-[10px]"
                    onClick={() => {
                      const existing = activeFloor.cutouts || [];
                      updateActiveFloor({
                        cutouts: [
                          ...existing,
                          { id: `cut-${Date.now()}`, x: 0, z: 0, width_m: 1.2, depth_m: 2.8, shape: "rect" },
                        ],
                      });
                    }}
                  >
                    + Square Gap
                  </Button>
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    className="h-7 border-[#7ee85a]/40 text-[10px] text-[#7ee85a] hover:bg-[#7ee85a]/10"
                    onClick={() => {
                      const existing = activeFloor.cutouts || [];
                      updateActiveFloor({
                        cutouts: [
                          ...existing,
                          { id: `cut-${Date.now()}`, x: 0, z: 0, width_m: 2.0, depth_m: 2.0, shape: "circle" },
                        ],
                      });
                    }}
                  >
                    + Circle Gap
                  </Button>
                </div>
                {(activeFloor.cutouts || []).map((cut, idx) => (
                  <div key={cut.id} className="space-y-1.5 rounded border border-white/10 bg-background/50 p-2">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-[10px] font-medium text-foreground/80">Gap {idx + 1}</span>
                      <div className="ml-auto flex items-center gap-1">
                        {(["rect", "circle"] as const).map((sh) => {
                          const activeShape = (cut.shape || "rect") === sh;
                          return (
                            <button
                              key={sh}
                              type="button"
                              onClick={() =>
                                updateActiveFloor({
                                  cutouts: (activeFloor.cutouts || []).map((c) =>
                                    c.id === cut.id ? { ...c, shape: sh } : c
                                  ),
                                })
                              }
                              className={`rounded border px-1.5 py-0.5 text-[9px] font-medium transition ${
                                activeShape
                                  ? "border-[#7ee85a]/60 bg-[#7ee85a]/15 text-[#7ee85a]"
                                  : "border-white/10 text-muted-foreground hover:bg-secondary"
                              }`}
                            >
                              {sh === "rect" ? "Square" : "Circle"}
                            </button>
                          );
                        })}
                      </div>
                      <Button
                        type="button"
                        size="icon"
                        variant="ghost"
                        title="Delete cutout"
                        className="h-5 w-5 text-destructive"
                        onClick={() =>
                          updateActiveFloor({
                            cutouts: (activeFloor.cutouts || []).filter((c) => c.id !== cut.id),
                          })
                        }
                      >
                        <Trash2 className="h-3 w-3" />
                      </Button>
                    </div>
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      className="h-6 w-full border-sky-400/40 text-[9px] text-sky-300 hover:bg-sky-400/10"
                      onClick={() => {
                        const cx = (activeFloor.x ?? 0) + cut.x;
                        const cy = activeFloor.y ?? 0;
                        const cz = (activeFloor.z ?? 0) + cut.z;
                        const nearbyStair = [...scene.furniture]
                          .filter((f) => f.shape === "stairs")
                          .sort((a, b) => {
                            const da = Math.hypot(a.x - cx, a.z - cz) + Math.abs(a.y + a.height_m - cy) * 2;
                            const db = Math.hypot(b.x - cx, b.z - cz) + Math.abs(b.y + b.height_m - cy) * 2;
                            return da - db;
                          })[0];
                        const matchedStyle = nearbyStair?.stair_rail_style || "metal";
                        const matchedH = nearbyStair
                          ? Math.max(0.6, Math.min(1.4, nearbyStair.stair_rail_height_m ?? 0.95))
                          : 0.95;
                        const openRot =
                          nearbyStair && Math.abs(nearbyStair.stair_curve_deg ?? 0) >= 1
                            ? Math.round(
                                (nearbyStair.rotation_y_deg ?? 0) +
                                  (nearbyStair.stair_start_deg ?? 0) +
                                  (nearbyStair.stair_curve_deg ?? 0) +
                                  (nearbyStair.top_step_rotate_deg ?? 0) +
                                  180
                              )
                            : nearbyStair?.rotation_y_deg ?? 0;
                        addDivider({
                          id: `div-ring-${Date.now()}`,
                          label: `Cutout Ring ${idx + 1}`,
                          x: cx,
                          y: cy,
                          z: cz,
                          width_m: cut.width_m,
                          height_m: matchedH,
                          thickness_m: matchedStyle === "glass" ? 0.03 : matchedStyle === "metal" ? 0.04 : 0.08,
                          rotation_y_deg: openRot,
                          color: matchedStyle === "glass" ? "#bae6fd" : matchedStyle === "wood" ? "#9a6b3e" : "#334155",
                          opacity: matchedStyle === "glass" ? 0.35 : 1,
                          material_style: matchedStyle,
                          curve_deg: 270,
                          curve_radius_m: Number((cut.width_m / 2).toFixed(2)),
                          curve_radius_z_m: Number((cut.depth_m / 2).toFixed(2)),
                        });
                      }}
                    >
                      + Open Cylinder Around Cutout
                    </Button>
                    <div className="grid grid-cols-2 gap-1.5">
                      <NumInput
                        label="X"
                        value={cut.x}
                        step={0.1}
                        onChange={(v) =>
                          updateActiveFloor({
                            cutouts: (activeFloor.cutouts || []).map((c) =>
                              c.id === cut.id ? { ...c, x: v } : c
                            ),
                          })
                        }
                      />
                      <NumInput
                        label="Z"
                        value={cut.z}
                        step={0.1}
                        onChange={(v) =>
                          updateActiveFloor({
                            cutouts: (activeFloor.cutouts || []).map((c) =>
                              c.id === cut.id ? { ...c, z: v } : c
                            ),
                          })
                        }
                      />
                      <NumInput
                        label="Width"
                        value={cut.width_m}
                        step={0.1}
                        min={0.2}
                        onChange={(v) =>
                          updateActiveFloor({
                            cutouts: (activeFloor.cutouts || []).map((c) =>
                              c.id === cut.id ? { ...c, width_m: Math.max(0.2, v) } : c
                            ),
                          })
                        }
                      />
                      <NumInput
                        label="Depth"
                        value={cut.depth_m}
                        step={0.1}
                        min={0.2}
                        onChange={(v) =>
                          updateActiveFloor({
                            cutouts: (activeFloor.cutouts || []).map((c) =>
                              c.id === cut.id ? { ...c, depth_m: Math.max(0.2, v) } : c
                            ),
                          })
                        }
                      />
                    </div>
                  </div>
                ))}
              </CollapsibleSection>
            </div>

            <CollapsibleSection title="Plank Size (Patterns)" defaultOpen={false}>
              <div className="grid grid-cols-[1fr_auto_1fr] items-end gap-1.5">
                <NumInput
                  label="Width (m)"
                  value={activeFloor.plank_width_m}
                  step={0.02}
                  min={0.05}
                  onChange={(v) => {
                    const nextW = Math.max(0.05, v);
                    if (linkPlanks && activeFloor.plank_width_m > 0) {
                      const ratio = activeFloor.plank_length_m / activeFloor.plank_width_m;
                      updateActiveFloor({
                        plank_width_m: nextW,
                        plank_length_m: Math.max(0.1, Number((nextW * ratio).toFixed(3))),
                      });
                    } else {
                      updateActiveFloor({ plank_width_m: nextW });
                    }
                  }}
                />
                <button
                  type="button"
                  onClick={() => setLinkPlanks((v) => !v)}
                  aria-label={linkPlanks ? "Unlink plank proportions" : "Link plank proportions"}
                  title={linkPlanks ? "Unlink plank proportions" : "Link plank proportions"}
                  className={`mb-0.5 flex h-8 w-8 items-center justify-center rounded border transition ${
                    linkPlanks
                      ? "border-[#7ee85a]/60 bg-[#7ee85a]/15 text-[#7ee85a]"
                      : "border-white/15 text-muted-foreground hover:bg-secondary"
                  }`}
                >
                  {linkPlanks ? <Link2 className="h-3.5 w-3.5" /> : <Unlink2 className="h-3.5 w-3.5" />}
                </button>
                <NumInput
                  label="Length (m)"
                  value={activeFloor.plank_length_m}
                  step={0.01}
                  min={0.1}
                  onChange={(v) => {
                    const nextL = Math.max(0.1, v);
                    if (linkPlanks && activeFloor.plank_length_m > 0) {
                      const ratio = activeFloor.plank_width_m / activeFloor.plank_length_m;
                      updateActiveFloor({
                        plank_length_m: nextL,
                        plank_width_m: Math.max(0.05, Number((nextL * ratio).toFixed(3))),
                      });
                    } else {
                      updateActiveFloor({ plank_length_m: nextL });
                    }
                  }}
                />
              </div>
            </CollapsibleSection>
          </CollapsibleSection>

          {/* 4. Surfaces & Tint (Always at the bottom) */}
          <CollapsibleSection title="Surfaces & Tint" storageKey="inspector_surfaces" defaultOpen>
            {(["top", "bottom"] as const).map((side) => {
              const label = side === "top" ? "Top (Walkable Floor)" : "Bottom (Underside / Ceiling)";
              const colorKey = side === "top" ? "base_color" : "bottom_color";
              const texKey = side === "top" ? "albedo_url" : "bottom_texture_url";
              const transformKey =
                side === "top" ? "top_texture_transform" : "bottom_texture_transform";
              const currentColor =
                side === "top"
                  ? activeFloor.base_color || "#b8956a"
                  : activeFloor.bottom_color || "#f5f5f4";
              const currentTex = activeFloor[texKey];
              const currentTransform = activeFloor[transformKey];
              return (
                <div
                  key={side}
                  className={`space-y-1.5 ${side === "bottom" ? "border-t border-white/10 pt-2" : ""}`}
                >
                  <div className="flex items-center justify-between">
                    <span className={SUB_HEADER}>{label}</span>
                    <input
                      type="color"
                      value={currentColor}
                      onChange={(e) => updateActiveFloor({ [colorKey]: e.target.value })}
                      className="h-5 w-8 cursor-pointer rounded border"
                    />
                  </div>
                  <div className="flex items-center gap-1.5">
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      className="h-7 flex-1 text-[10px]"
                      onClick={() =>
                        openMaterialPicker({ kind: "floor", id: activeFloor.id, side })
                      }
                    >
                      {currentTex
                        ? `Change ${side === "top" ? "Top" : "Bottom"} Texture (Materials)`
                        : `Select ${side === "top" ? "Top" : "Bottom"} from Materials`}
                    </Button>
                    {currentTex && (
                      <Button
                        type="button"
                        size="icon"
                        variant="ghost"
                        title={`Remove ${side} texture`}
                        className="h-7 w-7 shrink-0 text-destructive"
                        onClick={() =>
                          updateActiveFloor({
                            [texKey]: null,
                            [transformKey]: undefined,
                          })
                        }
                      >
                        <Trash2 className="h-3 w-3" />
                      </Button>
                    )}
                  </div>
                  {currentTex && (
                    <TextureTransformControls
                      label={`${side === "top" ? "Top" : "Bottom"} Texture Transform`}
                      value={currentTransform}
                      onChange={(next) => updateActiveFloor({ [transformKey]: next })}
                      onReset={() => updateActiveFloor({ [transformKey]: undefined })}
                    />
                  )}
                </div>
              );
            })}

            <p className={HINT_TEXT}>
              To upload a new texture image, use <strong>Upload Asset</strong> in the Textures &amp; Materials panel.
            </p>

            {/* Wood tone presets & Tint colors at the bottom */}
            <div className="space-y-2 border-t border-white/10 pt-2">
              <div className="space-y-1">
                <span className={`block ${SUB_HEADER}`}>Wood Tones</span>
                <div className="flex flex-wrap gap-1.5">
                  {[
                    { label: "Default (Original)", color: "#ffffff", isDefault: true },
                    { label: "Oxi White", color: "#e8e2d8" },
                    { label: "Natural Oak", color: "#c9a87d" },
                    { label: "Honey", color: "#d49a52" },
                    { label: "Walnut", color: "#8c6244" },
                    { label: "Smoked", color: "#6e655d" },
                    { label: "Ebony", color: "#3d3835" },
                  ].map((tone) => (
                    <button
                      key={tone.label}
                      type="button"
                      title={tone.label}
                      onClick={() => updateActiveFloor({ base_color: tone.color })}
                      className={`relative h-6 w-6 rounded-full border transition ${
                        activeFloor.base_color.toLowerCase() === tone.color
                          ? "scale-110 border-[#7ee85a] ring-1 ring-[#7ee85a]"
                          : "border-white/25"
                      }`}
                      style={{ backgroundColor: tone.color }}
                    >
                      {tone.isDefault && (
                        <span className="sr-only">Default</span>
                      )}
                    </button>
                  ))}
                </div>
              </div>
              <div className="grid grid-cols-2 gap-2 text-[11px]">
                <label className="flex items-center justify-between">
                  <span className={CTRL_LABEL}>Base Tint</span>
                  <input
                    type="color"
                    value={activeFloor.base_color}
                    onChange={(e) => updateActiveFloor({ base_color: e.target.value })}
                    className="h-6 w-8 cursor-pointer rounded border"
                  />
                </label>
                <label className="flex items-center justify-between">
                  <span className={CTRL_LABEL}>Grout Tint</span>
                  <input
                    type="color"
                    value={activeFloor.grout_color}
                    onChange={(e) => updateActiveFloor({ grout_color: e.target.value })}
                    className="h-6 w-8 cursor-pointer rounded border"
                  />
                </label>
              </div>
            </div>
          </CollapsibleSection>
        </div>
      )}
      {matPickerTarget && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4"
          onClick={() => setMatPickerTarget(null)}
        >
          <div
            className="w-full max-w-sm rounded-lg border border-white/15 bg-[#121614] p-3 text-white shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="mb-2 flex items-center justify-between">
              <span className="text-xs font-semibold">
                {matPickerTarget.kind === "floor"
                  ? `Select ${matPickerTarget.side === "top" ? "Top Floor" : "Bottom Underside"} Material`
                  : "Select Surface Material"}
              </span>
              <button
                type="button"
                onClick={() => setMatPickerTarget(null)}
                className="rounded px-1.5 py-0.5 text-xs text-white/70 hover:bg-white/10"
              >
                ✕
              </button>
            </div>
            {pickerLoading ? (
              <p className="py-6 text-center text-xs text-white/60">Loading Materials library…</p>
            ) : pickerMaterials.length === 0 ? (
              <p className="py-6 text-center text-xs text-white/60">
                No saved materials yet. Upload one via <strong>Textures &amp; Materials → Upload Asset</strong>.
              </p>
            ) : (
              <div className="grid max-h-64 grid-cols-2 gap-1.5 overflow-y-auto pr-1">
                {pickerMaterials.map((m) => (
                  <button
                    key={m.id}
                    type="button"
                    onClick={() => {
                      if (matPickerTarget.kind === "floor") {
                        const isTop = matPickerTarget.side === "top";
                        updateFloorById(matPickerTarget.id, {
                          [isTop ? "albedo_url" : "bottom_texture_url"]: m.albedo_url ?? null,
                          [isTop ? "base_color" : "bottom_color"]: m.albedo_url
                            ? "#ffffff"
                            : m.base_color || "#b8956a",
                        });
                      } else if (matPickerTarget.kind === "stairs") {
                        const isTop = matPickerTarget.side === "top";
                        updateFurniture(matPickerTarget.id, {
                          [isTop ? "stair_texture_url" : "stair_bottom_texture_url"]:
                            m.albedo_url ?? null,
                          ...(isTop
                            ? { stair_material: "default", color: m.albedo_url ? "#ffffff" : m.base_color || "#b8956a" }
                            : { stair_bottom_color: m.albedo_url ? "#ffffff" : m.base_color || "#b8956a" }),
                        });
                      } else {
                        updateDivider(matPickerTarget.id, {
                          texture_url: m.albedo_url ?? null,
                          color: m.albedo_url ? "#ffffff" : m.base_color || "#e2e8f0",
                          material_style: "default",
                          opacity: 1,
                        });
                      }
                      setMatPickerTarget(null);
                    }}
                    className="flex items-center gap-2 rounded border border-white/10 bg-white/5 p-1.5 text-left hover:border-[#7ee85a]/60 hover:bg-[#7ee85a]/10"
                  >
                    {m.albedo_url ? (
                      <img
                        src={m.albedo_url}
                        alt={m.name}
                        className="h-7 w-7 shrink-0 rounded border border-white/20 object-cover"
                      />
                    ) : (
                      <span
                        className="h-7 w-7 shrink-0 rounded border border-white/20"
                        style={{ backgroundColor: m.base_color || "#b8956a" }}
                      />
                    )}
                    <span className="truncate text-[10px] font-medium">{m.name}</span>
                  </button>
                ))}
              </div>
            )}
          </div>
        </div>
      )}
    </aside>
  );
}
