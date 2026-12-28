"use client";

import React from "react";
import type { TextureTransform } from "@/lib/types";

interface TextureTransformControlsProps {
  label?: string;
  value?: TextureTransform | null;
  onChange: (next: TextureTransform) => void;
  onReset?: () => void;
}

export function TextureTransformControls({
  label = "Texture Transform",
  value,
  onChange,
  onReset,
}: TextureTransformControlsProps) {
  const rot = value?.rotation_deg ?? 0;
  const sx = value?.scale_x ?? 1;
  const sy = value?.scale_y ?? 1;
  const ox = value?.offset_x ?? 0;
  const oy = value?.offset_y ?? 0;
  const variation = value?.variation ?? 0;

  const update = (patch: Partial<TextureTransform>) => {
    onChange({
      rotation_deg: rot,
      scale_x: sx,
      scale_y: sy,
      offset_x: ox,
      offset_y: oy,
      variation,
      ...patch,
    });
  };

  return (
    <div className="space-y-1.5 rounded border border-white/10 bg-black/25 p-2">
      <div className="flex items-center justify-between">
        <span className="text-[9px] font-semibold uppercase tracking-wider text-muted-foreground">
          {label}
        </span>
        <button
          type="button"
          onClick={() =>
            onReset
              ? onReset()
              : onChange({ rotation_deg: 0, scale_x: 1, scale_y: 1, offset_x: 0, offset_y: 0 })
          }
          className="rounded border border-white/15 px-1.5 py-0.5 text-[9px] text-foreground/80 hover:bg-secondary"
        >
          Reset
        </button>
      </div>

      <label className="block space-y-0.5">
        <div className="flex items-center justify-between text-[9px] text-muted-foreground">
          <span>Rotation</span>
          <span>{Math.round(rot)}°</span>
        </div>
        <input
          type="range"
          min={0}
          max={360}
          step={1}
          value={rot}
          onChange={(e) => update({ rotation_deg: Number(e.target.value) })}
          className="w-full accent-[#7ee85a]"
        />
      </label>

      <div className="grid grid-cols-2 gap-1.5">
        <label className="block space-y-0.5">
          <div className="flex items-center justify-between text-[9px] text-muted-foreground">
            <span>Scale X</span>
            <span>{sx.toFixed(2)}×</span>
          </div>
          <input
            type="range"
            min={0.1}
            max={8}
            step={0.05}
            value={sx}
            onChange={(e) => update({ scale_x: Number(e.target.value) })}
            className="w-full accent-[#7ee85a]"
          />
        </label>
        <label className="block space-y-0.5">
          <div className="flex items-center justify-between text-[9px] text-muted-foreground">
            <span>Scale Y</span>
            <span>{sy.toFixed(2)}×</span>
          </div>
          <input
            type="range"
            min={0.1}
            max={8}
            step={0.05}
            value={sy}
            onChange={(e) => update({ scale_y: Number(e.target.value) })}
            className="w-full accent-[#7ee85a]"
          />
        </label>
      </div>

      <div className="grid grid-cols-2 gap-1.5">
        <label className="block space-y-0.5">
          <div className="flex items-center justify-between text-[9px] text-muted-foreground">
            <span>Offset X</span>
            <span>{ox.toFixed(2)}</span>
          </div>
          <input
            type="range"
            min={-1}
            max={1}
            step={0.02}
            value={ox}
            onChange={(e) => update({ offset_x: Number(e.target.value) })}
            className="w-full accent-[#7ee85a]"
          />
        </label>
        <label className="block space-y-0.5">
          <div className="flex items-center justify-between text-[9px] text-muted-foreground">
            <span>Offset Y</span>
            <span>{oy.toFixed(2)}</span>
          </div>
          <input
            type="range"
            min={-1}
            max={1}
            step={0.02}
            value={oy}
            onChange={(e) => update({ offset_y: Number(e.target.value) })}
            className="w-full accent-[#7ee85a]"
          />
        </label>
      </div>
      <label className="block space-y-0.5">
        <div className="flex items-center justify-between text-[9px] text-muted-foreground">
          <span>Variation (Anti-Tile)</span>
          <span>{Math.round(variation * 100)}%</span>
        </div>
        <input
          type="range"
          min={0}
          max={1}
          step={0.05}
          value={variation}
          onChange={(e) => update({ variation: Number(e.target.value) })}
          className="w-full accent-[#7ee85a]"
        />
      </label>
    </div>
  );
}
