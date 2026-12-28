"use client";

import { useEffect, useState } from "react";
import * as THREE from "three";
import { resolveAssetUrl } from "@/lib/api";
import type { TextureTransform } from "@/lib/types";

let cachedNoiseMap: THREE.CanvasTexture | null = null;

/** Cached seamless 128×128 grayscale noise map used to break up tiling repetition. */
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
  for (let i = 0; i < size * size; i++) {
    const v = Math.round(105 + rand() * 55);
    const p = i * 4;
    img.data[p] = v;
    img.data[p + 1] = v;
    img.data[p + 2] = v;
    img.data[p + 3] = 255;
  }
  ctx.putImageData(img, 0, 0);
  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(3, 3);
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
