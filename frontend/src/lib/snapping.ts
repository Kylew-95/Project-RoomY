/**
 * Spatial snapping utilities for RoomY Studio.
 *
 * Provides grid snapping, rotation snapping, furniture-to-furniture alignment,
 * furniture-to-wall snapping (including curved walls), and floor perimeter
 * snapping (both rectangular and curved floors).
 */

import type { FlooringConfig, FurnitureItem, Wall } from "./types";

export const GRID_SNAP_M = 0.05; // 5 cm fine snap (hits every 0.5 m grid line cleanly)
export const OBJECT_SNAP_THRESHOLD_M = 0.08; // 8 cm magnetic flush pull
export const WALL_SNAP_THRESHOLD_M = 0.1; // 10 cm magnetic flush pull
export const CORNER_SNAP_THRESHOLD_M = 0.12; // 12 cm magnetic snap so grid corners remain easy to hit

export interface SnapSettings {
  grid: boolean;
  objects: boolean;
  walls: boolean;
  rotation: boolean;
}

export interface SnapResult {
  x: number;
  z: number;
  snappedTo: "none" | "grid" | "object" | "wall";
}

export function snapToGrid(value: number, step = GRID_SNAP_M): number {
  return Math.round(value / step) * step;
}

export function snapRotationDeg(deg: number, increment = 15, bypass = false): number {
  if (bypass) return ((deg % 360) + 360) % 360;
  // Strong snap near 90° multiples
  const nearest90 = Math.round(deg / 90) * 90;
  if (Math.abs(deg - nearest90) <= 6) {
    return ((nearest90 % 360) + 360) % 360;
  }
  const snapped = Math.round(deg / increment) * increment;
  return ((snapped % 360) + 360) % 360;
}

function effectiveFootprint(item: { width_m: number; depth_m: number; rotation_y_deg: number }) {
  const rad = (item.rotation_y_deg * Math.PI) / 180;
  const c = Math.abs(Math.cos(rad));
  const s = Math.abs(Math.sin(rad));
  return {
    halfX: (item.width_m * c + item.depth_m * s) / 2,
    halfZ: (item.width_m * s + item.depth_m * c) / 2,
  };
}

export function snapToObjects(
  x: number,
  z: number,
  item: FurnitureItem,
  others: FurnitureItem[],
  threshold = OBJECT_SNAP_THRESHOLD_M
): { x: number; z: number; snapped: boolean } {
  const selfFp = effectiveFootprint(item);
  let bestX = x;
  let bestZ = z;
  let bestDx = threshold;
  let bestDz = threshold;
  let snapped = false;

  for (const other of others) {
    if (other.id === item.id) continue;
    const otherFp = effectiveFootprint(other);

    // Only snap along X when actually near the other item along Z (prevents ghost-locking across open room)
    const overlapZ =
      Math.abs(z - other.z) < selfFp.halfZ + otherFp.halfZ + 0.35;
    if (overlapZ) {
      const xCandidates = [
        other.x - otherFp.halfX - selfFp.halfX,
        other.x + otherFp.halfX + selfFp.halfX,
      ];
      for (const cx of xCandidates) {
        const dx = Math.abs(x - cx);
        if (dx < bestDx) {
          bestDx = dx;
          bestX = cx;
          snapped = true;
        }
      }
    }

    // Only snap along Z when actually near the other item along X (prevents ghost-locking across open room)
    const overlapX =
      Math.abs(x - other.x) < selfFp.halfX + otherFp.halfX + 0.35;
    if (overlapX) {
      const zCandidates = [
        other.z - otherFp.halfZ - selfFp.halfZ,
        other.z + otherFp.halfZ + selfFp.halfZ,
      ];
      for (const cz of zCandidates) {
        const dz = Math.abs(z - cz);
        if (dz < bestDz) {
          bestDz = dz;
          bestZ = cz;
          snapped = true;
        }
      }
    }
  }

  return { x: bestX, z: bestZ, snapped };
}

/**
 * Snap a furniture item flush against the nearest straight or curved wall
 * surface, skipping open doorway slots so items don't lock across doorways.
 */
