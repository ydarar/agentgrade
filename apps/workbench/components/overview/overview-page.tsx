"use client";

import { useState } from "react";
import Link from "next/link";
import { motion } from "framer-motion";
import type { RecurringPattern, SessionViewModel, WorkbenchData } from "@/lib/types";
import { formatMoney, formatPercent } from "@/lib/utils";
import { GradeChip } from "@/components/shared/grade-chip";
import { RefreshControls } from "@/components/shared/refresh-controls";

interface OverviewPageProps {
  data: WorkbenchData;
}

function wasteColorClass(rate: number): string {
  if (rate > 25) return "text-signal-waste";
  if (rate >= 10) return "text-grade-c";
  return "text-text-tertiary";
}

function trendColorVar(label: WorkbenchData["metrics"]["trendLabel"]): string {
  if (label === "improving") return "var(--grade-a)";
  if (label === "declining") return "var(--signal-waste)";
  return "var(--text-secondary)";
}

function focusRecommendation(pattern: RecurringPattern | undefined) {
  if (!pattern) {
    return {
      title: "Add lightweight CLAUDE.md guardrails",
      body: "Define scope boundaries and retry rules so the agent can self-correct without guessing."
    };
  }

  switch (pattern.type) {
    case "redundant_reads":
      return {
        title: "Reduce redundant reads with CLAUDE.md checkpoints",
        body: "Add a rule to summarize file state before re-reading and list active files in CLAUDE.md."
      };
    case "command_retries":
      return {
        title: "Add retry rules to CLAUDE.md",
        body: "Require a state change before retrying a command and stop after two failures."
      };
    case "circular_edits":
      return {
        title: "Tighten scope rules in CLAUDE.md",
        body: "Define allowed paths and the intended end state to prevent edit oscillation."
      };
    case "tool_errors":
      return {
        title: "Audit MCP tool surface",
        body: "Review `.mcp.json` to ensure tools are available and least-privilege for the task."
      };
  }
}

function SessionTimelineRow({ session }: { session: SessionViewModel }) {
  return (
    <Link href={`/session/${session.id}`} className="group block focus-visible:outline-none">
      <motion.div
        initial={{ opacity: 0, y: 8 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.25, ease: [0.16, 1, 0.3, 1] }}
        className="relative md:rounded-sm md:transition md:duration-200 md:odd:bg-bg-surface/50 md:even:bg-bg-elevated/40 md:hover:-translate-y-[1px] md:hover:bg-bg-elevated/70 md:hover:shadow-glow"
      >
        <div className="hidden h-11 items-center gap-3 px-4 transition-colors duration-150 md:grid md:grid-cols-[52px_minmax(0,1fr)_84px_72px_72px_72px]">
          <span className="inline-flex">
            <span
              className="transition-shadow duration-150 group-hover:shadow-[0_0_8px_rgba(255,255,255,0.15)]"
              style={{ color: session.gradeColorVar }}
            >
              <GradeChip id={session.id} grade={session.grade} color={session.gradeColorVar} />
            </span>
          </span>

          <span className="truncate text-sm text-text-primary">{session.taskDescription}</span>
          <span className="mono-data text-sm text-text-primary">{formatMoney(session.cost)}</span>
          <span className={`mono-data text-sm ${wasteColorClass(session.wasteRate)}`}>{formatPercent(session.wasteRate)}</span>
          <span className="mono-data text-xs text-text-tertiary">{session.durationLabel}</span>
          <span className="text-xs text-text-tertiary">{session.relativeDate}</span>
        </div>

        <div className="rounded-md border border-border-subtle bg-bg-surface p-4 md:hidden">
          <div className="flex items-start justify-between gap-3">
            <span style={{ color: session.gradeColorVar }}>
              <GradeChip id={session.id} grade={session.grade} color={session.gradeColorVar} />
            </span>
            <span className={`mono-data text-xs ${wasteColorClass(session.wasteRate)}`}>{formatPercent(session.wasteRate)}</span>
          </div>
          <p className="mt-2 text-sm text-text-primary">{session.taskDescription}</p>
          <div className="mt-3 flex items-center justify-between text-xs text-text-tertiary mono-data">
            <span>{formatMoney(session.cost)}</span>
            <span>{session.durationLabel}</span>
            <span>{session.relativeDate}</span>
          </div>
        </div>

        <div className="mx-4 hidden h-px bg-border-subtle md:block" />
      </motion.div>
    </Link>
  );
}

