"use client";

import type { WasteIssueRow } from "@/lib/types";

interface WasteAnalysisProps {
  issues: WasteIssueRow[];
  wastedCalls: number;
  totalCalls: number;
  wastedCost: number;
}

function severityColor(severity: WasteIssueRow["severity"]): string {
  if (severity === "critical") return "var(--signal-error)";
  if (severity === "warning") return "var(--signal-waste)";
  return "var(--text-tertiary)";
}

export function WasteAnalysis({ issues, wastedCalls, totalCalls, wastedCost }: WasteAnalysisProps) {
  return (
    <div>
      <div className="mb-4 flex flex-wrap items-end gap-3">
        <span className="section-label">WASTE ANALYSIS</span>
        <span className="mono-data text-xs text-text-tertiary">
          {wastedCalls} of {totalCalls} calls unproductive · <span className="text-signal-waste">${wastedCost.toFixed(2)}</span>
        </span>
      </div>

      <div className="grid gap-3">
        {issues.map((issue) => (
          <div
            key={`${issue.type}-${issue.detail}`}
            className="relative flex min-h-[56px] items-start justify-between gap-4 rounded-md border border-border-subtle bg-bg-elevated/40 px-4 py-4 shadow-glow transition-all duration-150 hover:-translate-y-[1px] hover:bg-bg-elevated/60"
          >
            <div className="flex min-w-0 flex-1 gap-3">
              <span
                className="mt-[6px] h-[6px] w-[6px] shrink-0"
                style={{ backgroundColor: severityColor(issue.severity) }}
                aria-hidden="true"
              />
              <div className="min-w-0">
                <p className="text-sm text-text-primary">{issue.detail}</p>
                <p className="mt-1 text-xs text-text-tertiary">{issue.explanation}</p>
              </div>
            </div>
            <span className="mono-data text-xs text-signal-waste">+{issue.wastedCalls}</span>
            <span
              className="absolute inset-y-0 right-0 w-[3px] rounded-r-md"
              style={{ backgroundColor: severityColor(issue.severity) }}
              aria-hidden="true"
            />
          </div>
        ))}
      </div>
    </div>
  );
}
