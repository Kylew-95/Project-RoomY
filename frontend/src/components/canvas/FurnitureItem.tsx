"use client";

import React, { useEffect, useMemo, useRef, useState } from "react";
import * as THREE from "three";
import { ThreeEvent, useFrame, useThree } from "@react-three/fiber";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import { resolveAssetUrl } from "@/lib/api";
import { applyDragSnapping, isOutsideRoomBounds } from "@/lib/snapping";
import type { FurnitureItem as FurnitureItemType } from "@/lib/types";
import { useMappedTexture, getVariationNoiseMap } from "@/lib/useMappedTexture";
import { useSceneStore } from "@/store/useSceneStore";

const FLOOR_PLANE = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);

/**
 * Animated 3D Revolving Door assembly with outer brushed-metal canopy, curved
 * open-entry glass arcs, central shaft, and four radiating glass door wings.
 * Click the door to pause or resume spinning.
 */
function RevolvingDoorMesh({
  width,
  depth,
  height,
  frameColor,
}: {
  width: number;
  depth: number;
  height: number;
  frameColor: string;
}) {
  const rotorRef = useRef<THREE.Group>(null);
  const [spinning, setSpinning] = useState(true);
  const radius = Math.max(0.5, Math.min(width, depth) / 2);
  const canopyH = Math.min(0.18, height * 0.09);
  const wingH = Math.max(0.4, height - canopyH - 0.04);
  const wingW = radius * 0.9;

  useFrame((_, delta) => {
    if (spinning && rotorRef.current) {
      rotorRef.current.rotation.y += delta * 0.7;
    }
  });

  return (
    <group
      onClick={(e) => {
        if (useSceneStore.getState().orbitMode) return;
        e.stopPropagation();
        setSpinning((v) => !v);
      }}
    >
      {/* Top canopy drum cap */}
      <mesh position={[0, height - canopyH / 2, 0]} castShadow receiveShadow>
        <cylinderGeometry args={[radius, radius, canopyH, 32]} />
        <meshStandardMaterial color={frameColor} roughness={0.35} metalness={0.6} />
      </mesh>
      {/* Slim floor ring track */}
      <mesh position={[0, 0.02, 0]} receiveShadow>
        <cylinderGeometry args={[radius, radius, 0.04, 32]} />
        <meshStandardMaterial color="#1f2937" roughness={0.5} metalness={0.4} />
      </mesh>
      {/* Two curved side glass drum walls leaving wide front/back walkthrough openings */}
      {[Math.PI * 0.22, Math.PI * 1.22].map((startAng, idx) => (
        <mesh key={idx} position={[0, 0.04 + wingH / 2, 0]}>
          <cylinderGeometry args={[radius * 0.98, radius * 0.98, wingH, 20, 1, true, startAng, Math.PI * 0.56]} />
          <meshStandardMaterial
            color="#bae6fd"
            transparent
            opacity={0.32}
            roughness={0.08}
            metalness={0.1}
            side={THREE.DoubleSide}
          />
        </mesh>
      ))}
      {/* Rotating 4-wing glass door assembly */}
      <group ref={rotorRef} position={[0, 0.04, 0]}>
        <mesh position={[0, wingH / 2, 0]} castShadow>
          <cylinderGeometry args={[0.06, 0.06, wingH, 16]} />
          <meshStandardMaterial color="#cbd5e1" roughness={0.25} metalness={0.85} />
        </mesh>
        {[0, Math.PI / 2, Math.PI, Math.PI * 1.5].map((ang, i) => (
          <group key={i} rotation={[0, ang, 0]}>
            <mesh position={[wingW / 2, wingH / 2, 0]}>
              <boxGeometry args={[wingW, wingH - 0.04, 0.025]} />
              <meshStandardMaterial color="#bae6fd" transparent opacity={0.42} roughness={0.08} metalness={0.1} />
            </mesh>
            {/* Outer vertical metal stile */}
            <mesh position={[wingW, wingH / 2, 0]}>
              <boxGeometry args={[0.045, wingH, 0.045]} />
              <meshStandardMaterial color={frameColor} roughness={0.35} metalness={0.65} />
            </mesh>
            {/* Horizontal push bar */}
            <mesh position={[wingW * 0.52, wingH * 0.45, 0.03]}>
              <boxGeometry args={[wingW * 0.65, 0.035, 0.03]} />
              <meshStandardMaterial color="#e2e8f0" roughness={0.25} metalness={0.85} />
            </mesh>
          </group>
        ))}
      </group>
    </group>
  );
}

/**
 * Animated 3D Automatic Sliding Door assembly with overhead motion-sensor
 * header, outer frame jambs, fixed glass sidelights, and two center sliding
 * glass leaves. Click the door to smoothly slide open or closed.
 */
function AutoSlidingDoorMesh({
  width,
  depth,
  height,
  frameColor,
}: {
  width: number;
  depth: number;
  height: number;
  frameColor: string;
}) {
  const [open, setOpen] = useState(false);
  const leftRef = useRef<THREE.Group>(null);
  const rightRef = useRef<THREE.Group>(null);

  const safeW = Math.max(1.2, width);
  const frameD = Math.max(0.12, Math.min(0.4, depth));
  const headerH = Math.min(0.22, height * 0.12);
  const leafH = Math.max(0.6, height - headerH);
  const panelW = safeW / 4;
  const maxSlide = panelW * 0.88;

  useFrame((_, delta) => {
    const target = open ? maxSlide : 0;
    const speed = Math.min(1, delta * 6);
    if (leftRef.current) {
      leftRef.current.position.x = THREE.MathUtils.lerp(leftRef.current.position.x, -panelW / 2 - target, speed);
    }
    if (rightRef.current) {
      rightRef.current.position.x = THREE.MathUtils.lerp(rightRef.current.position.x, panelW / 2 + target, speed);
    }
  });

  return (
    <group
      onClick={(e) => {
        if (useSceneStore.getState().orbitMode) return;
        e.stopPropagation();
        setOpen((v) => !v);
      }}
    >
      {/* Overhead automatic operator header beam */}
      <mesh position={[0, height - headerH / 2, 0]} castShadow>
        <boxGeometry args={[safeW, headerH, frameD]} />
        <meshStandardMaterial color={frameColor} roughness={0.35} metalness={0.6} />
      </mesh>
      {/* Motion sensor module */}
      <mesh position={[0, height - headerH / 2, frameD / 2 + 0.025]}>
        <boxGeometry args={[0.32, 0.07, 0.05]} />
        <meshStandardMaterial color="#09090b" roughness={0.25} metalness={0.5} />
      </mesh>
      {/* Left & right outer vertical jambs */}
      <mesh position={[-safeW / 2 + 0.04, leafH / 2, 0]} castShadow>
        <boxGeometry args={[0.08, leafH, frameD]} />
        <meshStandardMaterial color={frameColor} roughness={0.35} metalness={0.6} />
      </mesh>
      <mesh position={[safeW / 2 - 0.04, leafH / 2, 0]} castShadow>
        <boxGeometry args={[0.08, leafH, frameD]} />
        <meshStandardMaterial color={frameColor} roughness={0.35} metalness={0.6} />
      </mesh>
      {/* Fixed outer glass sidelights */}
      {[-panelW * 1.5, panelW * 1.5].map((sx, i) => (
        <mesh key={i} position={[sx, leafH / 2, -0.02]}>
          <boxGeometry args={[panelW - 0.06, leafH, 0.022]} />
          <meshStandardMaterial color="#bae6fd" transparent opacity={0.28} roughness={0.08} metalness={0.1} />
        </mesh>
      ))}
      {/* Left sliding glass door leaf */}
      <group ref={leftRef} position={[-panelW / 2, leafH / 2, 0.02]}>
        <mesh>
          <boxGeometry args={[panelW - 0.02, leafH - 0.04, 0.03]} />
          <meshStandardMaterial color="#bae6fd" transparent opacity={0.44} roughness={0.08} metalness={0.12} />
        </mesh>
        <mesh position={[panelW / 2 - 0.03, 0, 0]}>
          <boxGeometry args={[0.04, leafH, 0.045]} />
          <meshStandardMaterial color={frameColor} roughness={0.35} metalness={0.65} />
        </mesh>
      </group>
      {/* Right sliding glass door leaf */}
      <group ref={rightRef} position={[panelW / 2, leafH / 2, 0.02]}>
        <mesh>
          <boxGeometry args={[panelW - 0.02, leafH - 0.04, 0.03]} />
          <meshStandardMaterial color="#bae6fd" transparent opacity={0.44} roughness={0.08} metalness={0.12} />
        </mesh>
        <mesh position={[-panelW / 2 + 0.03, 0, 0]}>
          <boxGeometry args={[0.04, leafH, 0.045]} />
          <meshStandardMaterial color={frameColor} roughness={0.35} metalness={0.65} />
        </mesh>
      </group>
    </group>
  );
}

