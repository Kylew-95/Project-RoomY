"use client";

import React, { useEffect, useRef } from "react";
import * as THREE from "three";
import { Canvas, useFrame, useThree } from "@react-three/fiber";
import { ContactShadows, Environment, Grid, OrbitControls } from "@react-three/drei";
import { GLTFExporter } from "three/examples/jsm/exporters/GLTFExporter.js";
import { Architecture } from "./Architecture";
import { RulerTool } from "./RulerTool";
import { Blueprint2DView } from "./Blueprint2DView";
import { DistanceGuides } from "./DistanceGuides";
import { Flooring } from "./Flooring";
import { FurnitureItemMesh } from "./FurnitureItem";
import { getDistinctLevels, getSortedFloors, isHiddenByLevel } from "@/lib/levels";
import { useSceneStore } from "@/store/useSceneStore";

const DEFAULT_ORBIT_TARGET = new THREE.Vector3(0, 1.5, 0);
const ORBIT_MOUSE_BUTTONS = {
  LEFT: THREE.MOUSE.ROTATE,
  MIDDLE: THREE.MOUSE.DOLLY,
  RIGHT: THREE.MOUSE.PAN,
};

function CameraController({
  controlsRef,
}: {
  controlsRef: React.RefObject<React.ComponentRef<typeof OrbitControls> | null>;
}) {
  const viewMode = useSceneStore((s) => s.viewMode);
  const { camera } = useThree();

  useEffect(() => {
    if (viewMode === "top") {
      camera.position.set(0, 11, 0.01);
    } else if (viewMode === "front") {
      camera.position.set(0, 2.0, 10);
    } else if (viewMode === "back") {
      camera.position.set(0, 2.0, -10);
    } else if (viewMode === "left") {
      camera.position.set(-10, 2.0, 0);
    } else if (viewMode === "right") {
      camera.position.set(10, 2.0, 0);
    } else {
      camera.position.set(6.5, 5.2, 6.5);
    }
    const targetY = viewMode === "top" ? 0 : 1.5;
    camera.lookAt(0, targetY, 0);
    if (controlsRef.current?.target) {
      controlsRef.current.target.set(0, targetY, 0);
      controlsRef.current.update?.();
    }
  }, [viewMode, camera, controlsRef]);

  return null;
}

/**
 * Smooth free-fly / walk navigation (WASD / Arrow keys, Q/E down/up)
 * moves BOTH camera.position and OrbitControls.target so you can walk straight
 * into rooms, up stairs, and look 360° around without OrbitControls slowing to zero.
 */
