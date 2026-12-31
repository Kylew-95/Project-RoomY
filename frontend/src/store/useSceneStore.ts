import { create } from "zustand";
import type {
  CalibrationReference,
  Divider,
  FlooringConfig,
  FurnitureItem,
  Opening,
  ScaleMode,
  SceneGroup,
  SceneState,
  Wall,
} from "@/lib/types";
import type { SnapSettings } from "@/lib/snapping";

export const EMPTY_SCENE_STATE: SceneState = {
  walls: [],
  dividers: [],
  furniture: [],
  flooring: null,
  groups: [],
  scale_mode: "design",
  scale_confidence_margin_pct: null,
  calibration_references: [],
};

export type ViewMode = "perspective" | "top" | "front" | "back" | "left" | "right";

interface SceneStore {
  scene: SceneState;
  past: SceneState[];
  future: SceneState[];
  selectedId: string | null;
  selectedType: "wall" | "divider" | "furniture" | "floor" | null;
  activeLevelY: number;
  pickingGroupId: string | null;
  isDraggingObject: boolean;
  orbitMode: boolean;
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
  setPickingGroupId: (id: string | null) => void;
  setDraggingObject: (dragging: boolean) => void;
  toggleOrbitMode: () => void;
  rulerMode: boolean;
  toggleRulerMode: () => void;
  rulerElevateMode: boolean;
  toggleRulerElevateMode: () => void;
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

  // Flooring (independent selectable floor slabs)
  setFlooring: (flooring: FlooringConfig | null) => void;
  updateFlooring: (patch: Partial<FlooringConfig>) => void;
  updateFloorById: (id: string, patch: Partial<FlooringConfig>) => void;
  addExtraFloor: (floor: FlooringConfig) => void;
  removeExtraFloor: (id: string) => void;
  removeFloorById: (id: string) => void;

  // Groups (user-created, renameable room/asset groups)
  addGroup: (name?: string) => string;
  renameGroup: (id: string, name: string) => void;
  removeGroup: (id: string) => void;
  /** Dissolve a group while keeping all of its member items in the scene. */
  ungroupGroup: (id: string) => void;
  toggleItemInGroup: (groupId: string, itemId: string) => void;
  moveGroup: (groupId: string, dx: number, dz: number) => void;
  moveGroupLive: (groupId: string, dx: number, dz: number) => void;
  moveGroupY: (groupId: string, dy: number) => void;
  duplicateGroup: (groupId: string) => void;

  // Scale mode
  setScaleMode: (mode: ScaleMode, marginPct?: number | null) => void;
  addCalibrationReference: (ref: CalibrationReference) => void;
}

const pushHistory = (past: SceneState[], scene: SceneState) =>
  [...past.slice(-29), scene];