/** Disposes a procedurally created BufferGeometry when replaced or unmounted to prevent GPU memory leaks. */
function AutoDisposeGeo({ geometry }: { geometry: THREE.BufferGeometry | null }) {
  useEffect(() => {
    if (!geometry) return;
    return () => {
      geometry.dispose();
    };
  }, [geometry]);
  return null;
}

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

function LoadedGlb({
  url,
  item,
}: {
  url: string;
  item: FurnitureItemType;
}) {
  const [rawModel, setRawModel] = useState<{
    scene: THREE.Object3D;
    size: THREE.Vector3;
    center: THREE.Vector3;
    minY: number;
  } | null>(null);

  // Load the .glb file ONCE per URL so resizing W/D/H never re-downloads it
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
        const box = new THREE.Box3().setFromObject(clone);
        const size = new THREE.Vector3();
        const center = new THREE.Vector3();
        box.getSize(size);
        box.getCenter(center);
        setRawModel({ scene: clone, size, center, minY: box.min.y });
      },
      undefined,
      (err) => {
        console.error(`[RoomY] Failed to load GLB ${resolved}:`, err);
        setRawModel(null);
      }
    );
    return () => {
      cancelled = true;
    };
  }, [url]);

  // Apply W × H × D scale and floor alignment instantaneously in memory
  useEffect(() => {
    if (!rawModel) return;
    const { scene, size, center, minY } = rawModel;
    const sx = size.x > 1e-4 ? item.width_m / size.x : 1;
    const sy = size.y > 1e-4 ? item.height_m / size.y : 1;
    const sz = size.z > 1e-4 ? item.depth_m / size.z : 1;
    scene.scale.set(
      sx * (item.flip_h ? -1 : 1),
      sy * (item.flip_v ? -1 : 1),
      sz
    );
    scene.position.set(-center.x * sx, -minY * sy, -center.z * sz);
  }, [rawModel, item.width_m, item.depth_m, item.height_m, item.flip_h, item.flip_v]);

  if (!rawModel) return null;
  return <primitive object={rawModel.scene} />;
}

