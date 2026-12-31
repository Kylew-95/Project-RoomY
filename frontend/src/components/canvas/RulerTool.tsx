/**
 * Physical extendable 3D ruler tool for RoomY Studio.
 *
 * Drops a scaled carpenter's ruler into 3D space with procedural meter and
 * centimeter tick marks. Drag either end handle to extend, shorten, or tilt
 * freely across X, Y, and Z; drag the blade to reposition the entire ruler.
 * Hold Shift for unrestricted freehand movement or Alt to lock movement flat
 * on the horizontal plane.
 */

"use client";

import React, { useEffect, useMemo, useRef, useState } from "react";
import { Html } from "@react-three/drei";
import { useThree, type ThreeEvent } from "@react-three/fiber";
import * as THREE from "three";
import { useSceneStore } from "@/store/useSceneStore";

const RULER_WIDTH_M = 0.16;
const RULER_THICKNESS_M = 0.03;
const X_AXIS = new THREE.Vector3(1, 0, 0);

/** Generate a crisp high-contrast procedural ruler blade texture with tick marks and meter labels. */
function createRulerTexture(lengthM: number): THREE.CanvasTexture {
  const pxPerMeter = 192;
  const clampedM = Math.max(1, Math.min(24, lengthM));
  const widthPx = Math.max(256, Math.round(clampedM * pxPerMeter));
  const heightPx = 80;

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

    const totalDecimeters = Math.floor(clampedM * 10);
    ctx.fillStyle = "#18181b";
    ctx.font = "bold 22px Inter, system-ui, sans-serif";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";

    for (let dm = 0; dm <= totalDecimeters; dm++) {
      const m = dm / 10;
      const x = (m / clampedM) * widthPx;
      const isMeter = dm % 10 === 0;
      const isHalf = dm % 5 === 0 && !isMeter;
      const tickH = isMeter ? 26 : isHalf ? 18 : 10;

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

/** Renders a smooth, responsive, extendable 3D ruler that moves and tilts freely in X, Y, and Z. */
export function RulerTool() {
  const { gl, camera, controls } = useThree();
  const rulerMode = useSceneStore((s) => s.rulerMode);
  const rulerElevateMode = useSceneStore((s) => s.rulerElevateMode);
  const setDraggingObject = useSceneStore((s) => s.setDraggingObject);

  const [start, setStart] = useState<[number, number, number]>([-1.5, 0.25, 0]);
  const [end, setEnd] = useState<[number, number, number]>([1.5, 0.25, 0]);
  const [hovered, setHovered] = useState<"start" | "end" | "body" | null>(null);

  // Live refs prevent stale closures and zero-lag dragging across frames
  const startRef = useRef<[number, number, number]>(start);
  const endRef = useRef<[number, number, number]>(end);
  startRef.current = start;
  endRef.current = end;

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

  // Coarse 1m texture bucket avoids re-uploading canvas textures mid-drag (eliminates stutter)
  const bucketedLength = Math.max(1, Math.round(lengthM));
  const rulerTex = useMemo(() => createRulerTexture(bucketedLength), [bucketedLength]);

  useEffect(() => {
    return () => {
      rulerTex.dispose();
    };
  }, [rulerTex]);

  useEffect(() => {
    if (!rulerMode) return;
    gl.domElement.style.cursor = hovered ? "grab" : "auto";
    return () => {
      gl.domElement.style.cursor = "auto";
    };
  }, [hovered, rulerMode, gl.domElement]);

  /** Start a smooth, low-resistance drag on either end handle or the ruler body. */
  const beginDrag = (mode: "start" | "end" | "body") => (e: ThreeEvent<PointerEvent>) => {
    if (e.button !== 0) return;
    e.stopPropagation();
    e.nativeEvent.stopImmediatePropagation?.();

    const orbit = controls as { enabled?: boolean } | null;
    if (orbit) orbit.enabled = false;
    setDraggingObject(true);

    const curStart = startRef.current;
    const curEnd = endRef.current;
    const anchorArr: [number, number, number] =
      mode === "start" ? curStart : mode === "end" ? curEnd : [
        (curStart[0] + curEnd[0]) / 2,
        (curStart[1] + curEnd[1]) / 2,
        (curStart[2] + curEnd[2]) / 2,
      ];
    const anchor = new THREE.Vector3(...anchorArr);

    const camDir = new THREE.Vector3();
    camera.getWorldDirection(camDir);
    const dragPlane = new THREE.Plane().setFromNormalAndCoplanarPoint(camDir.clone().negate(), anchor);
    const horizPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), -anchor.y);

    const hit = new THREE.Vector3();
    const raycaster = new THREE.Raycaster();
    const ndc = new THREE.Vector2();
    const dom = gl.domElement;

    const project = (clientX: number, clientY: number, elevate: boolean): THREE.Vector3 | null => {
      const rect = dom.getBoundingClientRect();
      ndc.set(
        ((clientX - rect.left) / rect.width) * 2 - 1,
        -((clientY - rect.top) / rect.height) * 2 + 1
      );
      raycaster.setFromCamera(ndc, camera);
      const plane = elevate ? dragPlane : horizPlane;
      if (!raycaster.ray.intersectPlane(plane, hit)) return null;
      return hit.clone();
    };

    const initial = project(e.nativeEvent.clientX, e.nativeEvent.clientY, rulerElevateMode);
    const offsetStart: [number, number, number] = initial
      ? [curStart[0] - initial.x, curStart[1] - initial.y, curStart[2] - initial.z]
      : [0, 0, 0];
    const offsetEnd: [number, number, number] = initial
      ? [curEnd[0] - initial.x, curEnd[1] - initial.y, curEnd[2] - initial.z]
      : [0, 0, 0];

    dom.style.cursor = "grabbing";

    const onMove = (ev: PointerEvent) => {
      const elevate = useSceneStore.getState().rulerElevateMode;
      const pt = project(ev.clientX, ev.clientY, elevate);
      if (!pt) return;
      const freehand = ev.shiftKey;
      // Gentle 5 cm snap by default so dragging feels fluid; Shift = totally freehand
      const gentle = (v: number) => (freehand ? v : Math.round(v / 0.05) * 0.05);
      const clampY = (y: number) => Math.max(0.02, y);

      if (mode === "start") {
        const other = endRef.current;
        let nx = gentle(pt.x);
        let ny = elevate ? clampY(gentle(pt.y)) : curStart[1];
        let nz = gentle(pt.z);
        if (!freehand && elevate && Math.abs(ny - other[1]) <= 0.06) ny = other[1];
        if (!freehand && Math.abs(nz - other[2]) <= 0.06) nz = other[2];
        if (!freehand && Math.abs(nx - other[0]) <= 0.06) nx = other[0];
        const next: [number, number, number] = [
          Number(nx.toFixed(3)),
          Number(ny.toFixed(3)),
          Number(nz.toFixed(3)),
        ];
        startRef.current = next;
        setStart(next);
      } else if (mode === "end") {
        const other = startRef.current;
        let nx = gentle(pt.x);
        let ny = elevate ? clampY(gentle(pt.y)) : curEnd[1];
        let nz = gentle(pt.z);
        if (!freehand && elevate && Math.abs(ny - other[1]) <= 0.06) ny = other[1];
        if (!freehand && Math.abs(nz - other[2]) <= 0.06) nz = other[2];
        if (!freehand && Math.abs(nx - other[0]) <= 0.06) nx = other[0];
        const next: [number, number, number] = [
          Number(nx.toFixed(3)),
          Number(ny.toFixed(3)),
          Number(nz.toFixed(3)),
        ];
        endRef.current = next;
        setEnd(next);
      } else {
        const sx = gentle(pt.x + offsetStart[0]);
        const sy = elevate ? clampY(gentle(pt.y + offsetStart[1])) : curStart[1];
        const sz = gentle(pt.z + offsetStart[2]);
        const ex = gentle(pt.x + offsetEnd[0]);
        const ey = elevate ? clampY(gentle(pt.y + offsetEnd[1])) : curEnd[1];
        const ez = gentle(pt.z + offsetEnd[2]);
        const nextS: [number, number, number] = [
          Number(sx.toFixed(3)),
          Number(sy.toFixed(3)),
          Number(sz.toFixed(3)),
        ];
        const nextE: [number, number, number] = [
          Number(ex.toFixed(3)),
          Number(ey.toFixed(3)),
          Number(ez.toFixed(3)),
        ];
        startRef.current = nextS;
        endRef.current = nextE;
        setStart(nextS);
        setEnd(nextE);
      }
    };

    const stop = () => {
      if (orbit) orbit.enabled = true;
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
      {/* Physical yellow carpenter's ruler blade — tilts and moves smoothly in 3D space */}
      <mesh
        position={mid}
        quaternion={quaternion}
        onPointerDown={beginDrag("body")}
        onPointerOver={() => setHovered("body")}
        onPointerOut={() => setHovered(null)}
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

      {/* Generous invisible hit cylinder along the blade so grabbing never misses */}
      <mesh
        position={mid}
        quaternion={quaternion}
        onPointerDown={beginDrag("body")}
        onPointerOver={() => setHovered("body")}
        onPointerOut={() => setHovered(null)}
      >
        <boxGeometry args={[lengthM, RULER_WIDTH_M * 1.4, RULER_WIDTH_M * 1.8]} />
        <meshBasicMaterial transparent opacity={0} depthWrite={false} />
      </mesh>

      {/* Draggable start end-cap handle (larger hit target for effortless grabbing) */}
      <mesh
        position={start}
        onPointerDown={beginDrag("start")}
        onPointerOver={() => setHovered("start")}
        onPointerOut={() => setHovered(null)}
      >
        <sphereGeometry args={[hovered === "start" ? 0.14 : 0.11, 18, 18]} />
        <meshStandardMaterial
          color={hovered === "start" ? "#a6ff85" : "#7ee85a"}
          emissive="#2a5a18"
          roughness={0.25}
        />
      </mesh>
      <mesh
        position={start}
        onPointerDown={beginDrag("start")}
        onPointerOver={() => setHovered("start")}
        onPointerOut={() => setHovered(null)}
      >
        <sphereGeometry args={[0.24, 12, 12]} />
        <meshBasicMaterial transparent opacity={0} depthWrite={false} />
      </mesh>

      {/* Draggable end end-cap handle */}
      <mesh
        position={end}
        onPointerDown={beginDrag("end")}
        onPointerOver={() => setHovered("end")}
        onPointerOut={() => setHovered(null)}
      >
        <sphereGeometry args={[hovered === "end" ? 0.14 : 0.11, 18, 18]} />
        <meshStandardMaterial
          color={hovered === "end" ? "#a6ff85" : "#7ee85a"}
          emissive="#2a5a18"
          roughness={0.25}
        />
      </mesh>
      <mesh
        position={end}
        onPointerDown={beginDrag("end")}
        onPointerOver={() => setHovered("end")}
        onPointerOut={() => setHovered(null)}
      >
        <sphereGeometry args={[0.24, 12, 12]} />
        <meshBasicMaterial transparent opacity={0} depthWrite={false} />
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
