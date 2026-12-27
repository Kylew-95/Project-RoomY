"use client";

import React, { useMemo } from "react";
import * as THREE from "three";
import type { Divider, Opening, Wall } from "@/lib/types";
import { useThree, type ThreeEvent } from "@react-three/fiber";
import { snapToGrid } from "@/lib/snapping";
import { useSceneStore } from "@/store/useSceneStore";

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

function WallMesh({ wall }: { wall: Wall }) {
  const { gl } = useThree();
  const selectedId = useSceneStore((s) => s.selectedId);
  const select = useSceneStore((s) => s.select);
  const snapGrid = useSceneStore((s) => s.snapSettings.grid);
  const updateWall = useSceneStore((s) => s.updateWall);
  const setDraggingObject = useSceneStore((s) => s.setDraggingObject);
  const isSelected = selectedId === wall.id;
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
    e.stopPropagation();
    select(wall.id, "wall");
    if (!e.ray.intersectPlane(FLOOR_PLANE, hitPoint)) return;
    dragRef.current = {
      active: true,
      startX: hitPoint.x,
      startZ: hitPoint.z,
      origX1: wall.x1,
      origZ1: wall.z1,
      origX2: wall.x2,
      origZ2: wall.z2,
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
    if (!e.ray.intersectPlane(FLOOR_PLANE, hitPoint)) return;
    const clampedX = Math.max(-15, Math.min(15, hitPoint.x));
    const clampedZ = Math.max(-15, Math.min(15, hitPoint.z));
    let dx = clampedX - dragRef.current.startX;
    let dz = clampedZ - dragRef.current.startZ;
    if (snapGrid && !e.shiftKey && !e.altKey) {
      dx = snapToGrid(dx);
      dz = snapToGrid(dz);
    }
    updateWall(wall.id, {
      x1: dragRef.current.origX1 + dx,
      z1: dragRef.current.origZ1 + dz,
      x2: dragRef.current.origX2 + dx,
      z2: dragRef.current.origZ2 + dz,
    });
  };

  const handlePointerUp = (e: ThreeEvent<PointerEvent>) => {
    if (!dragRef.current.active) return;
    e.stopPropagation();
    dragRef.current.active = false;
    setDraggingObject(false);
    gl.domElement.style.cursor = "auto";
  };

  return (
    <group
      position={[midX, 0, midZ]}
      rotation={[0, angleY, 0]}
      onPointerDown={handlePointerDown}
      onPointerMove={handlePointerMove}
      onPointerUp={handlePointerUp}
    >
      {blocks.map((b) => (
        <mesh key={b.key} position={[b.centerX, b.centerY, 0]} castShadow receiveShadow>
          <boxGeometry args={[b.width, b.height, wall.thickness_m]} />
          <meshStandardMaterial
            color={isSelected ? "#d97706" : wall.color}
            roughness={0.85}
            metalness={0.02}
            side={THREE.DoubleSide}
          />
        </mesh>
      ))}

      {/* Subtle glass pane hint inside window openings */}
      {wall.openings
        .filter((o) => o.type === "window")
        .map((op) => {
          const cx = op.offset_m + op.width_m / 2 - length / 2;
          const cy = op.sill_height_m + op.height_m / 2;
          return (
            <mesh key={`${wall.id}-glass-${op.id}`} position={[cx, cy, 0]}>
              <boxGeometry args={[op.width_m, op.height_m, Math.min(0.02, wall.thickness_m * 0.25)]} />
              <meshStandardMaterial
                color="#bae6fd"
                transparent
                opacity={0.35}
                roughness={0.08}
                metalness={0.1}
              />
            </mesh>
          );
        })}
    </group>
  );
}

function DividerMesh({ divider }: { divider: Divider }) {
  const { gl } = useThree();
  const selectedId = useSceneStore((s) => s.selectedId);
  const select = useSceneStore((s) => s.select);
  const snapGrid = useSceneStore((s) => s.snapSettings.grid);
  const updateDivider = useSceneStore((s) => s.updateDivider);
  const setDraggingObject = useSceneStore((s) => s.setDraggingObject);
  const isSelected = selectedId === divider.id;
  const rotY = (divider.rotation_y_deg * Math.PI) / 180;
  const draggingRef = React.useRef(false);
  const hitPoint = useMemo(() => new THREE.Vector3(), []);

  const handlePointerDown = (e: ThreeEvent<PointerEvent>) => {
    e.stopPropagation();
    select(divider.id, "divider");
    draggingRef.current = true;
    setDraggingObject(true);
    gl.domElement.style.cursor = "grabbing";
    const stopDrag = () => {
      draggingRef.current = false;
      setDraggingObject(false);
      gl.domElement.style.cursor = "auto";
      window.removeEventListener("pointerup", stopDrag);
      window.removeEventListener("pointercancel", stopDrag);
    };
    window.addEventListener("pointerup", stopDrag);
    window.addEventListener("pointercancel", stopDrag);
  };

  const handlePointerMove = (e: ThreeEvent<PointerEvent>) => {
    if (!draggingRef.current) return;
    e.stopPropagation();
    if (!e.ray.intersectPlane(FLOOR_PLANE, hitPoint)) return;
    const clampedX = Math.max(-15, Math.min(15, hitPoint.x));
    const clampedZ = Math.max(-15, Math.min(15, hitPoint.z));
    const bypass = e.shiftKey || e.altKey;
    updateDivider(divider.id, {
      x: snapGrid && !bypass ? snapToGrid(clampedX) : clampedX,
      z: snapGrid && !bypass ? snapToGrid(clampedZ) : clampedZ,
    });
  };

  const handlePointerUp = (e: ThreeEvent<PointerEvent>) => {
    if (!draggingRef.current) return;
    e.stopPropagation();
    draggingRef.current = false;
    setDraggingObject(false);
    gl.domElement.style.cursor = "auto";
  };

  return (
    <mesh
      position={[divider.x, divider.height_m / 2, divider.z]}
      rotation={[0, rotY, 0]}
      castShadow
      receiveShadow
      onPointerDown={handlePointerDown}
      onPointerMove={handlePointerMove}
      onPointerUp={handlePointerUp}
    >
      <boxGeometry args={[divider.width_m, divider.height_m, divider.thickness_m]} />
      <meshStandardMaterial
        color={isSelected ? "#d97706" : divider.color}
        transparent={divider.opacity < 1}
        opacity={divider.opacity}
        roughness={0.65}
        metalness={0.05}
        side={THREE.DoubleSide}
      />
    </mesh>
  );
}

export function Architecture() {
  const walls = useSceneStore((s) => s.scene.walls);
  const dividers = useSceneStore((s) => s.scene.dividers);

  return (
    <group name="architecture">
      {walls.map((wall) => (
        <WallMesh key={wall.id} wall={wall} />
      ))}
      {dividers.map((divider) => (
        <DividerMesh key={divider.id} divider={divider} />
      ))}
    </group>
  );
}
