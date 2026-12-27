"use client";

import React, { useEffect, useMemo, useRef, useState } from "react";
import * as THREE from "three";
import { useThree, type ThreeEvent } from "@react-three/fiber";
import { resolveAssetUrl } from "@/lib/api";
import { snapToGrid } from "@/lib/snapping";
import type { FlooringConfig, FlooringPattern } from "@/lib/types";
import { useSceneStore } from "@/store/useSceneStore";

const FLOOR_PLANE = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);

function createPatternCanvas(pattern: FlooringPattern, baseColor: string, groutColor: string): HTMLCanvasElement {
  const size = 512;
  const canvas = document.createElement("canvas");
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext("2d");
  if (!ctx) return canvas;

  ctx.fillStyle = groutColor;
  ctx.fillRect(0, 0, size, size);

  const shade = (hex: string, factor: number) => {
    const clean = hex.replace("#", "");
    if (clean.length !== 6) return hex;
    const r = Math.max(0, Math.min(255, Math.round(parseInt(clean.slice(0, 2), 16) * factor)));
    const g = Math.max(0, Math.min(255, Math.round(parseInt(clean.slice(2, 4), 16) * factor)));
    const b = Math.max(0, Math.min(255, Math.round(parseInt(clean.slice(4, 6), 16) * factor)));
    return `rgb(${r},${g},${b})`;
  };

  // Subtle wood grain helper
  const drawGrain = (x: number, y: number, w: number, h: number, vertical = false) => {
    ctx.save();
    ctx.strokeStyle = "rgba(0,0,0,0.06)";
    ctx.lineWidth = 1;
    const steps = 4;
    for (let i = 1; i < steps; i++) {
      ctx.beginPath();
      if (vertical) {
        const lx = x + (w / steps) * i;
        ctx.moveTo(lx, y);
        ctx.lineTo(lx, y + h);
      } else {
        const ly = y + (h / steps) * i;
        ctx.moveTo(x, ly);
        ctx.lineTo(x + w, ly);
      }
      ctx.stroke();
    }
    ctx.restore();
  };

  const gap = 3;
  if (pattern === "grid") {
    const cols = 4;
    const cell = size / cols;
    for (let y = 0; y < cols; y++) {
      for (let x = 0; x < cols; x++) {
        ctx.fillStyle = shade(baseColor, 0.94 + ((x + y) % 3) * 0.04);
        ctx.fillRect(x * cell + gap / 2, y * cell + gap / 2, cell - gap, cell - gap);
      }
    }
  } else if (pattern === "brick" || pattern === "straight") {
    const rows = pattern === "brick" ? 8 : 6;
    const cols = pattern === "brick" ? 4 : 2;
    const rh = size / rows;
    const cw = size / cols;
    for (let r = 0; r < rows; r++) {
      const offset = r % 2 === 0 ? 0 : cw / 2;
      for (let c = -1; c <= cols; c++) {
        const px = c * cw + offset + gap / 2;
        const py = r * rh + gap / 2;
        const pw = cw - gap;
        const ph = rh - gap;
        ctx.fillStyle = shade(baseColor, 0.9 + ((r * 3 + c + 5) % 4) * 0.05);
        ctx.fillRect(px, py, pw, ph);
        drawGrain(px, py, pw, ph, false);
      }
    }
  } else if (pattern === "herringbone") {
    const step = 64;
    for (let y = -step; y < size + step; y += step) {
      for (let x = -step; x < size + step; x += step) {
        const alt = ((x + y) / step) % 2 === 0;
        ctx.fillStyle = shade(baseColor, alt ? 0.93 : 1.05);
        if (alt) {
          ctx.fillRect(x + gap / 2, y + gap / 2, step * 2 - gap, step - gap);
          drawGrain(x + gap / 2, y + gap / 2, step * 2 - gap, step - gap, false);
        } else {
          ctx.fillRect(x + gap / 2, y + gap / 2, step - gap, step * 2 - gap);
          drawGrain(x + gap / 2, y + gap / 2, step - gap, step * 2 - gap, true);
        }
      }
    }
  } else if (pattern === "herringbone_zigzag") {
    // Classic 45° triangular zig-zag herringbone (sharp alternating V-points)
    ctx.save();
    ctx.translate(size / 2, size / 2);
    ctx.rotate(Math.PI / 4);
    const step = 48;
    for (let y = -size; y < size; y += step) {
      for (let x = -size; x < size; x += step) {
        const alt = (Math.floor(x / step) + Math.floor(y / step)) % 2 === 0;
        ctx.fillStyle = shade(baseColor, alt ? 0.9 : 1.08);
        if (alt) {
          ctx.fillRect(x + gap / 2, y + gap / 2, step * 2 - gap, step - gap);
          drawGrain(x + gap / 2, y + gap / 2, step * 2 - gap, step - gap, false);
        } else {
          ctx.fillRect(x + gap / 2, y + gap / 2, step - gap, step * 2 - gap);
          drawGrain(x + gap / 2, y + gap / 2, step - gap, step * 2 - gap, true);
        }
      }
    }
    ctx.restore();
  } else if (pattern === "double_herringbone") {
    const cell = 64;
    for (let r = 0; r < 8; r++) {
      for (let c = 0; c < 8; c++) {
        const horiz = (r + c) % 4 < 2;
        const px = c * cell + gap / 2;
        const py = r * cell + gap / 2;
        ctx.fillStyle = shade(baseColor, horiz ? 0.94 : 1.06);
        ctx.fillRect(px, py, cell - gap, cell - gap);
        drawGrain(px, py, cell - gap, cell - gap, !horiz);
      }
    }
  } else if (pattern === "basketweave" || pattern === "parquet") {
    const cell = 128;
    const planks = pattern === "basketweave" ? 4 : 3;
    const pw = cell / planks;
    for (let r = 0; r < 4; r++) {
      for (let c = 0; c < 4; c++) {
        const vertical = (r + c) % 2 === 0;
        for (let i = 0; i < planks; i++) {
          ctx.fillStyle = shade(baseColor, 0.9 + ((r + c + i) % 3) * 0.06);
          if (vertical) {
            const px = c * cell + i * pw + gap / 2;
            const py = r * cell + gap / 2;
            ctx.fillRect(px, py, pw - gap, cell - gap);
            drawGrain(px, py, pw - gap, cell - gap, true);
          } else {
            const px = c * cell + gap / 2;
            const py = r * cell + i * pw + gap / 2;
            ctx.fillRect(px, py, cell - gap, pw - gap);
            drawGrain(px, py, cell - gap, pw - gap, false);
          }
        }
      }
    }
  } else if (pattern === "diagonal") {
    ctx.save();
    ctx.translate(size / 2, size / 2);
    ctx.rotate(Math.PI / 4);
    const rh = 48;
    for (let y = -size; y < size; y += rh) {
      for (let x = -size; x < size; x += 160) {
        const off = (Math.floor(y / rh) % 2) * 80;
        ctx.fillStyle = shade(baseColor, 0.9 + ((Math.abs(x + y) / 48) % 4) * 0.05);
        ctx.fillRect(x + off + gap / 2, y + gap / 2, 160 - gap, rh - gap);
        drawGrain(x + off + gap / 2, y + gap / 2, 160 - gap, rh - gap, false);
      }
    }
    ctx.restore();
  } else if (pattern === "chevron") {
    const cols = 4;
    const rows = 8;
    const cw = size / cols;
    const rh = size / rows;
    for (let r = -1; r <= rows + 1; r++) {
      for (let c = 0; c < cols; c++) {
        const dir = c % 2 === 0 ? 1 : -1;
        const x0 = c * cw;
        const y0 = r * rh;
        ctx.beginPath();
        ctx.moveTo(x0 + gap / 2, y0 + gap / 2);
        ctx.lineTo(x0 + cw - gap / 2, y0 + dir * (rh * 0.5) + gap / 2);
        ctx.lineTo(x0 + cw - gap / 2, y0 + dir * (rh * 0.5) + rh - gap / 2);
        ctx.lineTo(x0 + gap / 2, y0 + rh - gap / 2);
        ctx.closePath();
        ctx.fillStyle = shade(baseColor, dir > 0 ? 0.92 : 1.06);
        ctx.fill();
      }
    }
  }

  return canvas;
}

