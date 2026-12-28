"use client";

import { useEffect, useState } from "react";
import * as THREE from "three";
import { resolveAssetUrl } from "@/lib/api";
import type { TextureTransform } from "@/lib/types";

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
