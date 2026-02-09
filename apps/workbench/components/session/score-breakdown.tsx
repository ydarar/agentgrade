"use client";

import { motion } from "framer-motion";
import { SCORE_SUBTITLES } from "@/lib/constants";

interface ScoreBreakdownProps {
  scores: {
    waste: number;
    scope: number;
    retries: number;
    efficiency: number;
  };
}

function scoreColor(score: number): string {
  if (score >= 85) return "var(--grade-a)";
  if (score >= 70) return "var(--grade-b)";
  if (score >= 55) return "var(--grade-c)";
  if (score >= 40) return "var(--grade-d)";
  return "var(--grade-f)";
}

export function ScoreBreakdown({ scores }: ScoreBreakdownProps) {
  const rows = [
    { id: "waste", label: "WASTE", value: scores.waste, subtitle: SCORE_SUBTITLES.waste },
    { id: "scope", label: "SCOPE", value: scores.scope, subtitle: SCORE_SUBTITLES.scope },
    { id: "retries", label: "RETRIES", value: scores.retries, subtitle: SCORE_SUBTITLES.retries },
    { id: "efficiency", label: "EFFICIENCY", value: scores.efficiency, subtitle: SCORE_SUBTITLES.efficiency }
  ] as const;

  return (
    <div>
      <div className="mb-4 flex items-center gap-3">
        <span className="section-label">SCORE BREAKDOWN</span>
        <span className="h-px w-6 bg-border-subtle" />
      </div>

      <div className="space-y-6">
        {rows.map((row, index) => {
          const fillColor = scoreColor(row.value);
          return (
            <div key={row.id}>
              <div className="mb-2 flex items-start justify-between gap-4">
                <div>
                  <p className="text-sm font-semibold text-text-primary">{row.label}</p>
                  <p className="text-xs text-text-tertiary">{row.subtitle}</p>
                </div>
                <span className="font-display text-xl" style={{ color: fillColor }}>
                  {Math.round(row.value)}
                </span>
              </div>

              <div className="h-[6px] overflow-hidden rounded-full bg-bg-recessed">
                <motion.div
                  initial={{ width: 0 }}
                  animate={{ width: `${row.value}%` }}
                  transition={{
                    duration: 0.6,
                    delay: 0.2 + index * 0.08,
                    ease: [0.33, 1, 0.68, 1]
                  }}
                  className="h-full rounded-full"
                  style={{ backgroundColor: fillColor, boxShadow: `0 0 14px ${fillColor}40` }}
                />
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}