export function FurnitureItemMesh({ item }: { item: FurnitureItemType }) {
  const { gl, camera, controls } = useThree();
  const selectedId = useSceneStore((s) => s.selectedId);
  const select = useSceneStore((s) => s.select);
  const walls = useSceneStore((s) => s.scene.walls);
  const flooring = useSceneStore((s) => s.scene.flooring);
  const floorings = useSceneStore((s) => s.scene.floorings);
  const allFloors = useMemo(
    () => [...(flooring ? [flooring] : []), ...(floorings || [])],
    [flooring, floorings]
  );
  const furniture = useSceneStore((s) => s.scene.furniture);
  const snapSettings = useSceneStore((s) => s.snapSettings);
  const updateFurniture = useSceneStore((s) => s.updateFurniture);
  const commitHistory = useSceneStore((s) => s.commitHistory);
  const setDraggingObject = useSceneStore((s) => s.setDraggingObject);

  const isSelected = selectedId === item.id;
  const stairTex = useMappedTexture(
    item.shape === "stairs" ? item.stair_texture_url : null,
    item.stair_texture_transform
  );
  const stairBottomTex = useMappedTexture(
    item.shape === "stairs" ? item.stair_bottom_texture_url : null,
    item.stair_bottom_texture_transform
  );
  const noiseMap = useMemo(() => getVariationNoiseMap(), []);
  const stairVar = item.stair_texture_transform?.variation ?? 0;
  const stairBottomVar = item.stair_bottom_texture_transform?.variation ?? 0;
  const hasStairBottom = Boolean(item.stair_bottom_color || item.stair_bottom_texture_url);
  const outOfBounds = false;
  const dragRef = useRef<{ active: boolean; offsetX: number; offsetZ: number }>({
    active: false,
    offsetX: 0,
    offsetZ: 0,
  });
  const hitPoint = useMemo(() => new THREE.Vector3(), []);
  const raycaster = useMemo(() => new THREE.Raycaster(), []);
  const ndc = useMemo(() => new THREE.Vector2(), []);

  const itemPlane = useMemo(
    () => new THREE.Plane(new THREE.Vector3(0, 1, 0), -item.y),
    [item.y]
  );

  const projectClientToFloor = (clientX: number, clientY: number) => {
    const rect = gl.domElement.getBoundingClientRect();
    ndc.set(
      ((clientX - rect.left) / rect.width) * 2 - 1,
      -((clientY - rect.top) / rect.height) * 2 + 1
    );
    raycaster.setFromCamera(ndc, camera);
    if (Math.abs(raycaster.ray.direction.y) < 0.04) return false;
    return raycaster.ray.intersectPlane(itemPlane, hitPoint) !== null;
  };

  const handlePointerDown = (e: ThreeEvent<PointerEvent>) => {
    if (useSceneStore.getState().orbitMode) return;
    // Left-click drags MUST orbit the camera — never select/grab on pointerdown!
    if (e.button !== 2) return;
    e.stopPropagation();
    select(item.id, "furniture");
    if (item.locked) return;
    if (!projectClientToFloor(e.nativeEvent.clientX, e.nativeEvent.clientY)) return;

    commitHistory();
    dragRef.current = {
      active: true,
      offsetX: item.x - hitPoint.x,
      offsetZ: item.z - hitPoint.z,
    };

    const orbit = controls as { enabled?: boolean } | null;
    if (orbit) orbit.enabled = false;
    setDraggingObject(true);
    gl.domElement.style.cursor = "grabbing";

    const onMove = (moveEv: PointerEvent) => {
      if (!dragRef.current.active) return;
      if (!projectClientToFloor(moveEv.clientX, moveEv.clientY)) return;
      const clampedX = hitPoint.x + dragRef.current.offsetX;
      const clampedZ = hitPoint.z + dragRef.current.offsetZ;
      const bypass = moveEv.shiftKey || moveEv.altKey || moveEv.ctrlKey;
      const state = useSceneStore.getState();
      const snapped = applyDragSnapping(
        clampedX,
        clampedZ,
        item,
        state.scene.furniture,
        state.scene.walls,
        state.snapSettings,
        bypass
      );
      const curItem = state.scene.furniture.find((f) => f.id === item.id);
      const singleOnly = moveEv.altKey || moveEv.ctrlKey || moveEv.metaKey;
      const parentGrp = !singleOnly
        ? (state.scene.groups || []).find((g) => g.memberIds.includes(item.id))
        : undefined;
      if (parentGrp && curItem) {
        state.moveGroupLive(parentGrp.id, snapped.x - curItem.x, snapped.z - curItem.z);
      } else {
        updateFurniture(item.id, { x: snapped.x, z: snapped.z });
      }
    };

    const stopDrag = () => {
      dragRef.current.active = false;
      if (orbit) orbit.enabled = true;
      setDraggingObject(false);
      gl.domElement.style.cursor = "auto";
      window.removeEventListener("pointermove", onMove);
      window.removeEventListener("pointerup", stopDrag);
      window.removeEventListener("pointercancel", stopDrag);
    };

    window.addEventListener("pointermove", onMove);
    window.addEventListener("pointerup", stopDrag);
    window.addEventListener("pointercancel", stopDrag);
  };

  const rotX = ((item.rotation_x_deg ?? 0) * Math.PI) / 180;
  const rotY = (item.rotation_y_deg * Math.PI) / 180;
  const rotZ = ((item.rotation_z_deg ?? 0) * Math.PI) / 180;

  const startCornerResize = (sx: number, sz: number) => (e: ThreeEvent<PointerEvent>) => {
    if (useSceneStore.getState().orbitMode) return;
    if (item.locked) return;
    if (e.button !== 0 && e.button !== 2) return;
    e.stopPropagation();
    select(item.id, "furniture");
    commitHistory();

    const origX = item.x;
    const origZ = item.z;
    const origW = item.width_m;
    const origD = item.depth_m;
    const cosR = Math.cos(rotY);
    const sinR = Math.sin(rotY);
    const handleY = item.y + item.height_m;
    const resizePlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), -handleY);
    const anchorLx = -sx * (origW / 2);
    const anchorLz = -sz * (origD / 2);

    const orbit = controls as { enabled?: boolean } | null;
    if (orbit) orbit.enabled = false;
    setDraggingObject(true);
    gl.domElement.style.cursor = "nwse-resize";

    const dom = gl.domElement;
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
      // World delta -> item-local coords matching Three.js rotation.y
      const rawLx = dx * cosR - dz * sinR;
      const rawLz = dx * sinR + dz * cosR;
      const bypass = moveEv.shiftKey || moveEv.altKey;
      const step = bypass || !useSceneStore.getState().snapSettings.grid ? 0.01 : 0.05;
      const px = Math.round(rawLx / step) * step;
      const pz = Math.round(rawLz / step) * step;

      const nextW = Math.max(0.15, Math.min(20, Math.abs(px - anchorLx)));
      const nextD = Math.max(0.15, Math.min(20, Math.abs(pz - anchorLz)));
      const dirX = px >= anchorLx ? 1 : -1;
      const dirZ = pz >= anchorLz ? 1 : -1;
      const centerLx = anchorLx + (dirX * nextW) / 2;
      const centerLz = anchorLz + (dirZ * nextD) / 2;

      const nextX = origX + centerLx * cosR + centerLz * sinR;
      const nextZ = origZ - centerLx * sinR + centerLz * cosR;
      updateFurniture(item.id, {
        width_m: Number(nextW.toFixed(3)),
        depth_m: Number(nextD.toFixed(3)),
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
    if (useSceneStore.getState().orbitMode) return;
    if (item.locked) return;
    if (e.button !== 0 && e.button !== 2) return;
    e.stopPropagation();
    select(item.id, "furniture");
    commitHistory();

    const normal = new THREE.Vector3(camera.position.x - item.x, 0, camera.position.z - item.z);
    if (normal.lengthSq() < 1e-6) normal.set(0, 0, 1);
    normal.normalize();
    const origin = new THREE.Vector3(item.x, item.y + item.height_m, item.z);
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
      const rawH = Math.max(0.1, Math.min(12, hitPoint.y - item.y));
      const nextH = Math.max(0.1, Math.round(rawH / step) * step);
      updateFurniture(item.id, { height_m: Number(nextH.toFixed(3)) });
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

  const resizeCorners: [number, number][] = [
    [-1, -1],
    [1, -1],
    [1, 1],
    [-1, 1],
  ];

  return (
    <group
      name={`furniture-${item.id}`}
      position={[item.x, item.y, item.z]}
      rotation={[rotX, rotY, rotZ]}
      onClick={(e) => {
        if (useSceneStore.getState().orbitMode) return;
        e.stopPropagation();
        if (e.delta <= 4) select(item.id, "furniture");
      }}
      onPointerDown={handlePointerDown}
    >
      {item.model_url ? (
        <LoadedGlb url={item.model_url} item={item} />
      ) : (
        <group
          position={[0, item.flip_v ? item.height_m : 0, 0]}
          scale={[item.flip_h ? -1 : 1, item.flip_v ? -1 : 1, 1]}
        >
          {(item.shape === "revolving_door") ? (
            <RevolvingDoorMesh width={item.width_m} depth={item.depth_m} height={item.height_m} frameColor={outOfBounds ? "#ef4444" : item.color} />
          ) : item.shape === "auto_door" ? (
            <AutoSlidingDoorMesh width={item.width_m} depth={item.depth_m} height={item.height_m} frameColor={outOfBounds ? "#ef4444" : item.color} />
          ) : (item.shape === "cylinder") ? (
            <mesh position={[0, item.height_m / 2, 0]} castShadow receiveShadow>
              <cylinderGeometry
                args={[
                  Math.min(item.width_m, item.depth_m) / 2,
                  Math.min(item.width_m, item.depth_m) / 2,
                  item.height_m,
                  32,
                ]}
              />
              <meshStandardMaterial
                color={outOfBounds ? "#ef4444" : item.color}
                roughness={0.55}
                metalness={0.05}
              />
            </mesh>
          ) : item.shape === "l_shape" ? (
            <group>
              <mesh position={[0, item.height_m / 2, -item.depth_m * 0.25]} castShadow receiveShadow>
                <boxGeometry args={[item.width_m, item.height_m, item.depth_m * 0.5]} />
                <meshStandardMaterial
                  color={outOfBounds ? "#ef4444" : item.color}
                  roughness={0.55}
                  metalness={0.05}
                />
              </mesh>
              <mesh
                position={[-item.width_m * 0.25, item.height_m / 2, item.depth_m * 0.25]}
                castShadow
                receiveShadow
              >
                <boxGeometry args={[item.width_m * 0.5, item.height_m, item.depth_m * 0.5]} />
                <meshStandardMaterial
                  color={outOfBounds ? "#ef4444" : item.color}
                  roughness={0.55}
                  metalness={0.05}
                />
              </mesh>
            </group>
          ) : item.shape === "arch_block" ? (
            <group>
              <mesh position={[0, (item.height_m * 0.65) / 2, 0]} castShadow receiveShadow>
                <boxGeometry args={[item.width_m, item.height_m * 0.65, item.depth_m]} />
                <meshStandardMaterial
                  color={outOfBounds ? "#ef4444" : item.color}
                  roughness={0.55}
                  metalness={0.05}
                  side={THREE.DoubleSide}
                />
              </mesh>
              <mesh
                position={[0, item.height_m * 0.65, 0]}
                rotation={[Math.PI / 2, 0, 0]}
                scale={[1, 1, (item.height_m * 0.35) / Math.max(0.01, item.width_m / 2)]}
                castShadow
                receiveShadow
              >
                <cylinderGeometry args={[item.width_m / 2, item.width_m / 2, item.depth_m, 24, 1, false, 0, Math.PI]} />
                <meshStandardMaterial
                  color={outOfBounds ? "#ef4444" : item.color}
                  roughness={0.55}
                  metalness={0.05}
                  side={THREE.DoubleSide}
                />
              </mesh>
            </group>
          ) : item.shape === "stairs" ? (
            <group>
              {(() => {
                const steps = Math.max(2, Math.min(60, Math.round(item.stair_steps ?? 10)));
                const curveDeg = item.stair_curve_deg ?? 0;
                const stepH = item.height_m / steps;
                const color = outOfBounds ? "#ef4444" : item.color;
                const stairMat = item.stair_material || "default";
                const treadColor = outOfBounds
                  ? "#ef4444"
                  : isSelected
                    ? "#d97706"
                    : stairMat === "wood"
                      ? "#a47148"
                      : stairMat === "glass"
                        ? "#bae6fd"
                        : stairMat === "brick"
                          ? "#9a4f3f"
                          : stairMat === "mortar"
                            ? "#9ca3af"
                            : stairMat === "carpet"
                              ? "#4b5563"
                              : item.color;
                const treadRough =
                  stairMat === "glass"
                    ? 0.1
                    : stairMat === "carpet"
                      ? 0.98
                      : stairMat === "brick" || stairMat === "mortar"
                        ? 0.92
                        : stairMat === "wood"
                          ? 0.65
                          : 0.6;
                const treadMetal = stairMat === "glass" ? 0.08 : 0.05;
                const treadGlass = stairMat === "glass" && !outOfBounds;
                const railMode = item.stair_rails || "none";
                const railH = Math.max(0.6, Math.min(1.4, item.stair_rail_height_m ?? 0.95));
                const railStyle = item.stair_rail_style || "metal";
                const innerRailStyle = item.stair_inner_rail_style || railStyle;
                const getRailProps = (style: "metal" | "solid_metal" | "wood" | "glass" | "brick") => ({
                  color: outOfBounds
                    ? "#ef4444"
                    : style === "wood"
                      ? "#8b5a2b"
                      : style === "brick"
                        ? "#9a4f3f"
                        : style === "solid_metal"
                          ? "#3f3f46"
                          : "#27272a",
                  roughness:
                    style === "brick" ? 0.92 : style === "wood" ? 0.68 : style === "solid_metal" ? 0.28 : 0.35,
                  metalness: style === "solid_metal" ? 0.8 : style === "metal" ? 0.6 : 0.05,
                  isGlass: style === "glass",
                  isBrick: style === "brick",
                  isSolidMetal: style === "solid_metal",
                });
                const outerProps = getRailProps(railStyle);
                const innerProps = getRailProps(innerRailStyle);

                const makeCustomTreadGeo = (corners: [number, number][], h: number) => {
                  const shape = new THREE.Shape();
                  // Shape Y maps to -Z after rotateX(-Math.PI / 2)
                  shape.moveTo(corners[0][0], -corners[0][1]);
                  for (let i = 1; i < corners.length; i++) {
                    shape.lineTo(corners[i][0], -corners[i][1]);
                  }
                  shape.closePath();
                  const geo = new THREE.ExtrudeGeometry(shape, { depth: h, bevelEnabled: false });
                  geo.rotateX(-Math.PI / 2);
                  geo.translate(0, -h / 2, 0);
                  return geo;
                };
                const makeCurvedWedgeGeo = (rIn: number, rOut: number, halfAngle: number, h: number) => {
                  const a = Math.max(0.03, Math.min(Math.PI * 0.45, halfAngle));
                  const shape = new THREE.Shape();
                  shape.absarc(0, 0, Math.max(0.05, rOut), -a, a, false);
                  shape.absarc(0, 0, Math.max(0.02, rIn), a, -a, true);
                  shape.closePath();
                  const geo = new THREE.ExtrudeGeometry(shape, {
                    depth: h,
                    bevelEnabled: false,
                    curveSegments: 48,
                  });
                  geo.rotateX(-Math.PI / 2);
                  geo.translate(0, -h / 2, 0);
                  geo.computeVertexNormals();
                  return geo;
                };

                const renderCornerHandles = (
                  corners: [number, number][],
                  which: "top" | "bottom",
                  stepLocalY: number,
                  stepLocalAngle: number
                ) => {
                  const field = which === "top" ? "top_step_corners" : "bottom_step_corners";
                  const totalAngle = ((item.rotation_y_deg * Math.PI) / 180) + stepLocalAngle;
                  const cosA = Math.cos(totalAngle);
                  const sinA = Math.sin(totalAngle);
                  const worldY = item.y + stepLocalY;
                  return corners.map(([cx, cz], cIdx) => (
                    <mesh
                      key={`${which}-corner-${cIdx}`}
                      position={[cx, 0.08, cz]}
                      onPointerDown={(e) => {
                        if (useSceneStore.getState().orbitMode || item.locked) return;
                        if (e.button !== 0 && e.button !== 2) return;
                        e.stopPropagation();
                        commitHistory();
                        const orbit = controls as { enabled?: boolean } | null;
                        if (orbit) orbit.enabled = false;
                        setDraggingObject(true);
                        const dom = gl.domElement;
                        dom.style.cursor = "move";
                        const parentGroup = e.object.parent;
                        const worldPos = new THREE.Vector3();
                        e.object.getWorldPosition(worldPos);
                        const plane = new THREE.Plane(new THREE.Vector3(0, 1, 0), -worldPos.y);

                        const onMove = (moveEv: PointerEvent) => {
                          const rect = dom.getBoundingClientRect();
                          ndc.set(
                            ((moveEv.clientX - rect.left) / rect.width) * 2 - 1,
                            -((moveEv.clientY - rect.top) / rect.height) * 2 + 1
                          );
                          raycaster.setFromCamera(ndc, camera);
                          if (!raycaster.ray.intersectPlane(plane, hitPoint)) return;
                          // Exact Three.js matrix inverse — NEVER inverts regardless of rotation, flip, or spiral angle!
                          let localX = hitPoint.x - item.x;
                          let localZ = hitPoint.z - item.z;
                          if (parentGroup) {
                            const localPt = parentGroup.worldToLocal(hitPoint.clone());
                            localX = localPt.x;
                            localZ = localPt.z;
                          } else {
                            localX = (hitPoint.x - item.x) * cosA - (hitPoint.z - item.z) * sinA;
                            localZ = (hitPoint.x - item.x) * sinA + (hitPoint.z - item.z) * cosA;
                          }
                          const nextCorners: [number, number][] = corners.map((pt, i) =>
                            i === cIdx ? [Number(localX.toFixed(3)), Number(localZ.toFixed(3))] : pt
                          );
                          updateFurniture(item.id, { [field]: nextCorners });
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
                      }}
                    >
                      <sphereGeometry args={[0.085, 14, 14]} />
                      <meshBasicMaterial color={which === "top" ? "#7ee85a" : "#38bdf8"} />
                    </mesh>
                  ));
                };

                const makeRailTube = (pts: THREE.Vector3[]) => {
                  const clean: THREE.Vector3[] = [];
                  for (const p of pts) {
                    if (!Number.isFinite(p.x) || !Number.isFinite(p.y) || !Number.isFinite(p.z)) continue;
                    const prev = clean[clean.length - 1];
                    if (!prev || prev.distanceToSquared(p) > 1e-6) {
                      clean.push(p);
                    }
                  }
                  if (clean.length < 2) return null;
                  try {
                    const curve = new THREE.CatmullRomCurve3(clean);
                    return new THREE.TubeGeometry(curve, Math.max(24, clean.length * 4), 0.025, 8, false);
                  } catch {
                    return null;
                  }
                };

                const makeSlopedRibbonGeo = (bottomPts: THREE.Vector3[], topPts: THREE.Vector3[]) => {
                  if (bottomPts.length < 2 || topPts.length !== bottomPts.length) return null;
                  const positions: number[] = [];
                  for (let i = 0; i < bottomPts.length - 1; i++) {
                    const b1 = bottomPts[i];
                    const b2 = bottomPts[i + 1];
                    const t1 = topPts[i];
                    const t2 = topPts[i + 1];
                    // Triangle 1
                    positions.push(b1.x, b1.y, b1.z, b2.x, b2.y, b2.z, t2.x, t2.y, t2.z);
                    // Triangle 2
                    positions.push(b1.x, b1.y, b1.z, t2.x, t2.y, t2.z, t1.x, t1.y, t1.z);
                  }
                  const geo = new THREE.BufferGeometry();
                  geo.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
                  geo.computeVertexNormals();
                  return geo;
                };

                if (Math.abs(curveDeg) < 1) {
                  const stepD = item.depth_m / steps;
                  const sideRails =
                    railMode === "both"
                      ? [
                          { x: -item.width_m / 2, props: innerProps },
                          { x: item.width_m / 2, props: outerProps },
                        ]
                      : railMode === "outer"
                        ? [{ x: item.width_m / 2, props: outerProps }]
                        : railMode === "inner"
                          ? [{ x: -item.width_m / 2, props: innerProps }]
                          : [];
                  return (
                    <group>
                      {Array.from({ length: steps }).map((_, idx) => {
                        const isBottom = idx === 0;
                        const isTop = idx === steps - 1;
                        const wScale = isTop
                          ? item.top_step_width_scale ?? 1
                          : isBottom
                            ? item.bottom_step_width_scale ?? 1
                            : 1;
                        const dOuter = isTop
                          ? item.top_step_extend_m ?? 0
                          : isBottom
                            ? item.bottom_step_extend_m ?? 0
                            : 0;
                        const dInner = isTop
                          ? item.top_step_extend_inner_m ?? 0
                          : isBottom
                            ? item.bottom_step_extend_inner_m ?? 0
                            : 0;
                        const h = stepH * (idx + 1);
                        const segD = Math.max(0.08, stepD + dOuter + dInner);
                        const z =
                          -item.depth_m / 2 +
                          stepD * (idx + 0.5) +
                          (dOuter - dInner) / 2;
                        const rotExtra = isTop
                          ? ((item.top_step_rotate_deg ?? 0) * Math.PI) / 180
                          : isBottom
                            ? ((item.bottom_step_rotate_deg ?? 0) * Math.PI) / 180
                            : 0;
                        return (
                          <group key={idx}>
                            <mesh position={[0, h / 2, z]} rotation={[0, rotExtra, 0]} castShadow receiveShadow>
                              <boxGeometry args={[Math.max(0.2, item.width_m * wScale), h, segD]} />
                              {treadGlass ? (
                                <meshPhysicalMaterial
                                  color={treadColor}
                                  transparent
                                  opacity={0.42}
                                  roughness={0.1}
                                  metalness={0.08}
                                  side={THREE.DoubleSide}
                                />
                              ) : (
                                <meshStandardMaterial
                                  key={stairTex?.uuid || "no-tex"}
                                  color={stairTex && !outOfBounds ? "#ffffff" : treadColor}
                                  map={stairTex}
                                  roughness={treadRough}
                                  metalness={treadMetal}
                                />
                              )}
                            </mesh>
                            {hasStairBottom && (
                              <mesh
                                position={[0, -0.002, z]}
                                rotation={[Math.PI / 2, 0, -rotExtra]}
                                raycast={() => {}}
                              >
                                <planeGeometry args={[Math.max(0.2, item.width_m * wScale), segD]} />
                                <meshStandardMaterial
                                  key={`sbot-${stairBottomTex?.uuid || "no-tex"}-${stairBottomVar > 0 ? "v1" : "v0"}`}
                                  color={item.stair_bottom_color || "#f5f5f4"}
                                  map={stairBottomTex || undefined}
                                  bumpMap={stairBottomVar > 0 && noiseMap ? noiseMap : undefined}
                                  bumpScale={0.09 * stairBottomVar}
                                  roughnessMap={stairBottomVar > 0 && noiseMap ? noiseMap : undefined}
                                  roughness={0.85}
                                  metalness={0.02}
                                  side={THREE.FrontSide}
                                />
                              </mesh>
                            )}
                            {sideRails.map((sr, rIdx) => (
                              <mesh key={rIdx} position={[sr.x, h + railH / 2, z]} castShadow>
                                <cylinderGeometry args={[0.014, 0.014, railH, 8]} />
                                <meshStandardMaterial color={sr.props.color} roughness={sr.props.roughness} metalness={sr.props.metalness} />
                              </mesh>
                            ))}
                          </group>
                        );
                      })}
                      {sideRails.map((sr, rIdx) => {
                        const pts = Array.from({ length: steps }).map((_, idx) => {
                          const h = stepH * (idx + 1);
                          const z = -item.depth_m / 2 + stepD * (idx + 0.5);
                          return new THREE.Vector3(sr.x, h + railH, z);
                        });
                        if (item.stair_landing) {
                          const topDOuter = item.top_step_extend_m ?? 0;
                          const landD = Math.max(0.3, item.stair_landing_depth_m ?? 1.0);
                          const topEdgeZ = -item.depth_m / 2 + stepD * steps + topDOuter;
                          pts.push(new THREE.Vector3(sr.x, item.height_m + railH, topEdgeZ + landD));
                        }
                        const tube = makeRailTube(pts);
                        return tube ? (
                          <mesh key={`rail-${rIdx}`} geometry={tube} castShadow>
                            <AutoDisposeGeo geometry={tube} />
                            <meshStandardMaterial color={sr.props.color} roughness={sr.props.roughness} metalness={sr.props.metalness} />
                          </mesh>
                        ) : null;
                      })}
                      {item.stair_landing && (() => {
                        const topDOuter = item.top_step_extend_m ?? 0;
                        const landD = Math.max(0.3, item.stair_landing_depth_m ?? 1.0);
                        const landW = Math.max(0.3, item.stair_landing_width_m ?? item.width_m);
                        const landThick = Math.max(0.08, stepH * 0.75);
                        const overlap = 0.04;
                        const topEdgeZ = -item.depth_m / 2 + stepD * steps + topDOuter;
                        const landZ = topEdgeZ + (landD - overlap) / 2;
                        return (
                          <mesh position={[0, item.height_m - landThick / 2, landZ]} castShadow receiveShadow>
                            <boxGeometry args={[landW, landThick, landD + overlap]} />
                            {treadGlass ? (
                              <meshPhysicalMaterial
                                color={treadColor}
                                transparent
                                opacity={0.42}
                                roughness={0.1}
                                metalness={0.08}
                                side={THREE.DoubleSide}
                              />
                            ) : (
                              <meshStandardMaterial
                                key={`${stairTex?.uuid || "no-tex"}-${stairVar > 0 ? "v1" : "v0"}`}
                                color={stairTex && !outOfBounds ? "#ffffff" : treadColor}
                                map={stairTex}
                                bumpMap={stairVar > 0 && noiseMap ? noiseMap : undefined}
                                bumpScale={0.09 * stairVar}
                                roughnessMap={stairVar > 0 && noiseMap ? noiseMap : undefined}
                                roughness={treadRough}
                                metalness={treadMetal}
                              />
                            )}
                          </mesh>
                        );
                      })()}
                    </group>
                  );
                }

                // Curved / Spiral staircase with adjustable inner radius (center opening) & optional rails
                const startRad = ((item.stair_start_deg ?? 0) * Math.PI) / 180;
                const totalRad = (curveDeg * Math.PI) / 180;
                const innerRadius = Math.max(0.05, item.stair_radius_m ?? 0.25);
                const treadLen = Math.max(0.5, item.width_m * 0.75);
                const outerRadius = innerRadius + treadLen;
                const treadW = Math.max(0.26, ((Math.abs(totalRad) * outerRadius) / steps) * 1.32);
                const showPole = Math.abs(curveDeg) >= 90 && innerRadius <= 0.4;
                const getSpiralRailPt = (idx: number, isOuter: boolean, baseR: number, addRailH: boolean) => {
                  const isBottom = idx === 0;
                  const isTop = idx === steps - 1;
                  const t = steps > 1 ? idx / (steps - 1) : 0;
                  const angle = startRad + t * totalRad;
                  const rotExtra = isTop
                    ? ((item.top_step_rotate_deg ?? 0) * Math.PI) / 180
                    : isBottom
                      ? ((item.bottom_step_rotate_deg ?? 0) * Math.PI) / 180
                      : 0;
                  const totalA = angle + rotExtra;
                  const treadThick = Math.max(0.05, stepH * 0.65);
                  // Inner bottom starts at top of step 1; outer bottom starts at floor (y=0).
                  // Top step rail terminates cleanly at the bottom edge (underside) of the top step.
                  const topSurfaceY = isTop
                    ? item.height_m - treadThick
                    : stepH * (idx + 1) - stepH / 2 + treadThick / 2;
                  const y =
                    isBottom && isOuter
                      ? addRailH
                        ? railH
                        : 0
                      : topSurfaceY + (addRailH ? railH : 0);
                  const customCorners = isTop
                    ? item.top_step_corners
                    : isBottom
                      ? item.bottom_step_corners
                      : undefined;
                  let localX = baseR;
                  let localZ = 0;
                  if (customCorners && customCorners.length === 4) {
                    // defaultCorners: 0=[inner,-Z], 1=[outer,-Z], 2=[outer,+Z], 3=[inner,+Z]
                    // For totalRad >= 0, forward edge is -Z (0 inner, 1 outer) and back edge is +Z (3 inner, 2 outer)
                    const topIdx = totalRad >= 0 ? (isOuter ? 1 : 0) : isOuter ? 2 : 3;
                    const botIdx = totalRad >= 0 ? (isOuter ? 2 : 3) : isOuter ? 1 : 0;
                    const c = isTop ? customCorners[topIdx] : customCorners[botIdx];
                    localX = c[0];
                    localZ = c[1];
                  } else if (isTop) {
                    const topW = Math.max(0.18, treadW * (item.top_step_width_scale ?? 1));
                    localX = isOuter
                      ? outerRadius + (item.top_step_extend_m ?? 0)
                      : innerRadius - (item.top_step_extend_inner_m ?? 0);
                    // On curved-wedge treads keep the rail strictly on the circular arc (localZ = 0)
                    localZ = item.stair_curved_treads ? 0 : totalRad >= 0 ? -topW / 2 : topW / 2;
                  } else if (isBottom) {
                    const botW = Math.max(0.18, treadW * (item.bottom_step_width_scale ?? 1));
                    localX = isOuter
                      ? outerRadius + (item.bottom_step_extend_m ?? 0)
                      : innerRadius - (item.bottom_step_extend_inner_m ?? 0);
                    // On curved-wedge treads keep the rail strictly on the circular arc (localZ = 0)
                    localZ = item.stair_curved_treads ? 0 : totalRad >= 0 ? botW / 2 : -botW / 2;
                  }
                  const cosA = Math.cos(totalA);
                  const sinA = Math.sin(totalA);
                  // Apply Y-axis rotation: (x*cos + z*sin, -x*sin + z*cos)
                  return new THREE.Vector3(localX * cosA + localZ * sinA, y, -localX * sinA + localZ * cosA);
                };

                const spiralRails =
                  railMode === "both"
                    ? [
                        { r: outerRadius, isOuter: true, props: outerProps },
                        { r: innerRadius, isOuter: false, props: innerProps },
                      ]
                    : railMode === "outer"
                      ? [{ r: outerRadius, isOuter: true, props: outerProps }]
                      : railMode === "inner"
                        ? [{ r: innerRadius, isOuter: false, props: innerProps }]
                        : [];
                return (
                  <group>
                    {showPole && (
                      <mesh position={[0, item.height_m / 2, 0]} castShadow receiveShadow>
                        <cylinderGeometry args={[0.075, 0.075, item.height_m, 16]} />
                        <meshStandardMaterial color={color} roughness={0.45} metalness={0.25} />
                      </mesh>
                    )}
                    {Array.from({ length: steps }).map((_, idx) => {
                      const isBottom = idx === 0;
                      const isTop = idx === steps - 1;
                      const t = steps > 1 ? idx / (steps - 1) : 0;
                      const angle = startRad + t * totalRad;
                      const treadThickness = item.stair_open_riser
                        ? Math.max(0.03, Math.min(stepH, item.stair_tread_thick_m ?? 0.05))
                        : Math.max(0.05, stepH * 1.02);
                      // Every step's top surface sits evenly at stepH * (idx + 1), flush with item.height_m on the top step
                      const y = isTop ? item.height_m - treadThickness / 2 : stepH * (idx + 1) - treadThickness / 2;
                      const wScale = isTop
                        ? item.top_step_width_scale ?? 1
                        : isBottom
                          ? item.bottom_step_width_scale ?? 1
                          : 1;
                      const lenOuter = isTop
                        ? item.top_step_extend_m ?? 0
                        : isBottom
                          ? item.bottom_step_extend_m ?? 0
                          : 0;
                      const lenInner = isTop
                        ? item.top_step_extend_inner_m ?? 0
                        : isBottom
                          ? item.bottom_step_extend_inner_m ?? 0
                          : 0;
                      const effLen = Math.max(0.2, treadLen + lenOuter + lenInner);
                      const effW = Math.max(0.18, treadW * wScale);
                      const rotExtra = isTop
                        ? ((item.top_step_rotate_deg ?? 0) * Math.PI) / 180
                        : isBottom
                          ? ((item.bottom_step_rotate_deg ?? 0) * Math.PI) / 180
                          : 0;
                      const customCorners = isTop
                        ? item.top_step_corners
                        : isBottom
                          ? item.bottom_step_corners
                          : undefined;
                      const defaultCorners: [number, number][] = [
                        [innerRadius - lenInner, -effW / 2],
                        [innerRadius - lenInner + effLen, -effW / 2],
                        [innerRadius - lenInner + effLen, effW / 2],
                        [innerRadius - lenInner, effW / 2],
                      ];
                      const activeCorners =
                        customCorners && customCorners.length === 4 ? customCorners : defaultCorners;
                      const showHandles =
                        isSelected &&
                        ((isTop && Boolean(item.edit_top_step)) || (isBottom && Boolean(item.edit_bottom_step)));
                      const useCurvedWedge =
                        Boolean(item.stair_curved_treads) &&
                        !(customCorners && customCorners.length === 4);
                      const stepSliceRad = steps > 1 ? Math.abs(totalRad) / (steps - 1) : Math.abs(totalRad);
                      const wedgeHalfAngle =
                        stepSliceRad * (item.stair_open_riser ? 0.38 : 0.505) * wScale;
                      return (
                        <group key={idx} position={[0, y, 0]} rotation={[0, angle + rotExtra, 0]}>
                          {customCorners && customCorners.length === 4 ? (
                            <>
                            <mesh
                              key={`custom-${idx}-${treadThickness.toFixed(3)}`}
                              position={[0, 0, 0]}
                              geometry={makeCustomTreadGeo(customCorners, treadThickness)}
                              castShadow
                              receiveShadow
                            >
                              {treadGlass ? (
                                <meshPhysicalMaterial
                                  color={treadColor}
                                  transparent
                                  opacity={0.42}
                                  roughness={0.1}
                                  metalness={0.08}
                                  side={THREE.DoubleSide}
                                />
                              ) : (
                                <meshStandardMaterial
                                  key={`${stairTex?.uuid || "no-tex"}-${stairVar > 0 ? "v1" : "v0"}`}
                                  color={stairTex && !outOfBounds ? "#ffffff" : treadColor}
                                  map={stairTex}
                                  bumpMap={stairVar > 0 && noiseMap ? noiseMap : undefined}
                                  bumpScale={0.09 * stairVar}
                                  roughnessMap={stairVar > 0 && noiseMap ? noiseMap : undefined}
                                  roughness={treadRough}
                                  metalness={treadMetal}
                                />
                              )}
                            </mesh>
                            {hasStairBottom && (
                              <mesh
                                key={`custom-bot-${idx}-${treadThickness.toFixed(3)}`}
                                position={[0, -treadThickness / 2 - 0.002, 0]}
                                geometry={makeCustomTreadGeo(customCorners, 0.004)}
                                raycast={() => {}}
                              >
                                <meshStandardMaterial
                                  key={`cbot-${stairBottomTex?.uuid || "no-tex"}-${stairBottomVar > 0 ? "v1" : "v0"}`}
                                  color={item.stair_bottom_color || "#f5f5f4"}
                                  map={stairBottomTex || undefined}
                                  bumpMap={stairBottomVar > 0 && noiseMap ? noiseMap : undefined}
                                  bumpScale={0.09 * stairBottomVar}
                                  roughnessMap={stairBottomVar > 0 && noiseMap ? noiseMap : undefined}
                                  roughness={0.85}
                                  metalness={0.02}
                                  side={THREE.FrontSide}
                                />
                              </mesh>
                            )}
                            </>
                          ) : useCurvedWedge ? (
                            <>
                            <mesh
                              key={`wedge-${idx}-${innerRadius.toFixed(2)}-${effLen.toFixed(2)}-${wedgeHalfAngle.toFixed(3)}-${treadThickness.toFixed(3)}`}
                              position={[0, 0, 0]}
                              geometry={makeCurvedWedgeGeo(
                                Math.max(0.02, innerRadius - lenInner),
                                Math.max(0.1, innerRadius - lenInner + effLen),
                                wedgeHalfAngle,
                                treadThickness
                              )}
                              castShadow
                              receiveShadow
                            >
                              {treadGlass ? (
                                <meshPhysicalMaterial
                                  color={treadColor}
                                  transparent
                                  opacity={0.42}
                                  roughness={0.1}
                                  metalness={0.08}
                                  side={THREE.DoubleSide}
                                />
                              ) : (
                                <meshStandardMaterial
                                  key={`${stairTex?.uuid || "no-tex"}-${stairVar > 0 ? "v1" : "v0"}`}
                                  color={stairTex && !outOfBounds ? "#ffffff" : treadColor}
                                  map={stairTex}
                                  bumpMap={stairVar > 0 && noiseMap ? noiseMap : undefined}
                                  bumpScale={0.09 * stairVar}
                                  roughnessMap={stairVar > 0 && noiseMap ? noiseMap : undefined}
                                  roughness={treadRough}
                                  metalness={treadMetal}
                                />
                              )}
                            </mesh>
                            {hasStairBottom && (
                              <mesh
                                key={`wedge-bot-${idx}-${innerRadius.toFixed(2)}-${effLen.toFixed(2)}-${wedgeHalfAngle.toFixed(3)}-${treadThickness.toFixed(3)}`}
                                position={[0, -treadThickness / 2 - 0.002, 0]}
                                geometry={makeCurvedWedgeGeo(
                                  Math.max(0.02, innerRadius - lenInner),
                                  Math.max(0.1, innerRadius - lenInner + effLen),
                                  wedgeHalfAngle,
                                  0.004
                                )}
                                raycast={() => {}}
                              >
                                <meshStandardMaterial
                                  key={`wbot-${stairBottomTex?.uuid || "no-tex"}-${stairBottomVar > 0 ? "v1" : "v0"}`}
                                  color={item.stair_bottom_color || "#f5f5f4"}
                                  map={stairBottomTex || undefined}
                                  bumpMap={stairBottomVar > 0 && noiseMap ? noiseMap : undefined}
                                  bumpScale={0.09 * stairBottomVar}
                                  roughnessMap={stairBottomVar > 0 && noiseMap ? noiseMap : undefined}
                                  roughness={0.85}
                                  metalness={0.02}
                                  side={THREE.FrontSide}
                                />
                              </mesh>
                            )}
                            </>
                          ) : (
                            <>
                            <mesh
                              key={`box-${idx}`}
                              position={[innerRadius - lenInner + effLen / 2, 0, 0]}
                              castShadow
                              receiveShadow
                            >
                              <boxGeometry args={[effLen, treadThickness, effW]} />
                              {treadGlass ? (
                                <meshPhysicalMaterial
                                  color={treadColor}
                                  transparent
                                  opacity={0.42}
                                  roughness={0.1}
                                  metalness={0.08}
                                  side={THREE.DoubleSide}
                                />
                              ) : (
                                <meshStandardMaterial
                                  key={`${stairTex?.uuid || "no-tex"}-${stairVar > 0 ? "v1" : "v0"}`}
                                  color={stairTex && !outOfBounds ? "#ffffff" : treadColor}
                                  map={stairTex}
                                  bumpMap={stairVar > 0 && noiseMap ? noiseMap : undefined}
                                  bumpScale={0.09 * stairVar}
                                  roughnessMap={stairVar > 0 && noiseMap ? noiseMap : undefined}
                                  roughness={treadRough}
                                  metalness={treadMetal}
                                />
                              )}
                            </mesh>
                            {hasStairBottom && (
                              <mesh
                                key={`box-bot-${idx}`}
                                position={[innerRadius - lenInner + effLen / 2, -treadThickness / 2 - 0.002, 0]}
                                rotation={[Math.PI / 2, 0, 0]}
                                raycast={() => {}}
                              >
                                <planeGeometry args={[effLen, effW]} />
                                <meshStandardMaterial
                                  key={`bbot-${stairBottomTex?.uuid || "no-tex"}-${stairBottomVar > 0 ? "v1" : "v0"}`}
                                  color={item.stair_bottom_color || "#f5f5f4"}
                                  map={stairBottomTex || undefined}
                                  bumpMap={stairBottomVar > 0 && noiseMap ? noiseMap : undefined}
                                  bumpScale={0.09 * stairBottomVar}
                                  roughnessMap={stairBottomVar > 0 && noiseMap ? noiseMap : undefined}
                                  roughness={0.85}
                                  metalness={0.02}
                                  side={THREE.FrontSide}
                                />
                              </mesh>
                            )}
                            </>
                          )}
                          {showHandles &&
                            renderCornerHandles(activeCorners, isTop ? "top" : "bottom", y, angle + rotExtra)}
                          {spiralRails
                            .filter((sr) => !sr.props.isGlass && !sr.props.isBrick && !sr.props.isSolidMetal)
                            .map((sr, rIdx) => {
                              const postX = isTop
                                ? sr.isOuter
                                  ? outerRadius + (item.top_step_extend_m ?? 0)
                                  : innerRadius - (item.top_step_extend_inner_m ?? 0)
                                : isBottom
                                  ? sr.isOuter
                                    ? outerRadius + (item.bottom_step_extend_m ?? 0)
                                    : innerRadius - (item.bottom_step_extend_inner_m ?? 0)
                                  : sr.r;
                              const postZ = useCurvedWedge
                                ? 0
                                : isTop
                                  ? totalRad >= 0
                                    ? -effW / 2
                                    : effW / 2
                                  : isBottom
                                    ? totalRad >= 0
                                      ? effW / 2
                                      : -effW / 2
                                    : 0;
                              const postBaseY = isBottom && sr.isOuter
                                ? -y
                                : isTop
                                  ? -treadThickness / 2
                                  : treadThickness / 2;
                              return (
                                <mesh
                                  key={rIdx}
                                  position={[postX, postBaseY + railH / 2, postZ]}
                                  castShadow
                                >
                                  <cylinderGeometry args={[0.014, 0.014, railH, 8]} />
                                  <meshStandardMaterial color={sr.props.color} roughness={sr.props.roughness} metalness={sr.props.metalness} />
                                </mesh>
                              );
                            })}
                        </group>
                      );
                    })}
                    {spiralRails.map((sr, rIdx) => {
                      const topPts = Array.from({ length: steps }).map((_, idx) =>
                        getSpiralRailPt(idx, sr.isOuter, sr.r, true)
                      );
                      const tube = makeRailTube(topPts);
                      if (!tube) return null;
                      if (sr.props.isGlass) {
                        return (
                          <mesh key={`srail-${rIdx}`} geometry={tube}>
                            <AutoDisposeGeo geometry={tube} />
                            <meshPhysicalMaterial
                              color="#e0f2fe"
                              transparent
                              opacity={0.7}
                              roughness={0.08}
                              metalness={0.15}
                            />
                          </mesh>
                        );
                      }
                      return (
                        <mesh key={`srail-${rIdx}`} geometry={tube} castShadow>
                          <AutoDisposeGeo geometry={tube} />
                          <meshStandardMaterial color={sr.props.color} roughness={sr.props.roughness} metalness={sr.props.metalness} />
                        </mesh>
                      );
                    })}
                    {spiralRails
                      .filter((sr) => sr.props.isGlass)
                      .map((sr, rIdx) => {
                        const bottomPts = Array.from({ length: steps }).map((_, idx) =>
                          getSpiralRailPt(idx, sr.isOuter, sr.r, false)
                        );
                        const topPts = bottomPts.map((p) => new THREE.Vector3(p.x, p.y + railH, p.z));
                        const ribbon = makeSlopedRibbonGeo(bottomPts, topPts);
                        return ribbon ? (
                          <mesh key={`sglass-${rIdx}`} geometry={ribbon}>
                            <AutoDisposeGeo geometry={ribbon} />
                            <meshPhysicalMaterial
                              color="#bae6fd"
                              transparent
                              opacity={0.34}
                              roughness={0.1}
                              metalness={0.08}
                              side={THREE.DoubleSide}
                            />
                          </mesh>
                        ) : null;
                      })}
                    {spiralRails
                      .filter((sr) => sr.props.isBrick || sr.props.isSolidMetal)
                      .map((sr, rIdx) => {
                        const bottomPts = Array.from({ length: steps }).map((_, idx) =>
                          getSpiralRailPt(idx, sr.isOuter, sr.r, false)
                        );
                        const topPts = bottomPts.map((p) => new THREE.Vector3(p.x, p.y + railH, p.z));
                        const ribbon = makeSlopedRibbonGeo(bottomPts, topPts);
                        return ribbon ? (
                          <mesh key={`ssolid-${rIdx}`} geometry={ribbon} castShadow receiveShadow>
                            <AutoDisposeGeo geometry={ribbon} />
                            <meshStandardMaterial
                              color={sr.props.color}
                              roughness={sr.props.roughness}
                              metalness={sr.props.metalness}
                              side={THREE.DoubleSide}
                            />
                          </mesh>
                        ) : null;
                      })}
                    {item.stair_landing && (() => {
                      const topRotExtra = ((item.top_step_rotate_deg ?? 0) * Math.PI) / 180;
                      const endAngle = startRad + totalRad + topRotExtra;
                      const dirSign = totalRad >= 0 ? 1 : -1;
                      const arcDeg = Math.max(15, Math.min(360, item.stair_landing_arc_deg ?? 90));
                      const sweepRad = (arcDeg * Math.PI) / 180;
                      // Slight backward overlap so landing fuses cleanly into the top tread with no gap
                      const overlapRad = 0.1;
                      const aStart = endAngle - dirSign * overlapRad;
                      const aEnd = endAngle + dirSign * sweepRad;
                      const landInnerR = Math.max(0.05, innerRadius - Math.max(0, item.top_step_extend_inner_m ?? 0));
                      const landOuterR = Math.max(
                        landInnerR + 0.2,
                        outerRadius + Math.max(0, item.top_step_extend_m ?? 0) + Math.max(0, item.stair_landing_depth_m ?? 0)
                      );
                      const treadThick = Math.max(0.05, stepH * 0.65);
                      // Match top tread surface exactly at item.height_m so landing & rail fuse with zero vertical drop
                      const topTreadTopY = item.height_m;
                      const landThick = Math.max(0.06, treadThick);
                      const segs = Math.max(12, Math.round(arcDeg / 5));

                      const shape = new THREE.Shape();
                      shape.moveTo(Math.cos(aStart) * landOuterR, Math.sin(aStart) * landOuterR);
                      for (let s = 1; s <= segs; s++) {
                        const a = aStart + ((aEnd - aStart) * s) / segs;
                        shape.lineTo(Math.cos(a) * landOuterR, Math.sin(a) * landOuterR);
                      }
                      for (let s = segs; s >= 0; s--) {
                        const a = aStart + ((aEnd - aStart) * s) / segs;
                        shape.lineTo(Math.cos(a) * landInnerR, Math.sin(a) * landInnerR);
                      }
                      shape.closePath();

                      const landGeo = new THREE.ExtrudeGeometry(shape, {
                        depth: landThick,
                        bevelEnabled: false,
                      });
                      landGeo.rotateX(-Math.PI / 2);

                      const railArcSegs = Math.max(6, Math.round(arcDeg / 10));
                      return (
                        <group>
                          <mesh
                            position={[0, topTreadTopY - landThick, 0]}
                            geometry={landGeo}
                            castShadow
                            receiveShadow
                          >
                            <AutoDisposeGeo geometry={landGeo} />
                            {treadGlass ? (
                              <meshPhysicalMaterial
                                color={treadColor}
                                transparent
                                opacity={0.42}
                                roughness={0.1}
                                metalness={0.08}
                                side={THREE.DoubleSide}
                              />
                            ) : (
                              <meshStandardMaterial
                                key={`${stairTex?.uuid || "no-tex"}-${stairVar > 0 ? "v1" : "v0"}`}
                                color={stairTex && !outOfBounds ? "#ffffff" : treadColor}
                                map={stairTex}
                                bumpMap={stairVar > 0 && noiseMap ? noiseMap : undefined}
                                bumpScale={0.09 * stairVar}
                                roughnessMap={stairVar > 0 && noiseMap ? noiseMap : undefined}
                                roughness={treadRough}
                                metalness={treadMetal}
                              />
                            )}
                          </mesh>
                          {spiralRails.map((sr, rIdx) => {
                            const r = sr.isOuter ? outerRadius + Math.max(0, item.top_step_extend_m ?? 0) : innerRadius - Math.max(0, item.top_step_extend_inner_m ?? 0);
                            const connectPt = getSpiralRailPt(steps - 1, sr.isOuter, sr.r, false);
                            const arcPts = Array.from({ length: railArcSegs + 1 }).map((_, s) => {
                              const a = endAngle + (dirSign * sweepRad * s) / railArcSegs;
                              return new THREE.Vector3(Math.cos(a) * r, topTreadTopY, -Math.sin(a) * r);
                            });
                            // Prepend the exact stair top-rail vertex so landing rail fuses continuously with the stair rail
                            const bottomPts = [connectPt, ...arcPts];
                            const topPts = bottomPts.map((p) => new THREE.Vector3(p.x, p.y + railH, p.z));
                            const tube = makeRailTube(topPts);
                            const solidRibbon =
                              sr.props.isGlass || sr.props.isBrick || sr.props.isSolidMetal
                                ? makeSlopedRibbonGeo(bottomPts, topPts)
                                : null;
                            return (
                              <group key={`lrail-${rIdx}`}>
                                {tube && (
                                  <mesh geometry={tube} castShadow={!sr.props.isGlass}>
                                    {sr.props.isGlass ? (
                                      <meshPhysicalMaterial
                                        color="#e0f2fe"
                                        transparent
                                        opacity={0.7}
                                        roughness={0.08}
                                        metalness={0.15}
                                      />
                                    ) : (
                                      <meshStandardMaterial
                                        color={sr.props.color}
                                        roughness={sr.props.roughness}
                                        metalness={sr.props.metalness}
                                      />
                                    )}
                                  </mesh>
                                )}
                                {solidRibbon && (
                                  <mesh geometry={solidRibbon} castShadow={!sr.props.isGlass} receiveShadow={!sr.props.isGlass}>
                                    {sr.props.isGlass ? (
                                      <meshPhysicalMaterial
                                        color="#bae6fd"
                                        transparent
                                        opacity={0.34}
                                        roughness={0.1}
                                        metalness={0.08}
                                        side={THREE.DoubleSide}
                                      />
                                    ) : (
                                      <meshStandardMaterial
                                        color={sr.props.color}
                                        roughness={sr.props.roughness}
                                        metalness={sr.props.metalness}
                                        side={THREE.DoubleSide}
                                      />
                                    )}
                                  </mesh>
                                )}
                                {!sr.props.isGlass &&
                                  !sr.props.isBrick &&
                                  !sr.props.isSolidMetal &&
                                  bottomPts.filter((_, s) => s % 2 === 0 || s === railArcSegs).map((p, pIdx) => (
                                    <mesh key={pIdx} position={[p.x, p.y + railH / 2, p.z]} castShadow>
                                      <cylinderGeometry args={[0.014, 0.014, railH, 8]} />
                                      <meshStandardMaterial
                                        color={sr.props.color}
                                        roughness={sr.props.roughness}
                                        metalness={sr.props.metalness}
                                      />
                                    </mesh>
                                  ))}
                              </group>
                            );
                          })}
                        </group>
                      );
                    })()}
                  </group>
                );
              })()}
            </group>
          ) : item.shape === "column" ? (
            <group>
              <mesh position={[0, 0.06, 0]} castShadow receiveShadow>
                <boxGeometry args={[item.width_m, 0.12, item.depth_m]} />
                <meshStandardMaterial
                  color={outOfBounds ? "#ef4444" : item.color}
                  roughness={0.5}
                  metalness={0.05}
                />
              </mesh>
              <mesh position={[0, item.height_m / 2, 0]} castShadow receiveShadow>
                <cylinderGeometry
                  args={[
                    Math.min(item.width_m, item.depth_m) * 0.42,
                    Math.min(item.width_m, item.depth_m) * 0.42,
                    Math.max(0.1, item.height_m - 0.24),
                    28,
                  ]}
                />
                <meshStandardMaterial
                  color={outOfBounds ? "#ef4444" : item.color}
                  roughness={0.5}
                  metalness={0.05}
                />
              </mesh>
              <mesh position={[0, item.height_m - 0.06, 0]} castShadow receiveShadow>
                <boxGeometry args={[item.width_m, 0.12, item.depth_m]} />
                <meshStandardMaterial
                  color={outOfBounds ? "#ef4444" : item.color}
                  roughness={0.5}
                  metalness={0.05}
                />
              </mesh>
            </group>
          ) : item.shape === "hollow_box" ? (
            (() => {
              const wt = Math.max(0.03, Math.min(Math.min(item.width_m, item.depth_m) * 0.42, item.hollow_wall_m ?? 0.12));
              const w = item.width_m;
              const d = item.depth_m;
              const h = item.height_m;
              const doorOpen = Math.max(0, Math.min(1, item.lift_door_open ?? 0));
              const innerW = Math.max(0.2, w - wt * 2);
              const panelW = innerW / 2;
              const slideOffset = doorOpen * (panelW * 0.92);
              const boxCol = outOfBounds ? "#ef4444" : item.color;
              const liftDoorCol = item.lift_door_color || "#94a3b8";
              return (
                <group>
                  {/* Back wall (-Z) */}
                  <mesh position={[0, h / 2, -d / 2 + wt / 2]} castShadow receiveShadow>
                    <boxGeometry args={[w, h, wt]} />
                    <meshStandardMaterial color={boxCol} roughness={0.5} metalness={0.12} />
                  </mesh>
                  {/* Left wall (-X) */}
                  <mesh position={[-w / 2 + wt / 2, h / 2, 0]} castShadow receiveShadow>
                    <boxGeometry args={[wt, h, Math.max(0.05, d - wt)]} />
                    <meshStandardMaterial color={boxCol} roughness={0.5} metalness={0.12} />
                  </mesh>
                  {/* Right wall (+X) */}
                  <mesh position={[w / 2 - wt / 2, h / 2, 0]} castShadow receiveShadow>
                    <boxGeometry args={[wt, h, Math.max(0.05, d - wt)]} />
                    <meshStandardMaterial color={boxCol} roughness={0.5} metalness={0.12} />
                  </mesh>
                  {/* Bottom floor plate */}
                  <mesh position={[0, wt / 2, 0]} castShadow receiveShadow>
                    <boxGeometry args={[w, wt, d]} />
                    <meshStandardMaterial color={boxCol} roughness={0.55} metalness={0.1} />
                  </mesh>
                  {/* Top roof / ceiling plate (hollow inside, solid enclosed shell) */}
                  <mesh position={[0, h - wt / 2, 0]} castShadow receiveShadow>
                    <boxGeometry args={[w, wt, d]} />
                    <meshStandardMaterial color={boxCol} roughness={0.55} metalness={0.1} />
                  </mesh>
                  {/* Optional sliding lift doors on front (+Z) */}
                  {item.lift_has_doors && (
                    <>
                      <mesh position={[-panelW / 2 - slideOffset, h / 2, d / 2 - wt / 2]} castShadow receiveShadow>
                        <boxGeometry args={[panelW - 0.005, h - wt, Math.max(0.025, wt * 0.5)]} />
                        <meshStandardMaterial color={liftDoorCol} roughness={0.28} metalness={0.82} />
                      </mesh>
                      <mesh position={[panelW / 2 + slideOffset, h / 2, d / 2 - wt / 2]} castShadow receiveShadow>
                        <boxGeometry args={[panelW - 0.005, h - wt, Math.max(0.025, wt * 0.5)]} />
                        <meshStandardMaterial color={liftDoorCol} roughness={0.28} metalness={0.82} />
                      </mesh>
                    </>
                  )}
                </group>
              );
            })()
          ) : (
            <mesh position={[0, item.height_m / 2, 0]} castShadow receiveShadow>
              <boxGeometry args={[item.width_m, item.height_m, item.depth_m]} />
              <meshStandardMaterial
                color={outOfBounds ? "#ef4444" : item.color}
                roughness={0.55}
                metalness={0.05}
                side={THREE.DoubleSide}
              />
            </mesh>
          )}
        </group>
      )}

      {/* Selection wireframe box / cylinder + direct corner/height resize handles */}
      {isSelected && (
        item.shape === "stairs" && Math.abs(item.stair_curve_deg ?? 0) >= 1 ? (
          <mesh position={[0, item.height_m / 2, 0]} raycast={() => {}}>
            <cylinderGeometry
              args={[
                Math.max(0.05, item.stair_radius_m ?? 0.25) + Math.max(0.5, item.width_m * 0.75) + 0.03,
                Math.max(0.05, item.stair_radius_m ?? 0.25) + Math.max(0.5, item.width_m * 0.75) + 0.03,
                item.height_m + 0.04,
                28,
              ]}
            />
            <meshBasicMaterial
              color={outOfBounds ? "#ef4444" : "#7ee85a"}
              wireframe
              transparent
              opacity={0.4}
            />
          </mesh>
        ) : (
          <mesh position={[0, item.height_m / 2, 0]} raycast={() => {}}>
            <boxGeometry args={[item.width_m + 0.02, item.height_m + 0.02, item.depth_m + 0.02]} />
            <meshBasicMaterial
              color={outOfBounds ? "#ef4444" : "#7ee85a"}
              wireframe
              transparent
              opacity={0.55}
            />
          </mesh>
        )
      )}
      {isSelected && !item.locked && (
        <>
          {resizeCorners.map(([sx, sz], idx) => (
            <mesh
              key={`furn-corner-${item.id}-${idx}`}
              position={[sx * (item.width_m / 2), item.height_m + 0.05, sz * (item.depth_m / 2)]}
              onPointerDown={startCornerResize(sx, sz)}
            >
              <sphereGeometry args={[0.1, 14, 14]} />
              <meshBasicMaterial color="#7ee85a" />
            </mesh>
          ))}
          <mesh
            position={[0, item.height_m + 0.2, 0]}
            onPointerDown={startHeightResize}
          >
            <sphereGeometry args={[0.09, 14, 14]} />
            <meshBasicMaterial color="#38bdf8" />
          </mesh>
        </>
      )}
      {outOfBounds && (
        <mesh position={[0, 0.015, 0]} rotation={[-Math.PI / 2, 0, 0]} raycast={() => {}}>
          <ringGeometry
            args={[
              Math.max(item.width_m, item.depth_m) * 0.55,
              Math.max(item.width_m, item.depth_m) * 0.6,
              32,
            ]}
          />
          <meshBasicMaterial color="#ef4444" side={THREE.DoubleSide} />
        </mesh>
      )}
    </group>
  );
}
