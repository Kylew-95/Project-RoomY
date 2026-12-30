"use client";

import React, { useEffect } from "react";
import Link from "next/link";

export default function AppError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  useEffect(() => {
    console.error("[RoomY Error Boundary]", error);
  }, [error]);

  return (
    <div className="flex min-h-screen flex-col items-center justify-center bg-[#050505] px-4 text-center text-white">
      <p className="text-lg font-bold tracking-[0.2em]">ROOMY STUDIO</p>
      <h1 className="mt-4 text-xl font-semibold">Something went wrong</h1>
      <p className="mt-2 max-w-md rounded-lg border border-white/10 bg-[#101010] px-4 py-2.5 font-mono text-xs text-amber-200">
        {error?.message || "Unexpected client-side error."}
      </p>
      <div className="mt-6 flex gap-3">
        <button
          type="button"
          onClick={() => reset()}
          className="h-10 rounded-md bg-[#7ee85a] px-5 text-xs font-semibold text-[#000001] hover:bg-[#94f073]"
        >
          Try again
        </button>
        <Link
          href="/"
          className="inline-flex h-10 items-center rounded-md border border-white/20 px-5 text-xs font-medium text-white hover:bg-white/10"
        >
          Go home
        </Link>
      </div>
    </div>
  );
}