function usePbrTextures(flooring: FlooringConfig | null) {
  const [maps, setMaps] = useState<{
    albedo: THREE.Texture | null;
    normal: THREE.Texture | null;
    roughness: THREE.Texture | null;
  }>({ albedo: null, normal: null, roughness: null });

  const patternTexture = useMemo(() => {
    if (!flooring || typeof document === "undefined") return null;
    const effectiveBase =
      flooring.base_color.toLowerCase() === "#ffffff" ? "#b8956a" : flooring.base_color;
    const canvas = createPatternCanvas(flooring.pattern, effectiveBase, flooring.grout_color);
    const tex = new THREE.CanvasTexture(canvas);
    tex.wrapS = THREE.RepeatWrapping;
    tex.wrapT = THREE.RepeatWrapping;
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.needsUpdate = true;
    return tex;
  }, [flooring?.pattern, flooring?.base_color, flooring?.grout_color]);

  useEffect(() => {
    if (!flooring?.albedo_url) {
      setMaps({ albedo: null, normal: null, roughness: null });
      return;
    }
    const loader = new THREE.TextureLoader();
    loader.setCrossOrigin("anonymous");
    let cancelled = false;

    const loadTex = (url: string | null | undefined, isColor = false) =>
      new Promise<THREE.Texture | null>((resolve) => {
        const resolved = resolveAssetUrl(url);
        if (!resolved) return resolve(null);
        loader.load(
          resolved,
          (t) => {
            t.wrapS = THREE.RepeatWrapping;
            t.wrapT = THREE.RepeatWrapping;
            if (isColor) t.colorSpace = THREE.SRGBColorSpace;
            resolve(t);
          },
          undefined,
          () => resolve(null)
        );
      });

    Promise.all([
      loadTex(flooring.albedo_url, true),
      loadTex(flooring.normal_url, false),
      loadTex(flooring.roughness_url, false),
    ]).then(([albedo, normal, roughness]) => {
      if (!cancelled) setMaps({ albedo, normal, roughness });
    });

    return () => {
      cancelled = true;
    };
  }, [flooring?.albedo_url, flooring?.normal_url, flooring?.roughness_url]);

  return {
    albedo: maps.albedo || patternTexture,
    normal: maps.normal,
    roughness: maps.roughness,
  };
}