export function OverviewPage({ data }: OverviewPageProps) {
  const { sessions, metrics, recurringPatterns } = data;
  const [showAll, setShowAll] = useState(false);
  const maxSessions = 6;
  const visibleSessions = showAll ? sessions : sessions.slice(0, maxSessions);
  const visiblePatterns = recurringPatterns.slice(0, 3);
  const spotlight = recurringPatterns[0];
  const spotlightRecommendation = focusRecommendation(spotlight);

  const metricCards = [
    {
      label: "Current Grade",
      value: metrics.currentGrade,
      detail: `(${metrics.currentGradeSessions} sessions)`,
      color: `var(--grade-${metrics.currentGrade.toLowerCase()})`
    },
    {
      label: "Waste Trend",
      value: `${metrics.trendArrow} ${metrics.trendLabel}`,
      detail: `(from ${Math.round(metrics.trendFromWaste)}% → ${Math.round(metrics.trendToWaste)}% waste)`,
      color: trendColorVar(metrics.trendLabel)
    },
    {
      label: "Average Waste",
      value: formatPercent(metrics.avgWasteRate),
      detail: "(last 10 sessions)",
      color: metrics.avgWasteRate > 20 ? "var(--signal-waste)" : "var(--text-primary)"
    },
    {
      label: "Average Cost",
      value: formatMoney(metrics.avgCostPerSession),
      detail: "(last 10 sessions)",
      color: "var(--text-primary)"
    }
  ];

  return (
    <div className="min-h-screen bg-bg-primary pb-16">
        <header className="fixed inset-x-0 top-0 z-40 h-12 border-b border-border-subtle bg-bg-primary/95 backdrop-blur-[2px]">
          <div className="mx-auto flex h-full w-full max-w-content items-center justify-between px-6">
            <span className="text-[11px] font-semibold uppercase tracking-[0.08em] text-text-secondary">agentgrade</span>
            <div className="flex items-center gap-3">
              <span className="mono-data text-[11px] text-text-tertiary">actionable by default</span>
              <RefreshControls />
            </div>
          </div>
        </header>

        <main className="mx-auto w-full max-w-content px-6 pt-[64px]">
          <section className="pb-8">
            <div className="mb-4 flex items-center justify-between gap-3">
              <div className="flex items-center gap-3">
                <span className="section-title">Overview</span>
                <span className="h-px w-10 bg-border-subtle" />
              </div>
              <span className="mono-data text-xs text-text-tertiary">{sessions.length} sessions</span>
            </div>
            <div className="grid gap-4 md:grid-cols-4">
              {metricCards.map((card, index) => (
                <motion.div
                  key={card.label}
                  initial={{ opacity: 0, y: 8 }}
                  animate={{ opacity: 1, y: 0 }}
                  transition={{ duration: 0.5, delay: 0.05 * index, ease: [0.16, 1, 0.3, 1] }}
                  className="relative overflow-hidden rounded-lg border border-border-subtle bg-bg-elevated/70 bg-panel p-4 shadow-card"
                >
                  <div className="pointer-events-none absolute inset-x-0 top-0 h-10 bg-gradient-to-b from-white/5 to-transparent" />
                  <p className="text-xs font-semibold text-text-tertiary">{card.label}</p>
                  <p className="mt-3 font-display text-[32px] leading-tight" style={{ color: card.color }}>
                    {card.value}
                  </p>
                  <p className="mt-1 text-xs text-text-secondary">{card.detail}</p>
                </motion.div>
              ))}
            </div>

            <div className="mt-6 rounded-lg border border-border-subtle bg-bg-surface/70 p-5 shadow-card">
              <p className="text-[11px] uppercase tracking-[0.12em] text-text-tertiary">Focus this week</p>
              <p className="mt-2 text-base text-text-primary">{spotlightRecommendation.title}</p>
              <p className="mt-2 text-sm text-text-secondary">{spotlightRecommendation.body}</p>
            </div>
          </section>

          {recurringPatterns.length > 0 ? (
            <section className="pt-8">
              <h2 className="section-title">Recurring Patterns</h2>
              <div className="mt-4 grid gap-4 md:grid-cols-2">
                {visiblePatterns.map((pattern) => (
                  <div
                    key={pattern.type}
                    className="flex items-center gap-3 rounded-md border border-border-subtle bg-bg-elevated/60 bg-panel px-4 py-3 shadow-glow"
                  >
                    <span className="h-7 w-[2px] bg-signal-waste" aria-hidden="true" />
                    <p className="text-sm text-text-primary">
                      <span className="font-semibold">{pattern.title}</span>
                      <span className="mono-data text-xs text-text-secondary">
                        {" "}
                        — in {pattern.frequency} of last 10 sessions — avg {pattern.avgWastedCalls.toFixed(1)} wasted calls
                      </span>
                    </p>
                  </div>
                ))}
              </div>

              {recurringPatterns.length > visiblePatterns.length ? (
                <p className="mt-3 text-xs text-text-tertiary">
                  Showing top {visiblePatterns.length} patterns by frequency.
                </p>
              ) : null}
            </section>
          ) : null}

          <section className="pt-8">
            <div className="mb-4 flex items-center justify-between gap-3">
              <div className="flex items-center gap-3">
                <span className="section-title">Recent Sessions</span>
                <span className="h-px w-10 bg-border-subtle" />
              </div>
            </div>

            <div className="mb-4 hidden gap-3 px-4 md:grid md:grid-cols-[52px_minmax(0,1fr)_84px_72px_72px_72px]">
              <span className="section-label">Grade</span>
              <span className="section-label">Task</span>
              <span className="section-label">Cost</span>
              <span className="section-label">Waste</span>
              <span className="section-label">Duration</span>
              <span className="section-label">Date</span>
            </div>

            <div className="overflow-hidden rounded-lg border border-border-subtle bg-bg-surface/60 shadow-card">
              {visibleSessions.map((session) => (
                <SessionTimelineRow key={session.id} session={session} />
              ))}
            </div>

            {sessions.length > maxSessions ? (
              <div className="mt-4 flex justify-end">
                <button
                  type="button"
                  onClick={() => setShowAll((current) => !current)}
                  className="text-xs font-semibold text-text-secondary transition-colors hover:text-text-primary"
                >
                  {showAll ? "Show fewer sessions" : "Show all sessions"}
                </button>
              </div>
            ) : null}
          </section>
        </main>
    </div>
  );
}
