import type { FlooringConfig } from "./types";

/**
 * Returns all unique floor slabs in a scene, sorted by elevation Y ascending.
 */
export function getSortedFloors(
  flooring: FlooringConfig | null | undefined,
  floorings: FlooringConfig[] | null | undefined
): FlooringConfig[] {
  const list: FlooringConfig[] = [];
  if (flooring) list.push(flooring);
  if (floorings && floorings.length > 0) {
    for (const f of floorings) {
      if (!list.some((existing) => existing.id === f.id)) {
        list.push(f);
      }
    }
  }
  return list.sort((a, b) => (a.y ?? 0) - (b.y ?? 0));
}

/**
 * Returns true if an object at base elevation `objY` sits inside the vertical
 * band of any hidden floor level (from `level.y - 0.15` up to the next higher
 * distinct level's elevation `- 0.05`, or +Infinity if it's the top level).
 */
export function isHiddenByLevel(objY: number, sortedFloors: FlooringConfig[]): boolean {
  if (sortedFloors.length === 0) return false;
  const distinctYs = Array.from(new Set(sortedFloors.map((f) => Number((f.y ?? 0).toFixed(2))))).sort(
    (a, b) => a - b
  );

  for (const fl of sortedFloors) {
    if (!fl.hidden) continue;
    const fy = Number((fl.y ?? 0).toFixed(2));
    // Only hide the whole vertical band when ALL floors at this exact elevation Y are hidden
    const allAtElevHidden = sortedFloors
      .filter((other) => Number((other.y ?? 0).toFixed(2)) === fy)
      .every((other) => Boolean(other.hidden));
    if (!allAtElevHidden) continue;

    const nextHigher = distinctYs.find((dy) => dy > fy + 0.05);
    const minY = fy - 0.15;
    const maxY = nextHigher !== undefined ? nextHigher - 0.05 : Infinity;

    if (objY >= minY && objY < maxY) {
      return true;
    }
  }

  return false;
}
