"use client";

import React, { useEffect, useMemo, useState } from "react";
import * as THREE from "three";
import { resolveAssetUrl } from "@/lib/api";
import type { FlooringConfig, FlooringPattern } from "@/lib/types";
import { useSceneStore } from "@/store/useSceneStore";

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

  const gap = 4;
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
        ctx.fillStyle = shade(baseColor, 0.92 + ((r * 3 + c + 5) % 4) * 0.045);
        ctx.fillRect(c * cw + offset + gap / 2, r * rh + gap / 2, cw - gap, rh - gap);
      }
    }
  } else if (pattern === "herringbone") {
    const step = 64;
    for (let y = -step; y < size + step; y += step) {
      for (let x = -step; x < size + step; x += step) {
        const alt = ((x + y) / step) % 2 === 0;
        ctx.save();
        ctx.translate(x, y);
        ctx.fillStyle = shade(baseColor, alt ? 0.95 : 1.04);
        if (alt) {
          ctx.fillRect(gap / 2, gap / 2, step * 2 - gap, step - gap);
        } else {
          ctx.fillRect(gap / 2, gap / 2, step - gap, step * 2 - gap);
        }
        ctx.restore();
      }
    }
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
        ctx.fillStyle = shade(baseColor, dir > 0 ? 0.93 : 1.05);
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
    const canvas = createPatternCanvas(flooring.pattern, flooring.base_color, flooring.grout_color);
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
  const flooring = useSceneStore((s) => s.scene.flooring);
  const walls = useSceneStore((s) => s.scene.walls);
  const { albedo, normal, roughness } = usePbrTextures(flooring);

  const bounds = useMemo(() => {
    if (walls.length === 0) {
      return { width: 8, depth: 8, centerX: 0, centerZ: 0 };
    }
    let minX = Infinity;
    let maxX = -Infinity;
    let minZ = Infinity;
    let maxZ = -Infinity;
    for (const w of walls) {
      minX = Math.min(minX, w.x1, w.x2);
      maxX = Math.max(maxX, w.x1, w.x2);
      minZ = Math.min(minZ, w.z1, w.z2);
      maxZ = Math.max(maxZ, w.z1, w.z2);
    }
    return {
      width: Math.max(2, maxX - minX + 0.5),
      depth: Math.max(2, maxZ - minZ + 0.5),
      centerX: (minX + maxX) / 2,
      centerZ: (minZ + maxZ) / 2,
    };
  }, [walls]);

  useEffect(() => {
    if (!flooring) return;
    const repeatX = bounds.width / Math.max(0.25, flooring.plank_length_m);
    const repeatY = bounds.depth / Math.max(0.25, flooring.plank_width_m * 4);
    const rotRad = (flooring.rotation_deg * Math.PI) / 180;
    [albedo, normal, roughness].forEach((tex) => {
      if (!tex) return;
      tex.repeat.set(repeatX, repeatY);
      tex.rotation = rotRad;
      tex.center.set(0.5, 0.5);
      tex.needsUpdate = true;
    });
  }, [albedo, normal, roughness, bounds.width, bounds.depth, flooring]);

  // Blank canvas has no flooring until configured
  if (!flooring) return null;

  return (
    <mesh
      name="flooring"
      position={[bounds.centerX, -0.002, bounds.centerZ]}
      rotation={[-Math.PI / 2, 0, 0]}
      receiveShadow
    >
      <planeGeometry args={[bounds.width, bounds.depth]} />
      <meshStandardMaterial
        map={albedo || undefined}
        normalMap={normal || undefined}
        roughnessMap={roughness || undefined}
        color={albedo ? "#ffffff" : flooring.base_color}
        roughness={flooring.roughness}
        metalness={flooring.metalness}
      />
    </mesh>
  );
}
