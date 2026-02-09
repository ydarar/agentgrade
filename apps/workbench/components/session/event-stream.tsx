"use client";

import { useMemo, useState } from "react";
import { DEFAULT_TOOL_COLOR, TOOL_COLORS } from "@/lib/constants";
import { cn } from "@/lib/utils";
import type { SessionEventRow } from "@/lib/types";

type FilterKey = "all" | "waste" | "errors" | "tools";

interface EventStreamProps {
  events: SessionEventRow[];
}

function dotColor(event: SessionEventRow): string {
  if (event.isError) return "var(--signal-error)";
  if (event.typeLabel === "tool") {
    return TOOL_COLORS[event.toolName ?? ""] ?? DEFAULT_TOOL_COLOR;
  }
  if (event.typeLabel === "user" || event.typeLabel === "asst") {
    return "var(--text-secondary)";
  }
  return "var(--text-tertiary)";
}

function badgeStyle(kind: "WASTE" | "ERROR" | "SENSITIVE"): string {
  if (kind === "WASTE") return "text-signal-waste border-signal-waste/30 bg-signal-waste/10";
  if (kind === "ERROR") return "text-signal-error border-signal-error/30 bg-signal-error/10";
  return "text-signal-sensitive border-signal-sensitive/30 bg-signal-sensitive/10";
}

export function EventStream({ events }: EventStreamProps) {
  const [activeFilter, setActiveFilter] = useState<FilterKey>("all");

  const counts = useMemo(
    () => ({
      all: events.length,
      waste: events.filter((event) => event.isWaste).length,
      errors: events.filter((event) => event.isError).length,
      tools: events.filter((event) => event.typeLabel === "tool").length
    }),
    [events]
  );

  const filtered = useMemo(() => {
    if (activeFilter === "all") return events;
    if (activeFilter === "waste") return events.filter((event) => event.isWaste);
    if (activeFilter === "errors") return events.filter((event) => event.isError);
    return events.filter((event) => event.typeLabel === "tool");
  }, [activeFilter, events]);

  const filters: Array<{ id: FilterKey; label: string; count: number }> = [
    { id: "all", label: "All", count: counts.all },
    { id: "waste", label: "Waste", count: counts.waste },
    { id: "errors", label: "Errors", count: counts.errors },
    { id: "tools", label: "Tools", count: counts.tools }
  ];

  return (
    <div>
      <div className="mb-3 flex flex-wrap items-end gap-x-3 gap-y-2">
        <span className="section-label">EVENT STREAM</span>
        <span className="mono-data text-xs text-text-tertiary">{events.length} events</span>
      </div>

      <div className="mb-4 flex flex-wrap gap-3">
        {filters.map((filter) => {
          const isActive = activeFilter === filter.id;
          return (
            <button
              key={filter.id}
              type="button"
              onClick={() => setActiveFilter(filter.id)}
              className={cn(
                "mono-data text-xs transition-colors duration-100",
                isActive
                  ? "border-b border-text-primary pb-0.5 text-text-primary"
                  : "text-text-tertiary hover:text-text-secondary"
              )}
            >
              {filter.label} ({filter.count})
            </button>
          );
        })}
      </div>

      <div className="scroll-fade max-h-[520px] overflow-y-auto rounded-md border border-border-subtle bg-bg-surface/60 px-2">
        {filtered.map((event, index) => {
          const badges: Array<"WASTE" | "ERROR" | "SENSITIVE"> = [];
          if (event.isWaste) badges.push("WASTE");
          if (event.isError) badges.push("ERROR");
          if (event.isSensitive) badges.push("SENSITIVE");

          const tinted = event.isError ? "bg-signal-error/8" : event.isWaste ? "bg-signal-waste/8" : "";
          const zebra = index % 2 === 0 ? "bg-bg-elevated/30" : "bg-bg-surface/20";
          const hasNext = index < filtered.length - 1;

          return (
            <div
              key={`${event.id}-${event.timestamp}`}
              className={cn(
                "grid h-11 grid-cols-[56px_16px_48px_minmax(0,1fr)_auto] items-center gap-2 px-2 text-sm",
                zebra,
                tinted
              )}
            >
              <span className="mono-data text-xs text-text-tertiary">{event.time}</span>

              <span className="relative flex h-full items-center justify-center">
                {hasNext ? <span className="absolute top-4 h-full w-px bg-border-subtle" /> : null}
                <span className="relative z-10 h-[5px] w-[5px] rounded-full" style={{ background: dotColor(event) }} />
              </span>

              <span className="mono-data text-xs uppercase text-text-tertiary">{event.typeLabel}</span>
              <span className="truncate mono-data text-sm text-text-secondary">{event.content}</span>

              <span className="flex items-center justify-end gap-2">
                {badges.map((badge) => (
                  <span
                    key={badge}
                    className={cn(
                      "rounded-full border px-2 py-[2px] mono-data text-[10px] uppercase tracking-[0.08em] leading-none",
                      badgeStyle(badge)
                    )}
                  >
                    {badge}
                  </span>
                ))}
              </span>
            </div>
          );
        })}
      </div>
    </div>
  );
}
