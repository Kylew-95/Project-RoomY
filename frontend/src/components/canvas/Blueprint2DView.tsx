/**
 * Interactive Planner 5D–style 2D architectural blueprint editor.
 *
 * Supports true curved walls, door swing arcs, window glazing lines, floor area
 * readouts, click-and-drag wall drawing, direct dragging of wall endpoints,
 * walls, floors, dividers, and furniture, plus zoom/fit/pan controls.
 */

"use client";

import React, { useMemo, useRef, useState } from "react";
import { Minus, MousePointer2, Maximize2, Plus, Tag, BrickWall } from "lucide-react";
import { getSortedFloors, isHiddenByLevel } from "@/lib/levels";
import { snapToGrid } from "@/lib/snapping";
import { useSceneStore } from "@/store/useSceneStore";
import type { FlooringConfig, Wall } from "@/lib/types";

/** Build an SVG path string for a curved/spiral floor slab matching Flooring.tsx 3D math. */
function buildCurvedFloorSvgPath(
  fl: FlooringConfig,
  toScreen: (wx: number, wz: number) => { x: number; y: number }
): string {
  const cx = fl.x ?? 0;
  const cz = fl.z ?? 0;
  const deg = Math.abs(fl.curve_deg ?? 90) < 1 ? 1 : Math.max(-360, Math.min(360, fl.curve_deg ?? 90));
  const totalRad = (deg * Math.PI) / 180;
  const rIn = Math.max(0.1, fl.curve_inner_radius_m ?? 2.0);
  const rOut = rIn + Math.max(0.2, fl.curve_width_m ?? 3.0);
  const arcSegs = Math.max(24, Math.min(96, Math.round(Math.abs(deg) * 0.5)));
  const leadLen = Math.max(0, fl.curve_lead_m ?? 0);
  const tailLen = Math.max(0, fl.curve_tail_m ?? 0);
  const flipWinding = totalRad < 0;
  const leadDir = flipWinding ? 1 : -1;
  const forwardSign = flipWinding ? -1 : 1;
  const rotRad = (-(fl.rotation_y_deg ?? 0) * Math.PI) / 180;
  const cosR = Math.cos(rotRad);
  const sinR = Math.sin(rotRad);
  const scaleX = fl.flip_h ? -1 : 1;

  const toWorld = (lx: number, lz: number): { x: number; y: number } => {
    const sx = lx * scaleX;
    // Match Three.js Y rotation: x' = x*cos + z*sin, z' = -x*sin + z*cos
    const wx = cx + sx * cosR + lz * sinR;
    const wz = cz - sx * sinR + lz * cosR;
    return toScreen(wx, wz);
  };

  const innerPts: { x: number; y: number }[] = [];
  const outerPts: { x: number; y: number }[] = [];

  if (leadLen > 0.01) {
    const z = leadDir * leadLen;
    innerPts.push(toWorld(rIn, z));
    outerPts.push(toWorld(rOut, z));
  }
  for (let i = 0; i <= arcSegs; i++) {
    const a = (i / arcSegs) * totalRad;
    const ca = Math.cos(a);
    const sa = Math.sin(a);
    innerPts.push(toWorld(rIn * ca, rIn * sa));
    outerPts.push(toWorld(rOut * ca, rOut * sa));
  }
  if (tailLen > 0.01) {
    const cosE = Math.cos(totalRad);
    const sinE = Math.sin(totalRad);
    const tx = forwardSign * -sinE;
    const tz = forwardSign * cosE;
    innerPts.push(toWorld(rIn * cosE + tx * tailLen, rIn * sinE + tz * tailLen));
    outerPts.push(toWorld(rOut * cosE + tx * tailLen, rOut * sinE + tz * tailLen));
  }

  const allPts = [...innerPts, ...outerPts.reverse()];
  return allPts.map((pt, i) => `${i === 0 ? "M" : "L"}${pt.x.toFixed(1)},${pt.y.toFixed(1)}`).join(" ") + " Z";
}

type ToolMode = "select" | "draw_wall";

