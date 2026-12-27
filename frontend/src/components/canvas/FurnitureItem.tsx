"use client";

import React, { useEffect, useMemo, useRef, useState } from "react";
import * as THREE from "three";
import { ThreeEvent, useThree } from "@react-three/fiber";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import { resolveAssetUrl } from "@/lib/api";
import { applyDragSnapping, isOutsideRoomBounds } from "@/lib/snapping";
import type { FurnitureItem as FurnitureItemType } from "@/lib/types";
import { useSceneStore } from "@/store/useSceneStore";

const FLOOR_PLANE = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);

function LoadedGlb({
  url,
  item,
}: {
  url: string;
  item: FurnitureItemType;
}) {
  const [sceneObj, setSceneObj] = useState<THREE.Object3D | null>(null);

  useEffect(() => {
    const resolved = resolveAssetUrl(url);
    if (!resolved) return;
    const loader = new GLTFLoader();
    let cancelled = false;
    loader.load(
      resolved,
      (gltf) => {
        if (cancelled) return;
        const clone = gltf.scene.clone(true);
        // Ensure DoubleSide materials for clean mirroring (Flip H / Flip V)
        clone.traverse((child) => {
          if ((child as THREE.Mesh).isMesh) {
            const mesh = child as THREE.Mesh;
            mesh.castShadow = true;
            mesh.receiveShadow = true;
            const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
            mats.forEach((m) => {
              if (m) m.side = THREE.DoubleSide;
            });
          }
        });
        // Normalize bounding box to target W × H × D resting at y=0
        const box = new THREE.Box3().setFromObject(clone);
        const size = new THREE.Vector3();
        const center = new THREE.Vector3();
        box.getSize(size);
        box.getCenter(center);
        const sx = size.x > 1e-4 ? item.width_m / size.x : 1;
        const sy = size.y > 1e-4 ? item.height_m / size.y : 1;
        const sz = size.z > 1e-4 ? item.depth_m / size.z : 1;
        clone.scale.set(
          sx * (item.flip_h ? -1 : 1),
          sy * (item.flip_v ? -1 : 1),
          sz
        );
        clone.position.set(-center.x * sx, -box.min.y * sy, -center.z * sz);
        setSceneObj(clone);
      },
      undefined,
      () => setSceneObj(null)
    );
    return () => {
      cancelled = true;
    };
  }, [url, item.width_m, item.depth_m, item.height_m, item.flip_h, item.flip_v]);

  if (!sceneObj) return null;
  return <primitive object={sceneObj} />;
}

export function FurnitureItemMesh({ item }: { item: FurnitureItemType }) {
  const { gl } = useThree();
  const selectedId = useSceneStore((s) => s.selectedId);
  const select = useSceneStore((s) => s.select);
  const walls = useSceneStore((s) => s.scene.walls);
  const furniture = useSceneStore((s) => s.scene.furniture);
  const snapSettings = useSceneStore((s) => s.snapSettings);
  const updateFurniture = useSceneStore((s) => s.updateFurniture);
  const setDraggingObject = useSceneStore((s) => s.setDraggingObject);

  const isSelected = selectedId === item.id;
  const outOfBounds = useMemo(() => isOutsideRoomBounds(item, walls), [item, walls]);
  const dragRef = useRef<{ active: boolean; offsetX: number; offsetZ: number }>({
    active: false,
    offsetX: 0,
    offsetZ: 0,
  });
  const hitPoint = useMemo(() => new THREE.Vector3(), []);

  const handlePointerDown = (e: ThreeEvent<PointerEvent>) => {
    e.stopPropagation();
    select(item.id, "furniture");
    // Left-click only selects (drag orbits camera); right-click moves the furniture item
    if (e.button !== 2 || item.locked) return;
    if (!e.ray.intersectPlane(FLOOR_PLANE, hitPoint)) return;
    dragRef.current = {
      active: true,
      offsetX: item.x - hitPoint.x,
      offsetZ: item.z - hitPoint.z,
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
    const hit = e.ray.intersectPlane(FLOOR_PLANE, hitPoint);
    if (!hit) return;
    const clampedX = Math.max(-15, Math.min(15, hitPoint.x + dragRef.current.offsetX));
    const clampedZ = Math.max(-15, Math.min(15, hitPoint.z + dragRef.current.offsetZ));
    const bypass = e.shiftKey || e.altKey;
    const snapped = applyDragSnapping(
      clampedX,
      clampedZ,
      item,
      furniture,
      walls,
      snapSettings,
      bypass
    );
    updateFurniture(item.id, { x: snapped.x, z: snapped.z });
  };

  const handlePointerUp = (e: ThreeEvent<PointerEvent>) => {
    if (!dragRef.current.active) return;
    e.stopPropagation();
    dragRef.current.active = false;
    setDraggingObject(false);
    gl.domElement.style.cursor = "auto";
  };

  const rotY = (item.rotation_y_deg * Math.PI) / 180;

  return (
    <group
      name={`furniture-${item.id}`}
      position={[item.x, item.y, item.z]}
      rotation={[0, rotY, 0]}
      onPointerDown={handlePointerDown}
      onPointerMove={handlePointerMove}
      onPointerUp={handlePointerUp}
    >
      {item.model_url ? (
        <LoadedGlb url={item.model_url} item={item} />
      ) : (
        <mesh
          position={[0, item.height_m / 2, 0]}
          scale={[item.flip_h ? -1 : 1, item.flip_v ? -1 : 1, 1]}
          castShadow
          receiveShadow
        >
          <boxGeometry args={[item.width_m, item.height_m, item.depth_m]} />
          <meshStandardMaterial
            color={outOfBounds ? "#ef4444" : isSelected ? "#d97706" : item.color}
            roughness={0.55}
            metalness={0.05}
            side={THREE.DoubleSide}
          />
        </mesh>
      )}

      {/* Selection / boundary-fit indicator frame */}
      {(isSelected || outOfBounds) && (
        <mesh position={[0, 0.015, 0]} rotation={[-Math.PI / 2, 0, 0]}>
          <ringGeometry
            args={[
              Math.max(item.width_m, item.depth_m) * 0.55,
              Math.max(item.width_m, item.depth_m) * 0.6,
              32,
            ]}
          />
          <meshBasicMaterial
            color={outOfBounds ? "#ef4444" : "#f59e0b"}
            side={THREE.DoubleSide}
          />
        </mesh>
      )}
    </group>
  );
}
