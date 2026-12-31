"use client";

import React, { useEffect, useMemo, useState } from "react";
import * as THREE from "three";
import type { Divider, Opening, Wall } from "@/lib/types";
import { useThree, type ThreeEvent } from "@react-three/fiber";
import { resolveAssetUrl } from "@/lib/api";
import { CORNER_SNAP_THRESHOLD_M, findNearestFloorEdgeSnap, snapToGrid } from "@/lib/snapping";
import { getSortedFloors, isHiddenByLevel } from "@/lib/levels";
import { useMappedTexture, getVariationNoiseMap } from "@/lib/useMappedTexture";
import { useSceneStore } from "@/store/useSceneStore";

function useOptionalTexture(url: string | null | undefined) {
  const [tex, setTex] = useState<THREE.Texture | null>(null);
  useEffect(() => {
    if (!url) {
      setTex(null);
      return;
    }
    const resolved = resolveAssetUrl(url);
    if (!resolved) {
      setTex(null);
      return;
    }
    const loader = new THREE.TextureLoader();
    loader.setCrossOrigin("anonymous");
    let cancelled = false;
    loader.load(
      resolved,
      (t) => {
        if (cancelled) return;
        t.wrapS = THREE.RepeatWrapping;
        t.wrapT = THREE.RepeatWrapping;
        t.colorSpace = THREE.SRGBColorSpace;
        t.needsUpdate = true;
        setTex(t);
      },
      undefined,
      () => {
        if (!cancelled) setTex(null);
      }
    );
    return () => {
      cancelled = true;
    };
  }, [url]);
  return tex;
}

const FLOOR_PLANE = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);

interface WallBlock {
  key: string;
  centerX: number;
  centerY: number;
  width: number;
  height: number;
}

/**
 * 1D interval sweep along a wall's length to build rectangular solid blocks
 * (piers, lintels, sills) around door and window cutouts.
 */
function buildWallBlocks(wall: Wall, length: number): WallBlock[] {
  const blocks: WallBlock[] = [];
  const validOpenings: Opening[] = [...wall.openings]
    .filter((o) => o.width_m > 0 && o.height_m > 0 && o.offset_m < length)
    .sort((a, b) => a.offset_m - b.offset_m);

  let cursor = 0;

  validOpenings.forEach((op, idx) => {
    const start = Math.max(cursor, Math.min(length, op.offset_m));
    const end = Math.max(start, Math.min(length, op.offset_m + op.width_m));
    const opWidth = end - start;
    if (opWidth <= 0.01) return;

    // Left pier
    if (start > cursor + 0.01) {
      const pierW = start - cursor;
      blocks.push({
        key: `${wall.id}-pier-${idx}`,
        centerX: cursor + pierW / 2 - length / 2,
        centerY: wall.height_m / 2,
        width: pierW,
        height: wall.height_m,
      });
    }

    const sillH = op.type === "door" ? 0 : Math.max(0, Math.min(wall.height_m, op.sill_height_m));
    const topY = Math.min(wall.height_m, sillH + op.height_m);

    // Sill below window
    if (sillH > 0.01) {
      blocks.push({
        key: `${wall.id}-sill-${idx}`,
        centerX: start + opWidth / 2 - length / 2,
        centerY: sillH / 2,
        width: opWidth,
        height: sillH,
      });
    }

    // Lintel above door/window
    const lintelH = wall.height_m - topY;
    if (lintelH > 0.01) {
      blocks.push({
        key: `${wall.id}-lintel-${idx}`,
        centerX: start + opWidth / 2 - length / 2,
        centerY: topY + lintelH / 2,
        width: opWidth,
        height: lintelH,
      });
    }

    cursor = end;
  });

  // Trailing pier
  if (cursor < length - 0.01) {
    const pierW = length - cursor;
    blocks.push({
      key: `${wall.id}-pier-end`,
      centerX: cursor + pierW / 2 - length / 2,
      centerY: wall.height_m / 2,
      width: pierW,
      height: wall.height_m,
    });
  }

  return blocks;
}

/**
 * Renders a window glass pane and optional grille mullions as curved ribbon
 * BufferGeometries that conform to shaped/curved walls instead of protruding
 * as a flat straight box.
 */
function CurvedWindowPane({
  opening,
  length,
  wallThickness,
  wallShape,
  curveAmp,
  freq,
  polySides,
}: {
  opening: Opening;
  length: number;
  wallThickness: number;
  wallShape: string;
  curveAmp: number;
  freq: number;
  polySides: number;
}) {
  const { glassGeo, grilleGeos } = useMemo(() => {
    const safeLen = Math.max(0.01, length);
    const tStart = Math.max(0, Math.min(1, opening.offset_m / safeLen));
    const tEnd = Math.max(0, Math.min(1, (opening.offset_m + opening.width_m) / safeLen));
    const yBottom = opening.sill_height_m;
    const yTop = opening.sill_height_m + opening.height_m;
    const glassThick = Math.min(0.02, wallThickness * 0.25);
    const barThick = Math.min(0.035, Math.max(0.02, wallThickness * 0.25));
    const barDepth = Math.min(0.04, wallThickness * 0.45);

    /** Evaluate the local Z offset along the wall curve at normalized parameter t in [0, 1]. */
    const zAt = (t: number) => {
      if (wallShape === "curve" || wallShape === "polygon") return 4 * curveAmp * t * (1 - t);
      if (wallShape === "s_curve" || wallShape === "wave") return curveAmp * Math.sin(t * Math.PI * 2 * freq);
      return 0;
    };

    /** Build sorted normalized parameter samples across [a, b] matching the wall mesh segmentation. */
    const buildTs = (a: number, b: number, minSegs = 24): number[] => {
      if (wallShape === "polygon") {
        const set = new Set<number>([a, b]);
        for (let i = 0; i <= polySides; i++) {
          const ti = i / polySides;
          if (ti > a + 1e-4 && ti < b - 1e-4) set.add(ti);
        }
        return Array.from(set).sort((x, y) => x - y);
      }
      const segs = Math.max(minSegs, Math.ceil((b - a) * Math.max(64, freq * 24)));
      const out: number[] = [];
      for (let i = 0; i <= segs; i++) {
        out.push(a + ((b - a) * i) / segs);
      }
      return out;
    };

    /** Compute centerline (x, z) position and unit normal (nx, nz) at normalized curve parameter t. */
    const pointAndNormal = (t: number): { x: number; z: number; nx: number; nz: number } => {
      const eps = 0.002;
      const t0 = Math.max(0, t - eps);
      const t1 = Math.min(1, t + eps);
      const tx = (t1 - t0) * safeLen;
      const tz = zAt(t1) - zAt(t0);
      const tLen = Math.hypot(tx, tz) || 1;
      return {
        x: (t - 0.5) * safeLen,
        z: zAt(t),
        nx: -tz / tLen,
        nz: tx / tLen,
      };
    };

    /** Extrude a closed curved ribbon BufferGeometry along parameter samples ts with variable bottom/top Y bounds. */
    const buildRibbonGeo = (
      ts: number[],
      y0Fn: (u: number) => number,
      y1Fn: (u: number) => number,
      depth: number
    ): THREE.BufferGeometry => {
      const halfD = depth / 2;
      const positions: number[] = [];
      const indices: number[] = [];

      const pushQuad = (
        a: [number, number, number],
        b: [number, number, number],
        c: [number, number, number],
        d: [number, number, number]
      ) => {
        const base = positions.length / 3;
        positions.push(...a, ...b, ...c, ...d);
        indices.push(base, base + 1, base + 2, base, base + 2, base + 3);
      };

      const leftPts = ts.map((t) => {
        const p = pointAndNormal(t);
        return [p.x + p.nx * halfD, p.z + p.nz * halfD] as [number, number];
      });
      const rightPts = ts.map((t) => {
        const p = pointAndNormal(t);
        return [p.x - p.nx * halfD, p.z - p.nz * halfD] as [number, number];
      });

      const n = ts.length - 1;
      for (let i = 0; i < n; i++) {
        const u0 = i / n;
        const u1 = (i + 1) / n;
        const y0a = y0Fn(u0);
        const y1a = y1Fn(u0);
        const y0b = y0Fn(u1);
        const y1b = y1Fn(u1);
        const l0 = leftPts[i];
        const l1 = leftPts[i + 1];
        const r0 = rightPts[i];
        const r1 = rightPts[i + 1];

        // Front & back faces
        pushQuad([l0[0], y0a, l0[1]], [l1[0], y0b, l1[1]], [l1[0], y1b, l1[1]], [l0[0], y1a, l0[1]]);
        pushQuad([r1[0], y0b, r1[1]], [r0[0], y0a, r0[1]], [r0[0], y1a, r0[1]], [r1[0], y1b, r1[1]]);
        // Top & bottom caps
        pushQuad([l0[0], y1a, l0[1]], [l1[0], y1b, l1[1]], [r1[0], y1b, r1[1]], [r0[0], y1a, r0[1]]);
        pushQuad([r0[0], y0a, r0[1]], [r1[0], y0b, r1[1]], [l1[0], y0b, l1[1]], [l0[0], y0a, l0[1]]);
        if (i === 0) {
          pushQuad([r0[0], y0a, r0[1]], [l0[0], y0a, l0[1]], [l0[0], y1a, l0[1]], [r0[0], y1a, r0[1]]);
        }
        if (i === n - 1) {
          pushQuad([l1[0], y0b, l1[1]], [r1[0], y0b, r1[1]], [r1[0], y1b, r1[1]], [l1[0], y1b, l1[1]]);
        }
      }

      const geo = new THREE.BufferGeometry();
      geo.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
      geo.setIndex(indices);
      geo.computeVertexNormals();
      return geo;
    };

    const spanTs = buildTs(tStart, tEnd);
    const glass = buildRibbonGeo(spanTs, () => yBottom, () => yTop, glassThick);
    const grilles: THREE.BufferGeometry[] = [];
    const spanT = Math.max(0.001, tEnd - tStart);
    const halfBar = barThick / 2;

    const addVerticalBar = (tPos: number) => {
      const dt = Math.min(spanT * 0.25, halfBar / safeLen);
      const vTs = buildTs(Math.max(tStart, tPos - dt), Math.min(tEnd, tPos + dt), 2);
      grilles.push(buildRibbonGeo(vTs, () => yBottom, () => yTop, barDepth));
    };

    if (opening.grille === "cross") {
      const yMid = (yBottom + yTop) / 2;
      grilles.push(buildRibbonGeo(spanTs, () => yMid - halfBar, () => yMid + halfBar, barDepth));
      addVerticalBar((tStart + tEnd) / 2);
    } else if (opening.grille === "grid") {
      const h1 = yBottom + opening.height_m / 3;
      const h2 = yBottom + (opening.height_m * 2) / 3;
      grilles.push(buildRibbonGeo(spanTs, () => h1 - halfBar, () => h1 + halfBar, barDepth));
      grilles.push(buildRibbonGeo(spanTs, () => h2 - halfBar, () => h2 + halfBar, barDepth));
      addVerticalBar(tStart + spanT / 3);
      addVerticalBar(tStart + (spanT * 2) / 3);
    } else if (opening.grille === "diagonal") {
      grilles.push(
        buildRibbonGeo(
          spanTs,
          (u) => Math.max(yBottom, yBottom + opening.height_m * u - halfBar),
          (u) => Math.min(yTop, yBottom + opening.height_m * u + halfBar),
          barDepth
        )
      );
      grilles.push(
        buildRibbonGeo(
          spanTs,
          (u) => Math.max(yBottom, yTop - opening.height_m * u - halfBar),
          (u) => Math.min(yTop, yTop - opening.height_m * u + halfBar),
          barDepth
        )
      );
    }

    return { glassGeo: glass, grilleGeos: grilles };
  }, [opening.offset_m, opening.width_m, opening.sill_height_m, opening.height_m, opening.grille, length, wallThickness, wallShape, curveAmp, freq, polySides]);

  useEffect(() => {
    return () => {
      glassGeo.dispose();
      grilleGeos.forEach((g) => g.dispose());
    };
  }, [glassGeo, grilleGeos]);

  return (
    <group>
      <mesh geometry={glassGeo}>
        <meshStandardMaterial
          color="#bae6fd"
          transparent
          opacity={0.35}
          roughness={0.08}
          metalness={0.1}
          side={THREE.DoubleSide}
        />
      </mesh>
      {grilleGeos.map((geo, idx) => (
        <mesh key={idx} geometry={geo}>
          <meshStandardMaterial color="#f5f5f4" roughness={0.5} side={THREE.DoubleSide} />
        </mesh>
      ))}
    </group>
  );
}

