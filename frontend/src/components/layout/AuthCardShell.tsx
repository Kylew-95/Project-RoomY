"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import { ArrowRight } from "lucide-react";

const EASE_OUT = "cubic-bezier(0.22, 1, 0.36, 1)";

const SLIDES = [
  {
    headline: ["Design Real-World Spaces,", "Before You Move a Wall"],
    gradient:
      "radial-gradient(circle at 24% 18%, rgba(255,255,255,0.08) 0%, rgba(22,22,22,0.92) 45%, rgba(5,5,5,0.99) 100%)",
    driftX: "0%",
  },
  {
    headline: ["Upload a Floorplan,", "Step Inside in 3D"],
    gradient:
      "radial-gradient(circle at 78% 22%, rgba(255,255,255,0.07) 0%, rgba(18,18,18,0.93) 46%, rgba(4,4,4,0.99) 100%)",
    driftX: "-6%",
  },
  {
    headline: ["Swap Flooring & Furniture,", "Verified to the Millimeter"],
    gradient:
      "radial-gradient(circle at 50% 14%, rgba(126,232,90,0.12) 0%, rgba(18,18,18,0.94) 48%, rgba(5,5,5,0.99) 100%)",
    driftX: "5%",
  },
];

function TileGridOverlay({ driftX }: { driftX: string }) {
  return (
    <div className="pointer-events-none absolute inset-0 overflow-hidden" aria-hidden="true">
      {/* Subtle architectural dot matrix */}
      <div
        className="absolute inset-0 opacity-25"
        style={{
          backgroundImage: "radial-gradient(rgba(255,255,255,0.28) 1px, transparent 1px)",
          backgroundSize: "30px 30px",
        }}
      />
      {/* Drifting blueprint floorplan lines */}
      <div
        className="absolute inset-y-0 -left-[10%] flex w-[120%] items-center justify-center gap-5"
        style={{
          transform: `translate3d(${driftX}, 0, 0)`,
          transition: `transform 1100ms ${EASE_OUT}`,
          willChange: "transform",
        }}
      >
        <div className="flex h-28 w-36 -translate-y-8 flex-col justify-between rounded-xl border border-white/15 bg-white/[0.06] p-3.5 backdrop-blur-sm">
          <span className="font-mono text-[10px] text-white/50">01 / FIT</span>
          <span className="text-xs font-medium text-white/90">Exact Scale</span>
        </div>
        <div className="flex h-32 w-40 translate-y-6 flex-col justify-between rounded-xl bg-[#7ee85a]/90 p-3.5 text-[#000001] shadow-xl">
          <span className="font-mono text-[10px] font-semibold opacity-70">02 / PBR</span>
          <span className="text-xs font-bold">Live Flooring</span>
        </div>
      </div>
    </div>
  );
}

export function GoogleIcon() {
  return (
    <svg className="h-4 w-4" viewBox="0 0 24 24" aria-hidden="true">
      <path
        fill="#4285F4"
        d="M23.49 12.27c0-.79-.07-1.54-.19-2.27H12v4.51h6.47c-.29 1.48-1.14 2.73-2.4 3.58v3h3.86c2.26-2.09 3.56-5.17 3.56-8.82z"
      />
      <path
        fill="#34A853"
        d="M12 24c3.24 0 5.95-1.08 7.93-2.91l-3.86-3c-1.08.72-2.45 1.16-4.07 1.16-3.13 0-5.78-2.11-6.73-4.96H1.29v3.09C3.26 21.3 7.31 24 12 24z"
      />
      <path
        fill="#FBBC05"
        d="M5.27 14.29c-.25-.72-.38-1.49-.38-2.29s.14-1.57.38-2.29V6.62H1.29C.47 8.24 0 10.06 0 12s.47 3.76 1.29 5.38l3.98-3.09z"
      />
      <path
        fill="#EA4335"
        d="M12 4.75c1.77 0 3.35.61 4.6 1.8l3.42-3.42C17.95 1.19 15.24 0 12 0 7.31 0 3.26 2.7 1.29 6.62l3.98 3.09c.95-2.85 3.6-4.96 6.73-4.96z"
      />
    </svg>
  );
}

export function AppleIcon() {
  return (
    <svg className="h-4 w-4 fill-current" viewBox="0 0 24 24" aria-hidden="true">
      <path d="M16.365 1.43c0 1.14-.493 2.27-1.177 3.08-.744.9-1.99 1.57-2.987 1.57-.12 0-.23-.02-.3-.03-.01-.06-.04-.22-.04-.39 0-1.15.572-2.27 1.206-2.98.804-.94 2.142-1.64 3.248-1.68.03.13.05.28.05.43zm4.565 15.71c-.03.07-.463 1.58-1.518 3.12-.945 1.34-1.94 2.71-3.43 2.71-1.517 0-1.9-.88-3.63-.88-1.698 0-2.302.91-3.67.91-1.377 0-2.332-1.26-3.428-2.8-1.287-1.82-2.323-4.63-2.323-7.28 0-4.28 2.797-6.55 5.552-6.55 1.448 0 2.675.95 3.6.95.865 0 2.222-1.01 3.902-1.01.613 0 2.886.06 4.374 2.19-.13.09-2.383 1.37-2.383 4.19 0 3.26 2.854 4.42 2.955 4.45z" />
    </svg>
  );
}

