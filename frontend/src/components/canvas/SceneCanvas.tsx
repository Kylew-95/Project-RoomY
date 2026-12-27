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
    camera.lookAt(0, 0.8, 0);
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
      const exporter = new GLTFExporter();
      exporter.parse(
        scene,
        (result) => {
          const blob =
            result instanceof ArrayBuffer
              ? new Blob([result], { type: "model/gltf-binary" })
              : new Blob([JSON.stringify(result)], { type: "application/json" });
          const url = URL.createObjectURL(blob);
          const a = document.createElement("a");
          a.href = url;
          a.download = "room-studio-scene.glb";
          a.click();
          URL.revokeObjectURL(url);
        },
        (err) => {
          console.error("GLB export failed:", err);
        },
        { binary: true }
      );
    });
  }, [scene, onRegisterExport]);

  return null;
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

  const isEmpty = walls.length === 0 && dividers.length === 0 && furniture.length === 0;

  return (
    <div className="relative h-full w-full bg-[#f4f1ec]">
      <Canvas
        shadows
        camera={{ position: [6.5, 5.2, 6.5], fov: 45, near: 0.05, far: 200 }}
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
          args={[24, 24]}
          cellSize={0.5}
          cellThickness={0.6}
          cellColor="#d6d0c4"
          sectionSize={1}
          sectionThickness={1.1}
          sectionColor="#b5ada0"
          fadeDistance={24}
          fadeStrength={1}
          position={[0, -0.005, 0]}
        />

        <Flooring />
        <Architecture />
        <DistanceGuides />
        {furniture.map((item) => (
          <FurnitureItemMesh key={item.id} item={item} />
        ))}

        <ContactShadows position={[0, 0.001, 0]} opacity={0.35} scale={20} blur={2} far={4} />
        <OrbitControls
          ref={controlsRef}
          makeDefault
          enabled={!isDraggingObject}
          enableDamping
          dampingFactor={0.08}
          minDistance={1.5}
          maxDistance={30}
          minPolarAngle={0.05}
          maxPolarAngle={Math.PI - 0.05}
        />
      </Canvas>

      {isEmpty && (
        <div className="pointer-events-none absolute inset-x-0 bottom-8 flex justify-center">
          <div className="rounded-full border bg-background/90 px-4 py-2 text-xs text-muted-foreground shadow-sm backdrop-blur">
            Blank canvas ready — add walls, dividers, flooring, or import a floorplan/photo from the left panel.
          </div>
        </div>
      )}
    </div>
  );
}
