/**
 * Physical extendable 3D ruler tool for RoomY Studio.
 *
 * Drops a scaled carpenter's ruler into 3D space with procedural meter and
 * centimeter tick marks. Users can drag either end handle along a camera-facing
 * plane (tilting freely upward, downward, left, right, or diagonally across X/Y/Z),
 * or drag the ruler body to reposition it anywhere in the scene. Hold Alt to
 * constrain movement to the horizontal floor plane.
 */

"use client";

import React, { useEffect, useMemo, useRef, useState } from "react";
import { Html } from "@react-three/drei";
import { useThree, type ThreeEvent } from "@react-three/fiber";
import * as THREE from "three";
import { snapToGrid } from "@/lib/snapping";
import { useSceneStore } from "@/store/useSceneStore";

const RULER_WIDTH_M = 0.14;
const RULER_THICKNESS_M = 0.025;
const X_AXIS = new THREE.Vector3(1, 0, 0);

/** Generate a crisp high-contrast procedural ruler blade texture with tick marks and meter labels. */
function createRulerTexture(lengthM: number): THREE.CanvasTexture {
  const pxPerMeter = 256;
  const clampedM = Math.max(0.5, Math.min(24, lengthM));
  const widthPx = Math.max(256, Math.round(clampedM * pxPerMeter));
  const heightPx = 96;

  const canvas = document.createElement("canvas");
  canvas.width = widthPx;
  canvas.height = heightPx;
  const ctx = canvas.getContext("2d");

  if (ctx) {
    ctx.fillStyle = "#f2c94c";
    ctx.fillRect(0, 0, widthPx, heightPx);

    ctx.fillStyle = "#18181b";
    ctx.fillRect(0, 0, widthPx, 4);
    ctx.fillRect(0, heightPx - 4, widthPx, 4);

    const totalDecimeters = Math.floor(lengthM * 10);
    ctx.fillStyle = "#18181b";
    ctx.font = "bold 24px Inter, system-ui, sans-serif";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";

    for (let dm = 0; dm <= totalDecimeters; dm++) {
      const m = dm / 10;
      const x = (m / lengthM) * widthPx;
      const isMeter = dm % 10 === 0;
      const isHalf = dm % 5 === 0 && !isMeter;
      const tickH = isMeter ? 30 : isHalf ? 22 : 12;

      ctx.fillRect(Math.round(x) - (isMeter ? 2 : 1), 4, isMeter ? 4 : 2, tickH);
      ctx.fillRect(Math.round(x) - (isMeter ? 2 : 1), heightPx - 4 - tickH, isMeter ? 4 : 2, tickH);

      if (isMeter && m > 0 && x > 28 && x < widthPx - 28) {
        ctx.fillText(`${Math.round(m)}m`, x, heightPx / 2);
      }
    }
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  tex.needsUpdate = true;
  return tex;
}

/** Renders a physical 3D extendable ruler capable of tilting and moving freely in X, Y, and Z. */
export function RulerTool() {
  const { gl, camera } = useThree();
  const rulerMode = useSceneStore((s) => s.rulerMode);
  const snapGrid = useSceneStore((s) => s.snapSettings.grid);
  const setDraggingObject = useSceneStore((s) => s.setDraggingObject);

  const [start, setStart] = useState<[number, number, number]>([-1.5, 0.25, 0]);
  const [end, setEnd] = useState<[number, number, number]>([1.5, 0.25, 0]);
  const dragModeRef = useRef<"start" | "end" | "body" | null>(null);
  const bodyOriginRef = useRef<{
    start: [number, number, number];
    end: [number, number, number];
    hit: THREE.Vector3;
  } | null>(null);

  const dirVec = useMemo(
    () => new THREE.Vector3(end[0] - start[0], end[1] - start[1], end[2] - start[2]),
    [start, end]
  );
  const lengthM = Math.max(0.1, dirVec.length());
  const mid: [number, number, number] = [
    (start[0] + end[0]) / 2,
    (start[1] + end[1]) / 2,
    (start[2] + end[2]) / 2,
  ];
  const quaternion = useMemo(() => {
    const q = new THREE.Quaternion();
    const norm = dirVec.clone();
    if (norm.lengthSq() < 1e-6) return q;
    norm.normalize();
    q.setFromUnitVectors(X_AXIS, norm);
    return q;
  }, [dirVec]);

  const bucketedLength = Math.max(0.5, Math.round(lengthM * 2) / 2);
  const rulerTex = useMemo(() => createRulerTexture(bucketedLength), [bucketedLength]);

  useEffect(() => {
    return () => {
      rulerTex.dispose();
    };
  }, [rulerTex]);

  /** Start dragging an endpoint handle or the ruler body across a 3D camera-facing plane. */
  const beginDrag = (mode: "start" | "end" | "body") => (e: ThreeEvent<PointerEvent>) => {
    if (e.button !== 0) return;
    e.stopPropagation();
    dragModeRef.current = mode;
    setDraggingObject(true);

    const anchorArray = mode === "start" ? start : mode === "end" ? end : mid;
    const anchor = new THREE.Vector3(...anchorArray);
    const camDir = new THREE.Vector3();
    camera.getWorldDirection(camDir);
    const dragPlane = new THREE.Plane().setFromNormalAndCoplanarPoint(camDir.clone().negate(), anchor);
    const horizPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), -anchor.y);

    const hit = new THREE.Vector3();
    const raycaster = new THREE.Raycaster();
    const ndc = new THREE.Vector2();
    const dom = gl.domElement;

    const project = (clientX: number, clientY: number, flatOnly: boolean): THREE.Vector3 | null => {
      const rect = dom.getBoundingClientRect();
      ndc.set(
        ((clientX - rect.left) / rect.width) * 2 - 1,
        -((clientY - rect.top) / rect.height) * 2 + 1
      );
      raycaster.setFromCamera(ndc, camera);
      const plane = flatOnly ? horizPlane : dragPlane;
      if (!raycaster.ray.intersectPlane(plane, hit)) return null;
      return hit.clone();
    };

    const initial = project(e.nativeEvent.clientX, e.nativeEvent.clientY, false);
    if (mode === "body" && initial) {
      bodyOriginRef.current = { start, end, hit: initial };
    }

    dom.style.cursor = "grabbing";

    const onMove = (ev: PointerEvent) => {
      const flatOnly = ev.altKey;
      const pt = project(ev.clientX, ev.clientY, flatOnly);
      if (!pt) return;
      const bypass = ev.shiftKey;
      // Rigid/stiff 10 cm snapping by default; hold Shift for smooth freehand
      const snap = (v: number) => (bypass ? v : snapGrid ? Math.round(v / 0.1) * 0.1 : snapToGrid(v, 0.1));

      const clampY = (y: number) => Math.max(0.02, y);

      if (dragModeRef.current === "start") {
        let nx = snap(pt.x);
        let ny = clampY(snap(pt.y));
        let nz = snap(pt.z);
        if (!bypass && Math.abs(ny - end[1]) <= 0.22) ny = end[1];
        if (!bypass && Math.abs(nz - end[2]) <= 0.22) nz = end[2];
        if (!bypass && Math.abs(nx - end[0]) <= 0.22) nx = end[0];
        setStart([Number(nx.toFixed(3)), Number(ny.toFixed(3)), Number(nz.toFixed(3))]);
      } else if (dragModeRef.current === "end") {
        let nx = snap(pt.x);
        let ny = clampY(snap(pt.y));
        let nz = snap(pt.z);
        if (!bypass && Math.abs(ny - start[1]) <= 0.22) ny = start[1];
        if (!bypass && Math.abs(nz - start[2]) <= 0.22) nz = start[2];
        if (!bypass && Math.abs(nx - start[0]) <= 0.22) nx = start[0];
        setEnd([Number(nx.toFixed(3)), Number(ny.toFixed(3)), Number(nz.toFixed(3))]);
      } else if (dragModeRef.current === "body" && bodyOriginRef.current) {
        const dx = snap(pt.x - bodyOriginRef.current.hit.x);
        const dy = flatOnly ? 0 : snap(pt.y - bodyOriginRef.current.hit.y);
        const dz = snap(pt.z - bodyOriginRef.current.hit.z);
        setStart([
          Number((bodyOriginRef.current.start[0] + dx).toFixed(3)),
          Number(clampY(bodyOriginRef.current.start[1] + dy).toFixed(3)),
          Number((bodyOriginRef.current.start[2] + dz).toFixed(3)),
        ]);
        setEnd([
          Number((bodyOriginRef.current.end[0] + dx).toFixed(3)),
          Number(clampY(bodyOriginRef.current.end[1] + dy).toFixed(3)),
          Number((bodyOriginRef.current.end[2] + dz).toFixed(3)),
        ]);
      }
    };

    const stop = () => {
      dragModeRef.current = null;
      bodyOriginRef.current = null;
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

  if (!rulerMode) return null;

  return (
    <group>
      {/* Physical yellow carpenter's ruler blade — tilts freely in full 3D space */}
      <mesh
        position={mid}
        quaternion={quaternion}
        onPointerDown={beginDrag("body")}
        castShadow
      >
        <boxGeometry args={[lengthM, RULER_THICKNESS_M, RULER_WIDTH_M]} />
        <meshStandardMaterial attach="material-0" color="#18181b" roughness={0.6} />
        <meshStandardMaterial attach="material-1" color="#18181b" roughness={0.6} />
        <meshStandardMaterial attach="material-2" map={rulerTex} roughness={0.45} metalness={0.05} />
        <meshStandardMaterial attach="material-3" map={rulerTex} roughness={0.5} metalness={0.05} />
        <meshStandardMaterial attach="material-4" map={rulerTex} roughness={0.5} metalness={0.05} />
        <meshStandardMaterial attach="material-5" map={rulerTex} roughness={0.5} metalness={0.05} />
      </mesh>

      {/* Draggable start end-cap handle (3D free movement) */}
      <mesh position={start} onPointerDown={beginDrag("start")}>
        <sphereGeometry args={[0.11, 18, 18]} />
        <meshStandardMaterial color="#7ee85a" emissive="#2a5a18" roughness={0.3} />
      </mesh>

      {/* Draggable end end-cap handle (3D free movement) */}
      <mesh position={end} onPointerDown={beginDrag("end")}>
        <sphereGeometry args={[0.11, 18, 18]} />
        <meshStandardMaterial color="#7ee85a" emissive="#2a5a18" roughness={0.3} />
      </mesh>

      {/* Floating readout above the midpoint */}
      <Html position={[mid[0], mid[1] + 0.3, mid[2]]} center distanceFactor={10} zIndexRange={[20, 0]}>
        <div className="pointer-events-none whitespace-nowrap rounded-full border border-[#7ee85a]/60 bg-[#0a0a0a]/95 px-3 py-1 text-[11px] font-semibold text-[#7ee85a] shadow-xl backdrop-blur">
          {lengthM.toFixed(2)} m · {Math.round(lengthM * 100)} cm · {(lengthM * 3.28084).toFixed(2)} ft
        </div>
      </Html>
    </group>
  );
}