export function snapToWalls(
  x: number,
  z: number,
  item: FurnitureItem,
  walls: Wall[],
  threshold = WALL_SNAP_THRESHOLD_M
): { x: number; z: number; snapped: boolean } {
  const selfFp = effectiveFootprint(item);
  let bestX = x;
  let bestZ = z;
  let bestDist = threshold;
  let snapped = false;

  for (const wall of walls) {
    const dx = wall.x2 - wall.x1;
    const dz = wall.z2 - wall.z1;
    const lenSq = dx * dx + dz * dz;
    if (lenSq < 1e-6) continue;

    const len = Math.sqrt(lenSq);
    const ux = dx / len;
    const uz = dz / len;
    const baseNx = -uz;
    const baseNz = ux;

    const wallShape = wall.shape || "straight";
    const curveAmp = wall.curve_m ?? (wallShape === "straight" ? 0 : 1.0);
    const isShaped = wallShape !== "straight" && wallShape !== "zigzag" && Math.abs(curveAmp) >= 0.01;

    if (isShaped) {
      const freq = Math.max(1, Math.min(12, Math.round(wall.wave_frequency ?? (wallShape === "wave" ? 2 : 1))));
      const zAt = (t: number) => {
        if (wallShape === "curve" || wallShape === "polygon") return 4 * curveAmp * t * (1 - t);
        if (wallShape === "s_curve" || wallShape === "wave") return curveAmp * Math.sin(t * Math.PI * 2 * freq);
        return 0;
      };
      const samples = 48;
      let nearestT = -1;
      let nearestDistSq = Infinity;
      let nearestPx = 0;
      let nearestPz = 0;
      for (let i = 1; i < samples; i++) {
        const t = i / samples;
        const off = zAt(t);
        const px = wall.x1 + t * dx + baseNx * off;
        const pz = wall.z1 + t * dz + baseNz * off;
        const dSq = (x - px) ** 2 + (z - pz) ** 2;
        if (dSq < nearestDistSq) {
          nearestDistSq = dSq;
          nearestT = t;
          nearestPx = px;
          nearestPz = pz;
        }
      }
      if (nearestT <= 0.02 || nearestT >= 0.98) continue;

      const alongM = nearestT * len;
      const inDoorOpening = wall.openings.some((op) => {
        if (op.type !== "door") return false;
        const halfOp = op.width_m / 2;
        return alongM >= op.offset_m - halfOp && alongM <= op.offset_m + halfOp;
      });
      if (inDoorOpening) continue;

      const eps = 0.01;
      const t0 = Math.max(0, nearestT - eps);
      const t1 = Math.min(1, nearestT + eps);
      const off0 = zAt(t0);
      const off1 = zAt(t1);
      const tx = (t1 - t0) * dx + baseNx * (off1 - off0);
      const tz = (t1 - t0) * dz + baseNz * (off1 - off0);
      const tLen = Math.hypot(tx, tz) || 1;
      const nx = -tz / tLen;
      const nz = tx / tLen;

      const signedDist = (x - nearestPx) * nx + (z - nearestPz) * nz;
      const side = signedDist >= 0 ? 1 : -1;
      const wallOffset = wall.thickness_m / 2 + Math.abs(nx) * selfFp.halfX + Math.abs(nz) * selfFp.halfZ;
      const delta = Math.abs(Math.abs(signedDist) - wallOffset);

      if (delta < bestDist) {
        bestDist = delta;
        const shift = (wallOffset - Math.abs(signedDist)) * side;
        bestX = x + nx * shift;
        bestZ = z + nz * shift;
        snapped = true;
      }
      continue;
    }

    // Projection of point onto wall segment — ignore items past wall endpoints so they never jerk sideways
    const rawT = ((x - wall.x1) * dx + (z - wall.z1) * dz) / lenSq;
    if (rawT <= 0.02 || rawT >= 0.98) continue;
    const px = wall.x1 + rawT * dx;
    const pz = wall.z1 + rawT * dz;

    const alongM = rawT * len;

    // Skip snapping directly into an open doorway / opening slot along this wall
    const inDoorOpening = wall.openings.some((op) => {
      if (op.type !== "door") return false;
      const halfOp = op.width_m / 2;
      return alongM >= op.offset_m - halfOp && alongM <= op.offset_m + halfOp;
    });
    if (inDoorOpening) continue;

    const nx = baseNx;
    const nz = baseNz;

    const distX = x - px;
    const distZ = z - pz;
    const signedDist = distX * nx + distZ * nz;
    const side = signedDist >= 0 ? 1 : -1;

    // Desired clearance from wall centerline = half wall thickness + item projected half-extent
    const wallOffset = wall.thickness_m / 2 + Math.abs(nx) * selfFp.halfX + Math.abs(nz) * selfFp.halfZ;
    const delta = Math.abs(Math.abs(signedDist) - wallOffset);

    if (delta < bestDist) {
      bestDist = delta;
      // Shift ONLY along the wall normal so sliding along a wall stays smooth and never jumps X/Z together
      const shift = (wallOffset - Math.abs(signedDist)) * side;
      bestX = x + nx * shift;
      bestZ = z + nz * shift;
      snapped = true;
    }
  }

  return { x: bestX, z: bestZ, snapped };
}

/**
 * Find the nearest snap delta from point (px, pz) to any visible floor slab's
 * corners or edges, including curved (rounded/elliptical) floor perimeters.
 */