export function Flooring() {
  const { gl, camera, controls } = useThree();
  const flooring = useSceneStore((s) => s.scene.flooring);
  const updateFlooring = useSceneStore((s) => s.updateFlooring);
  const select = useSceneStore((s) => s.select);
  const commitHistory = useSceneStore((s) => s.commitHistory);
  const setDraggingObject = useSceneStore((s) => s.setDraggingObject);
  const { albedo, normal, roughness } = usePbrTextures(flooring);

  const meshRef = useRef<THREE.Mesh>(null);
  const cornerRefs = useRef<(THREE.Mesh | null)[]>([null, null, null, null]);
  const dragRef = useRef<{ active: boolean; offsetX: number; offsetZ: number }>({
    active: false,
    offsetX: 0,
    offsetZ: 0,
  });
  const hitPoint = useMemo(() => new THREE.Vector3(), []);
  const raycaster = useMemo(() => new THREE.Raycaster(), []);
  const ndc = useMemo(() => new THREE.Vector2(), []);

  // Floor is an independent object — never auto-shrink/reposition when walls are added or removed.
  // Use the "Snap Floor to Walls" button in Inspector when you want to fit it to walls.
  const width = flooring?.width_m ?? 8;
  const depth = flooring?.depth_m ?? 8;
  const centerX = flooring?.x ?? 0;
  const centerZ = flooring?.z ?? 0;

  useEffect(() => {
    if (!flooring) return;
    const repeatX = width / Math.max(0.25, flooring.plank_length_m);
    const repeatY = depth / Math.max(0.25, flooring.plank_width_m * 4);
    const rotRad = (flooring.rotation_deg * Math.PI) / 180;
    [albedo, normal, roughness].forEach((tex) => {
      if (!tex) return;
      tex.repeat.set(repeatX, repeatY);
      tex.rotation = rotRad;
      tex.center.set(0.5, 0.5);
      tex.needsUpdate = true;
    });
  }, [albedo, normal, roughness, width, depth, flooring]);

  // Capture-phase listener guarantees right-click on the floor intercepts BEFORE OrbitControls pan!
  useEffect(() => {
    const dom = gl.domElement;
    if (!flooring) return;

    const projectClientToFloor = (clientX: number, clientY: number) => {
      const rect = dom.getBoundingClientRect();
      ndc.set(
        ((clientX - rect.left) / rect.width) * 2 - 1,
        -((clientY - rect.top) / rect.height) * 2 + 1
      );
      raycaster.setFromCamera(ndc, camera);
      if (Math.abs(raycaster.ray.direction.y) < 0.04) return false;
      return raycaster.ray.intersectPlane(FLOOR_PLANE, hitPoint) !== null;
    };

    const onCapturePointerDown = (ev: PointerEvent) => {
      // Left-click drag on floor corner spheres resizes;
      // right-click drag (button 2) on floor slab moves it;
      // left-click drag anywhere on the floor orbits the camera (and quick click deselects!)
      if (ev.button !== 0 && ev.button !== 2) return;

      const rect = dom.getBoundingClientRect();
      ndc.set(
        ((ev.clientX - rect.left) / rect.width) * 2 - 1,
        -((ev.clientY - rect.top) / rect.height) * 2 + 1
      );
      raycaster.setFromCamera(ndc, camera);

      const cur = useSceneStore.getState().scene.flooring;
      if (!cur) return;
      const curX = cur.x ?? 0;
      const curZ = cur.z ?? 0;
      const curW = cur.width_m ?? 8;
      const curD = cur.depth_m ?? 8;

      // 1) Check the 4 draggable corner handles first (left or right click)
      const activeCorners = cornerRefs.current.filter((m): m is THREE.Mesh => m !== null);
      if (activeCorners.length > 0) {
        const cornerHits = raycaster.intersectObjects(activeCorners, false);
        if (cornerHits.length > 0 && projectClientToFloor(ev.clientX, ev.clientY)) {
          const hitObj = cornerHits[0].object as THREE.Mesh;
          const cornerIdx = cornerRefs.current.indexOf(hitObj);
          if (cornerIdx >= 0) {
            ev.preventDefault();
            ev.stopImmediatePropagation();

            // Anchor opposite corner in world X/Z so only the dragged side moves
            const sx = cornerIdx === 0 || cornerIdx === 3 ? -1 : 1; // 0:(-,-), 1:(+,-), 2:(+,+), 3:(-,+)
            const sz = cornerIdx === 0 || cornerIdx === 1 ? -1 : 1;
            const anchorX = curX - sx * (curW / 2);
            const anchorZ = curZ - sz * (curD / 2);

            commitHistory();
            dragRef.current = { active: true, offsetX: 0, offsetZ: 0 };
            const orbit = controls as { enabled?: boolean } | null;
            if (orbit) orbit.enabled = false;
            setDraggingObject(true);
            dom.style.cursor = "nwse-resize";

            const onCornerMove = (moveEv: PointerEvent) => {
              if (!dragRef.current.active) return;
              if (!projectClientToFloor(moveEv.clientX, moveEv.clientY)) return;
              const bypass = moveEv.shiftKey || moveEv.altKey || moveEv.ctrlKey;
              const { grid: gridOn, walls: wallsOn } = useSceneStore.getState().snapSettings;
              const sceneWalls = useSceneStore.getState().scene.walls;
              const rawX = Math.max(-15, Math.min(15, hitPoint.x));
              const rawZ = Math.max(-15, Math.min(15, hitPoint.z));
              let cx = gridOn && !bypass ? snapToGrid(rawX) : rawX;
              let cz = gridOn && !bypass ? snapToGrid(rawZ) : rawZ;

              // Magnetically snap floor corner to nearest wall outer/inner edge (0.18 m)
              if (wallsOn && !bypass && sceneWalls.length > 0) {
                const WALL_EDGE_SNAP = 0.18;
                let bestDx = WALL_EDGE_SNAP;
                let bestDz = WALL_EDGE_SNAP;
                for (const w of sceneWalls) {
                  const ht = w.thickness_m / 2;
                  for (const wx of [w.x1 - ht, w.x1 + ht, w.x2 - ht, w.x2 + ht]) {
                    const d = Math.abs(rawX - wx);
                    if (d < bestDx) {
                      bestDx = d;
                      cx = wx;
                    }
                  }
                  for (const wz of [w.z1 - ht, w.z1 + ht, w.z2 - ht, w.z2 + ht]) {
                    const d = Math.abs(rawZ - wz);
                    if (d < bestDz) {
                      bestDz = d;
                      cz = wz;
                    }
                  }
                }
              }

              const nextW = Math.max(0.5, Math.abs(cx - anchorX));
              const nextD = Math.max(0.5, Math.abs(cz - anchorZ));
              const dirX = cx >= anchorX ? 1 : -1;
              const dirZ = cz >= anchorZ ? 1 : -1;
              updateFlooring({
                width_m: Number(nextW.toFixed(3)),
                depth_m: Number(nextD.toFixed(3)),
                x: Number((anchorX + (dirX * nextW) / 2).toFixed(3)),
                z: Number((anchorZ + (dirZ * nextD) / 2).toFixed(3)),
              });
            };

            const stopCorner = () => {
              dragRef.current.active = false;
              if (orbit) orbit.enabled = true;
              setDraggingObject(false);
              dom.style.cursor = "auto";
              window.removeEventListener("pointermove", onCornerMove);
              window.removeEventListener("pointerup", stopCorner);
              window.removeEventListener("pointercancel", stopCorner);
            };

            window.addEventListener("pointermove", onCornerMove);
            window.addEventListener("pointerup", stopCorner);
            window.addEventListener("pointercancel", stopCorner);
            return;
          }
        }
      }

      // 2) Only RIGHT-CLICK (button 2) drags the floor slab itself — left-click orbits the camera
      if (ev.button !== 2) return;
      if (!meshRef.current) return;
      const hits = raycaster.intersectObject(meshRef.current, false);
      if (hits.length === 0) return;
      if (!projectClientToFloor(ev.clientX, ev.clientY)) return;

      ev.preventDefault();
      ev.stopImmediatePropagation();

      commitHistory();
      dragRef.current = {
        active: true,
        offsetX: curX - hitPoint.x,
        offsetZ: curZ - hitPoint.z,
      };

      const orbit = controls as { enabled?: boolean } | null;
      if (orbit) orbit.enabled = false;
      setDraggingObject(true);
      dom.style.cursor = "grabbing";

      const onMove = (moveEv: PointerEvent) => {
        if (!dragRef.current.active) return;
        if (!projectClientToFloor(moveEv.clientX, moveEv.clientY)) return;
        const nx = Math.max(-15, Math.min(15, hitPoint.x + dragRef.current.offsetX));
        const nz = Math.max(-15, Math.min(15, hitPoint.z + dragRef.current.offsetZ));
        const bypass = moveEv.shiftKey || moveEv.altKey || moveEv.ctrlKey;
        const { grid: gridOn, walls: wallsOn } = useSceneStore.getState().snapSettings;
        const sceneWalls = useSceneStore.getState().scene.walls;
        let fx = gridOn && !bypass ? snapToGrid(nx) : nx;
        let fz = gridOn && !bypass ? snapToGrid(nz) : nz;

        // Magnetically snap floor slab edges flush to wall outer/inner edges (0.18 m)
        if (wallsOn && !bypass && sceneWalls.length > 0) {
          const WALL_EDGE_SNAP = 0.18;
          const hw = curW / 2;
          const hd = curD / 2;
          let bestDx = WALL_EDGE_SNAP;
          let bestDz = WALL_EDGE_SNAP;
          for (const w of sceneWalls) {
            const ht = w.thickness_m / 2;
            for (const wx of [w.x1 - ht, w.x1 + ht, w.x2 - ht, w.x2 + ht]) {
              const dLeft = Math.abs(nx - hw - wx);
              if (dLeft < bestDx) {
                bestDx = dLeft;
                fx = wx + hw;
              }
              const dRight = Math.abs(nx + hw - wx);
              if (dRight < bestDx) {
                bestDx = dRight;
                fx = wx - hw;
              }
            }
            for (const wz of [w.z1 - ht, w.z1 + ht, w.z2 - ht, w.z2 + ht]) {
              const dTop = Math.abs(nz - hd - wz);
              if (dTop < bestDz) {
                bestDz = dTop;
                fz = wz + hd;
              }
              const dBot = Math.abs(nz + hd - wz);
              if (dBot < bestDz) {
                bestDz = dBot;
                fz = wz - hd;
              }
            }
          }
        }

        updateFlooring({
          x: Number(fx.toFixed(3)),
          z: Number(fz.toFixed(3)),
        });
      };

      const stopDrag = () => {
        dragRef.current.active = false;
        if (orbit) orbit.enabled = true;
        setDraggingObject(false);
        dom.style.cursor = "auto";
        window.removeEventListener("pointermove", onMove);
        window.removeEventListener("pointerup", stopDrag);
        window.removeEventListener("pointercancel", stopDrag);
      };

      window.addEventListener("pointermove", onMove);
      window.addEventListener("pointerup", stopDrag);
      window.addEventListener("pointercancel", stopDrag);
    };

    const onCaptureMouseDown = (ev: MouseEvent) => {
      if (dragRef.current.active) {
        ev.preventDefault();
        ev.stopImmediatePropagation();
      }
    };

    dom.addEventListener("pointerdown", onCapturePointerDown, { capture: true });
    dom.addEventListener("mousedown", onCaptureMouseDown, { capture: true });
    return () => {
      dom.removeEventListener("pointerdown", onCapturePointerDown, { capture: true });
      dom.removeEventListener("mousedown", onCaptureMouseDown, { capture: true });
    };
  }, [gl, camera, controls, flooring !== null, commitHistory, setDraggingObject, updateFlooring, hitPoint, raycaster, ndc]);

  // Blank canvas has no flooring until configured
  if (!flooring) return null;

  const thickness = Math.max(0.01, flooring.thickness_m ?? 0.04);
  const elevY = flooring.y ?? 0;
  const extraFloors = useSceneStore.getState().scene.floorings || [];

  const corners: [number, number][] = [
    [centerX - width / 2, centerZ - depth / 2],
    [centerX + width / 2, centerZ - depth / 2],
    [centerX + width / 2, centerZ + depth / 2],
    [centerX - width / 2, centerZ + depth / 2],
  ];

  return (
    <group>
      <mesh
        ref={meshRef}
        name="flooring"
        position={[centerX, elevY - thickness / 2, centerZ]}
        receiveShadow
        castShadow
        onClick={(e) => {
          e.stopPropagation();
          if (e.delta <= 4) select(null);
        }}
      >
        <boxGeometry args={[width, thickness, depth]} />
        <meshStandardMaterial
          map={albedo || undefined}
          normalMap={normal || undefined}
          roughnessMap={roughness || undefined}
          color={flooring.albedo_url ? flooring.base_color : (albedo ? "#ffffff" : flooring.base_color)}
          roughness={flooring.roughness}
          metalness={flooring.metalness}
        />
      </mesh>
      {corners.map(([cx, cz], idx) => (
        <mesh
          key={`floor-corner-${idx}`}
          ref={(el) => {
            cornerRefs.current[idx] = el;
          }}
          position={[cx, elevY + 0.06, cz]}
        >
          <sphereGeometry args={[0.11, 16, 16]} />
          <meshBasicMaterial color="#7ee85a" />
        </mesh>
      ))}
      {extraFloors.map((ef) => {
        const efThick = Math.max(0.01, ef.thickness_m ?? 0.04);
        return (
          <mesh
            key={ef.id}
            position={[ef.x ?? 0, (ef.y ?? 2.8) - efThick / 2, ef.z ?? 0]}
            receiveShadow
            castShadow
          >
            <boxGeometry args={[ef.width_m ?? 8, efThick, ef.depth_m ?? 8]} />
            <meshStandardMaterial
              color={ef.base_color || "#b8956a"}
              roughness={ef.roughness ?? 0.65}
              metalness={ef.metalness ?? 0.0}
            />
          </mesh>
        );
      })}
    </group>
  );
}
