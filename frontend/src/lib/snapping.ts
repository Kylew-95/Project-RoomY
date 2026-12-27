import type { FurnitureItem, Wall } from "./types";

export const GRID_SNAP_M = 0.05; // 5 cm fine snap (hits every 0.5 m grid line cleanly)
export const OBJECT_SNAP_THRESHOLD_M = 0.09; // 9 cm magnetic flush pull
export const WALL_SNAP_THRESHOLD_M = 0.1; // 10 cm magnetic flush pull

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

    // Projection of point onto wall segment — ignore items past wall endpoints so they never jerk sideways
    const rawT = ((x - wall.x1) * dx + (z - wall.z1) * dz) / lenSq;
    if (rawT <= 0.02 || rawT >= 0.98) continue;
    const px = wall.x1 + rawT * dx;
    const pz = wall.z1 + rawT * dz;

    const len = Math.sqrt(lenSq);
    const alongM = rawT * len;

    // Skip snapping directly into an open doorway / opening slot along this wall
    const inDoorOpening = wall.openings.some((op) => {
      if (op.type !== "door") return false;
      const halfOp = op.width_m / 2;
      return alongM >= op.offset_m - halfOp && alongM <= op.offset_m + halfOp;
    });
    if (inDoorOpening) continue;

    const nx = -dz / len;
    const nz = dx / len;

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

export function isOutsideRoomBounds(item: FurnitureItem, walls: Wall[]): boolean {
  if (walls.length < 2) return false;
  let minX = Infinity;
  let maxX = -Infinity;
  let minZ = Infinity;
  let maxZ = -Infinity;
  for (const w of walls) {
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