export const useSceneStore = create<SceneStore>((set, get) => ({
  scene: EMPTY_SCENE_STATE,
  past: [],
  future: [],
  selectedId: null,
  selectedType: null,
  activeLevelY: 0,
  pickingGroupId: null,
  isDraggingObject: false,
  orbitMode: false,
  rulerMode: false,
  rulerElevateMode: false,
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
  select: (id, type = null) => {
    const pickId = get().pickingGroupId;
    if (pickId && id) {
      get().toggleItemInGroup(pickId, id);
      set({ selectedId: id, selectedType: type });
      return;
    }
    if (type === "floor" && id) {
      const s = get().scene;
      const fl =
        s.flooring?.id === id ? s.flooring : (s.floorings || []).find((f) => f.id === id);
      if (fl) {
        set({ selectedId: id, selectedType: type, activeLevelY: Number((fl.y ?? 0).toFixed(2)) });
        return;
      }
    }
    set({ selectedId: id, selectedType: id ? type : null });
  },
  setPickingGroupId: (pickingGroupId) => set({ pickingGroupId }),
  setDraggingObject: (isDraggingObject) => set({ isDraggingObject }),
  toggleOrbitMode: () =>
    set((state) => ({
      orbitMode: !state.orbitMode,
      selectedId: !state.orbitMode ? null : state.selectedId,
      selectedType: !state.orbitMode ? null : state.selectedType,
    })),
  toggleRulerMode: () =>
    set((state) => ({
      rulerMode: !state.rulerMode,
    })),
  toggleRulerElevateMode: () =>
    set((state) => ({
      rulerElevateMode: !state.rulerElevateMode,
    })),
  setViewMode: (viewMode) => set({ viewMode }),
  toggleSnap: (key) =>
    set((state) => ({
      snapSettings: { ...state.snapSettings, [key]: !state.snapSettings[key] },
    })),

  addWall: (wall) =>
    set((state) => {
      const y = wall.y !== undefined && wall.y !== 0 ? wall.y : state.activeLevelY;
      const placed = { ...wall, y };
      return {
        past: pushHistory(state.past, state.scene),
        future: [],
        scene: { ...state.scene, walls: [...state.scene.walls, placed] },
        selectedId: placed.id,
        selectedType: "wall",
        dirty: true,
      };
    }),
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
    set((state) => {
      const y = divider.y !== undefined && divider.y !== 0 ? divider.y : state.activeLevelY;
      const placed = { ...divider, y };
      return {
        past: pushHistory(state.past, state.scene),
        future: [],
        scene: { ...state.scene, dividers: [...state.scene.dividers, placed] },
        selectedId: placed.id,
        selectedType: "divider",
        dirty: true,
      };
    }),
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
    set((state) => {
      const y = item.y !== undefined && item.y !== 0 ? item.y : state.activeLevelY;
      const placed = { ...item, y };
      return {
        past: pushHistory(state.past, state.scene),
        future: [],
        scene: { ...state.scene, furniture: [...state.scene.furniture, placed] },
        selectedId: placed.id,
        selectedType: "furniture",
        dirty: true,
      };
    }),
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
  updateFloorById: (id, patch) =>
    set((state) => {
      if (state.scene.flooring?.id === id) {
        return {
          scene: {
            ...state.scene,
            flooring: { ...state.scene.flooring, ...patch },
          },
          dirty: true,
        };
      }
      const extras = state.scene.floorings || [];
      if (extras.some((f) => f.id === id)) {
        return {
          scene: {
            ...state.scene,
            floorings: extras.map((f) => (f.id === id ? { ...f, ...patch } : f)),
          },
          dirty: true,
        };
      }
      return state;
    }),
  addExtraFloor: (floor) =>
    set((state) => ({
      past: pushHistory(state.past, state.scene),
      future: [],
      scene: {
        ...state.scene,
        floorings: [...(state.scene.floorings || []), floor],
      },
      selectedId: floor.id,
      selectedType: "floor",
      dirty: true,
    })),
  removeExtraFloor: (id) =>
    set((state) => ({
      past: pushHistory(state.past, state.scene),
      future: [],
      scene: {
        ...state.scene,
        floorings: (state.scene.floorings || []).filter((f) => f.id !== id),
      },
      selectedId: state.selectedId === id ? null : state.selectedId,
      selectedType: state.selectedId === id ? null : state.selectedType,
      dirty: true,
    })),
  removeFloorById: (id) =>
    set((state) => {
      const nextSelectedId = state.selectedId === id ? null : state.selectedId;
      const nextSelectedType = state.selectedId === id ? null : state.selectedType;
      if (state.scene.flooring?.id === id) {
        const extras = state.scene.floorings || [];
        const [promoted, ...rest] = extras;
        return {
          past: pushHistory(state.past, state.scene),
          future: [],
          scene: {
            ...state.scene,
            flooring: promoted ?? null,
            floorings: rest,
          },
          selectedId: nextSelectedId,
          selectedType: nextSelectedType,
          dirty: true,
        };
      }
      return {
        past: pushHistory(state.past, state.scene),
        future: [],
        scene: {
          ...state.scene,
          floorings: (state.scene.floorings || []).filter((f) => f.id !== id),
        },
        selectedId: nextSelectedId,
        selectedType: nextSelectedType,
        dirty: true,
      };
    }),

  addGroup: (name) => {
    const id = `grp-${Date.now()}`;
    set((state) => {
      const existing = state.scene.groups || [];
      return {
        past: pushHistory(state.past, state.scene),
        future: [],
        scene: {
          ...state.scene,
          groups: [
            ...existing,
            {
              id,
              name: name?.trim() || `Room ${existing.length + 1}`,
              memberIds: [],
            },
          ],
        },
        dirty: true,
      };
    });
    return id;
  },
  renameGroup: (id, name) =>
    set((state) => ({
      scene: {
        ...state.scene,
        groups: (state.scene.groups || []).map((g) => (g.id === id ? { ...g, name } : g)),
      },
      dirty: true,
    })),
  removeGroup: (id) =>
    set((state) => {
      const grp = (state.scene.groups || []).find((g) => g.id === id);
      const members = new Set(grp?.memberIds || []);
      const nextFlooring =
        state.scene.flooring && members.has(state.scene.flooring.id)
          ? null
          : state.scene.flooring;
      const nextFloorings = (state.scene.floorings || []).filter((f) => !members.has(f.id));
      const keepSelected = state.selectedId && !members.has(state.selectedId);
      return {
        past: pushHistory(state.past, state.scene),
        future: [],
        scene: {
          ...state.scene,
          walls: state.scene.walls.filter((w) => !members.has(w.id)),
          dividers: state.scene.dividers.filter((d) => !members.has(d.id)),
          furniture: state.scene.furniture.filter((f) => !members.has(f.id)),
          flooring: nextFlooring,
          floorings: nextFloorings,
          groups: (state.scene.groups || []).filter((g) => g.id !== id),
        },
        selectedId: keepSelected ? state.selectedId : null,
        selectedType: keepSelected ? state.selectedType : null,
        dirty: true,
      };
    }),
  /** Dissolve a group without deleting any of its walls, dividers, furniture, or floors. */
  ungroupGroup: (id) =>
    set((state) => ({
      past: pushHistory(state.past, state.scene),
      future: [],
      scene: {
        ...state.scene,
        groups: (state.scene.groups || []).filter((g) => g.id !== id),
      },
      pickingGroupId: state.pickingGroupId === id ? null : state.pickingGroupId,
      dirty: true,
    })),
  toggleItemInGroup: (groupId, itemId) =>
    set((state) => ({
      scene: {
        ...state.scene,
        groups: (state.scene.groups || []).map((g) => {
          if (g.id !== groupId) return g;
          const exists = g.memberIds.includes(itemId);
          return {
            ...g,
            memberIds: exists
              ? g.memberIds.filter((m) => m !== itemId)
              : [...g.memberIds, itemId],
          };
        }),
      },
      dirty: true,
    })),
  moveGroup: (groupId, dx, dz) =>
    set((state) => {
      const grp = (state.scene.groups || []).find((g) => g.id === groupId);
      if (!grp || grp.memberIds.length === 0) return state;
      const members = new Set(grp.memberIds);
      return {
        past: pushHistory(state.past, state.scene),
        future: [],
        scene: {
          ...state.scene,
          walls: state.scene.walls.map((w) =>
            members.has(w.id)
              ? { ...w, x1: w.x1 + dx, z1: w.z1 + dz, x2: w.x2 + dx, z2: w.z2 + dz }
              : w
          ),
          dividers: state.scene.dividers.map((d) =>
            members.has(d.id) ? { ...d, x: d.x + dx, z: d.z + dz } : d
          ),
          furniture: state.scene.furniture.map((f) =>
            members.has(f.id) ? { ...f, x: f.x + dx, z: f.z + dz } : f
          ),
          flooring:
            state.scene.flooring && members.has(state.scene.flooring.id)
              ? {
                  ...state.scene.flooring,
                  x: (state.scene.flooring.x ?? 0) + dx,
                  z: (state.scene.flooring.z ?? 0) + dz,
                }
              : state.scene.flooring,
          floorings: (state.scene.floorings || []).map((fl) =>
            members.has(fl.id)
              ? { ...fl, x: (fl.x ?? 0) + dx, z: (fl.z ?? 0) + dz }
              : fl
          ),
        },
        dirty: true,
      };
    }),
  moveGroupLive: (groupId, dx, dz) =>
    set((state) => {
      if (Math.abs(dx) < 1e-6 && Math.abs(dz) < 1e-6) return state;
      const grp = (state.scene.groups || []).find((g) => g.id === groupId);
      if (!grp || grp.memberIds.length === 0) return state;
      const members = new Set(grp.memberIds);
      return {
        scene: {
          ...state.scene,
          walls: state.scene.walls.map((w) =>
            members.has(w.id)
              ? { ...w, x1: w.x1 + dx, z1: w.z1 + dz, x2: w.x2 + dx, z2: w.z2 + dz }
              : w
          ),
          dividers: state.scene.dividers.map((d) =>
            members.has(d.id) ? { ...d, x: d.x + dx, z: d.z + dz } : d
          ),
          furniture: state.scene.furniture.map((f) =>
            members.has(f.id) ? { ...f, x: f.x + dx, z: f.z + dz } : f
          ),
          flooring:
            state.scene.flooring && members.has(state.scene.flooring.id)
              ? {
                  ...state.scene.flooring,
                  x: (state.scene.flooring.x ?? 0) + dx,
                  z: (state.scene.flooring.z ?? 0) + dz,
                }
              : state.scene.flooring,
          floorings: (state.scene.floorings || []).map((fl) =>
            members.has(fl.id)
              ? { ...fl, x: (fl.x ?? 0) + dx, z: (fl.z ?? 0) + dz }
              : fl
          ),
        },
        dirty: true,
      };
    }),
  moveGroupY: (groupId, dy) =>
    set((state) => {
      const grp = (state.scene.groups || []).find((g) => g.id === groupId);
      if (!grp || grp.memberIds.length === 0) return state;
      const members = new Set(grp.memberIds);
      return {
        past: pushHistory(state.past, state.scene),
        future: [],
        scene: {
          ...state.scene,
          walls: state.scene.walls.map((w) =>
            members.has(w.id) ? { ...w, y: Number(((w.y ?? 0) + dy).toFixed(3)) } : w
          ),
          dividers: state.scene.dividers.map((d) =>
            members.has(d.id) ? { ...d, y: Number(((d.y ?? 0) + dy).toFixed(3)) } : d
          ),
          furniture: state.scene.furniture.map((f) =>
            members.has(f.id) ? { ...f, y: Number((f.y + dy).toFixed(3)) } : f
          ),
          flooring:
            state.scene.flooring && members.has(state.scene.flooring.id)
              ? { ...state.scene.flooring, y: Number(((state.scene.flooring.y ?? 0) + dy).toFixed(3)) }
              : state.scene.flooring,
          floorings: (state.scene.floorings || []).map((fl) =>
            members.has(fl.id) ? { ...fl, y: Number(((fl.y ?? 0) + dy).toFixed(3)) } : fl
          ),
        },
        dirty: true,
      };
    }),
  duplicateGroup: (groupId) =>
    set((state) => {
      const grp = (state.scene.groups || []).find((g) => g.id === groupId);
      if (!grp) return state;
      const members = new Set(grp.memberIds);
      const stamp = Date.now();
      const offset = 1.5;
      const newMemberIds: string[] = [];

      const newWalls = state.scene.walls
        .filter((w) => members.has(w.id))
        .map((w, i) => {
          const id = `wall-${stamp}-${i}`;
          newMemberIds.push(id);
          return {
            ...w,
            id,
            x1: w.x1 + offset,
            z1: w.z1 + offset,
            x2: w.x2 + offset,
            z2: w.z2 + offset,
            openings: w.openings.map((o, j) => ({ ...o, id: `op-${stamp}-${i}-${j}` })),
          };
        });
      const newDividers = state.scene.dividers
        .filter((d) => members.has(d.id))
        .map((d, i) => {
          const id = `div-${stamp}-${i}`;
          newMemberIds.push(id);
          return { ...d, id, x: d.x + offset, z: d.z + offset };
        });
      const newFurniture = state.scene.furniture
        .filter((f) => members.has(f.id))
        .map((f, i) => {
          const id = `item-${stamp}-${i}`;
          newMemberIds.push(id);
          return { ...f, id, x: f.x + offset, z: f.z + offset };
        });

      const newGroup: SceneGroup = {
        id: `grp-${stamp}`,
        name: `${grp.name} Copy`,
        memberIds: newMemberIds,
      };

      return {
        past: pushHistory(state.past, state.scene),
        future: [],
        scene: {
          ...state.scene,
          walls: [...state.scene.walls, ...newWalls],
          dividers: [...state.scene.dividers, ...newDividers],
          furniture: [...state.scene.furniture, ...newFurniture],
          groups: [...(state.scene.groups || []), newGroup],
        },
        dirty: true,
      };
    }),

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
