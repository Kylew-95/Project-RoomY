"use client";

import React, { useMemo, useState } from "react";
import { getSortedFloors, isHiddenByLevel } from "@/lib/levels";
import { useSceneStore } from "@/store/useSceneStore";

/**
 * True top-down orthographic 2D architectural blueprint view (Planner 5D style).
 * Renders floors (with cutouts), walls (with live meter labels), dividers, and
 * furniture as crisp vector geometry with scroll-to-zoom and click-to-select.
 */
export function Blueprint2DView() {
  const scene = useSceneStore((s) => s.scene);
  const selectedId = useSceneStore((s) => s.selectedId);
  const select = useSceneStore((s) => s.select);
  const [scale, setScale] = useState(55); // pixels per meter
  const [pan, setPan] = useState<{ x: number; y: number }>({ x: 0, y: 0 });
  const [drag, setDrag] = useState<{ active: boolean; sx: number; sy: number; ox: number; oy: number }>({
    active: false,
    sx: 0,
    sy: 0,
    ox: 0,
    oy: 0,
  });

  const sortedFloors = useMemo(
    () => getSortedFloors(scene.flooring, scene.floorings),
    [scene.flooring, scene.floorings]
  );

  const bounds = useMemo(() => {
    let minX = -5;
    let maxX = 5;
    let minZ = -5;
    let maxZ = 5;
    for (const fl of sortedFloors) {
      if (fl.hidden) continue;
      const hw = (fl.width_m ?? 8) / 2;
      const hd = (fl.depth_m ?? 8) / 2;
      minX = Math.min(minX, (fl.x ?? 0) - hw);
      maxX = Math.max(maxX, (fl.x ?? 0) + hw);
      minZ = Math.min(minZ, (fl.z ?? 0) - hd);
      maxZ = Math.max(maxZ, (fl.z ?? 0) + hd);
    }
    for (const w of scene.walls) {
      if (w.hidden) continue;
      minX = Math.min(minX, w.x1, w.x2);
      maxX = Math.max(maxX, w.x1, w.x2);
      minZ = Math.min(minZ, w.z1, w.z2);
      maxZ = Math.max(maxZ, w.z1, w.z2);
    }
    return {
      cx: (minX + maxX) / 2,
      cy: (minZ + maxZ) / 2,
    };
  }, [sortedFloors, scene.walls]);

  const toScreen = (wx: number, wz: number) => ({
    x: (wx - bounds.cx) * scale + pan.x,
    y: (wz - bounds.cy) * scale + pan.y,
  });

  return (
    <div
      className="relative h-full w-full select-none overflow-hidden bg-[#f8f9fa]"
      style={{
        backgroundImage:
          "linear-gradient(to right, rgba(15,23,42,0.06) 1px, transparent 1px), linear-gradient(to bottom, rgba(15,23,42,0.06) 1px, transparent 1px)",
        backgroundSize: `${Math.max(12, scale * 0.5)}px ${Math.max(12, scale * 0.5)}px`,
        cursor: drag.active ? "grabbing" : "grab",
      }}
      onWheel={(e) => {
        e.preventDefault();
        setScale((prev) => Math.max(18, Math.min(180, prev * (e.deltaY < 0 ? 1.12 : 0.9))));
      }}
      onPointerDown={(e) => {
        if (e.target !== e.currentTarget && (e.target as Element).tagName !== "svg") return;
        setDrag({ active: true, sx: e.clientX, sy: e.clientY, ox: pan.x, oy: pan.y });
      }}
      onPointerMove={(e) => {
        if (!drag.active) return;
        setPan({ x: drag.ox + (e.clientX - drag.sx), y: drag.oy + (e.clientY - drag.sy) });
      }}
      onPointerUp={() => setDrag((d) => ({ ...d, active: false }))}
      onPointerLeave={() => setDrag((d) => ({ ...d, active: false }))}
    >
      <svg
        className="h-full w-full"
        viewBox="-500 -360 1000 720"
        preserveAspectRatio="xMidYMid meet"
        onClick={(e) => {
          if (e.target === e.currentTarget) select(null);
        }}
      >
        {/* Floor slabs */}
        {sortedFloors
          .filter((fl) => !fl.hidden)
          .map((fl) => {
            const w = (fl.width_m ?? 8) * scale;
            const d = (fl.depth_m ?? 8) * scale;
            const p = toScreen(fl.x ?? 0, fl.z ?? 0);
            const isSel = selectedId === fl.id;
            const r = Math.min((fl.corner_radius_m ?? 0) * scale, w / 2, d / 2);
            return (
              <g key={fl.id}>
                <rect
                  x={p.x - w / 2}
                  y={p.y - d / 2}
                  width={w}
                  height={d}
                  rx={r}
                  ry={r}
                  fill={fl.base_color || "#e5dccb"}
                  fillOpacity={0.78}
                  stroke={isSel ? "#7ee85a" : "#64748b"}
                  strokeWidth={isSel ? 3 : 1.5}
                  className="cursor-pointer"
                  onClick={(e) => {
                    e.stopPropagation();
                    select(fl.id, "floor");
                  }}
                />
                {(fl.cutouts || []).map((cut) => {
                  const cp = toScreen((fl.x ?? 0) + cut.x, (fl.z ?? 0) + cut.z);
                  const cw = cut.width_m * scale;
                  const cd = cut.depth_m * scale;
                  if (cut.shape === "circle") {
                    return (
                      <ellipse
                        key={cut.id}
                        cx={cp.x}
                        cy={cp.y}
                        rx={cw / 2}
                        ry={cd / 2}
                        fill="#f8f9fa"
                        stroke="#475569"
                        strokeWidth={1.5}
                        strokeDasharray="4 3"
                      />
                    );
                  }
                  return (
                    <rect
                      key={cut.id}
                      x={cp.x - cw / 2}
                      y={cp.y - cd / 2}
                      width={cw}
                      height={cd}
                      fill="#f8f9fa"
                      stroke="#475569"
                      strokeWidth={1.5}
                      strokeDasharray="4 3"
                    />
                  );
                })}
              </g>
            );
          })}

        {/* Walls with live meter labels */}
        {scene.walls
          .filter((w) => !w.hidden && !isHiddenByLevel(w.y ?? 0, sortedFloors))
          .map((w) => {
            const p1 = toScreen(w.x1, w.z1);
            const p2 = toScreen(w.x2, w.z2);
            const len = Math.hypot(w.x2 - w.x1, w.z2 - w.z1);
            const midX = (p1.x + p2.x) / 2;
            const midY = (p1.y + p2.y) / 2;
            const dx = p2.x - p1.x;
            const dy = p2.y - p1.y;
            const normLen = Math.hypot(dx, dy) || 1;
            const nx = (-dy / normLen) * 18;
            const ny = (dx / normLen) * 18;
            const isSel = selectedId === w.id;
            return (
              <g
                key={w.id}
                className="cursor-pointer"
                onClick={(e) => {
                  e.stopPropagation();
                  select(w.id, "wall");
                }}
              >
                <line
                  x1={p1.x}
                  y1={p1.y}
                  x2={p2.x}
                  y2={p2.y}
                  stroke={isSel ? "#7ee85a" : "#334155"}
                  strokeWidth={Math.max(4, w.thickness_m * scale)}
                  strokeLinecap="square"
                />
                {/* Live dimension label */}
                <g transform={`translate(${midX + nx}, ${midY + ny})`}>
                  <rect
                    x={-24}
                    y={-9}
                    width={48}
                    height={18}
                    rx={4}
                    fill="#ffffff"
                    stroke="#cbd5e1"
                    strokeWidth={1}
                  />
                  <text
                    textAnchor="middle"
                    dominantBaseline="central"
                    fontSize={10}
                    fontWeight={600}
                    fill="#0f172a"
                  >
                    {`${len.toFixed(2)} m`}
                  </text>
                </g>
              </g>
            );
          })}

        {/* Dividers */}
        {scene.dividers
          .filter((d) => !d.hidden && !isHiddenByLevel(d.y ?? 0, sortedFloors))
          .map((d) => {
            const p = toScreen(d.x, d.z);
            const isSel = selectedId === d.id;
            const deg = d.curve_deg ?? 0;
            if (deg >= 1) {
              const rx = Math.max(0.15, d.curve_radius_m ?? d.width_m / 2) * scale;
              const rz = Math.max(0.15, d.curve_radius_z_m ?? d.curve_radius_m ?? d.width_m / 2) * scale;
              return (
                <ellipse
                  key={d.id}
                  cx={p.x}
                  cy={p.y}
                  rx={rx}
                  ry={rz}
                  fill="none"
                  stroke={isSel ? "#7ee85a" : "#0ea5e9"}
                  strokeWidth={Math.max(3, d.thickness_m * scale)}
                  strokeDasharray={deg >= 359 ? undefined : "10 4"}
                  className="cursor-pointer"
                  onClick={(e) => {
                    e.stopPropagation();
                    select(d.id, "divider");
                  }}
                />
              );
            }
            return (
              <rect
                key={d.id}
                x={p.x - (d.width_m * scale) / 2}
                y={p.y - Math.max(3, d.thickness_m * scale) / 2}
                width={d.width_m * scale}
                height={Math.max(3, d.thickness_m * scale)}
                transform={`rotate(${-d.rotation_y_deg} ${p.x} ${p.y})`}
                fill={isSel ? "#7ee85a" : d.color || "#94a3b8"}
                stroke="#334155"
                strokeWidth={1}
                className="cursor-pointer"
                onClick={(e) => {
                  e.stopPropagation();
                  select(d.id, "divider");
                }}
              />
            );
          })}

        {/* Furniture & Stairs */}
        {scene.furniture
          .filter((f) => !f.hidden && !isHiddenByLevel(f.y ?? 0, sortedFloors))
          .map((f) => {
            const p = toScreen(f.x, f.z);
            const w = f.width_m * scale;
            const d = f.depth_m * scale;
            const isSel = selectedId === f.id;
            const isSpiral = f.shape === "stairs" && Math.abs(f.stair_curve_deg ?? 0) >= 1;
            const outerR = isSpiral
              ? (Math.max(0.05, f.stair_radius_m ?? 0.25) + Math.max(0.5, f.width_m * 0.75)) * scale
              : 0;
            return (
              <g
                key={f.id}
                className="cursor-pointer"
                onClick={(e) => {
                  e.stopPropagation();
                  select(f.id, "furniture");
                }}
              >
                {isSpiral ? (
                  <circle
                    cx={p.x}
                    cy={p.y}
                    r={outerR}
                    fill={f.color || "#d97706"}
                    fillOpacity={0.6}
                    stroke={isSel ? "#7ee85a" : "#0f172a"}
                    strokeWidth={isSel ? 2.5 : 1.2}
                  />
                ) : (
                  <rect
                    x={p.x - w / 2}
                    y={p.y - d / 2}
                    width={w}
                    height={d}
                    transform={`rotate(${-f.rotation_y_deg} ${p.x} ${p.y})`}
                    fill={f.color || "#64748b"}
                    fillOpacity={0.72}
                    stroke={isSel ? "#7ee85a" : "#0f172a"}
                    strokeWidth={isSel ? 2.5 : 1.2}
                    rx={f.shape === "cylinder" || f.shape === "column" ? Math.min(w, d) / 2 : 2}
                  />
                )}
                <text
                  x={p.x}
                  y={p.y}
                  textAnchor="middle"
                  dominantBaseline="central"
                  fontSize={9}
                  fontWeight={600}
                  fill="#0f172a"
                >
                  {f.name.slice(0, 14)}
                </text>
              </g>
            );
          })}
      </svg>

      {/* Bottom-left subtle hint */}
      <div className="pointer-events-none absolute bottom-3 left-3 rounded-lg border border-slate-300 bg-white/90 px-2.5 py-1 text-[10px] font-medium text-slate-700 shadow-sm">
        2D Blueprint · Scroll to zoom · Drag background to pan · Click item to edit
      </div>
    </div>
  );
}
