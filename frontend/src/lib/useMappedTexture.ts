"use client";

import { useEffect, useState } from "react";
import * as THREE from "three";
import { resolveAssetUrl } from "@/lib/api";
import type { TextureTransform } from "@/lib/types";

let cachedNoiseMap: THREE.CanvasTexture | null = null;
let cachedNoiseField: Float32Array | null = null;
const NOISE_SIZE = 128;

function getNoiseField(): Float32Array {
  if (cachedNoiseField) return cachedNoiseField;
  const field = new Float32Array(NOISE_SIZE * NOISE_SIZE);
  let seed = 1337;
  const rand = () => {
    seed = (seed * 16807) % 2147483647;
    return (seed - 1) / 2147483646;
  };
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
  for (let y = 0; y < NOISE_SIZE; y++) {
    for (let x = 0; x < NOISE_SIZE; x++) {
      const u = x / NOISE_SIZE;
      const v = y / NOISE_SIZE;
      // Centered roughly in [-0.5, +0.5]
      field[y * NOISE_SIZE + x] =
        sample(u, v) * 0.7 + sample((u * 2) % 1, (v * 2) % 1) * 0.3 - 0.5;
    }
  }
  cachedNoiseField = field;
  return field;
}

/** Cached seamless 128×128 organic noise map used for roughness/bump breakup. */
export function getVariationNoiseMap(): THREE.CanvasTexture | null {
  if (typeof document === "undefined") return null;
  if (cachedNoiseMap) return cachedNoiseMap;
  const field = getNoiseField();
  const canvas = document.createElement("canvas");
  canvas.width = NOISE_SIZE;
  canvas.height = NOISE_SIZE;
  const ctx = canvas.getContext("2d");
  if (!ctx) return null;
  const img = ctx.createImageData(NOISE_SIZE, NOISE_SIZE);
  for (let i = 0; i < NOISE_SIZE * NOISE_SIZE; i++) {
    const val = Math.round(128 + field[i] * 210);
    const p = i * 4;
    img.data[p] = Math.max(0, Math.min(255, val));
    img.data[p + 1] = Math.max(0, Math.min(255, val));
    img.data[p + 2] = Math.max(0, Math.min(255, val));
    img.data[p + 3] = 255;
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
 * Shared texture loader with universal UV transform support (rotation, scale X/Y, offset X/Y)
 * and REAL albedo anti-tile Variation (bakes seamless low-frequency brightness/color clouds
 * directly into the diffuse map so it is clearly visible on carpet, wood, brick, walls, and floors).
 */
export function useMappedTexture(
  url: string | null | undefined,
  transform?: TextureTransform | null
) {
  const [baseImg, setBaseImg] = useState<HTMLImageElement | null>(null);
  const [tex, setTex] = useState<THREE.Texture | null>(null);

  useEffect(() => {
    if (!url) {
      setBaseImg(null);
      setTex(null);
      return;
    }
    const resolved = resolveAssetUrl(url);
    if (!resolved) {
      setBaseImg(null);
      setTex(null);
      return;
    }
    let cancelled = false;
    const img = new Image();
    img.crossOrigin = "anonymous";
    img.onload = () => {
      if (!cancelled) setBaseImg(img);
    };
    img.onerror = () => {
      if (!cancelled) {
        setBaseImg(null);
        setTex(null);
      }
    };
    img.src = resolved;
    return () => {
      cancelled = true;
    };
  }, [url]);

  const variationStep = Math.round(Math.max(0, Math.min(1, transform?.variation ?? 0)) * 20) / 20;

  useEffect(() => {
    if (!baseImg) {
      setTex(null);
      return;
    }
    const canvas = document.createElement("canvas");
    const w = Math.min(512, baseImg.naturalWidth || 512);
    const h = Math.min(512, baseImg.naturalHeight || 512);
    canvas.width = w;
    canvas.height = h;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    ctx.drawImage(baseImg, 0, 0, w, h);

    if (variationStep > 0) {
      try {
        const field = getNoiseField();
        const imgData = ctx.getImageData(0, 0, w, h);
        const data = imgData.data;
        const strength = variationStep * 0.65;
        for (let y = 0; y < h; y++) {
          const ny = Math.floor((y / h) * NOISE_SIZE) % NOISE_SIZE;
          for (let x = 0; x < w; x++) {
            const nx = Math.floor((x / w) * NOISE_SIZE) % NOISE_SIZE;
            const n = field[ny * NOISE_SIZE + nx];
            // Pure neutral brightness modulation (NO unwanted color tint)
            const mult = 1 + n * strength;
            const p = (y * w + x) * 4;
            data[p] = Math.max(0, Math.min(255, data[p] * mult));
            data[p + 1] = Math.max(0, Math.min(255, data[p + 1] * mult));
            data[p + 2] = Math.max(0, Math.min(255, data[p + 2] * mult));
          }
        }
        ctx.putImageData(imgData, 0, 0);
      } catch {
        // Cross-origin tainted canvas fallback: leave raw texture unmodified
      }
    }

    const nextTex = new THREE.CanvasTexture(canvas);
    nextTex.wrapS = THREE.RepeatWrapping;
    nextTex.wrapT = THREE.RepeatWrapping;
    nextTex.colorSpace = THREE.SRGBColorSpace;
    nextTex.center.set(0.5, 0.5);
    nextTex.rotation = ((transform?.rotation_deg ?? 0) * Math.PI) / 180;
    nextTex.repeat.set(Math.max(0.05, transform?.scale_x ?? 1), Math.max(0.05, transform?.scale_y ?? 1));
    nextTex.offset.set(transform?.offset_x ?? 0, transform?.offset_y ?? 0);
    nextTex.needsUpdate = true;
    setTex(nextTex);

    return () => {
      nextTex.dispose();
    };
  }, [baseImg, variationStep]);

  useEffect(() => {
    if (!tex) return;
    tex.wrapS = THREE.RepeatWrapping;
    tex.wrapT = THREE.RepeatWrapping;
    tex.center.set(0.5, 0.5);
    tex.rotation = ((transform?.rotation_deg ?? 0) * Math.PI) / 180;
    tex.repeat.set(Math.max(0.05, transform?.scale_x ?? 1), Math.max(0.05, transform?.scale_y ?? 1));
    tex.offset.set(transform?.offset_x ?? 0, transform?.offset_y ?? 0);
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
