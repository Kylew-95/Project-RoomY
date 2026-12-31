"use client";

import React, { useEffect, useMemo, useRef, useState } from "react";
import * as THREE from "three";
import { useThree, type ThreeEvent } from "@react-three/fiber";
import { resolveAssetUrl } from "@/lib/api";
import { snapToGrid } from "@/lib/snapping";
import type { FlooringConfig, FlooringPattern } from "@/lib/types";
import { useMappedTexture, getVariationNoiseMap } from "@/lib/useMappedTexture";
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
  } else if (pattern === "roof_slate" || pattern === "roof_shingle") {
    const rows = pattern === "roof_slate" ? 8 : 10;
    const cols = pattern === "roof_slate" ? 6 : 8;
    const rh = size / rows;
    const cw = size / cols;
    for (let r = 0; r < rows; r++) {
      const offset = r % 2 === 0 ? 0 : cw / 2;
      // Subtle drop shadow line under each overlapping shingle row
      ctx.fillStyle = "rgba(0,0,0,0.38)";
      ctx.fillRect(0, (r + 1) * rh - 3, size, 3);
      for (let c = -1; c <= cols; c++) {
        const px = c * cw + offset + 1;
        const py = r * rh + 1;
        const pw = cw - 2;
        const ph = rh - 3;
        const v = pattern === "roof_slate" ? 0.8 + ((r * 7 + c * 3 + 11) % 5) * 0.08 : 0.86 + ((r * 5 + c * 9 + 7) % 4) * 0.07;
        ctx.fillStyle = shade(baseColor, v);
        ctx.fillRect(px, py, pw, ph);
        // Subtle bevel highlight near top edge of each tile
        ctx.fillStyle = "rgba(255,255,255,0.06)";
        ctx.fillRect(px, py, pw, 2);
      }
    }
  } else if (pattern === "roof_terracotta") {
    const cols = 8;
    const rows = 8;
    const cw = size / cols;
    const rh = size / rows;
    for (let r = 0; r < rows; r++) {
      for (let c = 0; c < cols; c++) {
        const px = c * cw;
        const py = r * rh;
        const grad = ctx.createLinearGradient(px, py, px + cw, py);
        const v = 0.92 + ((r * 3 + c) % 3) * 0.06;
        grad.addColorStop(0, shade(baseColor, 0.72 * v));
        grad.addColorStop(0.5, shade(baseColor, 1.15 * v));
        grad.addColorStop(1, shade(baseColor, 0.68 * v));
        ctx.fillStyle = grad;
        ctx.fillRect(px + 1, py, cw - 2, rh - 2);
        // Row overlap shadow
        ctx.fillStyle = "rgba(0,0,0,0.3)";
        ctx.fillRect(px, py + rh - 3, cw, 3);
      }
    }
  } else if (pattern === "roof_metal") {
    const panels = 6;
    const pw = size / panels;
    for (let c = 0; c < panels; c++) {
      const px = c * pw;
      const grad = ctx.createLinearGradient(px, 0, px + pw, 0);
      grad.addColorStop(0, shade(baseColor, 0.92));
      grad.addColorStop(0.5, shade(baseColor, 1.06));
      grad.addColorStop(1, shade(baseColor, 0.9));
      ctx.fillStyle = grad;
      ctx.fillRect(px, 0, pw, size);
      // Standing seam ridge
      ctx.fillStyle = shade(baseColor, 0.62);
      ctx.fillRect(px, 0, 5, size);
      ctx.fillStyle = "rgba(255,255,255,0.16)";
      ctx.fillRect(px + 5, 0, 3, size);
    }
  } else if (pattern === "stone_cobble") {
    const rows = 8;
    const cols = 6;
    const rh = size / rows;
    const cw = size / cols;
    ctx.fillStyle = shade(baseColor, 0.55);
    ctx.fillRect(0, 0, size, size);
    for (let r = 0; r < rows; r++) {
      const off = r % 2 === 0 ? 0 : cw * 0.45;
      for (let c = -1; c <= cols; c++) {
        const px = c * cw + off + 4;
        const py = r * rh + 4;
        const pw = cw - 8;
        const ph = rh - 8;
        const v = 0.85 + ((r * 11 + c * 5 + 13) % 5) * 0.08;
        ctx.fillStyle = shade(baseColor, v);
        ctx.beginPath();
        ctx.roundRect(px, py, pw, ph, 10);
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
    displacement: THREE.Texture | null;
    ao: THREE.Texture | null;
  }>({ albedo: null, normal: null, roughness: null, displacement: null, ao: null });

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
      setMaps({ albedo: null, normal: null, roughness: null, displacement: null, ao: null });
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
      loadTex(flooring.displacement_url, false),
      loadTex(flooring.ao_url, false),
    ]).then(([albedo, normal, roughness, displacement, ao]) => {
      if (!cancelled) setMaps({ albedo, normal, roughness, displacement, ao });
    });

    return () => {
      cancelled = true;
    };
  }, [
    flooring?.albedo_url,
    flooring?.normal_url,
    flooring?.roughness_url,
    flooring?.displacement_url,
    flooring?.ao_url,
  ]);

  return {
    albedo: maps.albedo || patternTexture,
    normal: maps.normal,
    roughness: maps.roughness,
    displacement: maps.displacement,
    ao: maps.ao,
  };
}

