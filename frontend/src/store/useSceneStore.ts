import { create } from "zustand";
import type {
  CalibrationReference,
  Divider,
  FlooringConfig,
  FurnitureItem,
  Opening,
  ScaleMode,
  SceneState,
  Wall,
} from "@/lib/types";
import type { SnapSettings } from "@/lib/snapping";

export const EMPTY_SCENE_STATE: SceneState = {
  walls: [],
  dividers: [],
  furniture: [],
  flooring: null,
  scale_mode: "design",
  scale_confidence_margin_pct: null,
  calibration_references: [],
};

export type ViewMode = "perspective" | "top" | "front";

interface SceneStore {
  scene: SceneState;
  past: SceneState[];
  future: SceneState[];
  selectedId: string | null;
  selectedType: "wall" | "divider" | "furniture" | "floor" | null;
  isDraggingObject: boolean;
  snapSettings: SnapSettings;
  viewMode: ViewMode;
  dirty: boolean;
  libraryRevision: number;

  setScene: (scene: SceneState) => void;
  resetScene: () => void;
  undo: () => void;
  redo: () => void;
  commitHistory: () => void;
  markSaved: () => void;
  bumpLibraryRevision: () => void;
  select: (id: string | null, type?: "wall" | "divider" | "furniture" | "floor" | null) => void;
  setDraggingObject: (dragging: boolean) => void;
  setViewMode: (mode: ViewMode) => void;
  toggleSnap: (key: keyof SnapSettings) => void;

  // Walls
  addWall: (wall: Wall) => void;
  updateWall: (id: string, patch: Partial<Wall>) => void;
  removeWall: (id: string) => void;
  addOpeningToWall: (wallId: string, opening: Opening) => void;

  // Dividers
  addDivider: (divider: Divider) => void;
  updateDivider: (id: string, patch: Partial<Divider>) => void;
  removeDivider: (id: string) => void;

  // Furniture
  addFurniture: (item: FurnitureItem) => void;
  updateFurniture: (id: string, patch: Partial<FurnitureItem>) => void;
  removeFurniture: (id: string) => void;
  flipFurniture: (id: string, axis: "h" | "v") => void;

  // Flooring
  setFlooring: (flooring: FlooringConfig | null) => void;
  updateFlooring: (patch: Partial<FlooringConfig>) => void;

  // Scale mode
  setScaleMode: (mode: ScaleMode, marginPct?: number | null) => void;
  addCalibrationReference: (ref: CalibrationReference) => void;
}

const pushHistory = (past: SceneState[], scene: SceneState) =>
  [...past.slice(-29), scene];

