"use client";

import React, { useMemo } from "react";
import { Html, Line } from "@react-three/drei";
import { useSceneStore } from "@/store/useSceneStore";

interface GuideSegment {
  key: string;
  from: [number, number, number];
  to: [number, number, number];
  distanceM: number;
  label: string;
}

export function DistanceGuides() {
  const selectedId = useSceneStore((s) => s.selectedId);
  const selectedType = useSceneStore((s) => s.selectedType);
  const walls = useSceneStore((s) => s.scene.walls);
  const furniture = useSceneStore((s) => s.scene.furniture);

  const guides = useMemo<GuideSegment[]>(() => {
    if (!selectedId || selectedType !== "furniture") return [];
    const item = furniture.find((f) => f.id === selectedId);
    if (!item) return [];

    const results: GuideSegment[] = [];
    const rad = (item.rotation_y_deg * Math.PI) / 180;
    const halfX = (item.width_m * Math.abs(Math.cos(rad)) + item.depth_m * Math.abs(Math.sin(rad))) / 2;
    const halfZ = (item.width_m * Math.abs(Math.sin(rad)) + item.depth_m * Math.abs(Math.cos(rad))) / 2;

    // Nearest wall clearance
    let bestWall: { px: number; pz: number; gap: number } | null = null;
    for (const w of walls) {
      const dx = w.x2 - w.x1;
      const dz = w.z2 - w.z1;
      const lenSq = dx * dx + dz * dz;
      if (lenSq < 1e-6) continue;
      const t = Math.max(0, Math.min(1, ((item.x - w.x1) * dx + (item.z - w.z1) * dz) / lenSq));
      const px = w.x1 + t * dx;
      const pz = w.z1 + t * dz;
      const len = Math.sqrt(lenSq);
      const nx = -dz / len;
      const nz = dx / len;
      const centerDist = Math.hypot(item.x - px, item.z - pz);
      const extent = Math.abs(nx) * halfX + Math.abs(nz) * halfZ + w.thickness_m / 2;
      const gap = Math.max(0, centerDist - extent);
      if (!bestWall || gap < bestWall.gap) {
        bestWall = { px, pz, gap };
      }
    }

    if (bestWall && bestWall.gap < 4) {
      results.push({
        key: "nearest-wall",
        from: [item.x, 0.12, item.z],
        to: [bestWall.px, 0.12, bestWall.pz],
        distanceM: bestWall.gap,
        label: bestWall.gap < 0.02 ? "FLUSH" : `${bestWall.gap.toFixed(2)} m`,
      });
    }

    // Nearest other furniture item
    let bestItem: { ox: number; oz: number; gap: number } | null = null;
    for (const other of furniture) {
      if (other.id === item.id) continue;
      const orad = (other.rotation_y_deg * Math.PI) / 180;
      const ohx = (other.width_m * Math.abs(Math.cos(orad)) + other.depth_m * Math.abs(Math.sin(orad))) / 2;
      const ohz = (other.width_m * Math.abs(Math.sin(orad)) + other.depth_m * Math.abs(Math.cos(orad))) / 2;
      const dx = Math.abs(item.x - other.x) - (halfX + ohx);
      const dz = Math.abs(item.z - other.z) - (halfZ + ohz);
      const gap = Math.max(0, Math.hypot(Math.max(0, dx), Math.max(0, dz)));
      if (!bestItem || gap < bestItem.gap) {
        bestItem = { ox: other.x, oz: other.z, gap };
      }
    }

    if (bestItem && bestItem.gap < 4) {
      results.push({
        key: "nearest-item",
        from: [item.x, 0.22, item.z],
        to: [bestItem.ox, 0.22, bestItem.oz],
        distanceM: bestItem.gap,
        label: bestItem.gap < 0.02 ? "FLUSH" : `${bestItem.gap.toFixed(2)} m`,
      });
    }

    return results;
  }, [selectedId, selectedType, walls, furniture]);

  if (guides.length === 0) return null;

  return (
    <group name="distance-guides">
      {guides.map((g) => {
        const isFlush = g.distanceM < 0.02;
        const mid: [number, number, number] = [
          (g.from[0] + g.to[0]) / 2,
          g.from[1] + 0.14,
          (g.from[2] + g.to[2]) / 2,
        ];
        return (
          <group key={g.key}>
            <Line
              points={[g.from, g.to]}
              color={isFlush ? "#7ee85a" : "#d2e6d1"}
              lineWidth={1.5}
              dashed
              dashSize={0.08}
              gapSize={0.06}
            />
            <Html position={mid} center distanceFactor={8} style={{ pointerEvents: "none" }}>
              <span
                className={`whitespace-nowrap rounded px-1.5 py-0.5 font-mono text-[10px] font-bold shadow ${
                  isFlush
                    ? "bg-[#7ee85a] text-[#000001]"
                    : "border border-white/20 bg-[#0d0d0d]/90 text-white"
                }`}
              >
                {g.label}
              </span>
            </Html>
          </group>
        );
      })}
    </group>
  );
}