function WalkControls() {
  const { camera, controls } = useThree();
  const orbitMode = useSceneStore((s) => s.orbitMode);
  const rulerMode = useSceneStore((s) => s.rulerMode);
  const toggleRulerMode = useSceneStore((s) => s.toggleRulerMode);
  const rulerElevateMode = useSceneStore((s) => s.rulerElevateMode);
  const toggleRulerElevateMode = useSceneStore((s) => s.toggleRulerElevateMode);
  const keysRef = useRef<Set<string>>(new Set());

  // When entering Orbit/Walk mode indoors, pull OrbitControls target close (0.35m) ahead of the camera
  // so turning left/right rotates in place instead of swinging 5m backwards through walls!
  useEffect(() => {
    if (!orbitMode) return;
    const orbit = controls as { target?: THREE.Vector3; update?: () => void } | null;
    if (!orbit?.target) return;
    const fwd = new THREE.Vector3();
    camera.getWorldDirection(fwd);
    orbit.target.copy(camera.position).addScaledVector(fwd, 0.35);
    orbit.update?.();
  }, [orbitMode, camera, controls]);

  useEffect(() => {
    const isTyping = (target: EventTarget | null) => {
      if (!(target instanceof HTMLElement)) return false;
      const tag = target.tagName.toLowerCase();
      return tag === "input" || tag === "textarea" || tag === "select" || target.isContentEditable;
    };
    const onDown = (e: KeyboardEvent) => {
      if (isTyping(e.target)) return;
      keysRef.current.add(e.key.toLowerCase());
    };
    const onUp = (e: KeyboardEvent) => {
      keysRef.current.delete(e.key.toLowerCase());
    };
    const onBlur = () => keysRef.current.clear();
    window.addEventListener("keydown", onDown);
    window.addEventListener("keyup", onUp);
    window.addEventListener("blur", onBlur);
    return () => {
      window.removeEventListener("keydown", onDown);
      window.removeEventListener("keyup", onUp);
      window.removeEventListener("blur", onBlur);
    };
  }, []);

  useFrame((_, delta) => {
    const keys = keysRef.current;
    if (keys.size === 0) return;
    const speed = (keys.has("shift") ? 28.0 : 15.0) * Math.min(delta, 0.05);
    const forward = new THREE.Vector3();
    camera.getWorldDirection(forward);
    forward.y = 0;
    if (forward.lengthSq() > 1e-6) forward.normalize();
    const right = new THREE.Vector3().crossVectors(forward, THREE.Object3D.DEFAULT_UP).normalize();
    const move = new THREE.Vector3();
    if (keys.has("w") || keys.has("arrowup")) move.add(forward);
    if (keys.has("s") || keys.has("arrowdown")) move.sub(forward);
    if (keys.has("d") || keys.has("arrowright")) move.add(right);
    if (keys.has("a") || keys.has("arrowleft")) move.sub(right);
    if (keys.has("e")) move.y += 1;
    if (keys.has("q")) move.y -= 1;
    if (move.lengthSq() === 0) return;
    move.normalize().multiplyScalar(speed);
    camera.position.add(move);
    const orbit = controls as { target?: THREE.Vector3 } | null;
    if (orbit?.target) {
      orbit.target.add(move);
    }
  });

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
      <ContactShadows
        position={[0, 0.001, 0]}
        opacity={0.42}
        scale={22}
        blur={2.4}
        far={4.5}
        resolution={512}
      />
    </group>
  );
}