export function AuthCardShell({ children }: { children: React.ReactNode }) {
  const [activeSlide, setActiveSlide] = useState(0);
  const [paused, setPaused] = useState(false);

  useEffect(() => {
    if (paused) return;
    const id = window.setInterval(() => {
      setActiveSlide((prev) => (prev + 1) % SLIDES.length);
    }, 5200);
    return () => window.clearInterval(id);
  }, [paused]);

  const current = SLIDES[activeSlide];

  return (
    <div
      className="flex min-h-screen w-full items-center justify-center p-4 sm:p-8"
      style={{
        background:
          "radial-gradient(circle at 20% 20%, #141414 0%, #090909 55%, #020202 100%)",
      }}
    >
      <div className="grid w-full max-w-[1040px] grid-cols-1 overflow-hidden rounded-xl bg-[#0e0e0e] p-3 shadow-[0_32px_80px_rgba(0,0,0,0.75)] ring-1 ring-white/10 lg:min-h-[640px] lg:grid-cols-[1.02fr_1fr] lg:p-4">
        {/* Left visual showcase panel */}
        <div
          className="relative flex min-h-[280px] flex-col justify-between overflow-hidden rounded-lg p-6 text-white sm:p-8 lg:min-h-full"
          onMouseEnter={() => setPaused(true)}
          onMouseLeave={() => setPaused(false)}
        >
          {SLIDES.map((slide, idx) => (
            <div
              key={idx}
              className="pointer-events-none absolute inset-0"
              style={{
                background: slide.gradient,
                opacity: idx === activeSlide ? 1 : 0,
                transition: `opacity 900ms ${EASE_OUT}`,
              }}
            />
          ))}

          <TileGridOverlay driftX={current.driftX} />

          {/* Top bar */}
          <div className="relative z-10 flex items-center justify-between">
            <Link
              href="/"
              className="text-lg font-bold tracking-[0.18em] text-white transition-opacity hover:opacity-85"
            >
              ROOMY STUDIO
            </Link>
            <Link
              href="/"
              className="inline-flex items-center gap-1.5 rounded-sm border border-white/20 bg-white/10 px-3 py-1.5 text-xs font-medium text-white backdrop-blur-md transition-colors hover:bg-white/20"
            >
              Back to site
              <ArrowRight className="h-3.5 w-3.5" />
            </Link>
          </div>

          {/* Smooth ease-out sliding headline stack */}
          <div className="relative z-10 mt-auto pt-16 text-center">
            <div className="relative h-[4.4rem] overflow-hidden sm:h-[4.9rem]">
              {SLIDES.map((slide, idx) => {
                const isActive = idx === activeSlide;
                const offsetY = isActive ? "0%" : idx < activeSlide ? "-45%" : "45%";
                return (
                  <h2
                    key={idx}
                    className="absolute inset-x-0 top-0 text-2xl font-medium leading-snug tracking-tight text-white sm:text-[26px]"
                    style={{
                      opacity: isActive ? 1 : 0,
                      transform: `translate3d(0, ${offsetY}, 0)`,
                      transition: `transform 750ms ${EASE_OUT}, opacity 600ms ${EASE_OUT}`,
                      willChange: "transform, opacity",
                    }}
                  >
                    {slide.headline[0]}
                    <br />
                    {slide.headline[1]}
                  </h2>
                );
              })}
            </div>

            <div className="mt-4 flex items-center justify-center gap-2">
              {SLIDES.map((_, idx) => {
                const isActive = idx === activeSlide;
                return (
                  <button
                    key={idx}
                    type="button"
                    aria-label={`Slide ${idx + 1}`}
                    onClick={() => setActiveSlide(idx)}
                    className="h-1 rounded-full"
                    style={{
                      width: isActive ? "28px" : "14px",
                      backgroundColor: isActive ? "#7ee85a" : "rgba(255,255,255,0.3)",
                      transition: `width 700ms ${EASE_OUT}, background-color 500ms ${EASE_OUT}`,
                    }}
                  />
                );
              })}
            </div>
          </div>
        </div>

        {/* Right form panel */}
        <div className="flex flex-col justify-center px-5 py-8 sm:px-10 lg:px-12 lg:py-10">
          {children}
        </div>
      </div>
    </div>
  );
}