type DragState =
  | { kind: "pan"; sx: number; sy: number; ox: number; oy: number }
  | { kind: "wall_end"; wallId: string; end: "start" | "end"; anchorX: number; anchorZ: number }
  | { kind: "wall"; wallId: string; sx: number; sz: number; origX1: number; origZ1: number; origX2: number; origZ2: number }
  | { kind: "floor"; floorId: string; sx: number; sz: number; origX: number; origZ: number }
  | { kind: "furniture"; itemId: string; sx: number; sz: number; origX: number; origZ: number }
  | { kind: "divider"; dividerId: string; sx: number; sz: number; origX: number; origZ: number }
  | { kind: "draw_wall"; x1: number; z1: number; x2: number; z2: number };

/** Sample a wall's centerline points (supports straight, curve, s_curve, wave, polygon). */
function sampleWallPoints(w: Wall): [number, number][] {
  const shape = w.shape || "straight";
  const amp = w.curve_m ?? (shape === "straight" ? 0 : 1.0);
  if (shape === "straight" || Math.abs(amp) < 0.01) {
    return [
      [w.x1, w.z1],
      [w.x2, w.z2],
    ];
  }
  const dx = w.x2 - w.x1;
  const dz = w.z2 - w.z1;
  const len = Math.hypot(dx, dz) || 1;
  const nx = -dz / len;
  const nz = dx / len;
  const freq = Math.max(1, Math.min(12, Math.round(w.wave_frequency ?? (shape === "wave" ? 2 : 1))));
  const segs = shape === "polygon" ? Math.max(3, Math.round(w.polygon_sides ?? 6)) : 32;
  const pts: [number, number][] = [];
  for (let i = 0; i <= segs; i++) {
    const t = i / segs;
    let off = 0;
    if (shape === "curve" || shape === "polygon") off = 4 * amp * t * (1 - t);
    else if (shape === "s_curve" || shape === "wave") off = amp * Math.sin(t * Math.PI * 2 * freq);
    else if (shape === "zigzag") off = (i % 2 === 0 ? 1 : -1) * amp * (i === 0 || i === segs ? 0 : 1);
    pts.push([w.x1 + t * dx + nx * off, w.z1 + t * dz + nz * off]);
  }
  return pts;
}

