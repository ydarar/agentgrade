"use client";

import * as Tooltip from "@radix-ui/react-tooltip";
import { scaleLinear } from "d3-scale";
import { motion } from "framer-motion";
import { useMemo, useState } from "react";
import { DEFAULT_TOOL_COLOR, TOOL_COLORS } from "@/lib/constants";
import { formatMinuteBucket } from "@/lib/format";
import type { HeatmapModel } from "@/lib/types";

interface ToolHeatmapProps {
  heatmap: HeatmapModel;
}

function hexToRgba(hex: string, alpha: number): string {
  const safe = hex.replace("#", "");
  const normalized = safe.length === 3 ? safe.split("").map((char) => `${char}${char}`).join("") : safe;
  const value = Number.parseInt(normalized, 16);
  const r = (value >> 16) & 255;
  const g = (value >> 8) & 255;
  const b = value & 255;
  return `rgba(${r}, ${g}, ${b}, ${alpha})`;
}

function nextMinuteLabel(minute: string): string {
  const [hours, mins] = minute.split(":").map((value) => Number.parseInt(value, 10));
  if (!Number.isFinite(hours) || !Number.isFinite(mins)) return minute;
  const total = (hours * 60 + mins + 1) % (24 * 60);
  const nextHours = Math.floor(total / 60);
  const nextMins = total % 60;
  return `${String(nextHours).padStart(2, "0")}:${String(nextMins).padStart(2, "0")}`;
}

export function ToolHeatmap({ heatmap }: ToolHeatmapProps) {
  const [hovered, setHovered] = useState<{ row: number; col: number } | null>(null);

  const opacityScale = useMemo(
    () =>
      scaleLinear()
        .domain([1, heatmap.maxIntensity])
        .range([0.25, 1])
        .clamp(true),
    [heatmap.maxIntensity]
  );

  return (
    <Tooltip.Provider delayDuration={80}>
      <div>
        <div className="mb-3 flex items-center justify-between">
          <h3 className="section-label">TOOL ACTIVITY</h3>
          <span className="mono-data text-xs text-text-tertiary">
            {heatmap.startLabel.slice(0, 5)} — {heatmap.endLabel.slice(0, 5)}
          </span>
        </div>

        <div className="overflow-x-auto">
          <div className="min-w-[820px]">
            <div className="grid grid-cols-[120px_1fr_42px] gap-3">
              <div />
              <div className="grid gap-[2px]" style={{ gridTemplateColumns: `repeat(${heatmap.minutes.length}, minmax(26px, 1fr))` }}>
                {heatmap.minutes.map((minute, index) => (
                  <div key={minute} className="h-5 text-center mono-data text-[11px] text-text-tertiary">
                    {index % 2 === 0 ? formatMinuteBucket(minute) : ""}
                  </div>
                ))}
              </div>
              <div />

              {heatmap.rows.map((row, rowIndex) => {
                const rowHighlight = hovered?.row === rowIndex;
                return (
                  <div key={row.tool} className="contents">
                    <div className="flex h-8 items-center justify-end pr-2 text-right mono-data text-xs text-text-secondary">
                      {row.tool}
                    </div>

                    <div
                      className={`grid rounded-xs p-[1px] ${rowHighlight ? "bg-bg-elevated/40" : "bg-transparent"}`}
                      style={{ gridTemplateColumns: `repeat(${heatmap.minutes.length}, minmax(26px, 1fr))`, gap: "2px" }}
                    >
                      {row.cells.map((cell, colIndex) => {
                        const key = `${row.tool}-${cell.minute}-${colIndex}`;
                        const isHovered = hovered?.row === rowIndex && hovered?.col === colIndex;
                        const colHighlight = hovered?.col === colIndex;
                        const count = cell.count;
                        const color = TOOL_COLORS[row.tool] ?? DEFAULT_TOOL_COLOR;
                        const opacity = count > 0 ? opacityScale(count) : 1;

                        return (
                          <Tooltip.Root key={key}>
                            <Tooltip.Trigger asChild>
                              <motion.button
                                type="button"
                                initial={{ opacity: 0 }}
                                animate={{ opacity: 1 }}
                                transition={{
                                  duration: 0.2,
                                  delay: (rowIndex * heatmap.minutes.length + colIndex) * 0.015,
                                  ease: [0.16, 1, 0.3, 1]
                                }}
                                onMouseEnter={() => setHovered({ row: rowIndex, col: colIndex })}
                                onMouseLeave={() => setHovered(null)}
                                className={`relative h-8 rounded-xs border border-transparent transition-all duration-100 ${
                                  colHighlight && !isHovered ? "bg-bg-elevated/60" : ""
                                } ${isHovered ? "z-10 scale-[1.05]" : ""}`}
                                style={{
                                  background:
                                    count > 0 ? hexToRgba(color, isHovered ? 1 : opacity) : "var(--bg-recessed)",
                                  borderColor: isHovered ? color : "transparent"
                                }}
                              >
                                {cell.isWaste ? <span className="absolute inset-0 waste-stripes rounded-xs opacity-70" /> : null}
                              </motion.button>
                            </Tooltip.Trigger>

                            <Tooltip.Portal>
                              <Tooltip.Content
                                side="top"
                                sideOffset={4}
                                className="rounded-md border border-border-focus/80 bg-bg-elevated/90 px-3 py-2 shadow-glow backdrop-blur-sm"
                              >
                                <div className="mono-data text-xs text-text-secondary">
                                  <p className="text-text-primary">{row.tool}</p>
                                  <p>
                                    {cell.minute} — {nextMinuteLabel(cell.minute)}
                                  </p>
                                  <p>{count} calls</p>
                                  <p>{cell.isWaste ? "waste detected" : "clean bucket"}</p>
                                </div>
                              </Tooltip.Content>
                            </Tooltip.Portal>
                          </Tooltip.Root>
                        );
                      })}
                    </div>

                    <div className="flex h-8 items-center justify-end mono-data text-xs text-text-secondary">
                      {row.total}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        </div>

        <div className="mt-4 flex flex-wrap items-center justify-end gap-3">
          <span className="mono-data text-[11px] uppercase tracking-[0.12em] text-text-tertiary">Intensity</span>
          <span className="text-xs text-text-tertiary">fewer</span>
          <div className="grid grid-cols-5 gap-[3px] rounded-full bg-bg-recessed px-2 py-1">
            {[0.1, 0.25, 0.45, 0.7, 1].map((intensity) => (
              <span
                key={intensity}
                className="h-3 w-5 rounded-sm"
                style={{ background: hexToRgba(DEFAULT_TOOL_COLOR, intensity) }}
              />
            ))}
          </div>
          <span className="text-xs text-text-tertiary">more</span>
        </div>
      </div>
    </Tooltip.Provider>
  );
}
