"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import { ArrowRight, Layers, Plus, Ruler, ScanLine, Sofa, Video } from "lucide-react";

const EASE_OUT = "cubic-bezier(0.22, 1, 0.36, 1)";

const HERO_BACKDROPS = [
  "linear-gradient(125deg, #050505 0%, #111111 40%, #1c1c1c 70%, #050505 100%)",
  "linear-gradient(125deg, #070707 0%, #141414 42%, #202020 72%, #050505 100%)",
  "linear-gradient(125deg, #040404 0%, #101010 38%, #191919 68%, #070707 100%)",
];

const FEATURE_LIST = [
  {
    icon: Ruler,
    title: "Exact Fit Calibration",
    description:
      "Auto-scale from reference objects (±5–15% margin) or lock verified millimeter measurements for clearance checks.",
  },
  {
    icon: Layers,
    title: "Live PBR Flooring",
    description:
      "Upload any swatch or URL to generate seamless albedo, normal, and roughness maps across five laying patterns.",
  },
  {
    icon: Sofa,
    title: "URL-to-Furniture",
    description:
      "Extract product dimensions, images, and pricing straight from retail links and place scaled 3D items in seconds.",
  },
  {
    icon: ScanLine,
    title: "Floorplan & Photo Vision",
    description:
      "Connect Vision LLM, metric depth, and SAM 2.1 pipelines to reconstruct real spaces directly onto your blank canvas.",
  },
  {
    icon: Video,
    title: "Walkthrough Video Jobs",
    description:
      "Upload .mp4 or .mov walkthroughs with async polling for VGGT, MASt3R-SLAM, and SpatialLM reconstruction.",
  },
];