/**
 * Renders the wall spandrel infill mesh around shaped openings (arch, circle,
 * diamond). When `curveConfig` is provided for a curved/shaped wall, every
 * vertex is bent along the exact wall curve and normal so the cutout mesh wraps
 * seamlessly around the curved window.
 */
function OpeningShapeSpandrel({
  shape,
  width,
  height,
  thickness,
  bottomY,
  color,
  isSelected,
  curveConfig,
}: {
  shape: "arch" | "circle" | "diamond";
  width: number;
  height: number;
  thickness: number;
  bottomY: number;
  color: string;
  isSelected: boolean;
  curveConfig?: {
    offsetM: number;
    wallLength: number;
    wallShape: string;
    curveAmp: number;
    freq: number;
  };
}) {
  const geometry = useMemo(() => {
    const hw = width / 2;
    const hh = height / 2;
    const outer = new THREE.Shape();
    outer.moveTo(-hw, 0);
    outer.lineTo(hw, 0);
    outer.lineTo(hw, height);
    outer.lineTo(-hw, height);
    outer.closePath();

    const hole = new THREE.Path();
    if (shape === "arch") {
      const r = Math.min(hw, height - 0.05);
      const straightH = Math.max(0.05, height - r);
      hole.moveTo(-hw, 0);
      hole.lineTo(hw, 0);
      hole.lineTo(hw, straightH);
      hole.absarc(0, straightH, r, 0, Math.PI, false);
      hole.closePath();
    } else if (shape === "circle") {
      hole.absellipse(0, hh, hw, hh, 0, Math.PI * 2, false, 0);
    } else {
      // Diamond cutout
      hole.moveTo(0, 0);
      hole.lineTo(hw, hh);
      hole.lineTo(0, height);
      hole.lineTo(-hw, hh);
      hole.closePath();
    }
    outer.holes.push(hole);
    const geo = new THREE.ExtrudeGeometry(outer, {
      depth: thickness,
      bevelEnabled: false,
      curveSegments: 24,
    });
    geo.translate(0, 0, -thickness / 2);

    if (curveConfig) {
      const { offsetM, wallLength, wallShape, curveAmp, freq } = curveConfig;
      const safeLen = Math.max(0.01, wallLength);
      const zAt = (t: number) => {
        if (wallShape === "curve" || wallShape === "polygon") return 4 * curveAmp * t * (1 - t);
        if (wallShape === "s_curve" || wallShape === "wave") return curveAmp * Math.sin(t * Math.PI * 2 * freq);
        return 0;
      };
      const pos = geo.attributes.position;
      const cx = offsetM + width / 2 - safeLen / 2;
      for (let i = 0; i < pos.count; i++) {
        const vx = pos.getX(i);
        const vy = pos.getY(i);
        const vz = pos.getZ(i);
        const localX = cx + vx;
        const t = Math.max(0, Math.min(1, localX / safeLen + 0.5));
        const eps = 0.002;
        const t0 = Math.max(0, t - eps);
        const t1 = Math.min(1, t + eps);
        const tx = (t1 - t0) * safeLen;
        const tz = zAt(t1) - zAt(t0);
        const tLen = Math.hypot(tx, tz) || 1;
        const nx = -tz / tLen;
        const nz = tx / tLen;
        const zCenter = zAt(t);
        pos.setXYZ(i, localX + nx * vz, vy, zCenter + nz * vz);
      }
      pos.needsUpdate = true;
      geo.computeVertexNormals();
    }

    return geo;
  }, [shape, width, height, thickness, curveConfig]);

  useEffect(() => {
    return () => {
      geometry.dispose();
    };
  }, [geometry]);

  return (
    <mesh position={[0, bottomY, 0]} geometry={geometry} castShadow receiveShadow>
      <meshStandardMaterial
        color={isSelected ? "#d97706" : color}
        roughness={0.85}
        metalness={0.02}
        side={THREE.DoubleSide}
      />
    </mesh>
  );
}

function HingedDoorLeaf({
  opening,
  centerX,
  thickness,
  onToggleOpen,
}: {
  opening: Opening;
  centerX: number;
  thickness: number;
  onToggleOpen: () => void;
}) {
  const isLeftHinge = !opening.flip_swing;
  const openRad = ((opening.door_open_deg ?? 0) * Math.PI) / 180;
  // Combine hinge side (Left/Right) with swing direction (Inward/Outward)
  const dir = (isLeftHinge ? -1 : 1) * (opening.swing_out ? -1 : 1);
  const swingAngle = dir * openRad;
  const hingeX = isLeftHinge ? centerX - opening.width_m / 2 : centerX + opening.width_m / 2;
  const leafOffsetX = isLeftHinge ? opening.width_m / 2 : -opening.width_m / 2;
  const leafThickness = Math.max(0.035, Math.min(0.055, thickness * 0.45));
  const handleX = isLeftHinge ? opening.width_m - 0.1 : -(opening.width_m - 0.1);
  const doorW = Math.max(0.1, opening.width_m - 0.02);
  const leafColor = opening.door_color || "#8c6244";
  const handleY = Math.min(1.0, opening.height_m * 0.48);

  const archedGeo = useMemo(() => {
    if (!opening.arched) return null;
    const hw = doorW / 2;
    const r = Math.min(hw, opening.height_m - 0.05);
    const straightH = Math.max(0.05, opening.height_m - r);
    const shape = new THREE.Shape();
    shape.moveTo(-hw, 0);
    shape.lineTo(hw, 0);
    shape.lineTo(hw, straightH);
    shape.absarc(0, straightH, r, 0, Math.PI, false);
    shape.closePath();
    const geo = new THREE.ExtrudeGeometry(shape, { depth: leafThickness, bevelEnabled: false });
    geo.translate(0, 0, -leafThickness / 2);
    return geo;
  }, [opening.arched, doorW, opening.height_m, leafThickness]);

  return (
    <group position={[hingeX, 0, 0]} rotation={[0, swingAngle, 0]}>
      {opening.arched && archedGeo ? (
        <mesh
          position={[leafOffsetX, 0, 0]}
          geometry={archedGeo}
          castShadow
          receiveShadow
          onPointerDown={(e) => {
            e.stopPropagation();
            onToggleOpen();
          }}
        >
          <meshStandardMaterial color={leafColor} roughness={0.62} metalness={0.05} />
        </mesh>
      ) : (
        <mesh
          position={[leafOffsetX, opening.height_m / 2, 0]}
          castShadow
          receiveShadow
          onPointerDown={(e) => {
            e.stopPropagation();
            onToggleOpen();
          }}
        >
          <boxGeometry args={[doorW, Math.max(0.1, opening.height_m - 0.01), leafThickness]} />
          <meshStandardMaterial color={leafColor} roughness={0.62} metalness={0.05} />
        </mesh>
      )}
      {/* Door handle (front & back) */}
      <mesh position={[handleX, handleY, leafThickness / 2 + 0.02]}>
        <boxGeometry args={[0.11, 0.025, 0.035]} />
        <meshStandardMaterial color="#d4d4d8" roughness={0.25} metalness={0.85} />
      </mesh>
      <mesh position={[handleX, handleY, -leafThickness / 2 - 0.02]}>
        <boxGeometry args={[0.11, 0.025, 0.035]} />
        <meshStandardMaterial color="#d4d4d8" roughness={0.25} metalness={0.85} />
      </mesh>
    </group>
  );
}

