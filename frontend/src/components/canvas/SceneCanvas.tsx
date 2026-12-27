"use client";

import React, { useEffect, useRef } from "react";
import * as THREE from "three";
import { Canvas, useThree } from "@react-three/fiber";
import { ContactShadows, Environment, Grid, OrbitControls } from "@react-three/drei";
import { GLTFExporter } from "three/examples/jsm/exporters/GLTFExporter.js";
import { Architecture } from "./Architecture";
import { DistanceGuides } from "./DistanceGuides";
import { Flooring } from "./Flooring";
import { FurnitureItemMesh } from "./FurnitureItem";
import { useSceneStore } from "@/store/useSceneStore";

function CameraController() {
  const viewMode = useSceneStore((s) => s.viewMode);
  const { camera } = useThree();

  useEffect(() => {
    if (viewMode === "top") {
      camera.position.set(0, 11, 0.01);
    } else if (viewMode === "front") {
      camera.position.set(0, 2.2, 9);
    } else {
      camera.position.set(6.5, 5.2, 6.5);
    }
    camera.lookAt(0, 1.5, 0);
  }, [viewMode, camera]);

  return null;
}

function SceneExporterHandle({
  onRegisterExport,
}: {
  onRegisterExport: (fn: () => void) => void;
}) {
  const { scene } = useThree();

  useEffect(() => {
    onRegisterExport(() => {
      try {
        const exportGroup = new THREE.Group();
        exportGroup.name = "room-studio-export";

        const targets: THREE.Object3D[] = [];
        const arch = scene.getObjectByName("architecture");
        const floorGroup = scene.getObjectByName("flooring-group");
        const floor = scene.getObjectByName("flooring");
        const furn = scene.getObjectByName("furniture-group");
        if (floorGroup) targets.push(floorGroup);
        else if (floor) targets.push(floor);
        if (arch) targets.push(arch);
        if (furn) targets.push(furn);

        if (targets.length === 0) {
          console.warn("GLB export: scene has no walls, floor, or furniture to export.");
          return;
        }

        // Clone only meshes with standard exportable materials (skip helper spheres / shaders)
        for (const t of targets) {
          exportGroup.add(t.clone(true));
        }

        const exporter = new GLTFExporter();
        exporter.parse(
          exportGroup,
          (result) => {
            const blob =
              result instanceof ArrayBuffer
                ? new Blob([result], { type: "model/gltf-binary" })
                : new Blob([JSON.stringify(result)], { type: "application/json" });
            const url = URL.createObjectURL(blob);
            const a = document.createElement("a");
            a.style.display = "none";
            a.href = url;
            a.download = "room-studio-scene.glb";
            document.body.appendChild(a);
            a.click();
            window.setTimeout(() => {
              a.remove();
              URL.revokeObjectURL(url);
            }, 1000);
          },
          (err) => {
            console.error("GLB export failed:", err);
          },
          { binary: true, onlyVisible: true }
        );
      } catch (err) {
        console.error("GLB export threw:", err);
      }
    });
  }, [scene, onRegisterExport]);

  return null;
}

function NonBlockingContactShadows() {
  const groupRef = useRef<THREE.Group>(null);
  useEffect(() => {
    if (!groupRef.current) return;
    groupRef.current.traverse((obj) => {
      if ((obj as THREE.Mesh).isMesh) {
        (obj as THREE.Mesh).raycast = () => {};
      }
    });
  }, []);
  return (
    <group ref={groupRef}>
      <ContactShadows position={[0, 0.001, 0]} opacity={0.35} scale={20} blur={2} far={4} />
    </group>
  );
}

export function SceneCanvas({
  onRegisterExport,
}: {
  onRegisterExport: (fn: () => void) => void;
}) {
  const furniture = useSceneStore((s) => s.scene.furniture);
  const walls = useSceneStore((s) => s.scene.walls);
  const dividers = useSceneStore((s) => s.scene.dividers);
  const isDraggingObject = useSceneStore((s) => s.isDraggingObject);
  const select = useSceneStore((s) => s.select);
  const controlsRef = useRef(null);

  return (
    <div className="relative h-full w-full bg-[#f4f1ec]" onContextMenu={(e) => e.preventDefault()}>
      <Canvas
        shadows
        camera={{ position: [6.5, 5.2, 6.5], fov: 45, near: 0.02, far: 300 }}
        gl={{
          antialias: true,
          toneMapping: THREE.ACESFilmicToneMapping,
          toneMappingExposure: 1.0,
        }}
        onPointerMissed={() => select(null)}
      >
        <color attach="background" args={["#f4f1ec"]} />
        <ambientLight intensity={0.45} />
        <directionalLight
          position={[8, 12, 6]}
          intensity={1.15}
          castShadow
          shadow-mapSize={[2048, 2048]}
          shadow-camera-left={-10}
          shadow-camera-right={10}
          shadow-camera-top={10}
          shadow-camera-bottom={-10}
        />

        <Environment preset="apartment" />
        <CameraController />
        <SceneExporterHandle onRegisterExport={onRegisterExport} />

        <Grid
          args={[60, 60]}
          cellSize={0.5}
          cellThickness={0.6}
          cellColor="#d6d0c4"
          sectionSize={1}
          sectionThickness={1.1}
          sectionColor="#b5ada0"
          fadeDistance={55}
          fadeStrength={1}
          position={[0, -0.005, 0]}
        />

        <Flooring />
        <Architecture />
        <DistanceGuides />
        <group name="furniture-group">
          {furniture.map((item) => (
            <FurnitureItemMesh key={item.id} item={item} />
          ))}
        </group>

        <NonBlockingContactShadows />
        <OrbitControls
          ref={controlsRef}
          makeDefault
          target={[0, 1.5, 0]}
          enabled={!isDraggingObject}
          enableDamping
          dampingFactor={0.08}
          zoomSpeed={1.6}
          panSpeed={1.15}
          minDistance={0.05}
          maxDistance={80}
          minPolarAngle={0.05}
          maxPolarAngle={Math.PI - 0.05}
        />
      </Canvas>
    </div>
  );
}
