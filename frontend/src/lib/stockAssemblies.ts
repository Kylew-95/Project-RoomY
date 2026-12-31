/**
 * Multi-part stock architectural assemblies for RoomY Studio.
 *
 * Replaces placeholder solid boxes for complex assets (Tower Core, Elevator
 * Shaft, Penthouse Room, Skybridge, Pergola, Sofa, Dining Table, Bed, etc.)
 * with real, editable walls (with doorways/windows), floor slabs, and
 * grouped furniture pieces users can walk inside and customize.
 */

import type { FlooringConfig, FurnitureItem, Wall } from "./types";

export interface StockAssemblyResult {
  name: string;
  walls: Wall[];
  floorings: FlooringConfig[];
  furniture: FurnitureItem[];
}

const uid = (prefix: string) => `${prefix}-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;

const part = (
  prefix: string,
  name: string,
  x: number,
  y: number,
  z: number,
  width_m: number,
  depth_m: number,
  height_m: number,
  color: string
): FurnitureItem => ({
  id: uid(prefix),
  name,
  shape: "box",
  x,
  y,
  z,
  width_m,
  depth_m,
  height_m,
  rotation_y_deg: 0,
  flip_h: false,
  flip_v: false,
  color,
  category: "stock",
});

/** Create a walk-in 6×6m Tower Core using 4 real walls with a doorway and a floor slab. */
export function buildTowerCore(): StockAssemblyResult {
  const h = 3.2;
  const t = 0.24;
  return {
    name: "Tower Core",
    walls: [
      { id: uid("w"), name: "Core North", x1: -3, z1: -3, x2: 3, z2: -3, y: 0, height_m: h, thickness_m: t, color: "#94a3b8", openings: [] },
      { id: uid("w"), name: "Core East", x1: 3, z1: -3, x2: 3, z2: 3, y: 0, height_m: h, thickness_m: t, color: "#94a3b8", openings: [] },
      { id: uid("w"), name: "Core West", x1: -3, z1: 3, x2: -3, z2: -3, y: 0, height_m: h, thickness_m: t, color: "#94a3b8", openings: [] },
      {
        id: uid("w"),
        name: "Core Entry",
        x1: -3,
        z1: 3,
        x2: 3,
        z2: 3,
        y: 0,
        height_m: h,
        thickness_m: t,
        color: "#94a3b8",
        openings: [{ id: uid("op"), type: "door", offset_m: 2.3, width_m: 1.4, height_m: 2.2, sill_height_m: 0 }],
      },
    ],
    floorings: [
      {
        id: uid("fl"),
        name: "Core Floor",
        x: 0,
        y: 0,
        z: 0,
        width_m: 6,
        depth_m: 6,
        thickness_m: 0.14,
        pattern: "grid",
        base_color: "#64748b",
        grout_color: "#475569",
        plank_width_m: 0.6,
        plank_length_m: 0.6,
        grout_width_m: 0.006,
        rotation_deg: 0,
        roughness: 0.75,
        metalness: 0.05,
      },
    ],
    furniture: [],
  };
}

/** Create an open-front walk-in Elevator Shaft (2.4×2.4m) with 3 walls and a floor slab. */
export function buildElevatorShaft(): StockAssemblyResult {
  const h = 3.2;
  const t = 0.18;
  return {
    name: "Elevator Shaft",
    walls: [
      { id: uid("w"), name: "Shaft Back", x1: -1.2, z1: -1.2, x2: 1.2, z2: -1.2, y: 0, height_m: h, thickness_m: t, color: "#475569", openings: [] },
      { id: uid("w"), name: "Shaft Left", x1: -1.2, z1: -1.2, x2: -1.2, z2: 1.2, y: 0, height_m: h, thickness_m: t, color: "#475569", openings: [] },
      { id: uid("w"), name: "Shaft Right", x1: 1.2, z1: -1.2, x2: 1.2, z2: 1.2, y: 0, height_m: h, thickness_m: t, color: "#475569", openings: [] },
      {
        id: uid("w"),
        name: "Shaft Door Wall",
        x1: -1.2,
        z1: 1.2,
        x2: 1.2,
        z2: 1.2,
        y: 0,
        height_m: h,
        thickness_m: t,
        color: "#64748b",
        openings: [{ id: uid("op"), type: "door", offset_m: 0.6, width_m: 1.2, height_m: 2.2, sill_height_m: 0, has_door: false }],
      },
    ],
    floorings: [
      {
        id: uid("fl"),
        name: "Shaft Floor",
        x: 0,
        y: 0,
        z: 0,
        width_m: 2.4,
        depth_m: 2.4,
        thickness_m: 0.12,
        pattern: "grid",
        base_color: "#334155",
        grout_color: "#1e293b",
        plank_width_m: 0.6,
        plank_length_m: 0.6,
        grout_width_m: 0.005,
        rotation_deg: 0,
        roughness: 0.6,
        metalness: 0.25,
      },
    ],
    furniture: [],
  };
}

/** Create a walk-in Skybridge with deck floor, windowed side walls, and overhead roof slab. */
export function buildSkybridge(): StockAssemblyResult {
  return {
    name: "Skybridge",
    walls: [
      {
        id: uid("w"),
        name: "Bridge North Side",
        x1: -4,
        z1: -1.3,
        x2: 4,
        z2: -1.3,
        y: 0,
        height_m: 2.6,
        thickness_m: 0.12,
        color: "#cbd5e1",
        openings: [
          { id: uid("op"), type: "window", offset_m: 0.5, width_m: 2.1, height_m: 1.5, sill_height_m: 0.85, grille: "grid" },
          { id: uid("op"), type: "window", offset_m: 2.95, width_m: 2.1, height_m: 1.5, sill_height_m: 0.85, grille: "grid" },
          { id: uid("op"), type: "window", offset_m: 5.4, width_m: 2.1, height_m: 1.5, sill_height_m: 0.85, grille: "grid" },
        ],
      },
      {
        id: uid("w"),
        name: "Bridge South Side",
        x1: -4,
        z1: 1.3,
        x2: 4,
        z2: 1.3,
        y: 0,
        height_m: 2.6,
        thickness_m: 0.12,
        color: "#cbd5e1",
        openings: [
          { id: uid("op"), type: "window", offset_m: 0.5, width_m: 2.1, height_m: 1.5, sill_height_m: 0.85, grille: "grid" },
          { id: uid("op"), type: "window", offset_m: 2.95, width_m: 2.1, height_m: 1.5, sill_height_m: 0.85, grille: "grid" },
          { id: uid("op"), type: "window", offset_m: 5.4, width_m: 2.1, height_m: 1.5, sill_height_m: 0.85, grille: "grid" },
        ],
      },
    ],
    floorings: [
      {
        id: uid("fl"),
        name: "Bridge Deck",
        x: 0,
        y: 0,
        z: 0,
        width_m: 8,
        depth_m: 2.6,
        thickness_m: 0.16,
        pattern: "straight",
        base_color: "#94a3b8",
        grout_color: "#64748b",
        plank_width_m: 0.4,
        plank_length_m: 1.2,
        grout_width_m: 0.005,
        rotation_deg: 0,
        roughness: 0.65,
        metalness: 0.2,
      },
      {
        id: uid("fl"),
        name: "Bridge Roof",
        x: 0,
        y: 2.6,
        z: 0,
        width_m: 8.2,
        depth_m: 2.8,
        thickness_m: 0.14,
        pattern: "roof_metal",
        base_color: "#475569",
        grout_color: "#334155",
        plank_width_m: 0.4,
        plank_length_m: 1.2,
        grout_width_m: 0.004,
        rotation_deg: 0,
        roughness: 0.4,
        metalness: 0.55,
      },
    ],
    furniture: [],
  };
}

/** Create a walk-in Penthouse Room with 4 windowed walls, doorway, floor, and flat roof slab. */
export function buildPenthouse(): StockAssemblyResult {
  const h = 3.0;
  return {
    name: "Penthouse Room",
    walls: [
      {
        id: uid("w"),
        name: "Penthouse North",
        x1: -3,
        z1: -2.5,
        x2: 3,
        z2: -2.5,
        y: 0,
        height_m: h,
        thickness_m: 0.18,
        color: "#e2e8f0",
        openings: [{ id: uid("op"), type: "window", offset_m: 1.0, width_m: 4.0, height_m: 2.1, sill_height_m: 0.4, grille: "grid" }],
      },
      {
        id: uid("w"),
        name: "Penthouse South",
        x1: -3,
        z1: 2.5,
        x2: 3,
        z2: 2.5,
        y: 0,
        height_m: h,
        thickness_m: 0.18,
        color: "#e2e8f0",
        openings: [{ id: uid("op"), type: "door", offset_m: 2.3, width_m: 1.4, height_m: 2.2, sill_height_m: 0 }],
      },
      { id: uid("w"), name: "Penthouse West", x1: -3, z1: -2.5, x2: -3, z2: 2.5, y: 0, height_m: h, thickness_m: 0.18, color: "#e2e8f0", openings: [] },
      { id: uid("w"), name: "Penthouse East", x1: 3, z1: -2.5, x2: 3, z2: 2.5, y: 0, height_m: h, thickness_m: 0.18, color: "#e2e8f0", openings: [] },
    ],
    floorings: [
      {
        id: uid("fl"),
        name: "Penthouse Floor",
        x: 0,
        y: 0,
        z: 0,
        width_m: 6,
        depth_m: 5,
        thickness_m: 0.14,
        pattern: "herringbone",
        base_color: "#b8956a",
        grout_color: "#6b5542",
        plank_width_m: 0.16,
        plank_length_m: 0.9,
        grout_width_m: 0.004,
        rotation_deg: 0,
        roughness: 0.6,
        metalness: 0.0,
      },
      {
        id: uid("fl"),
        name: "Penthouse Roof",
        x: 0,
        y: h,
        z: 0,
        width_m: 6.4,
        depth_m: 5.4,
        thickness_m: 0.16,
        pattern: "roof_slate",
        base_color: "#334155",
        grout_color: "#1e293b",
        plank_width_m: 0.4,
        plank_length_m: 0.6,
        grout_width_m: 0.004,
        rotation_deg: 0,
        roughness: 0.7,
        metalness: 0.1,
      },
    ],
    furniture: [],
  };
}

/** Create a timber Pergola with 4 corner posts and 5 overhead rafters. */
export function buildPergola(): StockAssemblyResult {
  const c = "#7a5b3e";
  const posts: FurnitureItem[] = [
    [-2, -1.5],
    [2, -1.5],
    [-2, 1.5],
    [2, 1.5],
  ].map(([x, z], i) => part("p", `Pergola Post ${i + 1}`, x, 0, z, 0.18, 0.18, 2.6, c));
  const rafters: FurnitureItem[] = [-1.5, -0.75, 0, 0.75, 1.5].map((z, i) =>
    part("r", `Pergola Rafter ${i + 1}`, 0, 2.6, z, 4.5, 0.12, 0.18, c)
  );
  return { name: "Pergola", walls: [], floorings: [], furniture: [...posts, ...rafters] };
}

/** Create a multi-part Sofa (seat base + backrest + 2 armrests). */
export function buildSofa(): StockAssemblyResult {
  const c = "#64748b";
  return {
    name: "Sofa",
    walls: [],
    floorings: [],
    furniture: [
      part("f", "Sofa Seat", 0, 0, 0.05, 2.2, 0.85, 0.42, c),
      part("f", "Sofa Back", 0, 0.42, -0.32, 2.2, 0.22, 0.45, "#475569"),
      part("f", "Sofa Arm L", -1.0, 0.42, 0.05, 0.2, 0.85, 0.24, "#475569"),
      part("f", "Sofa Arm R", 1.0, 0.42, 0.05, 0.2, 0.85, 0.24, "#475569"),
    ],
  };
}

/** Create a multi-part Dining Table (tabletop + 4 legs). */
export function buildDiningTable(): StockAssemblyResult {
  return {
    name: "Dining Table",
    walls: [],
    floorings: [],
    furniture: [
      part("f", "Table Top", 0, 0.72, 0, 2.0, 1.0, 0.06, "#9c7a54"),
      ...[[-0.86, -0.38], [0.86, -0.38], [-0.86, 0.38], [0.86, 0.38]].map(([x, z], i) =>
        part("f", `Table Leg ${i + 1}`, x, 0, z, 0.08, 0.08, 0.72, "#5c4631")
      ),
    ],
  };
}

/** Create a multi-part Bed (frame + mattress + headboard + 2 pillows). */
export function buildBed(): StockAssemblyResult {
  return {
    name: "Bed",
    walls: [],
    floorings: [],
    furniture: [
      part("f", "Bed Frame", 0, 0, 0, 1.8, 2.1, 0.28, "#5c4631"),
      part("f", "Mattress", 0, 0.28, 0.04, 1.72, 1.98, 0.22, "#f1f5f9"),
      part("f", "Headboard", 0, 0, -1.04, 1.84, 0.1, 1.1, "#4a3827"),
      part("f", "Pillow L", -0.44, 0.5, -0.72, 0.62, 0.4, 0.12, "#e2e8f0"),
      part("f", "Pillow R", 0.44, 0.5, -0.72, 0.62, 0.4, 0.12, "#e2e8f0"),
    ],
  };
}

export const STOCK_ASSEMBLIES: Record<string, () => StockAssemblyResult> = {
  "Tower Core": buildTowerCore,
  "Elevator Shaft": buildElevatorShaft,
  "Skybridge": buildSkybridge,
  "Penthouse Room": buildPenthouse,
  "Pergola": buildPergola,
  "Sofa": buildSofa,
  "Dining Table": buildDiningTable,
  "Bed": buildBed,
};
