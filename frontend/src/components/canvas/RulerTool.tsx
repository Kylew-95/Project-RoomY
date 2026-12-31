/**
 * Interactive 3D Ruler / Measure Tool for RoomY Studio.
 *
 * When `rulerMode` is enabled in the scene store, clicking any two points on
 * the ground plane (or snapped to the 5 cm grid) draws a glowing measurement
 * line and floating distance badge in meters and feet.
 */

"use client";

import React, { useMemo, useState } from "react";
import { Html, Line } from "@react-three/drei";
import type { ThreeEvent } from "@react-three/fiber";
import * as THREE from "three";
import { snapToGrid } from "@/lib/snapping";
import { useSceneStore } from "@/store/useSceneStore";

/** Renders the click-to-measure plane, line segment, endpoints, and distance label. */
export function RulerTool() {
  const rulerMode = useSceneStore((s) => s.rulerMode);
  const snapGrid = useSceneStore((s) => s.snapSettings.grid);
  const [startPt, setStartPt] = useState<[number, number, number] | null>(null);
  const [endPt, setEndPt] = useState<[number, number, number] | null>(null);
  const [hoverPt, setHoverPt] = useState<[number, number, number] | null>(null);

  const activeEnd = endPt ?? hoverPt;

  const distanceM = useMemo(() => {
    if (!startPt || !activeEnd) return null;
    return Math.hypot(activeEnd[0] - startPt[0], activeEnd[1] - startPt[1], activeEnd[2] - startPt[2]);
  }, [startPt, activeEnd]);

  if (!rulerMode) return null;

  /** Project a pointer event onto the horizontal measurement plane at y = 0.02. */
  const extractPoint = (e: ThreeEvent<MouseEvent | PointerEvent>): [number, number, number] => {
    const rawX = e.point.x;
    const rawZ = e.point.z;
    const x = snapGrid && !e.shiftKey ? snapToGrid(rawX) : rawX;
    const z = snapGrid && !e.shiftKey ? snapToGrid(rawZ) : rawZ;
    return [Number(x.toFixed(3)), 0.02, Number(z.toFixed(3))];
  };

  /** Place the first or second ruler point, restarting cleanly on the third click. */
  const handleClick = (e: ThreeEvent<MouseEvent>) => {
    e.stopPropagation();
    const pt = extractPoint(e);
    if (!startPt || endPt) {
      setStartPt(pt);
      setEndPt(null);
      setHoverPt(pt);
    } else {
      setEndPt(pt);
    }
  };

  const handleMove = (e: ThreeEvent<PointerEvent>) => {
    if (!startPt || endPt) return;
    setHoverPt(extractPoint(e));
  };

  const midpoint: [number, number, number] | null =
    startPt && activeEnd
      ? [
          (startPt[0] + activeEnd[0]) / 2,
          (startPt[1] + activeEnd[1]) / 2 + 0.18,
          (startPt[2] + activeEnd[2]) / 2,
        ]
      : null;

  const linePoints =
    startPt && activeEnd ? [new THREE.Vector3(...startPt), new THREE.Vector3(...activeEnd)] : null;

  return (
    <group>
      {/* Invisible ground capture plane active only while Ruler mode is on */}
      <mesh
        rotation={[-Math.PI / 2, 0, 0]}
        position={[0, 0.015, 0]}
        onClick={handleClick}
        onPointerMove={handleMove}
      >
        <planeGeometry args={[120, 120]} />
        <meshBasicMaterial transparent opacity={0} depthWrite={false} />
      </mesh>

      {startPt && (
        <mesh position={startPt}>
          <sphereGeometry args={[0.09, 16, 16]} />
          <meshBasicMaterial color="#7ee85a" />
        </mesh>
      )}
      {activeEnd && startPt && (
        <mesh position={activeEnd}>
          <sphereGeometry args={[0.09, 16, 16]} />
          <meshBasicMaterial color="#7ee85a" />
        </mesh>
      )}
      {linePoints && <Line points={linePoints} color="#7ee85a" lineWidth={3} />}
      {midpoint && distanceM !== null && (
        <Html position={midpoint} center distanceFactor={10} zIndexRange={[20, 0]}>
          <div className="whitespace-nowrap rounded-full border border-[#7ee85a]/60 bg-[#0a0a0a]/95 px-2.5 py-1 text-[11px] font-semibold text-[#7ee85a] shadow-lg backdrop-blur">
            {distanceM.toFixed(2)} m · {(distanceM * 3.28084).toFixed(2)} ft
          </div>
        </Html>
      )}
    </group>
  );
}
