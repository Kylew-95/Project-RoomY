"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import { ArrowRight } from "lucide-react";

const SLIDES = [
  {
    headline: ["Designing Spaces,", "Shaping Your Home"],
    gradient:
      "radial-gradient(circle at 30% 15%, rgba(139,92,246,0.65) 0%, rgba(76,29,149,0.5) 38%, rgba(24,20,38,0.96) 100%)",
  },
  {
    headline: ["Measure Once,", "Fit Every Piece"],
    gradient:
      "radial-gradient(circle at 75% 20%, rgba(124,106,230,0.68) 0%, rgba(67,56,202,0.45) 42%, rgba(22,19,36,0.97) 100%)",
  },
  {
    headline: ["From Blank Canvas,", "To Live 3D Studio"],
    gradient:
      "radial-gradient(circle at 50% 10%, rgba(167,139,250,0.58) 0%, rgba(88,28,135,0.48) 45%, rgba(20,17,33,0.98) 100%)",
  },
];

function SculptedWaveArt({ slideIndex }: { slideIndex: number }) {
  return (
    <svg
      viewBox="0 0 600 720"
      preserveAspectRatio="xMidYMax slice"
      className="pointer-events-none absolute inset-0 h-full w-full"
      aria-hidden="true"
    >
      <defs>
        <linearGradient id="dune1" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0%" stopColor="#6d5d9e" stopOpacity="0.65" />
          <stop offset="55%" stopColor="#2e2742" stopOpacity="0.92" />
          <stop offset="100%" stopColor="#171324" stopOpacity="1" />
        </linearGradient>
        <linearGradient id="dune2" x1="0" y1="0" x2="0.8" y2="1">
          <stop offset="0%" stopColor="#524675" stopOpacity="0.72" />
          <stop offset="100%" stopColor="#120f1c" stopOpacity="0.98" />
        </linearGradient>
        <linearGradient id="ridgeGlow" x1="0" y1="0" x2="1" y2="0">
          <stop offset="0%" stopColor="#c4b5fd" stopOpacity="0" />
          <stop offset="50%" stopColor="#c4b5fd" stopOpacity="0.28" />
          <stop offset="100%" stopColor="#c4b5fd" stopOpacity="0" />
        </linearGradient>
      </defs>

      {/* Soft atmospheric horizon clouds */}
      <ellipse
        cx={190 + slideIndex * 40}
        cy={210}
        rx={170}
        ry={16}
        fill="#a78bfa"
        fillOpacity="0.14"
      />
      <ellipse
        cx={430 - slideIndex * 35}
        cy={255}
        rx={130}
        ry={11}
        fill="#c4b5fd"
        fillOpacity="0.1"
      />

      {/* Back sculptural dune / architectural sweep */}
      <path
        d="M-40,420 Q160,295 310,360 T640,390 L640,760 L-40,760 Z"
        fill="url(#dune1)"
      />
      {/* Highlight ridge line */}
      <path
        d="M-40,420 Q160,295 310,360 T640,390"
        fill="none"
        stroke="url(#ridgeGlow)"
        strokeWidth="2"
      />
      {/* Foreground shadow sweep */}
      <path
        d="M-40,515 Q210,355 410,490 T640,455 L640,760 L-40,760 Z"
        fill="url(#dune2)"
      />
    </svg>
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

  useEffect(() => {
    const id = window.setInterval(() => {
      setActiveSlide((prev) => (prev + 1) % SLIDES.length);
    }, 5500);
    return () => window.clearInterval(id);
  }, []);

  const current = SLIDES[activeSlide];

  return (
    <div
      className="flex min-h-screen w-full items-center justify-center p-4 sm:p-8"
      style={{
        background:
          "radial-gradient(circle at 20% 20%, #706a8a 0%, #5b5571 45%, #49445e 100%)",
      }}
    >
      <div className="grid w-full max-w-[1040px] grid-cols-1 overflow-hidden rounded-[22px] bg-[#2b2738] p-3 shadow-[0_32px_80px_rgba(15,12,28,0.55)] ring-1 ring-white/10 lg:min-h-[640px] lg:grid-cols-[1.02fr_1fr] lg:p-4">
        {/* Left visual showcase panel */}
        <div
          className="relative flex min-h-[260px] flex-col justify-between overflow-hidden rounded-2xl p-6 text-white transition-all duration-700 sm:p-8 lg:min-h-full"
          style={{ background: current.gradient }}
        >
          <SculptedWaveArt slideIndex={activeSlide} />

          {/* Top bar */}
          <div className="relative z-10 flex items-center justify-between">
            <Link
              href="/"
              className="text-xl font-bold tracking-[0.14em] text-white transition-opacity hover:opacity-85"
            >
              RoomY
            </Link>
            <Link
              href="/"
              className="inline-flex items-center gap-1.5 rounded-full bg-white/15 px-3.5 py-1.5 text-xs font-medium text-white backdrop-blur-md transition-colors hover:bg-white/25"
            >
              Back to website
              <ArrowRight className="h-3.5 w-3.5" />
            </Link>
          </div>

          {/* Bottom headline & carousel dots */}
          <div className="relative z-10 mt-auto pt-16 text-center">
            <h2 className="text-2xl font-medium leading-snug tracking-tight text-white sm:text-[28px]">
              {current.headline[0]}
              <br />
              {current.headline[1]}
            </h2>
            <div className="mt-6 flex items-center justify-center gap-2">
              {SLIDES.map((_, idx) => (
                <button
                  key={idx}
                  type="button"
                  aria-label={`Slide ${idx + 1}`}
                  onClick={() => setActiveSlide(idx)}
                  className={`h-1 rounded-full transition-all duration-300 ${
                    idx === activeSlide ? "w-7 bg-white" : "w-4 bg-white/35 hover:bg-white/60"
                  }`}
                />
              ))}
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