export const useSceneStore = create<SceneStore>((set) => ({
  scene: EMPTY_SCENE_STATE,
  past: [],
  future: [],
  selectedId: null,
  selectedType: null,
  isDraggingObject: false,
  snapSettings: {
    grid: true,
    objects: true,
    walls: true,
    rotation: true,
  },
  viewMode: "perspective",
  dirty: false,
  libraryRevision: 0,

  setScene: (scene) => set({ scene, past: [], future: [], dirty: false, selectedId: null, selectedType: null }),
  resetScene: () =>
    set((state) => ({
      past: pushHistory(state.past, state.scene),
      future: [],
      scene: { ...EMPTY_SCENE_STATE, walls: [], dividers: [], furniture: [], calibration_references: [] },
      selectedId: null,
      selectedType: null,
      dirty: true,
    })),
  undo: () =>
    set((state) => {
      if (state.past.length === 0) return state;
      const previous = state.past[state.past.length - 1];
      return {
        scene: previous,
        past: state.past.slice(0, -1),
        future: [state.scene, ...state.future.slice(0, 29)],
        dirty: true,
      };
    }),
  redo: () =>
    set((state) => {
      if (state.future.length === 0) return state;
      const next = state.future[0];
      return {
        scene: next,
        past: pushHistory(state.past, state.scene),
        future: state.future.slice(1),
        dirty: true,
      };
    }),
  commitHistory: () =>
    set((state) => ({
      past: pushHistory(state.past, state.scene),
      future: [],
    })),
  markSaved: () => set({ dirty: false }),
  bumpLibraryRevision: () => set((state) => ({ libraryRevision: state.libraryRevision + 1 })),
  select: (id, type = null) => set({ selectedId: id, selectedType: id ? type : null }),
  setDraggingObject: (isDraggingObject) => set({ isDraggingObject }),
  setViewMode: (viewMode) => set({ viewMode }),
  toggleSnap: (key) =>
    set((state) => ({
      snapSettings: { ...state.snapSettings, [key]: !state.snapSettings[key] },
    })),

  addWall: (wall) =>
    set((state) => ({
      past: pushHistory(state.past, state.scene),
      future: [],
      scene: { ...state.scene, walls: [...state.scene.walls, wall] },
      selectedId: wall.id,
      selectedType: "wall",
      dirty: true,
    })),
  updateWall: (id, patch) =>
    set((state) => ({
      scene: {
        ...state.scene,
        walls: state.scene.walls.map((w) => (w.id === id ? { ...w, ...patch } : w)),
      },
      dirty: true,
    })),
  removeWall: (id) =>
    set((state) => ({
      past: pushHistory(state.past, state.scene),
      future: [],
      scene: {
        ...state.scene,
        walls: state.scene.walls.filter((w) => w.id !== id),
      },
      selectedId: state.selectedId === id ? null : state.selectedId,
      selectedType: state.selectedId === id ? null : state.selectedType,
      dirty: true,
    })),
  addOpeningToWall: (wallId, opening) =>
    set((state) => ({
      past: pushHistory(state.past, state.scene),
      future: [],
      scene: {
        ...state.scene,
        walls: state.scene.walls.map((w) =>
          w.id === wallId ? { ...w, openings: [...w.openings, opening] } : w
        ),
      },
      dirty: true,
    })),

  addDivider: (divider) =>
    set((state) => ({
      past: pushHistory(state.past, state.scene),
      future: [],
      scene: { ...state.scene, dividers: [...state.scene.dividers, divider] },
      selectedId: divider.id,
      selectedType: "divider",
      dirty: true,
    })),
  updateDivider: (id, patch) =>
    set((state) => ({
      scene: {
        ...state.scene,
        dividers: state.scene.dividers.map((d) => (d.id === id ? { ...d, ...patch } : d)),
      },
      dirty: true,
    })),
  removeDivider: (id) =>
    set((state) => ({
      past: pushHistory(state.past, state.scene),
      future: [],
      scene: {
        ...state.scene,
        dividers: state.scene.dividers.filter((d) => d.id !== id),
      },
      selectedId: state.selectedId === id ? null : state.selectedId,
      selectedType: state.selectedId === id ? null : state.selectedType,
      dirty: true,
    })),

  addFurniture: (item) =>
    set((state) => ({
      past: pushHistory(state.past, state.scene),
      future: [],
      scene: { ...state.scene, furniture: [...state.scene.furniture, item] },
      selectedId: item.id,
      selectedType: "furniture",
      dirty: true,
    })),
  updateFurniture: (id, patch) =>
    set((state) => ({
      scene: {
        ...state.scene,
        furniture: state.scene.furniture.map((f) => (f.id === id ? { ...f, ...patch } : f)),
      },
      dirty: true,
    })),
  removeFurniture: (id) =>
    set((state) => ({
      past: pushHistory(state.past, state.scene),
      future: [],
      scene: {
        ...state.scene,
        furniture: state.scene.furniture.filter((f) => f.id !== id),
      },
      selectedId: state.selectedId === id ? null : state.selectedId,
      selectedType: state.selectedId === id ? null : state.selectedType,
      dirty: true,
    })),
  flipFurniture: (id, axis) =>
    set((state) => ({
      scene: {
        ...state.scene,
        furniture: state.scene.furniture.map((f) => {
          if (f.id !== id) return f;
          return axis === "h" ? { ...f, flip_h: !f.flip_h } : { ...f, flip_v: !f.flip_v };
        }),
      },
      dirty: true,
    })),

  setFlooring: (flooring) =>
    set((state) => ({
      scene: { ...state.scene, flooring },
      dirty: true,
    })),
  updateFlooring: (patch) =>
    set((state) => ({
      scene: {
        ...state.scene,
        flooring: state.scene.flooring ? { ...state.scene.flooring, ...patch } : null,
      },
      dirty: true,
    })),

  setScaleMode: (scale_mode, marginPct) =>
    set((state) => ({
      scene: {
        ...state.scene,
        scale_mode,
        scale_confidence_margin_pct:
          marginPct !== undefined ? marginPct : scale_mode === "design" ? 10 : 0,
      },
      dirty: true,
    })),
  addCalibrationReference: (ref) =>
    set((state) => ({
      scene: {
        ...state.scene,
        calibration_references: [...state.scene.calibration_references, ref],
      },
      dirty: true,
    })),
}));