/** Renders the full interactive Planner 5D–style 2D floorplan editor. */
export function Blueprint2DView() {
  const svgRef = useRef<SVGSVGElement | null>(null);
  const scene = useSceneStore((s) => s.scene);
  const selectedId = useSceneStore((s) => s.selectedId);
  const activeLevelY = useSceneStore((s) => s.activeLevelY);
  const snapGrid = useSceneStore((s) => s.snapSettings.grid);
  const snapWalls = useSceneStore((s) => s.snapSettings.walls);
  const select = useSceneStore((s) => s.select);
  const commitHistory = useSceneStore((s) => s.commitHistory);
  const addWall = useSceneStore((s) => s.addWall);
  const updateWall = useSceneStore((s) => s.updateWall);
  const updateFloorById = useSceneStore((s) => s.updateFloorById);
  const updateFurniture = useSceneStore((s) => s.updateFurniture);
  const updateDivider = useSceneStore((s) => s.updateDivider);

  const [tool, setTool] = useState<ToolMode>("select");
  const [showLabels, setShowLabels] = useState(true);
  const [scale, setScale] = useState(60); // px per meter
  const [pan, setPan] = useState<{ x: number; y: number }>({ x: 0, y: 0 });
  const dragRef = useRef<DragState | null>(null);
  const [drawPreview, setDrawPreview] = useState<{ x1: number; z1: number; x2: number; z2: number } | null>(null);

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
    return { cx: (minX + maxX) / 2, cy: (minZ + maxZ) / 2, width: maxX - minX, depth: maxZ - minZ };
  }, [sortedFloors, scene.walls]);

  const toScreen = (wx: number, wz: number) => ({
    x: (wx - bounds.cx) * scale + pan.x,
    y: (wz - bounds.cy) * scale + pan.y,
  });

  /** Convert client pointer coordinates into world (x, z) meters inside the SVG viewBox. */
  const clientToWorld = (clientX: number, clientY: number): { x: number; z: number } | null => {
    const svg = svgRef.current;
    if (!svg) return null;
    const pt = svg.createSVGPoint();
    pt.x = clientX;
    pt.y = clientY;
    const ctm = svg.getScreenCTM();
    if (!ctm) return null;
    const svgPt = pt.matrixTransform(ctm.inverse());
    return {
      x: (svgPt.x - pan.x) / scale + bounds.cx,
      z: (svgPt.y - pan.y) / scale + bounds.cy,
    };
  };

  /** Snap a world coordinate to the 5 cm grid unless Shift is held. */
  const maybeSnap = (v: number, bypass: boolean) => (snapGrid && !bypass ? snapToGrid(v) : v);

  /** Snap a candidate endpoint to nearby wall endpoints/midpoints or locked ortho axis. */
  const snapEndpoint = (
    rawX: number,
    rawZ: number,
    anchorX: number,
    anchorZ: number,
    excludeWallId: string | null,
    bypass: boolean
  ): [number, number] => {
    let x = maybeSnap(rawX, bypass);
    let z = maybeSnap(rawZ, bypass);
    if (!bypass) {
      if (Math.abs(z - anchorZ) <= 0.18) z = anchorZ;
      if (Math.abs(x - anchorX) <= 0.18) x = anchorX;
      if (snapWalls) {
        let best = 0.2;
        for (const w of scene.walls) {
          if (w.id === excludeWallId || w.hidden) continue;
          for (const [ox, oz] of [
            [w.x1, w.z1],
            [w.x2, w.z2],
            [(w.x1 + w.x2) / 2, (w.z1 + w.z2) / 2],
          ]) {
            const d = Math.hypot(ox - rawX, oz - rawZ);
            if (d < best) {
              best = d;
              x = ox;
              z = oz;
            }
          }
        }
      }
    }
    return [Number(x.toFixed(3)), Number(z.toFixed(3))];
  };

  const handleFitView = () => {
    const span = Math.max(4, bounds.width, bounds.depth);
    setScale(Math.max(20, Math.min(130, 620 / span)));
    setPan({ x: 0, y: 0 });
  };

  const handlePointerDownBg = (e: React.PointerEvent<SVGSVGElement>) => {
    if (tool === "draw_wall") {
      const world = clientToWorld(e.clientX, e.clientY);
      if (!world) return;
      const [x1, z1] = snapEndpoint(world.x, world.z, world.x, world.z, null, e.shiftKey);
      dragRef.current = { kind: "draw_wall", x1, z1, x2: x1, z2: z1 };
      setDrawPreview({ x1, z1, x2: x1, z2: z1 });
      e.currentTarget.setPointerCapture(e.pointerId);
      return;
    }
    if (e.target === e.currentTarget) {
      select(null);
      dragRef.current = { kind: "pan", sx: e.clientX, sy: e.clientY, ox: pan.x, oy: pan.y };
      e.currentTarget.setPointerCapture(e.pointerId);
    }
  };

  const handlePointerMove = (e: React.PointerEvent<SVGSVGElement>) => {
    const d = dragRef.current;
    if (!d) return;
    if (d.kind === "pan") {
      setPan({ x: d.ox + (e.clientX - d.sx), y: d.oy + (e.clientY - d.sy) });
      return;
    }
    const world = clientToWorld(e.clientX, e.clientY);
    if (!world) return;
    const bypass = e.shiftKey;

    if (d.kind === "draw_wall") {
      const [x2, z2] = snapEndpoint(world.x, world.z, d.x1, d.z1, null, bypass);
      d.x2 = x2;
      d.z2 = z2;
      setDrawPreview({ x1: d.x1, z1: d.z1, x2, z2 });
    } else if (d.kind === "wall_end") {
      const [nx, nz] = snapEndpoint(world.x, world.z, d.anchorX, d.anchorZ, d.wallId, bypass);
      updateWall(d.wallId, d.end === "start" ? { x1: nx, z1: nz } : { x2: nx, z2: nz });
    } else if (d.kind === "wall") {
      const dx = maybeSnap(world.x - d.sx, bypass);
      const dz = maybeSnap(world.z - d.sz, bypass);
      updateWall(d.wallId, {
        x1: Number((d.origX1 + dx).toFixed(3)),
        z1: Number((d.origZ1 + dz).toFixed(3)),
        x2: Number((d.origX2 + dx).toFixed(3)),
        z2: Number((d.origZ2 + dz).toFixed(3)),
      });
    } else if (d.kind === "floor") {
      const nx = maybeSnap(d.origX + (world.x - d.sx), bypass);
      const nz = maybeSnap(d.origZ + (world.z - d.sz), bypass);
      updateFloorById(d.floorId, { x: Number(nx.toFixed(3)), z: Number(nz.toFixed(3)) });
    } else if (d.kind === "furniture") {
      const nx = maybeSnap(d.origX + (world.x - d.sx), bypass);
      const nz = maybeSnap(d.origZ + (world.z - d.sz), bypass);
      updateFurniture(d.itemId, { x: Number(nx.toFixed(3)), z: Number(nz.toFixed(3)) });
    } else if (d.kind === "divider") {
      const nx = maybeSnap(d.origX + (world.x - d.sx), bypass);
      const nz = maybeSnap(d.origZ + (world.z - d.sz), bypass);
      updateDivider(d.dividerId, { x: Number(nx.toFixed(3)), z: Number(nz.toFixed(3)) });
    }
  };

  const handlePointerUp = () => {
    const d = dragRef.current;
    if (d?.kind === "draw_wall") {
      const len = Math.hypot(d.x2 - d.x1, d.z2 - d.z1);
      if (len >= 0.25) {
        addWall({
          id: `wall-${Date.now()}`,
          name: `Wall ${scene.walls.length + 1}`,
          x1: d.x1,
          z1: d.z1,
          x2: d.x2,
          z2: d.z2,
          y: activeLevelY,
          height_m: 2.7,
          thickness_m: 0.16,
          color: "#e8e4dc",
          openings: [],
        });
      }
      setDrawPreview(null);
    }
    dragRef.current = null;
  };

  const minorGridPx = Math.max(10, scale * 0.5);
  const majorGridPx = minorGridPx * 2;

  return (
    <div
      className="relative h-full w-full select-none overflow-hidden bg-[#f4f6f9]"
      style={{
        backgroundImage: `
          linear-gradient(to right, rgba(15,23,42,0.08) 1px, transparent 1px),
          linear-gradient(to bottom, rgba(15,23,42,0.08) 1px, transparent 1px),
          linear-gradient(to right, rgba(15,23,42,0.035) 1px, transparent 1px),
          linear-gradient(to bottom, rgba(15,23,42,0.035) 1px, transparent 1px)
        `,
        backgroundSize: `${majorGridPx}px ${majorGridPx}px, ${majorGridPx}px ${majorGridPx}px, ${minorGridPx}px ${minorGridPx}px, ${minorGridPx}px ${minorGridPx}px`,
        cursor: tool === "draw_wall" ? "crosshair" : "default",
      }}
      onWheel={(e) => {
        e.preventDefault();
        setScale((prev) => Math.max(18, Math.min(200, prev * (e.deltaY < 0 ? 1.12 : 0.9))));
      }}
    >
      <svg
        ref={svgRef}
        className="h-full w-full touch-none"
        viewBox="-560 -380 1120 760"
        preserveAspectRatio="xMidYMid meet"
        onPointerDown={handlePointerDownBg}
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerUp}
        onPointerCancel={handlePointerUp}
      >
        {/* Floor slabs (curved arc paths or rotated rects, cutouts, and area readout) */}
        {sortedFloors
          .filter((fl) => !fl.hidden)
          .map((fl) => {
            const fw = fl.width_m ?? 8;
            const fd = fl.depth_m ?? 8;
            const w = fw * scale;
            const d = fd * scale;
            const p = toScreen(fl.x ?? 0, fl.z ?? 0);
            const isSel = selectedId === fl.id;
            const r = Math.min((fl.corner_radius_m ?? 0) * scale, w / 2, d / 2);
            const rot = fl.rotation_y_deg ?? 0;
            const area = (fw * fd).toFixed(1);

            if (fl.floor_shape === "curved") {
              const pathD = buildCurvedFloorSvgPath(fl, toScreen);
              return (
                <path
                  key={fl.id}
                  d={pathD}
                  fill={fl.base_color || "#b8a898"}
                  fillOpacity={0.78}
                  stroke={isSel ? "#7ee85a" : "#475569"}
                  strokeWidth={isSel ? 3 : 1.5}
                  className={tool === "select" ? "cursor-move" : ""}
                  onPointerDown={(e) => {
                    if (tool !== "select") return;
                    e.stopPropagation();
                    select(fl.id, "floor");
                    commitHistory();
                    const world = clientToWorld(e.clientX, e.clientY);
                    if (world) {
                      dragRef.current = {
                        kind: "floor",
                        floorId: fl.id,
                        sx: world.x,
                        sz: world.z,
                        origX: fl.x ?? 0,
                        origZ: fl.z ?? 0,
                      };
                      svgRef.current?.setPointerCapture(e.pointerId);
                    }
                  }}
                />
              );
            }

            return (
              <g key={fl.id} transform={`rotate(${rot} ${p.x} ${p.y})`}>
                <rect
                  x={p.x - w / 2}
                  y={p.y - d / 2}
                  width={w}
                  height={d}
                  rx={r}
                  ry={r}
                  fill={fl.base_color || "#e5dccb"}
                  fillOpacity={0.72}
                  stroke={isSel ? "#7ee85a" : "#64748b"}
                  strokeWidth={isSel ? 3 : 1.5}
                  className={tool === "select" ? "cursor-move" : ""}
                  onPointerDown={(e) => {
                    if (tool !== "select") return;
                    e.stopPropagation();
                    select(fl.id, "floor");
                    commitHistory();
                    const world = clientToWorld(e.clientX, e.clientY);
                    if (world) {
                      dragRef.current = {
                        kind: "floor",
                        floorId: fl.id,
                        sx: world.x,
                        sz: world.z,
                        origX: fl.x ?? 0,
                        origZ: fl.z ?? 0,
                      };
                      svgRef.current?.setPointerCapture(e.pointerId);
                    }
                  }}
                />
                {showLabels && w > 80 && d > 50 && (
                  <g className="pointer-events-none">
                    <text x={p.x} y={p.y - 6} textAnchor="middle" fontSize={11} fontWeight={700} fill="#1e293b">
                      {fl.name || "Floor"}
                    </text>
                    <text x={p.x} y={p.y + 9} textAnchor="middle" fontSize={10} fontWeight={500} fill="#475569">
                      {`${area} m²`}
                    </text>
                  </g>
                )}
                {(fl.cutouts || []).map((cut) => {
                  const cp = toScreen((fl.x ?? 0) + cut.x, (fl.z ?? 0) + cut.z);
                  const cw = cut.width_m * scale;
                  const cd = cut.depth_m * scale;
                  return cut.shape === "circle" ? (
                    <ellipse
                      key={cut.id}
                      cx={cp.x}
                      cy={cp.y}
                      rx={cw / 2}
                      ry={cd / 2}
                      fill="#f4f6f9"
                      stroke="#475569"
                      strokeWidth={1.5}
                      strokeDasharray="4 3"
                    />
                  ) : (
                    <rect
                      key={cut.id}
                      x={cp.x - cw / 2}
                      y={cp.y - cd / 2}
                      width={cw}
                      height={cd}
                      fill="#f4f6f9"
                      stroke="#475569"
                      strokeWidth={1.5}
                      strokeDasharray="4 3"
                    />
                  );
                })}
              </g>
            );
          })}

        {/* Walls (curved + straight paths, openings with door swings & window glazing, draggable endpoints) */}
        {scene.walls
          .filter((w) => !w.hidden && !isHiddenByLevel(w.y ?? 0, sortedFloors))
          .map((w) => {
            const pts = sampleWallPoints(w).map(([wx, wz]) => toScreen(wx, wz));
            const pathD = pts.map((pt, i) => `${i === 0 ? "M" : "L"}${pt.x.toFixed(1)},${pt.y.toFixed(1)}`).join(" ");
            const p1 = pts[0];
            const p2 = pts[pts.length - 1];
            const len = Math.hypot(w.x2 - w.x1, w.z2 - w.z1);
            const midPt = pts[Math.floor(pts.length / 2)];
            const dx = p2.x - p1.x;
            const dy = p2.y - p1.y;
            const normLen = Math.hypot(dx, dy) || 1;
            const nx = (-dy / normLen) * 18;
            const ny = (dx / normLen) * 18;
            const strokeW = Math.max(5, w.thickness_m * scale);
            const isSel = selectedId === w.id;
            const wallAng = Math.atan2(dy, dx);

            return (
              <g key={w.id}>
                {/* Outer dark outline for crisp architectural look */}
                <path
                  d={pathD}
                  fill="none"
                  stroke={isSel ? "#7ee85a" : "#0f172a"}
                  strokeWidth={strokeW + 2}
                  strokeLinecap="round"
                  strokeLinejoin="round"
                />
                {/* Inner wall fill (draggable in Select mode) */}
                <path
                  d={pathD}
                  fill="none"
                  stroke={isSel ? "#dcfce7" : "#334155"}
                  strokeWidth={strokeW - 1}
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  className={tool === "select" ? "cursor-move" : ""}
                  onPointerDown={(e) => {
                    if (tool !== "select") return;
                    e.stopPropagation();
                    select(w.id, "wall");
                    commitHistory();
                    const world = clientToWorld(e.clientX, e.clientY);
                    if (world) {
                      dragRef.current = {
                        kind: "wall",
                        wallId: w.id,
                        sx: world.x,
                        sz: world.z,
                        origX1: w.x1,
                        origZ1: w.z1,
                        origX2: w.x2,
                        origZ2: w.z2,
                      };
                      svgRef.current?.setPointerCapture(e.pointerId);
                    }
                  }}
                />

                {/* Doors (swing arc) & Windows (glazing line) */}
                {w.openings.map((op) => {
                  const t = Math.max(0, Math.min(1, (op.offset_m + op.width_m / 2) / Math.max(0.01, len)));
                  const ox = p1.x + dx * t;
                  const oy = p1.y + dy * t;
                  const ow = op.width_m * scale;
                  return (
                    <g
                      key={op.id}
                      transform={`translate(${ox}, ${oy}) rotate(${(wallAng * 180) / Math.PI})`}
                      className="pointer-events-none"
                    >
                      {/* Wall opening gap */}
                      <rect x={-ow / 2} y={-strokeW / 2 - 1} width={ow} height={strokeW + 2} fill="#f4f6f9" />
                      {op.type === "window" ? (
                        <>
                          <line x1={-ow / 2} y1={-1.5} x2={ow / 2} y2={-1.5} stroke="#0284c7" strokeWidth={2} />
                          <line x1={-ow / 2} y1={1.5} x2={ow / 2} y2={1.5} stroke="#0284c7" strokeWidth={2} />
                        </>
                      ) : (
                        <>
                          {/* Architectural 90° door leaf + swing arc */}
                          <line x1={-ow / 2} y1={0} x2={-ow / 2} y2={ow} stroke="#0f172a" strokeWidth={2} />
                          <path
                            d={`M ${-ow / 2} ${ow} A ${ow} ${ow} 0 0 0 ${ow / 2} 0`}
                            fill="none"
                            stroke="#64748b"
                            strokeWidth={1}
                            strokeDasharray="3 2"
                          />
                        </>
                      )}
                    </g>
                  );
                })}

                {/* Dimension pill */}
                {showLabels && (
                  <g transform={`translate(${midPt.x + nx}, ${midPt.y + ny})`} className="pointer-events-none">
                    <rect x={-26} y={-9} width={52} height={18} rx={4} fill="#ffffff" stroke="#cbd5e1" strokeWidth={1} />
                    <text textAnchor="middle" dominantBaseline="central" fontSize={10} fontWeight={600} fill="#0f172a">
                      {`${len.toFixed(2)} m`}
                    </text>
                  </g>
                )}

                {/* Draggable endpoint handles when selected */}
                {isSel &&
                  tool === "select" &&
                  (["start", "end"] as const).map((end) => {
                    const ep = end === "start" ? p1 : p2;
                    return (
                      <circle
                        key={end}
                        cx={ep.x}
                        cy={ep.y}
                        r={7}
                        fill="#7ee85a"
                        stroke="#0f172a"
                        strokeWidth={2}
                        className="cursor-grab"
                        onPointerDown={(e) => {
                          e.stopPropagation();
                          commitHistory();
                          dragRef.current = {
                            kind: "wall_end",
                            wallId: w.id,
                            end,
                            anchorX: end === "start" ? w.x2 : w.x1,
                            anchorZ: end === "start" ? w.z2 : w.z1,
                          };
                          svgRef.current?.setPointerCapture(e.pointerId);
                        }}
                      />
                    );
                  })}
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
                  className={tool === "select" ? "cursor-move" : ""}
                  onPointerDown={(e) => {
                    if (tool !== "select") return;
                    e.stopPropagation();
                    select(d.id, "divider");
                    commitHistory();
                    const world = clientToWorld(e.clientX, e.clientY);
                    if (world) {
                      dragRef.current = {
                        kind: "divider",
                        dividerId: d.id,
                        sx: world.x,
                        sz: world.z,
                        origX: d.x,
                        origZ: d.z,
                      };
                      svgRef.current?.setPointerCapture(e.pointerId);
                    }
                  }}
                />
              );
            }
            return (
              <rect
                key={d.id}
                x={p.x - (d.width_m * scale) / 2}
                y={p.y - Math.max(4, d.thickness_m * scale) / 2}
                width={d.width_m * scale}
                height={Math.max(4, d.thickness_m * scale)}
                transform={`rotate(${-d.rotation_y_deg} ${p.x} ${p.y})`}
                fill={isSel ? "#7ee85a" : d.color || "#94a3b8"}
                stroke="#0f172a"
                strokeWidth={1.2}
                className={tool === "select" ? "cursor-move" : ""}
                onPointerDown={(e) => {
                  if (tool !== "select") return;
                  e.stopPropagation();
                  select(d.id, "divider");
                  commitHistory();
                  const world = clientToWorld(e.clientX, e.clientY);
                  if (world) {
                    dragRef.current = {
                      kind: "divider",
                      dividerId: d.id,
                      sx: world.x,
                      sz: world.z,
                      origX: d.x,
                      origZ: d.z,
                    };
                    svgRef.current?.setPointerCapture(e.pointerId);
                  }
                }}
              />
            );
          })}

        {/* Furniture, Doors, & Stairs */}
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
            const isRound = f.shape === "cylinder" || f.shape === "column" || f.shape === "revolving_door";
            return (
              <g
                key={f.id}
                className={tool === "select" ? "cursor-move" : ""}
                onPointerDown={(e) => {
                  if (tool !== "select") return;
                  e.stopPropagation();
                  select(f.id, "furniture");
                  commitHistory();
                  const world = clientToWorld(e.clientX, e.clientY);
                  if (world) {
                    dragRef.current = {
                      kind: "furniture",
                      itemId: f.id,
                      sx: world.x,
                      sz: world.z,
                      origX: f.x,
                      origZ: f.z,
                    };
                    svgRef.current?.setPointerCapture(e.pointerId);
                  }
                }}
              >
                {isSpiral ? (
                  <circle
                    cx={p.x}
                    cy={p.y}
                    r={outerR}
                    fill={f.color || "#d97706"}
                    fillOpacity={0.65}
                    stroke={isSel ? "#7ee85a" : "#0f172a"}
                    strokeWidth={isSel ? 2.5 : 1.2}
                  />
                ) : f.shape === "revolving_door" ? (
                  <g>
                    <circle
                      cx={p.x}
                      cy={p.y}
                      r={Math.min(w, d) / 2}
                      fill="#bae6fd"
                      fillOpacity={0.45}
                      stroke={isSel ? "#7ee85a" : "#0f172a"}
                      strokeWidth={isSel ? 2.5 : 1.5}
                    />
                    <line x1={p.x - Math.min(w, d) / 2} y1={p.y} x2={p.x + Math.min(w, d) / 2} y2={p.y} stroke="#0f172a" strokeWidth={1.5} />
                    <line x1={p.x} y1={p.y - Math.min(w, d) / 2} x2={p.x} y2={p.y + Math.min(w, d) / 2} stroke="#0f172a" strokeWidth={1.5} />
                  </g>
                ) : f.shape === "hollow_box" ? (
                  <rect
                    x={p.x - w / 2}
                    y={p.y - d / 2}
                    width={w}
                    height={d}
                    transform={`rotate(${-f.rotation_y_deg} ${p.x} ${p.y})`}
                    fill={f.color || "#64748b"}
                    fillOpacity={0.14}
                    stroke={isSel ? "#7ee85a" : "#0f172a"}
                    strokeWidth={isSel ? 3 : 2.5}
                    rx={2}
                  />
                ) : (
                  <rect
                    x={p.x - w / 2}
                    y={p.y - d / 2}
                    width={w}
                    height={d}
                    transform={`rotate(${-f.rotation_y_deg} ${p.x} ${p.y})`}
                    fill={f.shape === "auto_door" ? "#bae6fd" : f.color || "#64748b"}
                    fillOpacity={0.78}
                    stroke={isSel ? "#7ee85a" : "#0f172a"}
                    strokeWidth={isSel ? 2.5 : 1.2}
                    rx={isRound ? Math.min(w, d) / 2 : 2}
                  />
                )}
                {showLabels && (
                  <text
                    x={p.x}
                    y={p.y}
                    textAnchor="middle"
                    dominantBaseline="central"
                    fontSize={9}
                    fontWeight={600}
                    fill="#0f172a"
                    className="pointer-events-none"
                  >
                    {f.name.slice(0, 14)}
                  </text>
                )}
              </g>
            );
          })}

        {/* Live preview while drawing a new wall */}
        {drawPreview && (() => {
          const p1 = toScreen(drawPreview.x1, drawPreview.z1);
          const p2 = toScreen(drawPreview.x2, drawPreview.z2);
          const len = Math.hypot(drawPreview.x2 - drawPreview.x1, drawPreview.z2 - drawPreview.z1);
          return (
            <g className="pointer-events-none">
              <line x1={p1.x} y1={p1.y} x2={p2.x} y2={p2.y} stroke="#7ee85a" strokeWidth={6} strokeLinecap="round" strokeDasharray="6 4" />
              <circle cx={p1.x} cy={p1.y} r={5} fill="#7ee85a" />
              <circle cx={p2.x} cy={p2.y} r={5} fill="#7ee85a" />
              <rect x={(p1.x + p2.x) / 2 - 26} y={(p1.y + p2.y) / 2 - 22} width={52} height={18} rx={4} fill="#0f172a" />
              <text x={(p1.x + p2.x) / 2} y={(p1.y + p2.y) / 2 - 13} textAnchor="middle" dominantBaseline="central" fontSize={10} fontWeight={700} fill="#7ee85a">
                {`${len.toFixed(2)} m`}
              </text>
            </g>
          );
        })()}
      </svg>

      {/* Planner 5D–style floating bottom toolbar */}
      <div className="pointer-events-auto absolute bottom-4 left-1/2 z-20 flex -translate-x-1/2 items-center gap-1 rounded-full border border-white/15 bg-[#0d0d0d]/92 p-1.5 text-xs text-white shadow-2xl backdrop-blur">
        <button
          type="button"
          onClick={() => setTool("select")}
          className={`inline-flex h-8 items-center gap-1.5 rounded-full px-3 font-medium transition ${
            tool === "select" ? "bg-[#7ee85a] text-[#000001]" : "text-white/75 hover:bg-white/10"
          }`}
        >
          <MousePointer2 className="h-3.5 w-3.5" />
          Select
        </button>
        <button
          type="button"
          onClick={() => setTool("draw_wall")}
          className={`inline-flex h-8 items-center gap-1.5 rounded-full px-3 font-medium transition ${
            tool === "draw_wall" ? "bg-[#7ee85a] text-[#000001]" : "text-white/75 hover:bg-white/10"
          }`}
        >
          <BrickWall className="h-3.5 w-3.5" />
          Draw Wall
        </button>

        <span className="mx-1 h-4 w-px bg-white/15" />

        <button
          type="button"
          onClick={() => setShowLabels((v) => !v)}
          title="Toggle dimensions & labels"
          className={`flex h-8 w-8 items-center justify-center rounded-full transition ${
            showLabels ? "bg-white/15 text-[#7ee85a]" : "text-white/60 hover:bg-white/10"
          }`}
        >
          <Tag className="h-3.5 w-3.5" />
        </button>
        <button
          type="button"
          onClick={() => setScale((s) => Math.max(18, s * 0.85))}
          title="Zoom out"
          className="flex h-8 w-8 items-center justify-center rounded-full text-white/75 hover:bg-white/10"
        >
          <Minus className="h-3.5 w-3.5" />
        </button>
        <span className="min-w-[42px] text-center text-[11px] font-semibold text-white/80">
          {Math.round((scale / 60) * 100)}%
        </span>
        <button
          type="button"
          onClick={() => setScale((s) => Math.min(200, s * 1.18))}
          title="Zoom in"
          className="flex h-8 w-8 items-center justify-center rounded-full text-white/75 hover:bg-white/10"
        >
          <Plus className="h-3.5 w-3.5" />
        </button>
        <button
          type="button"
          onClick={handleFitView}
          title="Fit room to screen"
          className="flex h-8 w-8 items-center justify-center rounded-full text-white/75 hover:bg-white/10"
        >
          <Maximize2 className="h-3.5 w-3.5" />
        </button>
      </div>
    </div>
  );
}