function WallMesh({ wall }: { wall: Wall }) {
  const { gl, camera, controls } = useThree();
  const raycaster = useMemo(() => new THREE.Raycaster(), []);
  const ndc = useMemo(() => new THREE.Vector2(), []);
  const selectedId = useSceneStore((s) => s.selectedId);
  const select = useSceneStore((s) => s.select);
  const allWalls = useSceneStore((s) => s.scene.walls);
  const snapGrid = useSceneStore((s) => s.snapSettings.grid);
  const snapWalls = useSceneStore((s) => s.snapSettings.walls);
  const updateWall = useSceneStore((s) => s.updateWall);
  const commitHistory = useSceneStore((s) => s.commitHistory);
  const setDraggingObject = useSceneStore((s) => s.setDraggingObject);
  const isSelected = selectedId === wall.id;
  const innerTex = useMappedTexture(wall.inner_texture_url, wall.inner_texture_transform);
  const outerTex = useMappedTexture(wall.outer_texture_url, wall.outer_texture_transform);
  const noiseMap = useMemo(() => getVariationNoiseMap(), []);
  const innerVar = wall.inner_texture_transform?.variation ?? 0;
  const outerVar = wall.outer_texture_transform?.variation ?? 0;
  const innerColor = isSelected ? "#d97706" : wall.inner_color || wall.color;
  const outerColor = isSelected ? "#d97706" : wall.outer_color || wall.color;
  const edgeColor = isSelected ? "#d97706" : wall.color;
  const dragRef = React.useRef<{
    active: boolean;
    startX: number;
    startZ: number;
    origX1: number;
    origZ1: number;
    origX2: number;
    origZ2: number;
  }>({ active: false, startX: 0, startZ: 0, origX1: 0, origZ1: 0, origX2: 0, origZ2: 0 });
  const hitPoint = useMemo(() => new THREE.Vector3(), []);

  const { length, midX, midZ, angleY, blocks } = useMemo(() => {
    const dx = wall.x2 - wall.x1;
    const dz = wall.z2 - wall.z1;
    const len = Math.max(0.05, Math.sqrt(dx * dx + dz * dz));
    return {
      length: len,
      midX: (wall.x1 + wall.x2) / 2,
      midZ: (wall.z1 + wall.z2) / 2,
      angleY: -Math.atan2(dz, dx),
      blocks: buildWallBlocks(wall, len),
    };
  }, [wall]);

  const handlePointerDown = (e: ThreeEvent<PointerEvent>) => {
    if (useSceneStore.getState().orbitMode || wall.locked) return;
    // Left-click drags MUST orbit the camera — never select/grab on pointerdown!
    // Selection happens in onClick (only when e.delta <= 4).
    if (e.button !== 2) return;
    e.stopPropagation();
    select(wall.id, "wall");
    const wallElev = wall.y ?? 0;
    const wallPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), -wallElev);
    if (Math.abs(e.ray.direction.y) < 0.04) return;
    if (!e.ray.intersectPlane(wallPlane, hitPoint)) return;
    commitHistory();
    dragRef.current = {
      active: true,
      startX: hitPoint.x,
      startZ: hitPoint.z,
      origX1: wall.x1,
      origZ1: wall.z1,
      origX2: wall.x2,
      origZ2: wall.z2,
    };
    const orbit = controls as { enabled?: boolean } | null;
    if (orbit) orbit.enabled = false;
    setDraggingObject(true);
    const dom = gl.domElement;
    dom.style.cursor = "grabbing";

    const onWinMove = (moveEv: PointerEvent) => {
      if (!dragRef.current.active) return;
      const rect = dom.getBoundingClientRect();
      ndc.set(
        ((moveEv.clientX - rect.left) / rect.width) * 2 - 1,
        -((moveEv.clientY - rect.top) / rect.height) * 2 + 1
      );
      raycaster.setFromCamera(ndc, camera);
      if (Math.abs(raycaster.ray.direction.y) < 0.04) return;
      if (!raycaster.ray.intersectPlane(wallPlane, hitPoint)) return;
      let dx = hitPoint.x - dragRef.current.startX;
      let dz = hitPoint.z - dragRef.current.startZ;
      const bypass = moveEv.shiftKey || moveEv.altKey || moveEv.ctrlKey;
      if (snapGrid && !bypass) {
        dx = snapToGrid(dx);
        dz = snapToGrid(dz);
      }

      let nextX1 = dragRef.current.origX1 + dx;
      let nextZ1 = dragRef.current.origZ1 + dz;
      let nextX2 = dragRef.current.origX2 + dx;
      let nextZ2 = dragRef.current.origZ2 + dz;

      // Magnetic snapping to nearby wall corners, midpoints, AND floor edges/corners (including curved floors)
      if (snapWalls && !bypass) {
        const CORNER_SNAP_M = CORNER_SNAP_THRESHOLD_M;
        let bestDist = CORNER_SNAP_M;
        let snapDx = 0;
        let snapDz = 0;
        const myPts = [
          { x: nextX1, z: nextZ1 },
          { x: nextX2, z: nextZ2 },
        ];
        const stateSnap = useSceneStore.getState().scene;
        for (const other of stateSnap.walls) {
          if (other.id === wall.id) continue;
          const otherPts = [
            { x: other.x1, z: other.z1 },
            { x: other.x2, z: other.z2 },
            { x: (other.x1 + other.x2) / 2, z: (other.z1 + other.z2) / 2 },
          ];
          for (const mp of myPts) {
            for (const op of otherPts) {
              const dist = Math.hypot(op.x - mp.x, op.z - mp.z);
              if (dist < bestDist) {
                bestDist = dist;
                snapDx = op.x - mp.x;
                snapDz = op.z - mp.z;
              }
            }
          }
        }
        const floorsNow = [
          ...(stateSnap.flooring ? [stateSnap.flooring] : []),
          ...(stateSnap.floorings || []),
        ];
        for (const mp of myPts) {
          const flSnap = findNearestFloorEdgeSnap(mp.x, mp.z, floorsNow, bestDist);
          if (flSnap) {
            bestDist = flSnap.dist;
            snapDx = flSnap.dx;
            snapDz = flSnap.dz;
          }
        }
        if (bestDist < CORNER_SNAP_M) {
          nextX1 += snapDx;
          nextZ1 += snapDz;
          nextX2 += snapDx;
          nextZ2 += snapDz;
        }
      }

      const stateNow = useSceneStore.getState();
      const curWall = stateNow.scene.walls.find((w) => w.id === wall.id);
      const singleOnly = moveEv.altKey || moveEv.ctrlKey || moveEv.metaKey;
      const parentGrp = !singleOnly
        ? (stateNow.scene.groups || []).find((g) => g.memberIds.includes(wall.id))
        : undefined;
      if (parentGrp && curWall) {
        stateNow.moveGroupLive(parentGrp.id, nextX1 - curWall.x1, nextZ1 - curWall.z1);
      } else {
        updateWall(wall.id, {
          x1: nextX1,
          z1: nextZ1,
          x2: nextX2,
          z2: nextZ2,
        });
      }
    };

    const stopDrag = () => {
      dragRef.current.active = false;
      if (orbit) orbit.enabled = true;
      setDraggingObject(false);
      dom.style.cursor = "auto";
      window.removeEventListener("pointermove", onWinMove);
      window.removeEventListener("pointerup", stopDrag);
      window.removeEventListener("pointercancel", stopDrag);
    };
    window.addEventListener("pointermove", onWinMove);
    window.addEventListener("pointerup", stopDrag);
    window.addEventListener("pointercancel", stopDrag);
  };

  const handlePointerMove = () => {
    // Handled via window pointermove inside handlePointerDown for smooth dragging on any level
  };

  const handlePointerUp = (e: ThreeEvent<PointerEvent>) => {
    if (!dragRef.current.active) return;
    e.stopPropagation();
    dragRef.current.active = false;
    setDraggingObject(false);
    gl.domElement.style.cursor = "auto";
  };

  const startEndpointDrag = (end: "start" | "end") => (e: ThreeEvent<PointerEvent>) => {
    if (wall.locked) return;
    e.stopPropagation();
    select(wall.id, "wall");
    commitHistory();
    try {
      (e.target as HTMLElement | null)?.setPointerCapture?.(e.pointerId);
    } catch {
      // Ignore if pointer capture isn't supported
    }
    setDraggingObject(true);
    gl.domElement.style.cursor = "grabbing";
    const onUp = () => {
      endpointDragRef.current = null;
      setDraggingObject(false);
      gl.domElement.style.cursor = "auto";
      window.removeEventListener("pointerup", onUp);
      window.removeEventListener("pointercancel", onUp);
    };
    endpointDragRef.current = end;
    window.addEventListener("pointerup", onUp);
    window.addEventListener("pointercancel", onUp);
  };

  const endpointDragRef = React.useRef<"start" | "end" | null>(null);
  const wallShape = wall.shape || "straight";
  const curveAmp = wall.curve_m ?? (wallShape === "straight" ? 0 : 1.0);
  const isShapedWall = wallShape !== "straight" && Math.abs(curveAmp) >= 0.01;

  const shapedWallGeo = useMemo<THREE.BufferGeometry | null>(() => {
    if (!isShapedWall) return null;
    const freq = Math.max(1, Math.min(12, Math.round(wall.wave_frequency ?? (wallShape === "wave" ? 2 : wallShape === "zigzag" ? 4 : 1))));
    const polySides = Math.max(3, Math.min(12, Math.round(wall.polygon_sides ?? 6)));
    const baseSegs =
      wallShape === "polygon"
        ? polySides
        : wallShape === "zigzag"
          ? freq * 2
          : Math.max(64, freq * 24);

    // Build sorted X split positions so every window/door edge aligns crisply on the curve
    const tSet = new Set<number>();
    for (let i = 0; i <= baseSegs; i++) tSet.add(i / baseSegs);
    const validOps = wall.openings.filter((o) => o.width_m > 0.05 && o.height_m > 0.05);
    for (const op of validOps) {
      const tStart = Math.max(0, Math.min(1, op.offset_m / Math.max(0.01, length)));
      const tEnd = Math.max(0, Math.min(1, (op.offset_m + op.width_m) / Math.max(0.01, length)));
      if (tEnd > tStart + 0.001) {
        tSet.add(tStart);
        tSet.add(tEnd);
      }
    }
    const ts = Array.from(tSet).sort((a, b) => a - b);

    const zAtIdx = (t: number, idx: number) => {
      if (wallShape === "curve" || wallShape === "polygon") return 4 * curveAmp * t * (1 - t);
      if (wallShape === "s_curve" || wallShape === "wave") return curveAmp * Math.sin(t * Math.PI * 2 * freq);
      if (wallShape === "zigzag") return (idx % 2 === 0 ? 1 : -1) * curveAmp * (idx === 0 || idx === ts.length - 1 ? 0 : 1);
      return 0;
    };

    const pts: [number, number][] = ts.map((t, idx) => [(t - 0.5) * length, zAtIdx(t, idx)]);
    const halfT = wall.thickness_m / 2;
    const leftEdge: [number, number][] = [];
    const rightEdge: [number, number][] = [];
    for (let i = 0; i < pts.length; i++) {
      const prev = pts[Math.max(0, i - 1)];
      const next = pts[Math.min(pts.length - 1, i + 1)];
      const tx = next[0] - prev[0];
      const tz = next[1] - prev[1];
      const tLen = Math.hypot(tx, tz) || 1;
      const nx = -tz / tLen;
      const nz = tx / tLen;
      leftEdge.push([pts[i][0] + nx * halfT, pts[i][1] + nz * halfT]);
      rightEdge.push([pts[i][0] - nx * halfT, pts[i][1] - nz * halfT]);
    }

    const positions: number[] = [];
    const uvs: number[] = [];
    const indices: number[] = [];

    const pushQuad = (
      a: [number, number, number],
      b: [number, number, number],
      c: [number, number, number],
      d: [number, number, number],
      ua: [number, number],
      ub: [number, number],
      uc: [number, number],
      ud: [number, number]
    ) => {
      const base = positions.length / 3;
      positions.push(...a, ...b, ...c, ...d);
      uvs.push(...ua, ...ub, ...uc, ...ud);
      indices.push(base, base + 1, base + 2, base, base + 2, base + 3);
    };

    const addSegBox = (i: number, y0: number, y1: number, capStart: boolean, capEnd: boolean) => {
      if (y1 <= y0 + 0.005) return;
      const l0 = leftEdge[i];
      const l1 = leftEdge[i + 1];
      const r0 = rightEdge[i];
      const r1 = rightEdge[i + 1];
      const u0 = ts[i];
      const u1 = ts[i + 1];
      const v0 = y0 / Math.max(0.1, wall.height_m);
      const v1 = y1 / Math.max(0.1, wall.height_m);

      // Left face (normal +n)
      pushQuad([l0[0], y0, l0[1]], [l1[0], y0, l1[1]], [l1[0], y1, l1[1]], [l0[0], y1, l0[1]], [u0, v0], [u1, v0], [u1, v1], [u0, v1]);
      // Right face (normal -n)
      pushQuad([r1[0], y0, r1[1]], [r0[0], y0, r0[1]], [r0[0], y1, r0[1]], [r1[0], y1, r1[1]], [u1, v0], [u0, v0], [u0, v1], [u1, v1]);
      // Top cap
      pushQuad([l0[0], y1, l0[1]], [l1[0], y1, l1[1]], [r1[0], y1, r1[1]], [r0[0], y1, r0[1]], [u0, 0], [u1, 0], [u1, 1], [u0, 1]);
      // Bottom cap
      pushQuad([r0[0], y0, r0[1]], [r1[0], y0, r1[1]], [l1[0], y0, l1[1]], [l0[0], y0, l0[1]], [u0, 0], [u1, 0], [u1, 1], [u0, 1]);
      // Vertical opening jamb caps
      if (capStart) {
        pushQuad([r0[0], y0, r0[1]], [l0[0], y0, l0[1]], [l0[0], y1, l0[1]], [r0[0], y1, r0[1]], [0, v0], [1, v0], [1, v1], [0, v1]);
      }
      if (capEnd) {
        pushQuad([l1[0], y0, l1[1]], [r1[0], y0, r1[1]], [r1[0], y1, r1[1]], [l1[0], y1, l1[1]], [0, v0], [1, v0], [1, v1], [0, v1]);
      }
    };

    // Determine which vertical bands exist for each curved segment (real cutout holes!)
    const segBands: [number, number][][] = [];
    for (let i = 0; i < ts.length - 1; i++) {
      const midDist = ((ts[i] + ts[i + 1]) / 2) * length;
      const hitOp = validOps.find((o) => midDist > o.offset_m + 0.001 && midDist < o.offset_m + o.width_m - 0.001);
      if (!hitOp) {
        segBands.push([[0, wall.height_m]]);
      } else {
        const bands: [number, number][] = [];
        const bot = Math.max(0, hitOp.sill_height_m);
        const top = Math.min(wall.height_m, bot + hitOp.height_m);
        if (bot > 0.01) bands.push([0, bot]);
        if (wall.height_m - top > 0.01) bands.push([top, wall.height_m]);
        segBands.push(bands);
      }
    }

    for (let i = 0; i < segBands.length; i++) {
      const bands = segBands[i];
      const prevHasHole = i > 0 && segBands[i - 1].length !== 1;
      const nextHasHole = i < segBands.length - 1 && segBands[i + 1].length !== 1;
      const isSolid = bands.length === 1 && bands[0][0] === 0 && bands[0][1] === wall.height_m;
      for (const [y0, y1] of bands) {
        addSegBox(i, y0, y1, i === 0 || (isSolid && prevHasHole), i === segBands.length - 1 || (isSolid && nextHasHole));
      }
    }

    const geo = new THREE.BufferGeometry();
    geo.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
    geo.setAttribute("uv", new THREE.Float32BufferAttribute(uvs, 2));
    geo.setIndex(indices);
    geo.computeVertexNormals();
    return geo;
  }, [isShapedWall, wallShape, curveAmp, length, wall.thickness_m, wall.height_m, wall.polygon_sides, wall.wave_frequency, wall.openings]);

  useEffect(() => {
    return () => {
      shapedWallGeo?.dispose();
    };
  }, [shapedWallGeo]);

  // Sample exact centerline Z offset and tangent yaw so windows/doors conform to curved walls
  const sampleWallPointAndAngle = (localX: number): { z: number; yaw: number } => {
    if (!isShapedWall || length < 0.01) return { z: 0, yaw: 0 };
    const t = Math.max(0, Math.min(1, localX / length + 0.5));
    const freq = Math.max(
      1,
      Math.min(12, Math.round(wall.wave_frequency ?? (wallShape === "wave" ? 2 : wallShape === "zigzag" ? 4 : 1)))
    );
    const zAt = (tt: number) => {
      if (wallShape === "curve" || wallShape === "polygon") return 4 * curveAmp * tt * (1 - tt);
      if (wallShape === "s_curve" || wallShape === "wave") return curveAmp * Math.sin(tt * Math.PI * 2 * freq);
      return 0;
    };
    const eps = 0.01;
    const t0 = Math.max(0, t - eps);
    const t1 = Math.min(1, t + eps);
    const dz = zAt(t1) - zAt(t0);
    const dx = Math.max(0.001, (t1 - t0) * length);
    return { z: zAt(t), yaw: -Math.atan2(dz, dx) };
  };

  return (
    <group position={[0, wall.y ?? 0, 0]}>
      {/* Seamless cylindrical corner joint caps at both wall endpoints (eliminates gaps between curved/angled and straight walls) */}
      <mesh
        position={[wall.x1, wall.height_m / 2, wall.z1]}
        castShadow
        receiveShadow
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerUp}
      >
        <cylinderGeometry args={[wall.thickness_m / 2, wall.thickness_m / 2, wall.height_m, 20]} />
        <meshStandardMaterial
          color={edgeColor}
          roughness={0.85}
          metalness={0.02}
          polygonOffset
          polygonOffsetFactor={1}
        />
      </mesh>
      <mesh
        position={[wall.x2, wall.height_m / 2, wall.z2]}
        castShadow
        receiveShadow
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerUp}
      >
        <cylinderGeometry args={[wall.thickness_m / 2, wall.thickness_m / 2, wall.height_m, 20]} />
        <meshStandardMaterial
          color={edgeColor}
          roughness={0.85}
          metalness={0.02}
          polygonOffset
          polygonOffsetFactor={1}
        />
      </mesh>

      {/* One-side draggable endpoint handles & top blue height handle when selected */}
      {isSelected && (
        <>
          <mesh
            key={`wall-height-handle-${wall.id}`}
            position={[midX, wall.height_m + 0.16, midZ]}
            onPointerDown={(e) => {
              if (useSceneStore.getState().orbitMode || e.button !== 0) return;
              e.stopPropagation();
              commitHistory();

              const baseY = wall.y ?? 0;
              const normal = new THREE.Vector3(camera.position.x - midX, 0, camera.position.z - midZ);
              if (normal.lengthSq() < 1e-6) normal.set(0, 0, 1);
              normal.normalize();
              const origin = new THREE.Vector3(midX, baseY + wall.height_m, midZ);
              const vPlane = new THREE.Plane().setFromNormalAndCoplanarPoint(normal, origin);

              const orbit = controls as { enabled?: boolean } | null;
              if (orbit) orbit.enabled = false;
              setDraggingObject(true);
              const dom = gl.domElement;
              dom.style.cursor = "ns-resize";

              const onMove = (moveEv: PointerEvent) => {
                const rect = dom.getBoundingClientRect();
                ndc.set(
                  ((moveEv.clientX - rect.left) / rect.width) * 2 - 1,
                  -((moveEv.clientY - rect.top) / rect.height) * 2 + 1
                );
                raycaster.setFromCamera(ndc, camera);
                if (!raycaster.ray.intersectPlane(vPlane, hitPoint)) return;
                const bypass = moveEv.shiftKey || moveEv.altKey;
                const step = bypass || !useSceneStore.getState().snapSettings.grid ? 0.01 : 0.05;
                const rawH = Math.max(0.2, Math.min(25, hitPoint.y - baseY));
                const nextH = Number(Math.max(0.2, Math.round(rawH / step) * step).toFixed(3));

                const st = useSceneStore.getState();
                const singleOnly = moveEv.altKey || moveEv.ctrlKey || moveEv.metaKey;
                const parentGrp = !singleOnly
                  ? (st.scene.groups || []).find((g) => g.memberIds.includes(wall.id))
                  : undefined;

                if (parentGrp) {
                  const members = new Set(parentGrp.memberIds);
                  st.scene.walls.forEach((w) => {
                    if (members.has(w.id)) st.updateWall(w.id, { height_m: nextH });
                  });
                  st.scene.dividers.forEach((d) => {
                    if (members.has(d.id)) st.updateDivider(d.id, { height_m: nextH });
                  });
                } else {
                  updateWall(wall.id, { height_m: nextH });
                }
              };

              const stopHeight = () => {
                if (orbit) orbit.enabled = true;
                setDraggingObject(false);
                dom.style.cursor = "auto";
                window.removeEventListener("pointermove", onMove);
                window.removeEventListener("pointerup", stopHeight);
                window.removeEventListener("pointercancel", stopHeight);
              };

              window.addEventListener("pointermove", onMove);
              window.addEventListener("pointerup", stopHeight);
              window.addEventListener("pointercancel", stopHeight);
            }}
          >
            <sphereGeometry args={[0.125, 16, 16]} />
            <meshBasicMaterial color="#38bdf8" />
          </mesh>
          {(["start", "end"] as const).map((end) => {
            const hx = end === "start" ? wall.x1 : wall.x2;
            const hz = end === "start" ? wall.z1 : wall.z2;
            const handleY = wall.height_m + 0.14;
            return (
              <mesh
                key={`wall-handle-${wall.id}-${end}`}
                position={[hx, handleY, hz]}
                onPointerDown={startEndpointDrag(end)}
                onPointerMove={(e) => {
                  if (endpointDragRef.current !== end) return;
                  e.stopPropagation();
                  // Intersect a horizontal plane AT the handle's elevation Y (not y=0!)
                  // so angled cameras never teleport/push the endpoint outward.
                  const handlePlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), -handleY);
                  if (!e.ray.intersectPlane(handlePlane, hitPoint)) return;
                  let nx = snapGrid && !e.shiftKey && !e.altKey ? snapToGrid(hitPoint.x) : hitPoint.x;
                  let nz = snapGrid && !e.shiftKey && !e.altKey ? snapToGrid(hitPoint.z) : hitPoint.z;

                  // Ortho/axis straightness lock against the wall's own anchor endpoint (keeps walls dead-straight when extending!)
                  let lockedAxis: "x" | "z" | null = null;
                  if (!e.shiftKey && !e.altKey) {
                    const ORTHO_SNAP_M = 0.25;
                    const anchorX = end === "start" ? wall.x2 : wall.x1;
                    const anchorZ = end === "start" ? wall.z2 : wall.z1;
                    if (Math.abs(nz - anchorZ) <= ORTHO_SNAP_M) {
                      nz = anchorZ;
                      lockedAxis = "z";
                    } else if (Math.abs(nx - anchorX) <= ORTHO_SNAP_M) {
                      nx = anchorX;
                      lockedAxis = "x";
                    }
                  }

                  // Magnetic snapping to other wall endpoints, midpoints, and floor edges (preserves locked ortho axis when extending)
                  if (snapWalls && !e.shiftKey && !e.altKey) {
                    const ENDPOINT_SNAP_M = CORNER_SNAP_THRESHOLD_M;
                    let bestDist = ENDPOINT_SNAP_M;
                    let snapX = nx;
                    let snapZ = nz;
                    let hitExactCorner = false;
                    for (const other of allWalls) {
                      if (other.id === wall.id) continue;
                      for (const op of [
                        { x: other.x1, z: other.z1 },
                        { x: other.x2, z: other.z2 },
                        { x: (other.x1 + other.x2) / 2, z: (other.z1 + other.z2) / 2 },
                      ]) {
                        const dist = Math.hypot(op.x - hitPoint.x, op.z - hitPoint.z);
                        if (dist < bestDist) {
                          bestDist = dist;
                          snapX = lockedAxis === "x" ? nx : op.x;
                          snapZ = lockedAxis === "z" ? nz : op.z;
                          hitExactCorner = true;
                        }
                      }
                    }
                    if (!hitExactCorner) {
                      const stateNow = useSceneStore.getState().scene;
                      const floorsNow = [
                        ...(stateNow.flooring ? [stateNow.flooring] : []),
                        ...(stateNow.floorings || []),
                      ];
                      const flSnap = findNearestFloorEdgeSnap(hitPoint.x, hitPoint.z, floorsNow, bestDist);
                      if (flSnap) {
                        snapX = lockedAxis === "x" ? nx : hitPoint.x + flSnap.dx;
                        snapZ = lockedAxis === "z" ? nz : hitPoint.z + flSnap.dz;
                      }
                    }
                    nx = snapX;
                    nz = snapZ;
                  }

                  nx = Number(nx.toFixed(3));
                  nz = Number(nz.toFixed(3));
                  updateWall(
                    wall.id,
                    end === "start" ? { x1: nx, z1: nz } : { x2: nx, z2: nz }
                  );
                }}
              >
                <sphereGeometry args={[0.13, 16, 16]} />
                <meshBasicMaterial color="#7ee85a" />
              </mesh>
            );
          })}
        </>
      )}

      <group
        position={[midX, 0, midZ]}
        rotation={[0, angleY, 0]}
        onClick={(e) => {
          if (useSceneStore.getState().orbitMode) return;
          e.stopPropagation();
          if (e.delta <= 4) select(wall.id, "wall");
        }}
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerUp}
      >
      {isSelected && (
        isShapedWall && shapedWallGeo ? (
          <mesh geometry={shapedWallGeo} scale={[1.005, 1.005, 1.005]} raycast={() => {}}>
            <meshBasicMaterial color="#7ee85a" wireframe transparent opacity={0.45} />
          </mesh>
        ) : (
          <mesh position={[0, wall.height_m / 2, 0]} raycast={() => {}}>
            <boxGeometry args={[length + 0.02, wall.height_m + 0.02, wall.thickness_m + 0.02]} />
            <meshBasicMaterial color="#7ee85a" wireframe transparent opacity={0.45} />
          </mesh>
        )
      )}

      {isShapedWall && shapedWallGeo ? (
        <mesh geometry={shapedWallGeo} castShadow receiveShadow>
          <meshStandardMaterial
            key={`shaped-${innerTex?.uuid || "none"}-${innerVar > 0 ? "v1" : "v0"}`}
            color={innerColor}
            map={innerTex || undefined}
            bumpMap={innerVar > 0 && noiseMap ? noiseMap : undefined}
            bumpScale={0.09 * innerVar}
            roughnessMap={innerVar > 0 && noiseMap ? noiseMap : undefined}
            roughness={0.85}
            metalness={0.02}
            side={THREE.DoubleSide}
          />
        </mesh>
      ) : blocks.map((b) => (
        <mesh key={b.key} position={[b.centerX, b.centerY, 0]} castShadow receiveShadow>
          <boxGeometry args={[b.width, b.height, wall.thickness_m]} />
          <meshStandardMaterial attach="material-0" color={edgeColor} roughness={0.85} metalness={0.02} />
          <meshStandardMaterial attach="material-1" color={edgeColor} roughness={0.85} metalness={0.02} />
          <meshStandardMaterial attach="material-2" color={edgeColor} roughness={0.85} metalness={0.02} />
          <meshStandardMaterial attach="material-3" color={edgeColor} roughness={0.85} metalness={0.02} />
          <meshStandardMaterial
            key={`in-${innerTex?.uuid || "none"}-${innerVar > 0 ? "v1" : "v0"}`}
            attach="material-4"
            color={innerColor}
            map={innerTex || undefined}
            bumpMap={innerVar > 0 && noiseMap ? noiseMap : undefined}
            bumpScale={0.09 * innerVar}
            roughnessMap={innerVar > 0 && noiseMap ? noiseMap : undefined}
            roughness={0.85}
            metalness={0.02}
          />
          <meshStandardMaterial
            key={`out-${outerTex?.uuid || "none"}-${outerVar > 0 ? "v1" : "v0"}`}
            attach="material-5"
            color={outerColor}
            map={outerTex || undefined}
            bumpMap={outerVar > 0 && noiseMap ? noiseMap : undefined}
            bumpScale={0.09 * outerVar}
            roughnessMap={outerVar > 0 && noiseMap ? noiseMap : undefined}
            roughness={0.85}
            metalness={0.02}
          />
        </mesh>
      ))}

      {/* Shaped opening cutouts (arch, circle/oval, diamond) */}
      {wall.openings
        .filter((o) => (o.shape && o.shape !== "rect") || o.arched)
        .map((op) => {
          const cx = op.offset_m + op.width_m / 2 - length / 2;
          const sillH = op.type === "door" && op.has_door !== false ? 0 : op.sill_height_m;
          const effShape = op.shape && op.shape !== "rect" ? op.shape : "arch";
          const useCurve = isShapedWall && wallShape !== "zigzag";
          const freq = Math.max(
            1,
            Math.min(12, Math.round(wall.wave_frequency ?? (wallShape === "wave" ? 2 : 1)))
          );
          if (useCurve) {
            return (
              <OpeningShapeSpandrel
                key={`${wall.id}-shape-${op.id}`}
                shape={effShape}
                width={op.width_m}
                height={Math.min(wall.height_m - sillH, op.height_m)}
                thickness={wall.thickness_m}
                bottomY={sillH}
                color={wall.color}
                isSelected={isSelected}
                curveConfig={{
                  offsetM: op.offset_m,
                  wallLength: length,
                  wallShape,
                  curveAmp,
                  freq,
                }}
              />
            );
          }
          const wp = sampleWallPointAndAngle(cx);
          return (
            <group key={`${wall.id}-shape-${op.id}`} position={[cx, 0, wp.z]} rotation={[0, wp.yaw, 0]}>
              <OpeningShapeSpandrel
                shape={effShape}
                width={op.width_m}
                height={Math.min(wall.height_m - sillH, op.height_m)}
                thickness={wall.thickness_m}
                bottomY={sillH}
                color={wall.color}
                isSelected={isSelected}
              />
            </group>
          );
        })}

      {/* 3D draggable & asymmetric 4-corner resize handles for wall cutouts/openings when selected */}
      {isSelected &&
        wall.openings.map((op) => {
          const sillH = op.type === "door" && op.has_door !== false ? 0 : op.sill_height_m;
          const cx = op.offset_m + op.width_m / 2 - length / 2;
          const cy = sillH + op.height_m / 2;
          const handleZ = wall.thickness_m / 2 + 0.03;

          const startWallPlaneDrag = (
            e: ThreeEvent<PointerEvent>,
            mode: "move" | { sx: number; sy: number }
          ) => {
            if (useSceneStore.getState().orbitMode) return;
            if (mode === "move" && e.button !== 2) return;
            if (mode !== "move" && e.button !== 0 && e.button !== 2) return;
            e.stopPropagation();
            commitHistory();

            // Build world-space vertical plane passing through the wall centerline
            const wallNormal = new THREE.Vector3(0, 0, 1).applyAxisAngle(
              new THREE.Vector3(0, 1, 0),
              angleY
            );
            const wallOrigin = new THREE.Vector3(midX, wall.y ?? 0, midZ);
            const wallPlane = new THREE.Plane().setFromNormalAndCoplanarPoint(wallNormal, wallOrigin);
            const worldHit = new THREE.Vector3();
            const raycaster = new THREE.Raycaster();
            const ndc = new THREE.Vector2();
            const dom = gl.domElement;

            const toLocal = (clientX: number, clientY: number) => {
              const rect = dom.getBoundingClientRect();
              ndc.set(
                ((clientX - rect.left) / rect.width) * 2 - 1,
                -((clientY - rect.top) / rect.height) * 2 + 1
              );
              raycaster.setFromCamera(ndc, e.camera);
              if (!raycaster.ray.intersectPlane(wallPlane, worldHit)) return null;
              const rel = worldHit.clone().sub(wallOrigin);
              rel.applyAxisAngle(new THREE.Vector3(0, 1, 0), -angleY);
              return { lx: rel.x, ly: rel.y };
            };

            const startLocal = toLocal(e.nativeEvent.clientX, e.nativeEvent.clientY);
            if (!startLocal) return;

            const origOffset = op.offset_m;
            const origSill = sillH;
            const origW = op.width_m;
            const origH = op.height_m;
            const origLeft = origOffset - length / 2;
            const origRight = origLeft + origW;
            const origBottom = origSill;
            const origTop = origSill + origH;

            setDraggingObject(true);
            dom.style.cursor = mode === "move" ? "grabbing" : "nwse-resize";

            const onMove = (moveEv: PointerEvent) => {
              const cur = toLocal(moveEv.clientX, moveEv.clientY);
              if (!cur) return;
              const step = moveEv.shiftKey || moveEv.altKey ? 0.01 : 0.05;
              const snap = (v: number) => Math.round(v / step) * step;

              let nextOffset = origOffset;
              let nextSill = origSill;
              let nextW = origW;
              let nextH = origH;

              if (mode === "move") {
                nextOffset = snap(origOffset + (cur.lx - startLocal.lx));
                nextSill = snap(origSill + (cur.ly - startLocal.ly));
              } else {
                const anchorX = mode.sx === 1 ? origLeft : origRight;
                const anchorY = mode.sy === 1 ? origBottom : origTop;
                const px = snap(cur.lx);
                const py = snap(cur.ly);
                nextW = Math.max(0.2, Math.abs(px - anchorX));
                nextH = Math.max(0.2, Math.abs(py - anchorY));
                const left = Math.min(px, anchorX);
                const bottom = Math.min(py, anchorY);
                nextOffset = left + length / 2;
                nextSill = bottom;
              }

              updateWall(wall.id, {
                openings: wall.openings.map((o) =>
                  o.id === op.id
                    ? {
                        ...o,
                        offset_m: Number(nextOffset.toFixed(3)),
                        sill_height_m: Number(nextSill.toFixed(3)),
                        width_m: Number(nextW.toFixed(3)),
                        height_m: Number(nextH.toFixed(3)),
                      }
                    : o
                ),
              });
            };

            const stop = () => {
              setDraggingObject(false);
              dom.style.cursor = "auto";
              window.removeEventListener("pointermove", onMove);
              window.removeEventListener("pointerup", stop);
              window.removeEventListener("pointercancel", stop);
            };

            window.addEventListener("pointermove", onMove);
            window.addEventListener("pointerup", stop);
            window.addEventListener("pointercancel", stop);
          };

          const corners: [number, number][] = [
            [-1, -1],
            [1, -1],
            [1, 1],
            [-1, 1],
          ];

          const wp = sampleWallPointAndAngle(cx);
          return (
            <group key={`wall-op-handles-${op.id}`} position={[cx, cy, wp.z]} rotation={[0, wp.yaw, 0]}>
              <mesh
                position={[0, 0, handleZ]}
                onPointerDown={(e) => startWallPlaneDrag(e, "move")}
              >
                <planeGeometry args={[op.width_m, op.height_m]} />
                <meshBasicMaterial
                  color="#7ee85a"
                  transparent
                  opacity={0.14}
                  side={THREE.DoubleSide}
                  depthWrite={false}
                />
              </mesh>
              <mesh
                position={[0, 0, -handleZ]}
                onPointerDown={(e) => startWallPlaneDrag(e, "move")}
              >
                <planeGeometry args={[op.width_m, op.height_m]} />
                <meshBasicMaterial
                  color="#7ee85a"
                  transparent
                  opacity={0.14}
                  side={THREE.DoubleSide}
                  depthWrite={false}
                />
              </mesh>
              {corners.map(([sx, sy], cIdx) => (
                <mesh
                  key={`wall-op-corner-${op.id}-${cIdx}`}
                  position={[
                    sx * (op.width_m / 2),
                    sy * (op.height_m / 2),
                    handleZ,
                  ]}
                  onPointerDown={(e) => startWallPlaneDrag(e, { sx, sy })}
                >
                  <sphereGeometry args={[0.085, 14, 14]} />
                  <meshBasicMaterial color="#7ee85a" />
                </mesh>
              ))}
            </group>
          );
        })}

      {/* Hinged 3D door leaves (click door to swing open/closed!) */}
      {wall.openings
        .filter((o) => o.type === "door" && o.has_door !== false)
        .map((op) => {
          const cx = op.offset_m + op.width_m / 2 - length / 2;
          const wp = sampleWallPointAndAngle(cx);
          return (
            <group key={`${wall.id}-doorleaf-${op.id}`} position={[cx, 0, wp.z]} rotation={[0, wp.yaw, 0]}>
              <HingedDoorLeaf
                opening={op}
                centerX={0}
                thickness={wall.thickness_m}
                onToggleOpen={() => {
                  const nextDeg = (op.door_open_deg ?? 0) > 10 ? 0 : 75;
                  updateWall(wall.id, {
                    openings: wall.openings.map((o) =>
                      o.id === op.id ? { ...o, door_open_deg: nextDeg } : o
                    ),
                  });
                }}
              />
            </group>
          );
        })}

      {/* Subtle glass pane + optional crisscross / grid mullions inside window openings */}
      {wall.openings
        .filter((o) => o.type === "window")
        .map((op) => {
          if (isShapedWall && wallShape !== "zigzag") {
            const freq = Math.max(
              1,
              Math.min(12, Math.round(wall.wave_frequency ?? (wallShape === "wave" ? 2 : 1)))
            );
            const polySides = Math.max(3, Math.min(12, Math.round(wall.polygon_sides ?? 6)));
            return (
              <CurvedWindowPane
                key={`${wall.id}-glass-${op.id}`}
                opening={op}
                length={length}
                wallThickness={wall.thickness_m}
                wallShape={wallShape}
                curveAmp={curveAmp}
                freq={freq}
                polySides={polySides}
              />
            );
          }

          const cx = op.offset_m + op.width_m / 2 - length / 2;
          const cy = op.sill_height_m + op.height_m / 2;
          const wp = sampleWallPointAndAngle(cx);
          const barThick = Math.min(0.035, Math.max(0.02, wall.thickness_m * 0.25));
          const barDepth = Math.min(0.04, wall.thickness_m * 0.45);
          const diagLen = Math.hypot(op.width_m, op.height_m);
          const diagAngle = Math.atan2(op.height_m, op.width_m);
          return (
            <group key={`${wall.id}-glass-${op.id}`} position={[cx, cy, wp.z]} rotation={[0, wp.yaw, 0]}>
              <mesh>
                <boxGeometry args={[op.width_m, op.height_m, Math.min(0.02, wall.thickness_m * 0.25)]} />
                <meshStandardMaterial
                  color="#bae6fd"
                  transparent
                  opacity={0.35}
                  roughness={0.08}
                  metalness={0.1}
                />
              </mesh>
              {op.grille === "cross" && (
                <>
                  <mesh>
                    <boxGeometry args={[op.width_m, barThick, barDepth]} />
                    <meshStandardMaterial color="#f5f5f4" roughness={0.5} />
                  </mesh>
                  <mesh>
                    <boxGeometry args={[barThick, op.height_m, barDepth]} />
                    <meshStandardMaterial color="#f5f5f4" roughness={0.5} />
                  </mesh>
                </>
              )}
              {op.grille === "grid" && (
                <>
                  {[-op.width_m / 6, op.width_m / 6].map((x) => (
                    <mesh key={`v-${x}`} position={[x, 0, 0]}>
                      <boxGeometry args={[barThick, op.height_m, barDepth]} />
                      <meshStandardMaterial color="#f5f5f4" roughness={0.5} />
                    </mesh>
                  ))}
                  {[-op.height_m / 6, op.height_m / 6].map((y) => (
                    <mesh key={`h-${y}`} position={[0, y, 0]}>
                      <boxGeometry args={[op.width_m, barThick, barDepth]} />
                      <meshStandardMaterial color="#f5f5f4" roughness={0.5} />
                    </mesh>
                  ))}
                </>
              )}
              {op.grille === "diagonal" && (
                <>
                  <mesh rotation={[0, 0, diagAngle]}>
                    <boxGeometry args={[diagLen, barThick, barDepth]} />
                    <meshStandardMaterial color="#f5f5f4" roughness={0.5} />
                  </mesh>
                  <mesh rotation={[0, 0, -diagAngle]}>
                    <boxGeometry args={[diagLen, barThick, barDepth]} />
                    <meshStandardMaterial color="#f5f5f4" roughness={0.5} />
                  </mesh>
                </>
              )}
            </group>
          );
        })}
      </group>
    </group>
  );
}