function FloorSlab({ floor }: { floor: FlooringConfig }) {
  const { gl, camera, controls, scene } = useThree();
  const selectedId = useSceneStore((s) => s.selectedId);
  const selectedType = useSceneStore((s) => s.selectedType);
  const updateFloorById = useSceneStore((s) => s.updateFloorById);
  const select = useSceneStore((s) => s.select);
  const commitHistory = useSceneStore((s) => s.commitHistory);
  const setDraggingObject = useSceneStore((s) => s.setDraggingObject);
  const { albedo, normal, roughness, displacement, ao } = usePbrTextures(floor);
  const topTex = useMappedTexture(floor.albedo_url, floor.top_texture_transform);
  const topVar = floor.top_texture_transform?.variation ?? 0;
  const bottomTex = useMappedTexture(floor.bottom_texture_url, floor.bottom_texture_transform);
  const noiseMap = useMemo(() => getVariationNoiseMap(), []);
  const bottomVar = floor.bottom_texture_transform?.variation ?? 0;
  const hasCustomBottom = Boolean(floor.bottom_color || floor.bottom_texture_url);

  const isSelected = selectedType === "floor" && selectedId === floor.id;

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

  const width = floor.width_m ?? 8;
  const depth = floor.depth_m ?? 8;
  const centerX = floor.x ?? 0;
  const centerZ = floor.z ?? 0;
  const elevY = floor.y ?? 0;
  const thickness = Math.max(0.01, floor.thickness_m ?? 0.04);

  // Use a horizontal drag plane matching THIS slab's elevation Y
  const slabPlane = useMemo(
    () => new THREE.Plane(new THREE.Vector3(0, 1, 0), -elevY),
    [elevY]
  );

  useEffect(() => {
    const repeatX = width / Math.max(0.25, floor.plank_length_m);
    const repeatY = depth / Math.max(0.25, floor.plank_width_m * 4);
    const rotRad = (floor.rotation_deg * Math.PI) / 180;
    [albedo, normal, roughness, displacement, ao].forEach((tex) => {
      if (!tex) return;
      tex.repeat.set(repeatX, repeatY);
      tex.rotation = rotRad;
      tex.center.set(0.5, 0.5);
      tex.needsUpdate = true;
    });
  }, [albedo, normal, roughness, displacement, ao, width, depth, floor.plank_length_m, floor.plank_width_m, floor.rotation_deg]);

  // Capture-phase listener guarantees right-click drag / corner resize intercepts BEFORE OrbitControls pan!
  useEffect(() => {
    const dom = gl.domElement;

    const projectClientToSlab = (clientX: number, clientY: number) => {
      const rect = dom.getBoundingClientRect();
      ndc.set(
        ((clientX - rect.left) / rect.width) * 2 - 1,
        -((clientY - rect.top) / rect.height) * 2 + 1
      );
      raycaster.setFromCamera(ndc, camera);
      if (Math.abs(raycaster.ray.direction.y) < 0.04) return false;
      return raycaster.ray.intersectPlane(slabPlane, hitPoint) !== null;
    };

    const getCurrentSlab = (): FlooringConfig | null => {
      const s = useSceneStore.getState().scene;
      if (s.flooring?.id === floor.id) return s.flooring;
      return (s.floorings || []).find((f) => f.id === floor.id) ?? null;
    };

    const onCapturePointerDown = (ev: PointerEvent) => {
      if (useSceneStore.getState().orbitMode) return;
      if (ev.button !== 0 && ev.button !== 2) return;

      const rect = dom.getBoundingClientRect();
      ndc.set(
        ((ev.clientX - rect.left) / rect.width) * 2 - 1,
        -((ev.clientY - rect.top) / rect.height) * 2 + 1
      );
      raycaster.setFromCamera(ndc, camera);

      const cur = getCurrentSlab();
      if (!cur || cur.locked) return;
      const curX = cur.x ?? 0;
      const curZ = cur.z ?? 0;
      const curW = cur.width_m ?? 8;
      const curD = cur.depth_m ?? 8;

      // 1) Check the 4 draggable corner handles first (only mounted when selected)
      const activeCorners = cornerRefs.current.filter((m): m is THREE.Mesh => m !== null);
      if (activeCorners.length > 0) {
        const cornerHits = raycaster.intersectObjects(activeCorners, false);
        if (cornerHits.length > 0 && projectClientToSlab(ev.clientX, ev.clientY)) {
          const hitObj = cornerHits[0].object as THREE.Mesh;
          const cornerIdx = cornerRefs.current.indexOf(hitObj);
          if (cornerIdx >= 0) {
            ev.preventDefault();
            ev.stopImmediatePropagation();

            const sx = cornerIdx === 0 || cornerIdx === 3 ? -1 : 1;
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
              if (!projectClientToSlab(moveEv.clientX, moveEv.clientY)) return;
              const bypass = moveEv.shiftKey || moveEv.altKey || moveEv.ctrlKey;
              const { grid: gridOn, walls: wallsOn } = useSceneStore.getState().snapSettings;
              const sceneWalls = useSceneStore.getState().scene.walls;
              const rawX = hitPoint.x;
              const rawZ = hitPoint.z;
              let cx = gridOn && !bypass ? snapToGrid(rawX) : rawX;
              let cz = gridOn && !bypass ? snapToGrid(rawZ) : rawZ;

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
              updateFloorById(floor.id, {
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

      // 2) Only RIGHT-CLICK (button 2) drags the floor slab itself — left-click selects/orbits
      if (ev.button !== 2) return;
      if (!meshRef.current) return;
      const hits = raycaster.intersectObject(meshRef.current, false);
      if (hits.length === 0) return;

      // Do NOT hijack right-clicks that hit furniture, stock assets, walls, dividers, or a closer floor slab!
      const floorDist = hits[0].distance;
      const furnGroup = scene.getObjectByName("furniture-group");
      if (furnGroup) {
        const furnHits = raycaster.intersectObject(furnGroup, true);
        if (furnHits.length > 0 && furnHits[0].distance < floorDist - 0.005) {
          return;
        }
      }
      const archGroup = scene.getObjectByName("architecture");
      if (archGroup) {
        const archHits = raycaster.intersectObject(archGroup, true);
        if (archHits.length > 0 && archHits[0].distance < floorDist - 0.005) {
          return;
        }
      }
      const floorGroup = scene.getObjectByName("flooring-group");
      if (floorGroup) {
        const allFloorHits = raycaster.intersectObject(floorGroup, true);
        const closerOther = allFloorHits.find(
          (h) =>
            h.object !== meshRef.current &&
            h.object.name.startsWith("flooring-") &&
            h.distance < floorDist - 0.005
        );
        if (closerOther) {
          return;
        }
      }

      if (!projectClientToSlab(ev.clientX, ev.clientY)) return;

      ev.preventDefault();
      ev.stopImmediatePropagation();

      select(floor.id, "floor");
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
        if (!projectClientToSlab(moveEv.clientX, moveEv.clientY)) return;
        const nx = hitPoint.x + dragRef.current.offsetX;
        const nz = hitPoint.z + dragRef.current.offsetZ;
        const bypass = moveEv.shiftKey || moveEv.altKey || moveEv.ctrlKey;
        const { grid: gridOn, walls: wallsOn } = useSceneStore.getState().snapSettings;
        const sceneWalls = useSceneStore.getState().scene.walls;
        let fx = gridOn && !bypass ? snapToGrid(nx) : nx;
        let fz = gridOn && !bypass ? snapToGrid(nz) : nz;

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

        // Floor-to-floor bounding snap: butt-flush edges (zero gap/overlap) and co-linear side alignment
        if (!bypass) {
          const FLOOR_SNAP = 0.18;
          const sceneState = useSceneStore.getState().scene;
          const otherFloors = [
            ...(sceneState.flooring ? [sceneState.flooring] : []),
            ...(sceneState.floorings || []),
          ].filter((of) => of.id !== floor.id && !of.hidden);
          const hw = curW / 2;
          const hd = curD / 2;
          let bestFdx = FLOOR_SNAP;
          let bestFdz = FLOOR_SNAP;

          for (const ofl of otherFloors) {
            const ox = ofl.x ?? 0;
            const oz = ofl.z ?? 0;
            const ohw = (ofl.width_m ?? 8) / 2;
            const ohd = (ofl.depth_m ?? 8) / 2;
            const oMinX = ox - ohw;
            const oMaxX = ox + ohw;
            const oMinZ = oz - ohd;
            const oMaxZ = oz + ohd;

            // Only snap along X when reasonably close/overlapping in Z
            if (Math.abs(nz - oz) <= hd + ohd + 0.5) {
              for (const tx of [oMaxX + hw, oMinX - hw, oMinX + hw, oMaxX - hw]) {
                const dx = Math.abs(nx - tx);
                if (dx < bestFdx) {
                  bestFdx = dx;
                  fx = tx;
                }
              }
            }
            // Only snap along Z when reasonably close/overlapping in X
            if (Math.abs(nx - ox) <= hw + ohw + 0.5) {
              for (const tz of [oMaxZ + hd, oMinZ - hd, oMinZ + hd, oMaxZ - hd]) {
                const dz = Math.abs(nz - tz);
                if (dz < bestFdz) {
                  bestFdz = dz;
                  fz = tz;
                }
              }
            }
          }
        }

        const curLive = getCurrentSlab();
        const nextFx = Number(fx.toFixed(3));
        const nextFz = Number(fz.toFixed(3));
        const stateNow = useSceneStore.getState();
        const singleOnly = moveEv.altKey || moveEv.ctrlKey || moveEv.metaKey;
        const parentGrp = !singleOnly
          ? (stateNow.scene.groups || []).find((g) => g.memberIds.includes(floor.id))
          : undefined;
        if (parentGrp && curLive) {
          stateNow.moveGroupLive(
            parentGrp.id,
            nextFx - (curLive.x ?? 0),
            nextFz - (curLive.z ?? 0)
          );
        } else {
          updateFloorById(floor.id, { x: nextFx, z: nextFz });
        }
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
  }, [gl, camera, controls, scene, floor.id, slabPlane, commitHistory, setDraggingObject, select, updateFloorById, hitPoint, raycaster, ndc]);

  const corners: [number, number][] = [
    [centerX - width / 2, centerZ - depth / 2],
    [centerX + width / 2, centerZ - depth / 2],
    [centerX + width / 2, centerZ + depth / 2],
    [centerX - width / 2, centerZ + depth / 2],
  ];

  const isCurvedFloor = floor.floor_shape === "curved";
  const curveDeg = floor.curve_deg ?? 90;
  const curveInnerR = Math.max(0.1, floor.curve_inner_radius_m ?? 2.0);
  const curveWidth = Math.max(0.2, floor.curve_width_m ?? 3.0);
  const curveLead = Math.max(0, floor.curve_lead_m ?? 0);
  const curveTail = Math.max(0, floor.curve_tail_m ?? 0);
  const curveEase = floor.curve_ease ?? "ease_in_out";
  const curveRise = floor.curve_rise_m ?? 0;
  const curveWalls = floor.curve_walls ?? "none";
  const curveWallMode = floor.curve_wall_mode ?? "level_top";
  const curveWallHeight = floor.curve_wall_height_m ?? 1.0;
  const curveWallThickness = Math.max(0.06, floor.curve_wall_thickness_m ?? 0.18);
  const curveWallColor = floor.curve_wall_color || "#8f857b";
  // Negate Y rotation so positive degrees rotate clockwise when viewed from above
  const slabRotYRad = (-(floor.rotation_y_deg ?? 0) * Math.PI) / 180;
  const slabScaleX = floor.flip_h ? -1 : 1;
  const effectiveRise = floor.flip_v ? -curveRise : curveRise;

  const { boxGeo, bottomCapGeo, sideWallGeo } = useMemo<{
    boxGeo: THREE.BufferGeometry;
    bottomCapGeo: THREE.BufferGeometry;
    sideWallGeo: THREE.BufferGeometry | null;
  }>(() => {
    if (isCurvedFloor) {
      const clampedDeg = Math.abs(curveDeg) < 1 ? 1 : Math.max(-360, Math.min(360, curveDeg));
      const totalRad = (clampedDeg * Math.PI) / 180;
      const rIn = Math.max(0.1, curveInnerR);
      const rOut = rIn + Math.max(0.2, curveWidth);
      const arcSegs = Math.max(24, Math.min(288, Math.round(Math.abs(clampedDeg) * 0.75)));
      const midR = (rIn + rOut) / 2;
      const totalArcLen = Math.max(0.2, Math.abs(totalRad) * midR);
      const leadLen = Math.max(0, curveLead);
      const tailLen = Math.max(0, curveTail);
      const totalLen = Math.max(0.2, leadLen + totalArcLen + tailLen);
      const flipWinding = totalRad < 0;
      const leadDir = flipWinding ? 1 : -1;
      const forwardSign = flipWinding ? -1 : 1;

      const applyEase = (t: number) => {
        const c = Math.max(0, Math.min(1, t));
        if (curveEase === "ease_in_out") {
          return c * c * (3 - 2 * c);
        }
        if (curveEase === "ease_out") {
          return 1 - Math.pow(1 - c, 3);
        }
        return c;
      };

      // Build continuous slices: optional straight lead-in + circular arc + optional straight lead-out
      const slices: { ix: number; iz: number; ox: number; oz: number; dist: number }[] = [];
      if (leadLen > 0.01) {
        const leadSegs = Math.max(4, Math.min(48, Math.round(leadLen * 4)));
        for (let i = 0; i < leadSegs; i++) {
          const lt = i / leadSegs;
          const z = leadDir * leadLen * (1 - lt);
          slices.push({ ix: rIn, iz: z, ox: rOut, oz: z, dist: lt * leadLen });
        }
      }
      for (let i = 0; i <= arcSegs; i++) {
        const at = i / arcSegs;
        const a = at * totalRad;
        const ca = Math.cos(a);
        const sa = Math.sin(a);
        slices.push({
          ix: rIn * ca,
          iz: rIn * sa,
          ox: rOut * ca,
          oz: rOut * sa,
          dist: leadLen + at * totalArcLen,
        });
      }
      if (tailLen > 0.01) {
        const tailSegs = Math.max(4, Math.min(48, Math.round(tailLen * 4)));
        const cosE = Math.cos(totalRad);
        const sinE = Math.sin(totalRad);
        const tx = forwardSign * -sinE;
        const tz = forwardSign * cosE;
        const endIx = rIn * cosE;
        const endIz = rIn * sinE;
        const endOx = rOut * cosE;
        const endOz = rOut * sinE;
        for (let i = 1; i <= tailSegs; i++) {
          const tt = i / tailSegs;
          const stepDist = tt * tailLen;
          slices.push({
            ix: endIx + tx * stepDist,
            iz: endIz + tz * stepDist,
            ox: endOx + tx * stepDist,
            oz: endOz + tz * stepDist,
            dist: leadLen + totalArcLen + stepDist,
          });
        }
      }

      const positions: number[] = [];
      const uvs: number[] = [];
      const indices: number[] = [];

      const bPositions: number[] = [];
      const bUvs: number[] = [];
      const bIndices: number[] = [];

      const pushQuad = (
        arrPos: number[],
        arrUv: number[],
        arrIdx: number[],
        a: [number, number, number],
        b: [number, number, number],
        c: [number, number, number],
        d: [number, number, number],
        ua: [number, number],
        ub: [number, number],
        uc: [number, number],
        ud: [number, number],
        reverse = false
      ) => {
        const base = arrPos.length / 3;
        arrPos.push(...a, ...b, ...c, ...d);
        arrUv.push(...ua, ...ub, ...uc, ...ud);
        if (reverse) {
          arrIdx.push(base, base + 2, base + 1, base, base + 3, base + 2);
        } else {
          arrIdx.push(base, base + 1, base + 2, base, base + 2, base + 3);
        }
      };

      const yOffset = thickness / 2;
      const segCount = slices.length - 1;
      for (let i = 0; i < segCount; i++) {
        const p0 = slices[i];
        const p1 = slices[i + 1];
        const t0 = p0.dist / totalLen;
        const t1 = p1.dist / totalLen;

        const yT0 = applyEase(t0) * effectiveRise + yOffset;
        const yB0 = yT0 - thickness;
        const yT1 = applyEase(t1) * effectiveRise + yOffset;
        const yB1 = yT1 - thickness;

        const it0: [number, number, number] = [p0.ix, yT0, p0.iz];
        const ot0: [number, number, number] = [p0.ox, yT0, p0.oz];
        const ot1: [number, number, number] = [p1.ox, yT1, p1.oz];
        const it1: [number, number, number] = [p1.ix, yT1, p1.iz];

        const ib0: [number, number, number] = [p0.ix, yB0, p0.iz];
        const ob0: [number, number, number] = [p0.ox, yB0, p0.oz];
        const ob1: [number, number, number] = [p1.ox, yB1, p1.oz];
        const ib1: [number, number, number] = [p1.ix, yB1, p1.iz];

        const u0 = p0.dist / Math.max(0.5, width);
        const u1 = p1.dist / Math.max(0.5, width);
        const vIn = 0;
        const vOut = curveWidth / Math.max(0.5, depth);

        // Top surface
        pushQuad(positions, uvs, indices, it0, ot0, ot1, it1, [u0, vIn], [u0, vOut], [u1, vOut], [u1, vIn], !flipWinding);
        // Bottom surface
        pushQuad(positions, uvs, indices, ib0, ib1, ob1, ob0, [u0, vIn], [u1, vIn], [u1, vOut], [u0, vOut], !flipWinding);
        // Custom bottom cap overlay
        pushQuad(bPositions, bUvs, bIndices, ib0, ib1, ob1, ob0, [u0, vIn], [u1, vIn], [u1, vOut], [u0, vOut], !flipWinding);
        // Outer wall
        pushQuad(positions, uvs, indices, ob0, ob1, ot1, ot0, [u0, 0], [u1, 0], [u1, 0.2], [u0, 0.2], !flipWinding);
        // Inner wall
        pushQuad(positions, uvs, indices, it0, it1, ib1, ib0, [u0, 0.2], [u1, 0.2], [u1, 0], [u0, 0], !flipWinding);

        // Start cap
        if (i === 0) {
          pushQuad(positions, uvs, indices, ib0, ob0, ot0, it0, [0, 0], [1, 0], [1, 0.2], [0, 0.2], !flipWinding);
        }
        // End cap
        if (i === segCount - 1) {
          pushQuad(positions, uvs, indices, ob1, ib1, it1, ot1, [0, 0], [1, 0], [1, 0.2], [0, 0.2], !flipWinding);
        }
      }

      const geo = new THREE.BufferGeometry();
      geo.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
      geo.setAttribute("uv", new THREE.Float32BufferAttribute(uvs, 2));
      geo.setIndex(indices);
      geo.computeVertexNormals();

      const capGeo = new THREE.BufferGeometry();
      capGeo.setAttribute("position", new THREE.Float32BufferAttribute(bPositions, 3));
      capGeo.setAttribute("uv", new THREE.Float32BufferAttribute(bUvs, 2));
      capGeo.setIndex(bIndices);
      capGeo.computeVertexNormals();

      // Build matching curved retaining/side walls from the exact same slices array
      let builtWallGeo: THREE.BufferGeometry | null = null;
      if (curveWalls !== "none") {
        const wPositions: number[] = [];
        const wUvs: number[] = [];
        const wIndices: number[] = [];
        const maxWallTopY = Math.max(0, effectiveRise) + yOffset + curveWallHeight;

        const addWallRibbon = (side: "inner" | "outer") => {
          for (let i = 0; i < segCount; i++) {
            const p0 = slices[i];
            const p1 = slices[i + 1];
            const t0 = p0.dist / totalLen;
            const t1 = p1.dist / totalLen;
            const bY0 = applyEase(t0) * effectiveRise + yOffset;
            const bY1 = applyEase(t1) * effectiveRise + yOffset;
            const rawTopY0 = curveWallMode === "level_top" ? maxWallTopY : bY0 + curveWallHeight;
            const rawTopY1 = curveWallMode === "level_top" ? maxWallTopY : bY1 + curveWallHeight;
            const loY0 = Math.min(bY0, rawTopY0);
            const hiY0 = Math.max(bY0, rawTopY0);
            const loY1 = Math.min(bY1, rawTopY1);
            const hiY1 = Math.max(bY1, rawTopY1);

            const n0x = p0.ox - p0.ix;
            const n0z = p0.oz - p0.iz;
            const n0l = Math.hypot(n0x, n0z) || 1;
            const u0x = n0x / n0l;
            const u0z = n0z / n0l;

            const n1x = p1.ox - p1.ix;
            const n1z = p1.oz - p1.iz;
            const n1l = Math.hypot(n1x, n1z) || 1;
            const u1x = n1x / n1l;
            const u1z = n1z / n1l;

            // Inner edge of wall ribbon & outer edge of wall ribbon
            const a0x = side === "outer" ? p0.ox : p0.ix - u0x * curveWallThickness;
            const a0z = side === "outer" ? p0.oz : p0.iz - u0z * curveWallThickness;
            const b0x = side === "outer" ? p0.ox + u0x * curveWallThickness : p0.ix;
            const b0z = side === "outer" ? p0.oz + u0z * curveWallThickness : p0.iz;

            const a1x = side === "outer" ? p1.ox : p1.ix - u1x * curveWallThickness;
            const a1z = side === "outer" ? p1.oz : p1.iz - u1z * curveWallThickness;
            const b1x = side === "outer" ? p1.ox + u1x * curveWallThickness : p1.ix;
            const b1z = side === "outer" ? p1.oz + u1z * curveWallThickness : p1.iz;

            const ib0: [number, number, number] = [a0x, loY0, a0z];
            const ob0: [number, number, number] = [b0x, loY0, b0z];
            const ot0: [number, number, number] = [b0x, hiY0, b0z];
            const it0: [number, number, number] = [a0x, hiY0, a0z];

            const ib1: [number, number, number] = [a1x, loY1, a1z];
            const ob1: [number, number, number] = [b1x, loY1, b1z];
            const ot1: [number, number, number] = [b1x, hiY1, b1z];
            const it1: [number, number, number] = [a1x, hiY1, a1z];

            const uu0 = p0.dist;
            const uu1 = p1.dist;

            // Top cap
            pushQuad(wPositions, wUvs, wIndices, it0, ot0, ot1, it1, [uu0, 0], [uu0, curveWallThickness], [uu1, curveWallThickness], [uu1, 0], !flipWinding);
            // Outer face
            pushQuad(wPositions, wUvs, wIndices, ob0, ob1, ot1, ot0, [uu0, loY0], [uu1, loY1], [uu1, hiY1], [uu0, hiY0], !flipWinding);
            // Inner face
            pushQuad(wPositions, wUvs, wIndices, it0, it1, ib1, ib0, [uu0, hiY0], [uu1, hiY1], [uu1, loY1], [uu0, loY0], !flipWinding);
            // Bottom face
            pushQuad(wPositions, wUvs, wIndices, ib0, ib1, ob1, ob0, [uu0, 0], [uu1, 0], [uu1, curveWallThickness], [uu0, curveWallThickness], !flipWinding);

            if (i === 0) {
              pushQuad(wPositions, wUvs, wIndices, ib0, ob0, ot0, it0, [0, loY0], [curveWallThickness, loY0], [curveWallThickness, hiY0], [0, hiY0], !flipWinding);
            }
            if (i === segCount - 1) {
              pushQuad(wPositions, wUvs, wIndices, ob1, ib1, it1, ot1, [0, loY1], [curveWallThickness, loY1], [curveWallThickness, hiY1], [0, hiY1], !flipWinding);
            }
          }
        };

        if (curveWalls === "inner" || curveWalls === "both") addWallRibbon("inner");
        if (curveWalls === "outer" || curveWalls === "both") addWallRibbon("outer");

        builtWallGeo = new THREE.BufferGeometry();
        builtWallGeo.setAttribute("position", new THREE.Float32BufferAttribute(wPositions, 3));
        builtWallGeo.setAttribute("uv", new THREE.Float32BufferAttribute(wUvs, 2));
        builtWallGeo.setIndex(wIndices);
        builtWallGeo.computeVertexNormals();
      }

      return { boxGeo: geo, bottomCapGeo: capGeo, sideWallGeo: builtWallGeo };
    }

    const cutouts = floor.cutouts || [];
    const maxR = Math.min(width, depth) / 2;
    const baseR = Math.max(0, Math.min(maxR, floor.corner_radius_m ?? 0));
    const [rNW, rNE, rSE, rSW] = floor.corner_radii_m
      ? floor.corner_radii_m.map((v) => Math.max(0, Math.min(maxR, v ?? 0)))
      : [baseR, baseR, baseR, baseR];
    const [eN, eE, eS, eW] = floor.edge_curves_m || [0, 0, 0, 0];
    const hasCornerCurve = rNW > 0.001 || rNE > 0.001 || rSE > 0.001 || rSW > 0.001;
    const hasEdgeCurve =
      Math.abs(eN) > 0.005 || Math.abs(eE) > 0.005 || Math.abs(eS) > 0.005 || Math.abs(eW) > 0.005;

    if (cutouts.length === 0 && !hasCornerCurve && !hasEdgeCurve) {
      return {
        boxGeo: new THREE.BoxGeometry(width, thickness, depth),
        bottomCapGeo: new THREE.PlaneGeometry(width, depth).rotateX(Math.PI / 2),
        sideWallGeo: null,
      };
    }
    const hw = width / 2;
    const hd = depth / 2;
    // Shape Y maps to -Z after rotateX(-Math.PI / 2):
    //   North (-Z) => y = +hd, South (+Z) => y = -hd
    //   West  (-X) => x = -hw, East  (+X) => x = +hw
    const drawEdge = (
      x1: number,
      y1: number,
      x2: number,
      y2: number,
      nx: number,
      ny: number,
      bulge: number
    ) => {
      if (Math.abs(bulge) > 0.005) {
        // Multiply by 2 so the curve apex at t=0.5 matches the exact bulge offset in meters
        const cx = (x1 + x2) / 2 + nx * bulge * 2;
        const cy = (y1 + y2) / 2 + ny * bulge * 2;
        shape.quadraticCurveTo(cx, cy, x2, y2);
      } else {
        shape.lineTo(x2, y2);
      }
    };

    const shape = new THREE.Shape();
    // Start after NW corner on North edge, go clockwise: N -> E -> S -> W
    shape.moveTo(-hw + rNW, hd);
    drawEdge(-hw + rNW, hd, hw - rNE, hd, 0, 1, eN);
    if (rNE > 0.001) shape.quadraticCurveTo(hw, hd, hw, hd - rNE);
    drawEdge(hw, hd - rNE, hw, -hd + rSE, 1, 0, eE);
    if (rSE > 0.001) shape.quadraticCurveTo(hw, -hd, hw - rSE, -hd);
    drawEdge(hw - rSE, -hd, -hw + rSW, -hd, 0, -1, eS);
    if (rSW > 0.001) shape.quadraticCurveTo(-hw, -hd, -hw, -hd + rSW);
    drawEdge(-hw, -hd + rSW, -hw, hd - rNW, -1, 0, eW);
    if (rNW > 0.001) shape.quadraticCurveTo(-hw, hd, -hw + rNW, hd);
    shape.closePath();

    for (const c of cutouts) {
      const chW = Math.max(0.15, Math.min(width - 0.1, c.width_m));
      const chD = Math.max(0.15, Math.min(depth - 0.1, c.depth_m));
      const cx = Math.max(-hw + chW / 2 + 0.05, Math.min(hw - chW / 2 - 0.05, c.x));
      // Shape Y maps to -Z after rotateX(-Math.PI / 2)
      const cy = Math.max(-hd + chD / 2 + 0.05, Math.min(hd - chD / 2 - 0.05, -c.z));
      const hole = new THREE.Path();
      if (c.shape === "circle") {
        hole.absellipse(cx, cy, chW / 2, chD / 2, 0, Math.PI * 2, false, 0);
      } else {
        hole.moveTo(cx - chW / 2, cy - chD / 2);
        hole.lineTo(cx + chW / 2, cy - chD / 2);
        hole.lineTo(cx + chW / 2, cy + chD / 2);
        hole.lineTo(cx - chW / 2, cy + chD / 2);
        hole.closePath();
      }
      shape.holes.push(hole);
    }

    const geo = new THREE.ExtrudeGeometry(shape, { depth: thickness, bevelEnabled: false });
    geo.rotateX(-Math.PI / 2);
    geo.translate(0, -thickness / 2, 0);
    // Normalize UVs to [0, 1] across width × depth so textures tile cleanly around holes
    const pos = geo.attributes.position;
    const uv = geo.attributes.uv;
    for (let i = 0; i < pos.count; i++) {
      const px = pos.getX(i);
      const pz = pos.getZ(i);
      uv.setXY(i, (px + hw) / width, (pz + hd) / depth);
    }
    uv.needsUpdate = true;

    const capGeo = new THREE.ShapeGeometry(shape);
    capGeo.rotateX(-Math.PI / 2);
    const cPos = capGeo.attributes.position;
    const cUv = capGeo.attributes.uv;
    for (let i = 0; i < cPos.count; i++) {
      const px = cPos.getX(i);
      const pz = cPos.getZ(i);
      cUv.setXY(i, (px + hw) / width, (pz + hd) / depth);
    }
    cUv.needsUpdate = true;

    return { boxGeo: geo, bottomCapGeo: capGeo, sideWallGeo: null };
  }, [
    width,
    thickness,
    depth,
    isCurvedFloor,
    curveDeg,
    curveInnerR,
    curveWidth,
    curveLead,
    curveTail,
    curveEase,
    curveWalls,
    curveWallMode,
    curveWallHeight,
    curveWallThickness,
    effectiveRise,
    floor.cutouts,
    floor.corner_radius_m,
    floor.corner_radii_m,
    floor.edge_curves_m,
  ]);
  const edgesGeo = useMemo(() => new THREE.EdgesGeometry(boxGeo, isCurvedFloor ? 12 : 1), [boxGeo, isCurvedFloor]);

  useEffect(() => {
    return () => {
      boxGeo.dispose();
      bottomCapGeo.dispose();
      sideWallGeo?.dispose();
      edgesGeo.dispose();
    };
  }, [boxGeo, bottomCapGeo, sideWallGeo, edgesGeo]);

  return (
    <group>
      <mesh
        ref={meshRef}
        name={`flooring-${floor.id}`}
        geometry={boxGeo}
        position={[centerX, elevY - thickness / 2 + 0.003, centerZ]}
        rotation={[0, slabRotYRad, 0]}
        scale={[slabScaleX, 1, 1]}
        receiveShadow
        castShadow
        onClick={(e) => {
          if (useSceneStore.getState().orbitMode) return;
          e.stopPropagation();
          if (e.delta <= 4) {
            select(isSelected ? null : floor.id, isSelected ? null : "floor");
          }
        }}
      >
        <meshStandardMaterial
          key={`${floor.albedo_url || floor.pattern}-${topVar > 0 ? "v1" : "v0"}`}
          map={topTex || albedo || undefined}
          normalMap={normal || undefined}
          roughnessMap={topVar > 0 && noiseMap ? noiseMap : roughness || undefined}
          bumpMap={topVar > 0 && noiseMap ? noiseMap : displacement || undefined}
          bumpScale={topVar > 0 ? 0.09 * topVar : displacement ? 0.06 : 0}
          aoMap={ao || undefined}
          aoMapIntensity={ao ? 0.65 : 0}
          color={floor.albedo_url ? floor.base_color : (albedo ? "#ffffff" : floor.base_color)}
          roughness={floor.roughness ?? 0.65}
          metalness={floor.metalness ?? 0.0}
          polygonOffset
          polygonOffsetFactor={-2}
          polygonOffsetUnits={-2}
        />
      </mesh>
      {hasCustomBottom && (
        <mesh
          geometry={bottomCapGeo}
          position={[centerX, isCurvedFloor ? elevY - thickness / 2 - 0.002 : elevY - thickness - 0.004, centerZ]}
          rotation={[0, slabRotYRad, 0]}
          scale={[slabScaleX, 1, 1]}
          receiveShadow
          raycast={() => {}}
        >
          <meshStandardMaterial
            key={`bottom-${bottomTex?.uuid || "no-tex"}-${bottomVar > 0 ? "v1" : "v0"}`}
            color={floor.bottom_color || "#f5f5f4"}
            map={bottomTex || undefined}
            bumpMap={bottomVar > 0 && noiseMap ? noiseMap : undefined}
            bumpScale={0.09 * bottomVar}
            roughnessMap={bottomVar > 0 && noiseMap ? noiseMap : undefined}
            roughness={0.85}
            metalness={0.02}
            side={THREE.FrontSide}
          />
        </mesh>
      )}
      {isCurvedFloor && sideWallGeo && (
        <mesh
          name={`flooring-wall-${floor.id}`}
          geometry={sideWallGeo}
          position={[centerX, elevY - thickness / 2 + 0.003, centerZ]}
          rotation={[0, slabRotYRad, 0]}
          scale={[slabScaleX, 1, 1]}
          castShadow
          receiveShadow
          onClick={(e) => {
            if (useSceneStore.getState().orbitMode) return;
            e.stopPropagation();
            if (e.delta <= 4) {
              select(isSelected ? null : floor.id, isSelected ? null : "floor");
            }
          }}
        >
          <meshStandardMaterial
            color={curveWallColor}
            roughness={0.82}
            metalness={0.04}
            polygonOffset
            polygonOffsetFactor={1}
            polygonOffsetUnits={1}
          />
        </mesh>
      )}
      {isSelected && (
        <>
          <lineSegments
            position={[centerX, elevY - thickness / 2 + 0.012, centerZ]}
            rotation={[0, slabRotYRad, 0]}
            scale={[slabScaleX, 1, 1]}
            geometry={edgesGeo}
            renderOrder={20}
          >
            <lineBasicMaterial color="#7ee85a" depthTest={false} transparent opacity={0.95} />
          </lineSegments>
          {!isCurvedFloor && corners.map(([cx, cz], idx) => (
            <mesh
              key={`floor-corner-${floor.id}-${idx}`}
              ref={(el) => {
                cornerRefs.current[idx] = el;
              }}
              position={[cx, elevY + 0.06, cz]}
            >
              <sphereGeometry args={[0.11, 16, 16]} />
              <meshBasicMaterial color="#7ee85a" />
            </mesh>
          ))}
          {(floor.cutouts || []).map((cut) => {
            const cutCorners: [number, number][] = [
              [-1, -1],
              [1, -1],
              [1, 1],
              [-1, 1],
            ];
            return (
              <group key={`cutout-group-${cut.id}`}>
                <mesh
                  position={[centerX + cut.x, elevY + 0.015, centerZ + cut.z]}
                  rotation={[-Math.PI / 2, 0, 0]}
                  onPointerDown={(e) => {
                    if (useSceneStore.getState().orbitMode) return;
                    if (e.button !== 2) return;
                    e.stopPropagation();
                    commitHistory();
                    const orbit = controls as { enabled?: boolean } | null;
                    if (orbit) orbit.enabled = false;
                    setDraggingObject(true);
                    gl.domElement.style.cursor = "grabbing";
                    const startHit = new THREE.Vector3();
                    if (!e.ray.intersectPlane(slabPlane, startHit)) return;
                    const offX = cut.x - (startHit.x - centerX);
                    const offZ = cut.z - (startHit.z - centerZ);

                    const onMove = (moveEv: PointerEvent) => {
                      const rect = gl.domElement.getBoundingClientRect();
                      ndc.set(
                        ((moveEv.clientX - rect.left) / rect.width) * 2 - 1,
                        -((moveEv.clientY - rect.top) / rect.height) * 2 + 1
                      );
                      raycaster.setFromCamera(ndc, camera);
                      if (Math.abs(raycaster.ray.direction.y) < 0.04) return;
                      if (!raycaster.ray.intersectPlane(slabPlane, hitPoint)) return;
                      const bypass = moveEv.shiftKey || moveEv.altKey;
                      const rawX = hitPoint.x - centerX + offX;
                      const rawZ = hitPoint.z - centerZ + offZ;
                      const hw = width / 2;
                      const hd = depth / 2;
                      const maxX = Math.max(0, hw - cut.width_m / 2 - 0.05);
                      const maxZ = Math.max(0, hd - cut.depth_m / 2 - 0.05);
                      const nx = Math.max(-maxX, Math.min(maxX, snapToGrid(rawX, bypass ? 0.01 : 0.05)));
                      const nz = Math.max(-maxZ, Math.min(maxZ, snapToGrid(rawZ, bypass ? 0.01 : 0.05)));
                      updateFloorById(floor.id, {
                        cutouts: (floor.cutouts || []).map((c) =>
                          c.id === cut.id ? { ...c, x: Number(nx.toFixed(3)), z: Number(nz.toFixed(3)) } : c
                        ),
                      });
                    };

                    const stop = () => {
                      if (orbit) orbit.enabled = true;
                      setDraggingObject(false);
                      gl.domElement.style.cursor = "auto";
                      window.removeEventListener("pointermove", onMove);
                      window.removeEventListener("pointerup", stop);
                      window.removeEventListener("pointercancel", stop);
                    };

                    window.addEventListener("pointermove", onMove);
                    window.addEventListener("pointerup", stop);
                    window.addEventListener("pointercancel", stop);
                  }}
                >
                  <planeGeometry args={[cut.width_m, cut.depth_m]} />
                  <meshBasicMaterial
                    color="#7ee85a"
                    transparent
                    opacity={0.18}
                    side={THREE.DoubleSide}
                    depthWrite={false}
                  />
                </mesh>
                {cutCorners.map(([sx, sz], cIdx) => (
                  <mesh
                    key={`cutout-corner-${cut.id}-${cIdx}`}
                    position={[
                      centerX + cut.x + sx * (cut.width_m / 2),
                      elevY + 0.055,
                      centerZ + cut.z + sz * (cut.depth_m / 2),
                    ]}
                    onPointerDown={(e) => {
                      if (useSceneStore.getState().orbitMode) return;
                      if (e.button !== 0 && e.button !== 2) return;
                      e.stopPropagation();
                      commitHistory();
                      // Anchor opposite corner in floor-local X/Z so only the dragged side moves
                      const anchorX = cut.x - sx * (cut.width_m / 2);
                      const anchorZ = cut.z - sz * (cut.depth_m / 2);
                      const orbit = controls as { enabled?: boolean } | null;
                      if (orbit) orbit.enabled = false;
                      setDraggingObject(true);
                      gl.domElement.style.cursor = "nwse-resize";

                      const onMove = (moveEv: PointerEvent) => {
                        const rect = gl.domElement.getBoundingClientRect();
                        ndc.set(
                          ((moveEv.clientX - rect.left) / rect.width) * 2 - 1,
                          -((moveEv.clientY - rect.top) / rect.height) * 2 + 1
                        );
                        raycaster.setFromCamera(ndc, camera);
                        if (Math.abs(raycaster.ray.direction.y) < 0.04) return;
                        if (!raycaster.ray.intersectPlane(slabPlane, hitPoint)) return;
                        const bypass = moveEv.shiftKey || moveEv.altKey;
                        const hw = width / 2 - 0.05;
                        const hd = depth / 2 - 0.05;
                        const localX = Math.max(-hw, Math.min(hw, snapToGrid(hitPoint.x - centerX, bypass ? 0.01 : 0.05)));
                        const localZ = Math.max(-hd, Math.min(hd, snapToGrid(hitPoint.z - centerZ, bypass ? 0.01 : 0.05)));
                        const nextW = Math.max(0.2, Math.abs(localX - anchorX));
                        const nextD = Math.max(0.2, Math.abs(localZ - anchorZ));
                        const dirX = localX >= anchorX ? 1 : -1;
                        const dirZ = localZ >= anchorZ ? 1 : -1;
                        const nextCx = anchorX + (dirX * nextW) / 2;
                        const nextCz = anchorZ + (dirZ * nextD) / 2;
                        updateFloorById(floor.id, {
                          cutouts: (floor.cutouts || []).map((c) =>
                            c.id === cut.id
                              ? {
                                  ...c,
                                  width_m: Number(nextW.toFixed(3)),
                                  depth_m: Number(nextD.toFixed(3)),
                                  x: Number(nextCx.toFixed(3)),
                                  z: Number(nextCz.toFixed(3)),
                                }
                              : c
                          ),
                        });
                      };

                      const stop = () => {
                        if (orbit) orbit.enabled = true;
                        setDraggingObject(false);
                        gl.domElement.style.cursor = "auto";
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
                    <meshBasicMaterial color="#7ee85a" />
                  </mesh>
                ))}
              </group>
            );
          })}
        </>
      )}
    </group>
  );
}

export function Flooring() {
  const flooring = useSceneStore((s) => s.scene.flooring);
  const floorings = useSceneStore((s) => s.scene.floorings);

  const allFloors = useMemo(() => {
    const list: FlooringConfig[] = [];
    if (flooring) list.push(flooring);
    if (floorings && floorings.length > 0) {
      for (const f of floorings) {
        if (!list.some((existing) => existing.id === f.id)) {
          list.push(f);
        }
      }
    }
    return list.filter((f) => !f.hidden);
  }, [flooring, floorings]);

  // Blank canvas has no flooring until the user explicitly adds one
  if (allFloors.length === 0) return null;

  return (
    <group name="flooring-group">
      {allFloors.map((f) => (
        <FloorSlab key={f.id} floor={f} />
      ))}
    </group>
  );
}