export function findNearestFloorEdgeSnap(
  px: number,
  pz: number,
  floors: FlooringConfig[],
  threshold = CORNER_SNAP_THRESHOLD_M
): { dx: number; dz: number; dist: number } | null {
  let bestDist = threshold;
  let bestDx = 0;
  let bestDz = 0;
  let found = false;

  for (const fl of floors) {
    if (fl.hidden) continue;
    const fx = fl.x ?? 0;
    const fz = fl.z ?? 0;
    const hw = (fl.width_m ?? 8) / 2;
    const hd = (fl.depth_m ?? 8) / 2;

    if (fl.floor_shape === "curved") {
      // Approximate curved/elliptical perimeter with angle sampling
      const rx = Math.max(0.1, hw);
      const rz = Math.max(0.1, hd);
      const relX = px - fx;
      const relZ = pz - fz;
      const theta = Math.atan2(relZ / rz, relX / rx);
      const ex = fx + rx * Math.cos(theta);
      const ez = fz + rz * Math.sin(theta);
      const dist = Math.hypot(ex - px, ez - pz);
      if (dist < bestDist) {
        bestDist = dist;
        bestDx = ex - px;
        bestDz = ez - pz;
        found = true;
      }
      continue;
    }

    const minX = fx - hw;
    const maxX = fx + hw;
    const minZ = fz - hd;
    const maxZ = fz + hd;

    for (const [cx, cz] of [
      [minX, minZ],
      [maxX, minZ],
      [maxX, maxZ],
      [minX, maxZ],
    ]) {
      const dist = Math.hypot(cx - px, cz - pz);
      if (dist < bestDist) {
        bestDist = dist;
        bestDx = cx - px;
        bestDz = cz - pz;
        found = true;
      }
    }

    if (pz >= minZ - threshold && pz <= maxZ + threshold) {
      for (const ex of [minX, maxX]) {
        const dist = Math.abs(ex - px);
        if (dist < bestDist) {
          bestDist = dist;
          bestDx = ex - px;
          bestDz = 0;
          found = true;
        }
      }
    }
    if (px >= minX - threshold && px <= maxX + threshold) {
      for (const ez of [minZ, maxZ]) {
        const dist = Math.abs(ez - pz);
        if (dist < bestDist) {
          bestDist = dist;
          bestDx = 0;
          bestDz = ez - pz;
          found = true;
        }
      }
    }
  }

  return found ? { dx: bestDx, dz: bestDz, dist: bestDist } : null;
}

/**
 * Full snapping pipeline matching spec order:
 * snapToGrid (5 cm) -> snapToObjects (12 cm) -> snapToWalls (15 cm)
 * Hold Shift or Alt to bypass snapping.
 */
export function applyDragSnapping(
  rawX: number,
  rawZ: number,
  item: FurnitureItem,
  allFurniture: FurnitureItem[],
  walls: Wall[],
  settings: SnapSettings,
  bypass = false
): SnapResult {
  if (bypass) {
    return { x: rawX, z: rawZ, snappedTo: "none" };
  }

  let x = rawX;
  let z = rawZ;
  let snappedTo: SnapResult["snappedTo"] = "none";

  if (settings.grid) {
    x = snapToGrid(x);
    z = snapToGrid(z);
    snappedTo = "grid";
  }

  if (settings.objects) {
    const objRes = snapToObjects(x, z, item, allFurniture);
    if (objRes.snapped) {
      x = objRes.x;
      z = objRes.z;
      snappedTo = "object";
    }
  }

  if (settings.walls) {
    const wallRes = snapToWalls(x, z, item, walls);
    if (wallRes.snapped) {
      x = wallRes.x;
      z = wallRes.z;
      snappedTo = "wall";
    }
  }

  return { x, z, snappedTo };
}

export function isOutsideRoomBounds(
  item: FurnitureItem,
  walls: Wall[],
  floors: FlooringConfig[] = []
): boolean {
  // If the item is resting on any floor slab at roughly its elevation, it is valid (never red!)
  const onAnyFloor = floors.some((fl) => {
    const fy = fl.y ?? 0;
    if (Math.abs(item.y - fy) > 0.6) return false;
    const hw = (fl.width_m ?? 8) / 2;
    const hd = (fl.depth_m ?? 8) / 2;
    const fx = fl.x ?? 0;
    const fz = fl.z ?? 0;
    return (
      item.x >= fx - hw - 0.15 &&
      item.x <= fx + hw + 0.15 &&
      item.z >= fz - hd - 0.15 &&
      item.z <= fz + hd + 0.15
    );
  });
  if (onAnyFloor) return false;

  // Only compare against walls on the same level (within 1.0 m of item.y)
  const levelWalls = walls.filter((w) => Math.abs((w.y ?? 0) - item.y) < 1.0);
  if (levelWalls.length < 2) return false;
  let minX = Infinity;
  let maxX = -Infinity;
  let minZ = Infinity;
  let maxZ = -Infinity;
  for (const w of levelWalls) {
    minX = Math.min(minX, w.x1, w.x2);
    maxX = Math.max(maxX, w.x1, w.x2);
    minZ = Math.min(minZ, w.z1, w.z2);
    maxZ = Math.max(maxZ, w.z1, w.z2);
  }
  const fp = effectiveFootprint(item);
  return (
    item.x - fp.halfX < minX - 0.05 ||
    item.x + fp.halfX > maxX + 0.05 ||
    item.z - fp.halfZ < minZ - 0.05 ||
    item.z + fp.halfZ > maxZ + 0.05
  );
}
