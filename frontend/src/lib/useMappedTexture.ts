"use client";

import { useEffect, useState } from "react";
import * as THREE from "three";
import { resolveAssetUrl } from "@/lib/api";
import type { TextureTransform } from "@/lib/types";

let cachedNoiseMap: THREE.CanvasTexture | null = null;

/** Cached seamless 128×128 organic noise map used to break up tiling repetition. */
export function getVariationNoiseMap(): THREE.CanvasTexture | null {
  if (typeof document === "undefined") return null;
  if (cachedNoiseMap) return cachedNoiseMap;
  const size = 128;
  const canvas = document.createElement("canvas");
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext("2d");
  if (!ctx) return null;
  const img = ctx.createImageData(size, size);
  let seed = 1337;
  const rand = () => {
    seed = (seed * 16807) % 2147483647;
    return (seed - 1) / 2147483646;
  };
  // Coarse 8×8 grid for broad, organic anti-tile patches (not fine TV static)
  const gSize = 8;
  const grid = Array.from({ length: gSize * gSize }, () => rand());
  const sample = (u: number, v: number) => {
    const gx = u * gSize;
    const gy = v * gSize;
    const x0 = Math.floor(gx) % gSize;
    const y0 = Math.floor(gy) % gSize;
    const x1 = (x0 + 1) % gSize;
    const y1 = (y0 + 1) % gSize;
    const fx = gx - Math.floor(gx);
    const fy = gy - Math.floor(gy);
    const sx = fx * fx * (3 - 2 * fx);
    const sy = fy * fy * (3 - 2 * fy);
    const a = grid[y0 * gSize + x0];
    const b = grid[y0 * gSize + x1];
    const c = grid[y1 * gSize + x0];
    const d = grid[y1 * gSize + x1];
    return a + (b - a) * sx + (c - a) * sy + (a - b - c + d) * sx * sy;
  };
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const u = x / size;
      const v = y / size;
      const n = sample(u, v) * 0.7 + sample((u * 2) % 1, (v * 2) % 1) * 0.3;
      const val = Math.round(45 + n * 195);
      const p = (y * size + x) * 4;
      img.data[p] = val;
      img.data[p + 1] = val;
      img.data[p + 2] = val;
      img.data[p + 3] = 255;
    }
  }
  ctx.putImageData(img, 0, 0);
  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(2, 2);
  tex.needsUpdate = true;
  cachedNoiseMap = tex;
  return tex;
}

/**
 * Shared texture loader with universal UV transform support (rotation, scale X/Y, offset X/Y).
 * Used across Walls, Stairs, and Dividers so every item gets consistent texture controls.
 */
export function useMappedTexture(
  url: string | null | undefined,
  transform?: TextureTransform | null
) {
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
        if (cancelled) {
          t.dispose();
          return;
        }
        t.wrapS = THREE.RepeatWrapping;
        t.wrapT = THREE.RepeatWrapping;
        t.colorSpace = THREE.SRGBColorSpace;
        t.center.set(0.5, 0.5);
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

  useEffect(() => {
    if (!tex) return;
    const rotRad = ((transform?.rotation_deg ?? 0) * Math.PI) / 180;
    const sx = Math.max(0.05, transform?.scale_x ?? 1);
    const sy = Math.max(0.05, transform?.scale_y ?? 1);
    const ox = transform?.offset_x ?? 0;
    const oy = transform?.offset_y ?? 0;
    tex.wrapS = THREE.RepeatWrapping;
    tex.wrapT = THREE.RepeatWrapping;
    tex.center.set(0.5, 0.5);
    tex.rotation = rotRad;
    tex.repeat.set(sx, sy);
    tex.offset.set(ox, oy);
    tex.needsUpdate = true;
  }, [
    tex,
    transform?.rotation_deg,
    transform?.scale_x,
    transform?.scale_y,
    transform?.offset_x,
    transform?.offset_y,
  ]);

  return tex;
}
