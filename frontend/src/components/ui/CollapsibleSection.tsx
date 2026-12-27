"use client";

import React, { useEffect, useState } from "react";
import { ChevronDown } from "lucide-react";

interface CollapsibleSectionProps {
  title: React.ReactNode;
  storageKey?: string;
  persist?: boolean;
  icon?: React.ReactNode;
  defaultOpen?: boolean;
  badge?: React.ReactNode;
  headerAction?: React.ReactNode;
  className?: string;
  children: React.ReactNode;
}

export function CollapsibleSection({
  title,
  storageKey,
  persist = true,
  icon,
  defaultOpen = true,
  badge,
  headerAction,
  className = "",
  children,
}: CollapsibleSectionProps) {
  const key =
    persist
      ? storageKey ||
        (typeof title === "string" ? `roomy_section_${title.toLowerCase().replace(/[^a-z0-9]+/g, "_")}` : undefined)
      : undefined;

  const [open, setOpen] = useState<boolean>(defaultOpen);

  useEffect(() => {
    if (!key || typeof window === "undefined") return;
    try {
      const saved = window.localStorage.getItem(key);
      if (saved === "0") setOpen(false);
      else if (saved === "1") setOpen(true);
    } catch {
      // Ignore storage errors
    }
  }, [key]);

  const toggle = () => {
    setOpen((prev) => {
      const next = !prev;
      if (key && typeof window !== "undefined") {
        try {
          window.localStorage.setItem(key, next ? "1" : "0");
        } catch {
          // Ignore storage errors
        }
      }
      return next;
    });
  };

  return (
    <section className={`rounded-lg border border-white/10 bg-background/40 ${className}`}>
      <div className="flex items-center justify-between gap-2 px-2.5 py-2">
        <button
          type="button"
          onClick={toggle}
          aria-expanded={open}
          className="flex min-w-0 flex-1 items-center gap-1.5 text-left text-[11px] font-semibold uppercase tracking-wider text-foreground/90 transition-colors duration-200 hover:text-[#7ee85a]"
        >
          <ChevronDown
            className={`h-3.5 w-3.5 shrink-0 text-muted-foreground transition-transform duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] ${
              open ? "rotate-0" : "-rotate-90"
            }`}
          />
          {icon && <span className="shrink-0 text-muted-foreground">{icon}</span>}
          <span className="truncate">{title}</span>
          {badge}
        </button>
        {headerAction && <div className="shrink-0">{headerAction}</div>}
      </div>
      <div
        className={`grid transition-[grid-template-rows,opacity] duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] ${
          open ? "grid-rows-[1fr] opacity-100" : "grid-rows-[0fr] opacity-0"
        }`}
      >
        <div className="overflow-hidden">
          <div className="space-y-2 border-t border-white/10 px-2.5 pb-2.5 pt-2">{children}</div>
        </div>
      </div>
    </section>
  );
}
