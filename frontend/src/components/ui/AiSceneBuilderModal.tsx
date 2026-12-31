/**
 * AI Prompt & Blueprint to 3D Scene Builder modal.
 *
 * Calls `POST /api/ai/build-scene` with a text prompt and/or uploaded 2D
 * floorplan/blueprint image, then inserts the returned walls, floors/roofs,
 * and parametric 3D elements either instantaneously or as a sequential
 * timelapse animation ideal for recording showcase videos and ads.
 */

"use client";

import React, { useRef, useState } from "react";
import { ChevronDown, ImagePlus, Play, Settings2, Sparkles, X } from "lucide-react";
import { api } from "@/lib/api";
import { useSceneStore } from "@/store/useSceneStore";
import type { FlooringConfig, FurnitureItem, Wall } from "@/lib/types";

interface AiSceneBuilderModalProps {
  open: boolean;
  onClose: () => void;
}

const SAMPLE_PROMPTS = [
  "Sistine Chapel grand hall with tall arched windows, stone columns, and vaulted roof",
  "Modern London flat with a curved glass bay window, oak herringbone floor, and slate roof",
  "Mediterranean villa courtyard with cobblestone patio, terracotta roof canopy, and arched doorway",
];

/** Sleep helper used to pace sequential timelapse scene insertions. */
function delay(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

/** Renders the AI Scene Builder modal and orchestrates optional timelapse playback. */
export function AiSceneBuilderModal({ open, onClose }: AiSceneBuilderModalProps) {
  const fileRef = useRef<HTMLInputElement | null>(null);
  const [prompt, setPrompt] = useState("");
  const [blueprintFile, setBlueprintFile] = useState<File | null>(null);
  const [timelapse, setTimelapse] = useState(true);
  const [stepMs, setStepMs] = useState(180);
  const [replaceScene, setReplaceScene] = useState(true);
  const [optionsOpen, setOptionsOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [progressMsg, setProgressMsg] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  if (!open) return null;

  /** Submit the prompt/blueprint to the backend and populate the 3D scene store. */
  const handleGenerate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!prompt.trim() && !blueprintFile) {
      setErrorMsg("Enter a prompt or attach a floorplan/blueprint image.");
      return;
    }

    setBusy(true);
    setErrorMsg(null);
    setProgressMsg("Generating 3D architecture with Gemini...");

    try {
      const res = await api.buildSceneWithAI(prompt.trim(), blueprintFile);
      if (res.status !== "completed" || !res.scene) {
        setErrorMsg(res.message || "AI Scene Builder is not configured yet.");
        setProgressMsg(null);
        setBusy(false);
        return;
      }

      const { walls, floorings, furniture } = res.scene;
      const store = useSceneStore.getState();

      if (replaceScene) {
        store.resetScene();
      }

      const steps: Array<{ label: string; run: () => void }> = [];
      walls.forEach((w: Wall) => {
        steps.push({ label: `Placing ${w.name || "wall"}...`, run: () => useSceneStore.getState().addWall(w) });
      });
      floorings.forEach((fl: FlooringConfig) => {
        steps.push({ label: `Laying ${fl.name || "floor/roof"}...`, run: () => useSceneStore.getState().addExtraFloor(fl) });
      });
      furniture.forEach((item: FurnitureItem) => {
        steps.push({ label: `Adding ${item.name || "element"}...`, run: () => useSceneStore.getState().addFurniture(item) });
      });

      if (timelapse && steps.length > 0) {
        // Close the modal first so the user can watch/record the live 3D timelapse unobstructed
        onClose();
        for (const step of steps) {
          step.run();
          await delay(stepMs);
        }
      } else {
        steps.forEach((step) => step.run());
        setProgressMsg(`Done: ${walls.length} walls, ${floorings.length} floors/roofs, ${furniture.length} blocks.`);
        onClose();
      }
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "Failed to generate 3D scene.");
    } finally {
      setBusy(false);
      setProgressMsg(null);
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="AI 3D Scene Builder"
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-sm"
    >
      <div className="w-full max-w-lg rounded-2xl border border-white/15 bg-[#0e0e0e] p-6 text-white shadow-2xl">
        <div className="flex items-start justify-between gap-3 border-b border-white/10 pb-4">
          <div className="flex items-center gap-2.5">
            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-[#7ee85a]/15 text-[#7ee85a]">
              <Sparkles className="h-4 w-4" />
            </div>
            <div>
              <h2 className="text-base font-semibold">AI Scene Builder</h2>
              <p className="text-[11px] text-white/55">
                Build a 3D scene from a prompt or blueprint using RoomY&apos;s materials.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close AI Scene Builder"
            className="rounded-md p-1 text-white/50 transition hover:bg-white/10 hover:text-white"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <form onSubmit={handleGenerate} className="mt-4 space-y-4">
          <div className="space-y-1.5">
            <label htmlFor="aiPrompt" className="text-xs font-medium text-white/80">
              Describe what to build
            </label>
            <textarea
              id="aiPrompt"
              rows={3}
              value={prompt}
              onChange={(e) => setPrompt(e.target.value)}
              placeholder="e.g. Create a grand hall with arched windows, stone columns, oak herringbone floor, and a slate roof..."
              className="w-full rounded-lg border border-white/15 bg-[#151515] p-3 text-sm text-white placeholder-white/35 outline-none transition focus:border-[#7ee85a]"
            />
          </div>

          <div className="flex flex-wrap gap-1.5">
            {SAMPLE_PROMPTS.map((sample) => (
              <button
                key={sample}
                type="button"
                onClick={() => setPrompt(sample)}
                className="rounded-full border border-white/10 bg-white/5 px-2.5 py-1 text-[10px] text-white/65 transition hover:border-[#7ee85a]/40 hover:text-white"
              >
                {sample.slice(0, 34)}…
              </button>
            ))}
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-white/10 bg-[#141414] px-3.5 py-2.5">
            <div className="flex items-center gap-2 text-xs text-white/75">
              <ImagePlus className="h-4 w-4 text-[#7ee85a]" />
              <span className="truncate max-w-[230px]">
                {blueprintFile ? blueprintFile.name : "Optional: attach 2D floorplan / blueprint"}
              </span>
            </div>
            <div className="flex items-center gap-2">
              {blueprintFile && (
                <button
                  type="button"
                  onClick={() => setBlueprintFile(null)}
                  className="text-[11px] text-white/50 hover:text-white"
                >
                  Clear
                </button>
              )}
              <button
                type="button"
                onClick={() => fileRef.current?.click()}
                className="rounded-md border border-white/15 px-2.5 py-1 text-[11px] font-medium text-white transition hover:bg-white/10"
              >
                Choose image
              </button>
            </div>
            <input
              ref={fileRef}
              type="file"
              accept="image/*"
              className="hidden"
              onChange={(e) => setBlueprintFile(e.target.files?.[0] || null)}
            />
          </div>

          <div className="rounded-xl border border-white/10 bg-[#141414]">
            <button
              type="button"
              onClick={() => setOptionsOpen((v) => !v)}
              aria-expanded={optionsOpen}
              className="flex w-full items-center justify-between px-3.5 py-2.5 text-xs font-medium text-white/80 transition hover:text-white"
            >
              <span className="flex items-center gap-2">
                <Settings2 className="h-3.5 w-3.5 text-[#7ee85a]" />
                Options
              </span>
              <ChevronDown
                className={`h-4 w-4 text-white/50 transition-transform ${optionsOpen ? "rotate-180" : ""}`}
              />
            </button>

            {optionsOpen && (
              <div className="grid gap-3 border-t border-white/10 p-3.5 text-xs sm:grid-cols-2">
                <label className="flex cursor-pointer items-center gap-2 text-white/80">
                  <input
                    type="checkbox"
                    checked={timelapse}
                    onChange={(e) => setTimelapse(e.target.checked)}
                    className="h-4 w-4 accent-[#7ee85a]"
                  />
                  <span>Timelapse build animation</span>
                </label>
                <label className="flex cursor-pointer items-center gap-2 text-white/80">
                  <input
                    type="checkbox"
                    checked={replaceScene}
                    onChange={(e) => setReplaceScene(e.target.checked)}
                    className="h-4 w-4 accent-[#7ee85a]"
                  />
                  <span>Replace current canvas</span>
                </label>
                {timelapse && (
                  <div className="flex items-center justify-between gap-3 sm:col-span-2">
                    <span className="text-[11px] text-white/55">Step speed ({stepMs} ms/piece)</span>
                    <input
                      type="range"
                      min={60}
                      max={500}
                      step={20}
                      value={stepMs}
                      onChange={(e) => setStepMs(Number(e.target.value))}
                      className="w-40 accent-[#7ee85a]"
                    />
                  </div>
                )}
              </div>
            )}
          </div>

          {errorMsg && (
            <div className="rounded-lg border border-rose-400/40 bg-rose-500/10 px-3 py-2 text-xs text-rose-200">
              {errorMsg}
            </div>
          )}
          {progressMsg && (
            <div className="rounded-lg border border-[#7ee85a]/30 bg-[#7ee85a]/10 px-3 py-2 text-xs text-[#7ee85a]">
              {progressMsg}
            </div>
          )}

          <div className="flex items-center justify-end gap-2 pt-1">
            <button
              type="button"
              onClick={onClose}
              className="h-9 rounded-lg border border-white/15 px-4 text-xs font-medium text-white/80 transition hover:bg-white/10"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={busy}
              className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-[#7ee85a] px-4 text-xs font-semibold text-[#000001] transition hover:bg-[#94f073] disabled:opacity-50"
            >
              <Play className="h-3.5 w-3.5" />
              {busy ? "Building..." : "Generate Scene"}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
