"use client";

import React, { useState } from "react";
import { ChevronDown } from "lucide-react";

interface CollapsibleSectionProps {
  title: React.ReactNode;
  icon?: React.ReactNode;
  defaultOpen?: boolean;
  badge?: React.ReactNode;
  headerAction?: React.ReactNode;
  className?: string;
  children: React.ReactNode;
}

export function CollapsibleSection({
  title,
  icon,
  defaultOpen = true,
  badge,
  headerAction,
  className = "",
  children,
}: CollapsibleSectionProps) {
  const [open, setOpen] = useState(defaultOpen);

  return (
    <section className={`rounded-lg border border-white/10 bg-background/40 ${className}`}>
      <div className="flex items-center justify-between gap-2 px-2.5 py-2">
        <button
          type="button"
          onClick={() => setOpen((v) => !v)}
          aria-expanded={open}
          className="flex min-w-0 flex-1 items-center gap-1.5 text-left text-[11px] font-semibold uppercase tracking-wider text-foreground/90 transition hover:text-[#7ee85a]"
        >
          <ChevronDown
            className={`h-3.5 w-3.5 shrink-0 text-muted-foreground transition-transform duration-200 ${
              open ? "rotate-0" : "-rotate-90"
            }`}
          />
          {icon && <span className="shrink-0 text-muted-foreground">{icon}</span>}
          <span className="truncate">{title}</span>
          {badge}
        </button>
        {headerAction && <div className="shrink-0">{headerAction}</div>}
      </div>
      {open && <div className="space-y-2 border-t border-white/10 px-2.5 pb-2.5 pt-2">{children}</div>}
    </section>
  );
}