export default function HomePage() {
  const [sceneIdx, setSceneIdx] = useState(0);

  useEffect(() => {
    const id = window.setInterval(() => {
      setSceneIdx((prev) => (prev + 1) % HERO_BACKDROPS.length);
    }, 5200);
    return () => window.clearInterval(id);
  }, []);

  return (
    <div className="flex flex-col bg-[#050505] text-white">
      {/* Editorial Hero matching reference video */}
      <section className="relative overflow-hidden border-b border-white/10">
        <div className="mx-auto max-w-[1440px] px-4 pt-16 text-center sm:px-6 lg:pt-20">
          <p className="text-[11px] font-medium uppercase tracking-[0.28em] text-[#b4ccb9]/80">
            Measure Real Spaces · Build In 3D
          </p>
          <h1 className="mx-auto mt-4 max-w-4xl text-4xl font-normal leading-[1.08] tracking-tight text-white sm:text-5xl lg:text-6xl">
            Design Real-World Spaces
            <br />
            &amp; 3D Room Solutions
          </h1>
          <div className="mt-7 flex flex-wrap items-center justify-center gap-3">
            <Link
              href="/auth/signup"
              className="inline-flex h-11 items-center gap-2 rounded-sm bg-[#7ee85a] px-6 text-xs font-semibold uppercase tracking-wider text-[#0c1714] transition hover:bg-[#94f073]"
            >
              Open Blank Studio
              <ArrowRight className="h-4 w-4" />
            </Link>
            <Link
              href="/dashboard"
              className="inline-flex h-11 items-center gap-2 rounded-sm border border-white/20 bg-white/5 px-6 text-xs font-medium uppercase tracking-wider text-white transition hover:bg-white/10"
            >
              View Dashboard
            </Link>
          </div>
        </div>

        {/* Signature architectural tile-grid mosaic with floating sage/lime tiles */}
        <div className="relative mt-14 h-[360px] w-full overflow-hidden border-t border-white/15 sm:h-[430px] lg:h-[480px]">
          {HERO_BACKDROPS.map((bg, idx) => (
            <div
              key={idx}
              className="absolute inset-0"
              style={{
                background: bg,
                opacity: idx === sceneIdx ? 1 : 0,
                transition: `opacity 1200ms ${EASE_OUT}`,
              }}
            />
          ))}

          {/* Atmospheric radial light sweeps */}
          <div
            className="pointer-events-none absolute -left-[10%] top-[15%] h-80 w-[60%] rounded-full bg-[#7ee85a]/10 blur-[100px]"
            style={{
              transform: `translate3d(${sceneIdx * 12}%, 0, 0)`,
              transition: `transform 1400ms ${EASE_OUT}`,
            }}
          />
          <div
            className="pointer-events-none absolute -right-[5%] bottom-[10%] h-72 w-[50%] rounded-full bg-[#d2e6d1]/10 blur-[90px]"
            style={{
              transform: `translate3d(-${sceneIdx * 10}%, 0, 0)`,
              transition: `transform 1400ms ${EASE_OUT}`,
            }}
          />

          {/* Hairline tile grid overlay */}
          <div
            className="relative grid h-full w-full grid-cols-3 grid-rows-3 sm:grid-cols-5 lg:grid-cols-7"
            style={{
              backgroundImage:
                "linear-gradient(to right, rgba(255,255,255,0.12) 1px, transparent 1px), linear-gradient(to bottom, rgba(255,255,255,0.12) 1px, transparent 1px)",
              backgroundSize: "calc(100% / 7) calc(100% / 3)",
            }}
          >
            {/* Subtle dimmed architectural cells */}
            <div className="col-start-1 row-start-1 hidden bg-[#050505]/45 lg:block" />
            <div className="col-start-4 row-start-1 hidden bg-[#050505]/30 lg:block" />
            <div className="col-start-7 row-start-2 hidden bg-[#050505]/40 lg:block" />
            <div className="col-start-2 row-start-3 hidden bg-[#050505]/50 lg:block" />

            {/* Floating Tile 1 — Soft Sage */}
            <div
              className="group relative col-start-1 row-start-1 flex flex-col justify-between bg-[#d2e6d1]/90 p-4 text-[#0c1714] backdrop-blur-sm transition-transform hover:-translate-y-0.5 sm:col-start-2 lg:col-start-2"
              style={{ transition: `transform 500ms ${EASE_OUT}` }}
            >
              <Plus className="ml-auto h-4 w-4 opacity-60 transition-transform group-hover:rotate-90" />
              <span className="text-sm font-medium leading-tight sm:text-base">
                Precision
                <br />
                Scaling
              </span>
            </div>

            {/* Floating Tile 2 — Signature Electric Lime */}
            <div
              className="group relative col-start-2 row-start-3 flex flex-col justify-between bg-[#7ee85a] p-4 text-[#0c1714] transition-transform hover:-translate-y-0.5 sm:col-start-3 lg:col-start-3"
              style={{ transition: `transform 500ms ${EASE_OUT}` }}
            >
              <Plus className="ml-auto h-4 w-4 opacity-70 transition-transform group-hover:rotate-90" />
              <span className="text-sm font-semibold leading-tight sm:text-base">
                Live PBR
                <br />
                Flooring
              </span>
            </div>

            {/* Floating Tile 3 — Soft Sage */}
            <div
              className="group relative col-start-3 row-start-2 flex flex-col justify-between bg-[#d2e6d1]/88 p-4 text-[#0c1714] backdrop-blur-sm transition-transform hover:-translate-y-0.5 sm:col-start-4 lg:col-start-5"
              style={{ transition: `transform 500ms ${EASE_OUT}` }}
            >
              <Plus className="ml-auto h-4 w-4 opacity-60 transition-transform group-hover:rotate-90" />
              <span className="text-sm font-medium leading-tight sm:text-base">
                URL-to-3D
                <br />
                Importing
              </span>
            </div>
          </div>

          {/* Subtle scene selector ticks */}
          <div className="absolute bottom-4 right-5 flex items-center gap-1.5">
            {HERO_BACKDROPS.map((_, idx) => (
              <button
                key={idx}
                type="button"
                aria-label={`Highlight ${idx + 1}`}
                onClick={() => setSceneIdx(idx)}
                className="h-1"
                style={{
                  width: idx === sceneIdx ? "28px" : "14px",
                  backgroundColor: idx === sceneIdx ? "#7ee85a" : "rgba(255,255,255,0.3)",
                  transition: `width 600ms ${EASE_OUT}, background-color 400ms ${EASE_OUT}`,
                }}
              />
            ))}
          </div>
        </div>
      </section>

      {/* Capabilities grid */}
      <section className="mx-auto w-full max-w-[1440px] px-4 py-20 sm:px-6 lg:px-10">
        <div className="mb-12 flex flex-col justify-between gap-4 border-b border-white/10 pb-8 md:flex-row md:items-end">
          <div>
            <p className="text-[11px] font-medium uppercase tracking-[0.26em] text-[#7ee85a]">
              Capabilities
            </p>
            <h2 className="mt-2 text-2xl font-normal tracking-tight text-white sm:text-3xl">
              Engineered for real-world accuracy
            </h2>
          </div>
          <p className="max-w-md text-sm text-white/60">
            Every project starts on a clean blank canvas in real-world meters — no hardcoded demo geometry, no
            guessed dimensions.
          </p>
        </div>

        <div className="grid gap-px bg-white/10 sm:grid-cols-2 lg:grid-cols-3">
          {FEATURE_LIST.map(({ icon: Icon, title, description }) => (
            <div
              key={title}
              className="group flex flex-col justify-between bg-[#0b0b0b] p-7 transition-colors hover:bg-[#141414]"
            >
              <div>
                <div className="mb-5 flex h-10 w-10 items-center justify-center rounded-sm border border-[#7ee85a]/30 bg-[#7ee85a]/10 text-[#7ee85a]">
                  <Icon className="h-5 w-5" />
                </div>
                <h3 className="text-lg font-medium text-white">{title}</h3>
                <p className="mt-2 text-sm leading-relaxed text-white/60">{description}</p>
              </div>
            </div>
          ))}
          <Link
            href="/auth/signup"
            className="flex flex-col justify-between bg-[#7ee85a] p-7 text-[#0c1714] transition hover:bg-[#94f073]"
          >
            <Plus className="ml-auto h-6 w-6 opacity-75" />
            <div>
              <h3 className="text-xl font-semibold">Start your first room</h3>
              <p className="mt-1 text-sm text-[#0c1714]/80">
                Create an account and open the blank-canvas 3D studio.
              </p>
            </div>
          </Link>
        </div>
      </section>
    </div>
  );
}