function DividerMesh({ divider }: { divider: Divider }) {
  const { gl, camera, controls } = useThree();
  const selectedId = useSceneStore((s) => s.selectedId);
  const select = useSceneStore((s) => s.select);
  const snapGrid = useSceneStore((s) => s.snapSettings.grid);
  const updateDivider = useSceneStore((s) => s.updateDivider);
  const commitHistory = useSceneStore((s) => s.commitHistory);
  const setDraggingObject = useSceneStore((s) => s.setDraggingObject);
  const isSelected = selectedId === divider.id;
  const rotY = (divider.rotation_y_deg * Math.PI) / 180;
  const baseY = divider.y ?? 0;
  const dragRef = React.useRef<{ active: boolean; offsetX: number; offsetZ: number }>({
    active: false,
    offsetX: 0,
    offsetZ: 0,
  });
  const hitPoint = useMemo(() => new THREE.Vector3(), []);
  const raycaster = useMemo(() => new THREE.Raycaster(), []);
  const ndc = useMemo(() => new THREE.Vector2(), []);
  const dividerPlane = useMemo(() => new THREE.Plane(new THREE.Vector3(0, 1, 0), -baseY), [baseY]);

  const handlePointerDown = (e: ThreeEvent<PointerEvent>) => {
    if (useSceneStore.getState().orbitMode || divider.locked) return;
    // Left-click drags MUST orbit the camera — never select/grab on pointerdown!
    if (e.button !== 2) return;
    e.stopPropagation();
    select(divider.id, "divider");
    commitHistory();
    if (!e.ray.intersectPlane(dividerPlane, hitPoint)) return;
    dragRef.current = {
      active: true,
      offsetX: divider.x - hitPoint.x,
      offsetZ: divider.z - hitPoint.z,
    };
    setDraggingObject(true);
    gl.domElement.style.cursor = "grabbing";
    const stopDrag = () => {
      dragRef.current.active = false;
      setDraggingObject(false);
      gl.domElement.style.cursor = "auto";
      window.removeEventListener("pointerup", stopDrag);
      window.removeEventListener("pointercancel", stopDrag);
    };
    window.addEventListener("pointerup", stopDrag);
    window.addEventListener("pointercancel", stopDrag);
  };

  const handlePointerMove = (e: ThreeEvent<PointerEvent>) => {
    if (!dragRef.current.active) return;
    e.stopPropagation();
    if (!e.ray.intersectPlane(dividerPlane, hitPoint)) return;
    const clampedX = hitPoint.x + dragRef.current.offsetX;
    const clampedZ = hitPoint.z + dragRef.current.offsetZ;
    const bypass = e.shiftKey || e.altKey;
    const nextDx = snapGrid && !bypass ? snapToGrid(clampedX) : clampedX;
    const nextDz = snapGrid && !bypass ? snapToGrid(clampedZ) : clampedZ;
    const stateNow = useSceneStore.getState();
    const curDiv = stateNow.scene.dividers.find((d) => d.id === divider.id);
    const singleOnly = e.altKey || e.ctrlKey || e.metaKey;
    const parentGrp = !singleOnly
      ? (stateNow.scene.groups || []).find((g) => g.memberIds.includes(divider.id))
      : undefined;
    if (parentGrp && curDiv) {
      stateNow.moveGroupLive(parentGrp.id, nextDx - curDiv.x, nextDz - curDiv.z);
    } else {
      updateDivider(divider.id, { x: nextDx, z: nextDz });
    }
  };

  const handlePointerUp = (e: ThreeEvent<PointerEvent>) => {
    if (!dragRef.current.active) return;
    e.stopPropagation();
    dragRef.current.active = false;
    setDraggingObject(false);
    gl.domElement.style.cursor = "auto";
  };

  const startCornerResize = (sx: number, sz: number, resizeDepth: boolean) => (e: ThreeEvent<PointerEvent>) => {
    if (useSceneStore.getState().orbitMode || divider.locked) return;
    if (e.button !== 0 && e.button !== 2) return;
    e.stopPropagation();
    select(divider.id, "divider");
    commitHistory();

    const origX = divider.x;
    const origZ = divider.z;
    const origW = divider.width_m;
    const origD = divider.thickness_m;
    const cosR = Math.cos(rotY);
    const sinR = Math.sin(rotY);
    const resizePlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), -(baseY + divider.height_m));
    const anchorLx = -sx * (origW / 2);
    const anchorLz = -sz * (origD / 2);

    const orbit = controls as { enabled?: boolean } | null;
    if (orbit) orbit.enabled = false;
    setDraggingObject(true);
    const dom = gl.domElement;
    dom.style.cursor = "nwse-resize";

    const onMove = (moveEv: PointerEvent) => {
      const rect = dom.getBoundingClientRect();
      ndc.set(
        ((moveEv.clientX - rect.left) / rect.width) * 2 - 1,
        -((moveEv.clientY - rect.top) / rect.height) * 2 + 1
      );
      raycaster.setFromCamera(ndc, camera);
      if (Math.abs(raycaster.ray.direction.y) < 0.04) return;
      if (!raycaster.ray.intersectPlane(resizePlane, hitPoint)) return;

      const dx = hitPoint.x - origX;
      const dz = hitPoint.z - origZ;
      const rawLx = dx * cosR - dz * sinR;
      const rawLz = dx * sinR + dz * cosR;
      const bypass = moveEv.shiftKey || moveEv.altKey;
      const step = bypass || !useSceneStore.getState().snapSettings.grid ? 0.01 : 0.05;
      const px = Math.round(rawLx / step) * step;
      const pz = Math.round(rawLz / step) * step;

      const nextW = Math.max(0.2, Math.min(20, Math.abs(px - anchorLx)));
      const dirX = px >= anchorLx ? 1 : -1;
      const centerLx = anchorLx + (dirX * nextW) / 2;

      let nextD = origD;
      let centerLz = 0;
      if (resizeDepth) {
        nextD = Math.max(0.05, Math.min(10, Math.abs(pz - anchorLz)));
        const dirZ = pz >= anchorLz ? 1 : -1;
        centerLz = anchorLz + (dirZ * nextD) / 2;
      }

      const nextX = origX + centerLx * cosR + centerLz * sinR;
      const nextZ = origZ - centerLx * sinR + centerLz * cosR;
      updateDivider(divider.id, {
        width_m: Number(nextW.toFixed(3)),
        thickness_m: Number(nextD.toFixed(3)),
        x: Number(nextX.toFixed(3)),
        z: Number(nextZ.toFixed(3)),
      });
    };

    const stopResize = () => {
      if (orbit) orbit.enabled = true;
      setDraggingObject(false);
      dom.style.cursor = "auto";
      window.removeEventListener("pointermove", onMove);
      window.removeEventListener("pointerup", stopResize);
      window.removeEventListener("pointercancel", stopResize);
    };

    window.addEventListener("pointermove", onMove);
    window.addEventListener("pointerup", stopResize);
    window.addEventListener("pointercancel", stopResize);
  };

  const startHeightResize = (e: ThreeEvent<PointerEvent>) => {
    if (useSceneStore.getState().orbitMode || divider.locked) return;
    if (e.button !== 0 && e.button !== 2) return;
    e.stopPropagation();
    select(divider.id, "divider");
    commitHistory();

    const normal = new THREE.Vector3(camera.position.x - divider.x, 0, camera.position.z - divider.z);
    if (normal.lengthSq() < 1e-6) normal.set(0, 0, 1);
    normal.normalize();
    const origin = new THREE.Vector3(divider.x, baseY + divider.height_m, divider.z);
    const vPlane = new THREE.Plane().setFromNormalAndCoplanarPoint(normal, origin);

    const orbit = controls as { enabled?: boolean } | null;
    if (orbit) orbit.enabled = false;
    setDraggingObject(true);
    const dom = gl.domElement;
    dom.style.cursor = "ns-resize";

    const onMove = (moveEv: PointerEvent) => {
      const rect = dom.getBoundingClientRect();
      ndc.set(
        ((moveEv.clientX - rect.left) / rect.width) * 2 - 1,
        -((moveEv.clientY - rect.top) / rect.height) * 2 + 1
      );
      raycaster.setFromCamera(ndc, camera);
      if (!raycaster.ray.intersectPlane(vPlane, hitPoint)) return;
      const bypass = moveEv.shiftKey || moveEv.altKey;
      const step = bypass || !useSceneStore.getState().snapSettings.grid ? 0.01 : 0.05;
      const rawH = Math.max(0.2, Math.min(12, hitPoint.y - baseY));
      const nextH = Number(Math.max(0.2, Math.round(rawH / step) * step).toFixed(3));
      const st = useSceneStore.getState();
      const singleOnly = moveEv.altKey || moveEv.ctrlKey || moveEv.metaKey;
      const parentGrp = !singleOnly
        ? (st.scene.groups || []).find((g) => g.memberIds.includes(divider.id))
        : undefined;
      if (parentGrp) {
        const members = new Set(parentGrp.memberIds);
        st.scene.dividers.forEach((d) => {
          if (members.has(d.id)) st.updateDivider(d.id, { height_m: nextH });
        });
        st.scene.walls.forEach((w) => {
          if (members.has(w.id)) st.updateWall(w.id, { height_m: nextH });
        });
      } else {
        updateDivider(divider.id, { height_m: nextH });
      }
    };

    const stopResize = () => {
      if (orbit) orbit.enabled = true;
      setDraggingObject(false);
      dom.style.cursor = "auto";
      window.removeEventListener("pointermove", onMove);
      window.removeEventListener("pointerup", stopResize);
      window.removeEventListener("pointercancel", stopResize);
    };

    window.addEventListener("pointermove", onMove);
    window.addEventListener("pointerup", stopResize);
    window.addEventListener("pointercancel", stopResize);
  };

  const useFourCorners = divider.thickness_m >= 0.25;
  const cornerHandles: [number, number][] = useFourCorners
    ? [
        [-1, -1],
        [1, -1],
        [1, 1],
        [-1, 1],
      ]
    : [
        [-1, 0],
        [1, 0],
      ];

  const rawSpan = Math.max(0, Math.min(360, divider.curve_deg ?? 0));
  const hasIndependentEnds =
    divider.curve_start_deg !== undefined && divider.curve_end_deg !== undefined;
  const startDeg = hasIndependentEnds ? divider.curve_start_deg! : -rawSpan / 2;
  const endDeg = hasIndependentEnds ? divider.curve_end_deg! : rawSpan / 2;
  const curveDeg = hasIndependentEnds
    ? Math.max(5, Math.min(360, Math.abs(endDeg - startDeg)))
    : rawSpan;
  const isCurvedDivider = curveDeg >= 1;
  const curvedGeo = useMemo<THREE.BufferGeometry | null>(() => {
    if (!isCurvedDivider) return null;
    const startAngle = (startDeg * Math.PI) / 180;
    const radSpan = ((endDeg - startDeg) * Math.PI) / 180;
    const radiusX = Math.max(0.15, divider.curve_radius_m ?? divider.width_m / 2);
    const radiusZ = Math.max(0.15, divider.curve_radius_z_m ?? radiusX);
    const halfT = Math.max(0.01, divider.thickness_m / 2);
    const outerRx = radiusX + halfT;
    const outerRz = radiusZ + halfT;
    const innerRx = Math.max(0.02, radiusX - halfT);
    const innerRz = Math.max(0.02, radiusZ - halfT);
    const segs = Math.max(16, Math.round((curveDeg / 360) * 64));

    const shape = new THREE.Shape();
    if (curveDeg >= 359) {
      // Full hollow cylinder/oval around spiral or circular stairs
      shape.absellipse(0, 0, outerRx, outerRz, 0, Math.PI * 2, false, 0);
      const hole = new THREE.Path();
      hole.absellipse(0, 0, innerRx, innerRz, 0, Math.PI * 2, true, 0);
      shape.holes.push(hole);
    } else {
      for (let i = 0; i <= segs; i++) {
        const a = startAngle + (i / segs) * radSpan;
        const x = Math.cos(a) * outerRx;
        const y = Math.sin(a) * outerRz;
        if (i === 0) shape.moveTo(x, y);
        else shape.lineTo(x, y);
      }
      for (let i = segs; i >= 0; i--) {
        const a = startAngle + (i / segs) * radSpan;
        shape.lineTo(Math.cos(a) * innerRx, Math.sin(a) * innerRz);
      }
      shape.closePath();
    }

    const geo = new THREE.ExtrudeGeometry(shape, { depth: divider.height_m, bevelEnabled: false });
    geo.rotateX(-Math.PI / 2);
    return geo;
  }, [
    isCurvedDivider,
    curveDeg,
    startDeg,
    endDeg,
    divider.curve_radius_m,
    divider.curve_radius_z_m,
    divider.width_m,
    divider.thickness_m,
    divider.height_m,
  ]);

  useEffect(() => {
    return () => {
      curvedGeo?.dispose();
    };
  }, [curvedGeo]);

  const matStyle = divider.material_style || "default";
  const isRailPosts = matStyle === "metal" && isCurvedDivider;
  const dividerTex = useMappedTexture(divider.texture_url, divider.texture_transform);
  const divNoiseMap = useMemo(() => getVariationNoiseMap(), []);
  const divVar = divider.texture_transform?.variation ?? 0;
  const topCapGeo = useMemo<THREE.TubeGeometry | null>(() => {
    if (!isCurvedDivider || matStyle === "default") return null;
    const startAngle = (startDeg * Math.PI) / 180;
    const radSpan = ((endDeg - startDeg) * Math.PI) / 180;
    const radiusX = Math.max(0.15, divider.curve_radius_m ?? divider.width_m / 2);
    const radiusZ = Math.max(0.15, divider.curve_radius_z_m ?? radiusX);
    const segs = Math.max(16, Math.round((curveDeg / 360) * 64));
    const closed = curveDeg >= 359;
    const pts: THREE.Vector3[] = [];
    for (let i = 0; i <= segs; i++) {
      if (closed && i === segs) continue;
      const a = startAngle + (i / segs) * radSpan;
      // ExtrudeGeometry rotated -PI/2 around X maps (x, y) -> (x, 0, -y)
      const px = Math.cos(a) * radiusX;
      const pz = -Math.sin(a) * radiusZ;
      if (Number.isFinite(px) && Number.isFinite(pz) && Number.isFinite(divider.height_m)) {
        pts.push(new THREE.Vector3(px, divider.height_m, pz));
      }
    }
    if (pts.length < 2) return null;
    try {
      const curve = new THREE.CatmullRomCurve3(pts, closed);
      const capR = matStyle === "glass" ? 0.02 : matStyle === "wood" ? 0.032 : 0.026;
      return new THREE.TubeGeometry(curve, segs, capR, 10, closed);
    } catch {
      return null;
    }
  }, [
    isCurvedDivider,
    matStyle,
    curveDeg,
    startDeg,
    endDeg,
    divider.curve_radius_m,
    divider.curve_radius_z_m,
    divider.width_m,
    divider.height_m,
  ]);

  useEffect(() => {
    return () => {
      topCapGeo?.dispose();
    };
  }, [topCapGeo]);

  const postPositions = useMemo<[number, number][]>(() => {
    if (!isRailPosts) return [];
    const startAngle = (startDeg * Math.PI) / 180;
    const radSpan = ((endDeg - startDeg) * Math.PI) / 180;
    const radiusX = Math.max(0.15, divider.curve_radius_m ?? divider.width_m / 2);
    const radiusZ = Math.max(0.15, divider.curve_radius_z_m ?? radiusX);
    const count = Math.max(3, Math.round(curveDeg / 30));
    const arr: [number, number][] = [];
    for (let i = 0; i <= count; i++) {
      if (curveDeg >= 359 && i === count) continue;
      const a = startAngle + (i / count) * radSpan;
      arr.push([Math.cos(a) * radiusX, -Math.sin(a) * radiusZ]);
    }
    return arr;
  }, [isRailPosts, curveDeg, startDeg, endDeg, divider.curve_radius_m, divider.curve_radius_z_m, divider.width_m]);

  const matColor = isSelected ? "#d97706" : divider.color || "#e2e8f0";
  const matRough =
    matStyle === "wood"
      ? 0.68
      : matStyle === "brick"
        ? 0.88
        : matStyle === "solid_metal" || matStyle === "metal"
          ? 0.28
          : matStyle === "glass"
            ? 0.08
            : 0.65;
  const matMetal =
    matStyle === "solid_metal" || matStyle === "metal"
      ? 0.85
      : matStyle === "glass"
        ? 0.1
        : matStyle === "wood"
          ? 0.04
          : matStyle === "brick"
            ? 0.02
            : 0.05;

  return (
    <group position={[divider.x, baseY, divider.z]} rotation={[0, rotY, 0]}>
      {!isRailPosts && (
        <mesh
          position={[0, isCurvedDivider ? 0 : divider.height_m / 2, 0]}
          geometry={curvedGeo || undefined}
          castShadow={matStyle !== "glass"}
          receiveShadow={matStyle !== "glass"}
          onClick={(e) => {
            if (useSceneStore.getState().orbitMode) return;
            e.stopPropagation();
            if (e.delta <= 4) select(divider.id, "divider");
          }}
          onPointerDown={handlePointerDown}
          onPointerMove={handlePointerMove}
          onPointerUp={handlePointerUp}
        >
          {!isCurvedDivider && (
            <boxGeometry args={[divider.width_m, divider.height_m, divider.thickness_m]} />
          )}
          {matStyle === "glass" ? (
            <meshPhysicalMaterial
              color={matColor}
              transparent
              opacity={0.34}
              roughness={0.08}
              metalness={0.1}
              side={THREE.DoubleSide}
            />
          ) : (
            <meshStandardMaterial
              key={`div-mat-${dividerTex?.uuid || "none"}-${divVar > 0 ? "v1" : "v0"}`}
              color={dividerTex && !isSelected ? "#ffffff" : matColor}
              map={dividerTex || undefined}
              bumpMap={divVar > 0 && divNoiseMap ? divNoiseMap : undefined}
              bumpScale={0.09 * divVar}
              roughnessMap={divVar > 0 && divNoiseMap ? divNoiseMap : undefined}
              transparent={divider.opacity < 1}
              opacity={divider.opacity}
              roughness={matRough}
              metalness={matMetal}
              side={THREE.DoubleSide}
            />
          )}
        </mesh>
      )}
      {isRailPosts && (
        <group
          onClick={(e) => {
            if (useSceneStore.getState().orbitMode) return;
            e.stopPropagation();
            if (e.delta <= 4) select(divider.id, "divider");
          }}
          onPointerDown={handlePointerDown}
          onPointerMove={handlePointerMove}
          onPointerUp={handlePointerUp}
        >
          {postPositions.map(([px, pz], idx) => (
            <mesh key={`div-post-${idx}`} position={[px, divider.height_m / 2, pz]} castShadow>
              <cylinderGeometry args={[0.016, 0.016, divider.height_m, 10]} />
              <meshStandardMaterial color={matColor} roughness={matRough} metalness={matMetal} />
            </mesh>
          ))}
          {curvedGeo && (
            <mesh geometry={curvedGeo}>
              <meshBasicMaterial transparent opacity={0} depthWrite={false} side={THREE.DoubleSide} />
            </mesh>
          )}
        </group>
      )}
      {topCapGeo && (
        <mesh geometry={topCapGeo} castShadow={matStyle !== "glass"}>
          {matStyle === "glass" ? (
            <meshPhysicalMaterial color="#e0f2fe" transparent opacity={0.75} roughness={0.08} metalness={0.15} />
          ) : (
            <meshStandardMaterial
              color={matColor}
              roughness={matRough}
              metalness={matMetal}
            />
          )}
        </mesh>
      )}
      {isSelected && (
        <>
          {isCurvedDivider && curvedGeo ? (
            <mesh geometry={curvedGeo} scale={[1.01, 1.01, 1.01]} raycast={() => {}}>
              <meshBasicMaterial color="#7ee85a" wireframe transparent opacity={0.55} />
            </mesh>
          ) : (
            <mesh position={[0, divider.height_m / 2, 0]} raycast={() => {}}>
              <boxGeometry args={[divider.width_m + 0.02, divider.height_m + 0.02, divider.thickness_m + 0.02]} />
              <meshBasicMaterial color="#7ee85a" wireframe transparent opacity={0.55} />
            </mesh>
          )}
          {isCurvedDivider ? (
            (["start", "end"] as const).map((whichEnd) => {
              const rx = Math.max(0.15, divider.curve_radius_m ?? divider.width_m / 2);
              const rz = Math.max(0.15, divider.curve_radius_z_m ?? rx);
              const aDeg = whichEnd === "start" ? startDeg : endDeg;
              const a = (aDeg * Math.PI) / 180;
              const hx = Math.cos(a) * rx;
              const hz = -Math.sin(a) * rz;
              return (
                <mesh
                  key={`div-arc-end-${divider.id}-${whichEnd}`}
                  position={[hx, divider.height_m + 0.06, hz]}
                  onPointerDown={(e) => {
                    if (useSceneStore.getState().orbitMode) return;
                    e.stopPropagation();
                    commitHistory();
                    setDraggingObject(true);
                    const plane = new THREE.Plane(new THREE.Vector3(0, 1, 0), -(baseY + divider.height_m));
                    const p = new THREE.Vector3();
                    const fixedStart = startDeg;
                    const fixedEnd = endDeg;
                    const fixedRx = rx;
                    const fixedRz = rz;
                    let curDraggedDeg = whichEnd === "start" ? fixedStart : fixedEnd;
                    let prevRawDeg: number | null = null;
                    const onMove = (ev: PointerEvent) => {
                      const rect = gl.domElement.getBoundingClientRect();
                      ndc.set(((ev.clientX - rect.left) / rect.width) * 2 - 1, -((ev.clientY - rect.top) / rect.height) * 2 + 1);
                      raycaster.setFromCamera(ndc, camera);
                      if (!raycaster.ray.intersectPlane(plane, p)) return;
                      const dx = p.x - divider.x;
                      const dz = p.z - divider.z;
                      const freeRoam = ev.ctrlKey || ev.metaKey;
                      const dist = freeRoam ? Math.max(0.2, Math.min(8, Math.hypot(dx, dz))) : fixedRx;
                      const worldAng = Math.atan2(-dz, dx);
                      const rawDeg = ((worldAng - rotY) * 180) / Math.PI;
                      // Unwrap across the ±180° seam so the arc NEVER flips or erases itself
                      if (prevRawDeg === null) {
                        prevRawDeg = rawDeg;
                      } else {
                        let d = rawDeg - prevRawDeg;
                        while (d > 180) d -= 360;
                        while (d < -180) d += 360;
                        curDraggedDeg += d;
                        prevRawDeg = rawDeg;
                      }
                      // Clamp so span always stays cleanly in [10°, 359°] without inverting
                      let nextStart = fixedStart;
                      let nextEnd = fixedEnd;
                      if (whichEnd === "start") {
                        nextStart = Math.max(fixedEnd - 359, Math.min(fixedEnd - 10, curDraggedDeg));
                      } else {
                        nextEnd = Math.min(fixedStart + 359, Math.max(fixedStart + 10, curDraggedDeg));
                      }
                      const span = Math.max(10, Math.min(359, Math.abs(nextEnd - nextStart)));
                      updateDivider(divider.id, {
                        curve_radius_m: Number(dist.toFixed(2)),
                        curve_radius_z_m: freeRoam ? Number(dist.toFixed(2)) : fixedRz,
                        curve_start_deg: Math.round(nextStart),
                        curve_end_deg: Math.round(nextEnd),
                        curve_deg: Math.round(span),
                      });
                    };
                    const onUp = () => {
                      setDraggingObject(false);
                      window.removeEventListener("pointermove", onMove);
                      window.removeEventListener("pointerup", onUp);
                    };
                    window.addEventListener("pointermove", onMove);
                    window.addEventListener("pointerup", onUp);
                  }}
                >
                  <sphereGeometry args={[0.1, 14, 14]} />
                  <meshBasicMaterial color={whichEnd === "start" ? "#7ee85a" : "#facc15"} />
                </mesh>
              );
            })
          ) : (
            cornerHandles.map(([sx, sz], idx) => (
              <mesh
                key={`div-corner-${divider.id}-${idx}`}
                position={[sx * (divider.width_m / 2), divider.height_m + 0.06, sz * (divider.thickness_m / 2)]}
                onPointerDown={startCornerResize(sx, sz, useFourCorners)}
              >
                <sphereGeometry args={[0.1, 14, 14]} />
                <meshBasicMaterial color="#7ee85a" />
              </mesh>
            ))
          )}
          <mesh position={[0, divider.height_m + 0.2, 0]} onPointerDown={startHeightResize}>
            <sphereGeometry args={[0.09, 14, 14]} />
            <meshBasicMaterial color="#38bdf8" />
          </mesh>
        </>
      )}
    </group>
  );
}

export function Architecture() {
  const walls = useSceneStore((s) => s.scene.walls);
  const dividers = useSceneStore((s) => s.scene.dividers);
  const flooring = useSceneStore((s) => s.scene.flooring);
  const floorings = useSceneStore((s) => s.scene.floorings);

  const sortedFloors = useMemo(
    () => getSortedFloors(flooring, floorings),
    [flooring, floorings]
  );

  return (
    <group name="architecture">
      {walls
        .filter((wall) => !wall.hidden && !isHiddenByLevel(wall.y ?? 0, sortedFloors))
        .map((wall) => (
          <WallMesh key={wall.id} wall={wall} />
        ))}
      {dividers
        .filter((divider) => !divider.hidden && !isHiddenByLevel(divider.y ?? 0, sortedFloors))
        .map((divider) => (
          <DividerMesh key={divider.id} divider={divider} />
        ))}
    </group>
  );
}