export function SceneCanvas({
  onRegisterExport,
}: {
  onRegisterExport: (fn: () => void) => void;
}) {
  const furniture = useSceneStore((s) => s.scene.furniture);
  const flooring = useSceneStore((s) => s.scene.flooring);
  const floorings = useSceneStore((s) => s.scene.floorings);
  const selectedId = useSceneStore((s) => s.selectedId);
  const selectedType = useSceneStore((s) => s.selectedType);
  const pickingGroupId = useSceneStore((s) => s.pickingGroupId);
  const setPickingGroupId = useSceneStore((s) => s.setPickingGroupId);
  const viewMode = useSceneStore((s) => s.viewMode);
  const setViewMode = useSceneStore((s) => s.setViewMode);
  const groups = useSceneStore((s) => s.scene.groups);
  const select = useSceneStore((s) => s.select);
  const orbitMode = useSceneStore((s) => s.orbitMode);
  const rulerMode = useSceneStore((s) => s.rulerMode);
  const toggleRulerMode = useSceneStore((s) => s.toggleRulerMode);
  const rulerElevateMode = useSceneStore((s) => s.rulerElevateMode);
  const toggleRulerElevateMode = useSceneStore((s) => s.toggleRulerElevateMode);
  const isDraggingObject = useSceneStore((s) => s.isDraggingObject);
  const controlsRef = useRef<React.ComponentRef<typeof OrbitControls>>(null);

  const allFloors = React.useMemo(
    () => getSortedFloors(flooring, floorings),
    [flooring, floorings]
  );

  const distinctLevels = React.useMemo(
    () => getDistinctLevels(allFloors),
    [allFloors]
  );

  const activeLevel =
    selectedType === "floor"
      ? distinctLevels.find((lvl) => lvl.floors.some((f) => f.id === selectedId)) ?? null
      : null;
  const activeFloorLabel = activeLevel ? `Level ${activeLevel.levelNum}` : null;

  const pickingGroup = pickingGroupId
    ? (groups || []).find((g) => g.id === pickingGroupId) ?? null
    : null;

  return (
    <div className="relative h-full w-full bg-[#f4f1ec]" onContextMenu={(e) => e.preventDefault()}>
      {/* Quick 2D / 3D switcher pill (Planner 5D style) — offset left so it never overlaps Inspector toggle */}
      <div className="pointer-events-auto absolute right-14 top-3 z-20 flex items-center gap-0.5 rounded-full border border-white/15 bg-[#0d0d0d]/85 p-1 text-[11px] font-semibold shadow-lg backdrop-blur">
        {(
          [
            { id: "top", label: "2D" },
            { id: "perspective", label: "3D" },
          ] as const
        ).map((mode) => {
          const active = mode.id === "top" ? viewMode === "top" : viewMode !== "top";
          return (
            <button
              key={mode.id}
              type="button"
              onClick={() => {
                setViewMode(mode.id);
                const orbit = controlsRef.current;
                if (orbit?.target && mode.id === "top") {
                  orbit.target.set(0, 0, 0);
                  orbit.update?.();
                } else if (orbit?.target && mode.id === "perspective") {
                  orbit.target.set(0, 1.5, 0);
                  orbit.update?.();
                }
              }}
              className={`rounded-full px-3 py-1 transition ${
                active ? "bg-[#7ee85a] text-[#000001]" : "text-white/75 hover:bg-white/10 hover:text-white"
              }`}
            >
              {mode.label}
            </button>
          );
        })}
      </div>
      {rulerMode && (
        <div className="pointer-events-auto absolute left-1/2 top-3 z-30 flex -translate-x-1/2 items-center gap-2.5 rounded-xl border border-[#7ee85a]/60 bg-[#0d0d0d]/90 px-3.5 py-2 text-xs text-white shadow-lg backdrop-blur">
          <span className="hidden sm:inline">
            {rulerElevateMode
              ? "Ruler Elevate/Tilt ON — drag to adjust height"
              : "Ruler Flat — drag ends or blade across X/Z"}
          </span>
          <button
            type="button"
            onClick={toggleRulerElevateMode}
            className={`rounded-lg border px-2.5 py-1 text-[11px] font-semibold transition ${
              rulerElevateMode
                ? "border-[#7ee85a] bg-[#7ee85a]/20 text-[#7ee85a]"
                : "border-white/20 bg-white/5 text-white/80 hover:bg-white/10 hover:text-white"
            }`}
          >
            {rulerElevateMode ? "Elevation: ON" : "Elevation: OFF"}
          </button>
          <button
            type="button"
            onClick={toggleRulerMode}
            className="rounded-lg bg-[#7ee85a] px-2.5 py-1 text-[11px] font-semibold text-[#000001] hover:bg-[#94f073]"
          >
            Done
          </button>
        </div>
      )}
      {pickingGroup && (
        <div className="pointer-events-auto absolute left-1/2 top-3 z-30 flex -translate-x-1/2 items-center gap-3 rounded-xl border border-[#7ee85a]/60 bg-[#0d0d0d]/90 px-3.5 py-2 text-xs text-white shadow-lg backdrop-blur">
          <span className="h-2 w-2 rounded-full bg-[#7ee85a]" />
          <span>
            Picking for <strong>{pickingGroup.name}</strong> ({pickingGroup.memberIds.length} items) — click items in 3D
          </span>
          <button
            type="button"
            onClick={() => setPickingGroupId(null)}
            className="rounded-lg bg-[#7ee85a] px-2.5 py-1 text-[11px] font-semibold text-[#000001] hover:bg-[#94f073]"
          >
            Done
          </button>
        </div>
      )}
      {distinctLevels.length > 0 && (
        <div className="pointer-events-auto absolute right-3 top-1/2 z-20 flex -translate-y-1/2 flex-col items-stretch gap-1 rounded-xl border border-white/15 bg-[#0d0d0d]/85 p-1.5 text-[11px] text-white/90 shadow-lg backdrop-blur">
          <span className="px-1.5 pb-0.5 text-center text-[9px] font-semibold uppercase tracking-wider text-white/50">
            Levels
          </span>
          {[...distinctLevels]
            .reverse()
            .map((lvl) => {
              const fl = lvl.primaryFloor;
              const isActive =
                selectedType === "floor" &&
                lvl.floors.some((f) => f.id === selectedId);
              return (
                <button
                  key={`level-${lvl.levelNum}-${lvl.y}`}
                  type="button"
                  onClick={() => {
                    select(fl.id, "floor");
                    const orbit = controlsRef.current;
                    if (orbit?.target) {
                      orbit.target.set(fl.x ?? 0, lvl.y + 1.5, fl.z ?? 0);
                      orbit.update?.();
                    }
                  }}
                  className={`flex items-center justify-between gap-2 rounded-lg px-2.5 py-1 text-[10px] font-medium transition ${
                    isActive
                      ? "bg-[#7ee85a] text-[#000001]"
                      : "text-white/75 hover:bg-white/10 hover:text-white"
                  }`}
                >
                  <span>{`Level ${lvl.levelNum}`}</span>
                  {lvl.y !== 0 && (
                    <span className={`text-[9px] ${isActive ? "text-[#000001]/70" : "text-white/45"}`}>
                      {lvl.y.toFixed(1)}m
                    </span>
                  )}
                </button>
              );
            })}
          {orbitMode && (
            <span className="mt-0.5 border-t border-white/15 px-1 pt-1 text-center text-[9px] text-[#7ee85a]">
              {activeFloorLabel ? `${activeFloorLabel} · ` : ""}L-drag Rotate · WASD (Shift Fast)
            </span>
          )}
        </div>
      )}
      {viewMode === "top" ? (
        <Blueprint2DView />
      ) : (
        <Canvas
        shadows
        dpr={[1, 2]}
        camera={{ position: [6.5, 5.2, 6.5], fov: 45, near: 0.25, far: 140 }}
        gl={{
          antialias: true,
          powerPreference: "high-performance",
          toneMapping: THREE.ACESFilmicToneMapping,
          toneMappingExposure: 0.96,
        }}
        onCreated={({ gl }) => {
          const dom = gl.domElement;
          dom.addEventListener(
            "webglcontextlost",
            (event) => {
              event.preventDefault();
            },
            false
          );
        }}
        onPointerMissed={() => select(null)}
      >
        <color attach="background" args={["#f4f1ec"]} />
        {/* Soft 3-point warm interior lighting rig */}
        <hemisphereLight args={["#fffaf2", "#d6cbb8", 0.5]} />
        <ambientLight intensity={0.28} />
        <directionalLight
          position={[8, 13, 6]}
          intensity={1.25}
          color="#fff4e6"
          castShadow
          shadow-mapSize={[2048, 2048]}
          shadow-camera-left={-12}
          shadow-camera-right={12}
          shadow-camera-top={12}
          shadow-camera-bottom={-12}
          shadow-bias={-0.0005}
          shadow-normalBias={0.03}
          shadow-radius={3}
        />
        <directionalLight position={[-7, 8, -6]} intensity={0.22} color="#dbeafe" />

        <Environment preset="apartment" environmentIntensity={0.5} />
        <CameraController controlsRef={controlsRef} />
        <WalkControls />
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
          position={[0, -0.05, 0]}
        />

        <Flooring />
        <Architecture />
        <RulerTool />
        <DistanceGuides />
        <group name="furniture-group">
          {furniture
            .filter((item) => !item.hidden && !isHiddenByLevel(item.y ?? 0, allFloors))
            .map((item) => (
              <FurnitureItemMesh key={item.id} item={item} />
            ))}
        </group>

        <NonBlockingContactShadows />
        <OrbitControls
          ref={controlsRef}
          makeDefault
          target={DEFAULT_ORBIT_TARGET}
          enabled={!isDraggingObject}
          enableDamping
          dampingFactor={0.08}
          rotateSpeed={0.9}
          zoomSpeed={3.2}
          panSpeed={1.25}
          minDistance={0.05}
          maxDistance={80}
          minPolarAngle={0.05}
          maxPolarAngle={Math.PI - 0.05}
          mouseButtons={ORBIT_MOUSE_BUTTONS}
        />
        </Canvas>
      )}
    </div>
  );
}
