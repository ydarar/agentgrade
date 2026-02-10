"use client";

import Link from "next/link";
import { motion } from "framer-motion";
import { CountUp } from "@/components/shared/count-up";
import { GradeChip } from "@/components/shared/grade-chip";
import { Reveal } from "@/components/shared/reveal";
import { EventStream } from "@/components/session/event-stream";
import { NarrativeSummary } from "@/components/session/narrative-summary";
import { OptimizationLoop } from "@/components/session/optimization-loop";
import { ScoreBreakdown } from "@/components/session/score-breakdown";
import { ScopeMap } from "@/components/session/scope-map";
import { ToolHeatmap } from "@/components/session/heatmap";
import { WasteAnalysis } from "@/components/session/waste-analysis";
import type { SessionViewModel } from "@/lib/types";
import { formatMoney } from "@/lib/utils";

interface SessionPageProps {
  session: SessionViewModel;
  sessionCount: number;
}

function scoreStrokeColor(score: number): string {
  if (score >= 90) return "var(--grade-a)";
  if (score >= 75) return "var(--grade-b)";
  if (score >= 60) return "var(--grade-c)";
  if (score >= 45) return "var(--grade-d)";
  return "var(--grade-f)";
}

function formatNumber(value: number): string {
  return value.toLocaleString("en-US");
}

export function SessionPage({ session, sessionCount }: SessionPageProps) {
  const ringSize = 160;
  const strokeWidth = 5;
  const radius = (ringSize - strokeWidth) / 2;
  const circumference = 2 * Math.PI * radius;
  const score = Math.max(0, Math.min(100, session.score));
  const progress = score / 100;
  const stroke = scoreStrokeColor(score);

  const metadata = [
    ["SESSION", session.id],
    ["BRANCH", session.branch ?? "n/a"],
    ["DIRECTORY", session.directory ?? "n/a"],
    ["MODEL", session.model ?? "claude-sonnet-4.5"],
    ["STARTED", session.startedLabel],
    ["TOKENS", `${formatNumber(session.tokens)} total`]
  ] as const;

  return (
    <div className="min-h-screen bg-bg-primary pb-16">
        <header className="fixed inset-x-0 top-0 z-40 h-12 border-b border-border-subtle bg-bg-primary/95 backdrop-blur-[2px]">
          <div className="mx-auto flex h-full w-full max-w-content items-center justify-between px-6">
            <span className="text-[11px] font-semibold uppercase tracking-[0.08em] text-text-secondary">agentgrade</span>
            <span className="mono-data text-[11px] text-text-tertiary">watching · claude code · {sessionCount} sessions</span>
          </div>
        </header>

        <main className="mx-auto w-full max-w-content px-6 pt-[64px]">
          <Link href="/" className="mb-4 inline-block text-sm text-text-secondary transition-colors hover:text-text-primary">
            ← back to overview
          </Link>

          <section className="rounded-lg border border-border-subtle bg-bg-surface/70 bg-panel p-6 shadow-card lg:p-8">
            <div className="grid gap-8 lg:grid-cols-[1.6fr_1fr]">
              <div>
                <div className="flex flex-col gap-6 md:flex-row md:items-start">
                  <motion.div
                    initial={{ opacity: 0 }}
                    animate={{ opacity: 1 }}
                    transition={{ duration: 0.3 }}
                    className="relative h-[160px] w-[160px] shrink-0"
                  >
                    <div className="absolute inset-0 rounded-full bg-gradient-to-br from-white/10 via-transparent to-transparent blur-[1px]" />
                    <div className="absolute inset-4 rounded-full bg-gradient-to-br from-[var(--glow-cyan)] to-[var(--glow-amber)] opacity-20 blur-xl" />
                    <svg width={ringSize} height={ringSize} className="absolute inset-0 -rotate-90 drop-shadow-[0_0_18px_rgba(93,199,255,0.18)]">
                      <circle
                        cx={ringSize / 2}
                        cy={ringSize / 2}
                        r={radius}
                        stroke={stroke}
                        strokeOpacity={0.1}
                        strokeWidth={strokeWidth}
                        fill="none"
                      />
                      <motion.circle
                        cx={ringSize / 2}
                        cy={ringSize / 2}
                        r={radius}
                        stroke={stroke}
                        strokeWidth={strokeWidth}
                        fill="none"
                        strokeLinecap="round"
                        strokeDasharray={circumference}
                        initial={{ strokeDashoffset: circumference }}
                        animate={{ strokeDashoffset: circumference * (1 - progress) }}
                        transition={{ duration: 0.8, ease: [0.16, 1, 0.3, 1] }}
                      />
                    </svg>

                    <div className="absolute inset-0 flex flex-col items-center justify-center">
                      <GradeChip id={session.id} grade={session.grade} color={session.gradeColorVar} size="lg" />
                      <span className="mono-data text-sm text-text-secondary">{Math.round(session.score)} / 100</span>
                    </div>
                  </motion.div>

                  <div className="pt-2">
                    <p className="text-base text-text-secondary">{session.verdict}</p>

                    <div className="mt-5 grid grid-cols-2 gap-3 md:grid-cols-4">
                      {[
                        { label: "TOTAL COST", value: session.cost, format: (value: number) => formatMoney(value), delay: 0.1, color: "text-text-primary" },
                        { label: "WASTED", value: session.wastedCost, format: (value: number) => formatMoney(value), delay: 0.15, color: "text-signal-waste" },
                        { label: "TOOL CALLS", value: session.totalCalls, format: (value: number) => String(Math.round(value)), delay: 0.2, color: "text-text-primary" },
                        { label: "DURATION", value: session.durationMinutes, format: (value: number) => `${Math.max(1, Math.round(value))}m`, delay: 0.25, color: "text-text-primary" }
                      ].map((metric) => (
                        <motion.div
                          key={metric.label}
                          initial={{ opacity: 0, y: 8 }}
                          animate={{ opacity: 1, y: 0 }}
                          transition={{ duration: 0.5, delay: metric.delay, ease: [0.16, 1, 0.3, 1] }}
                          className="rounded-md border border-border-subtle bg-bg-recessed/70 p-3 shadow-glow"
                        >
                          <p className={`font-display text-[20px] ${metric.color}`}>
                            <CountUp value={metric.value} format={metric.format} delay={metric.delay} />
                          </p>
                          <p className="mt-1 text-[10px] uppercase tracking-[0.12em] text-text-tertiary">{metric.label}</p>
                        </motion.div>
                      ))}
                    </div>
                  </div>
                </div>
              </div>

              <div className="rounded-md border border-border-subtle bg-bg-elevated/60 bg-panel p-4 shadow-glow">
                <div className="space-y-2">
                  {metadata.map(([label, value]) => (
                    <div key={label} className="grid grid-cols-[86px_minmax(0,1fr)] items-start gap-3">
                      <span className="text-[11px] font-semibold uppercase tracking-[0.06em] text-text-tertiary">{label}</span>
                      <span className="mono-data break-all text-sm text-text-secondary">{value}</span>
                    </div>
                  ))}
                </div>

                <blockquote className="mt-5 border-l border-border-focus pl-3 italic text-sm text-text-secondary">
                  <p className="line-clamp-3">{session.taskDescription}</p>
                </blockquote>
              </div>
            </div>
          </section>

          <div className="space-y-10 pt-10">
            <Reveal delay={0.2}>
              <section className="grid gap-6 lg:grid-cols-2">
                <div className="rounded-lg border border-border-subtle bg-bg-surface/70 bg-panel p-6 shadow-card">
                  <ScoreBreakdown scores={session.scoreBreakdown} />
                </div>
                <div className="rounded-lg border border-border-subtle bg-bg-surface/70 bg-panel p-6 shadow-card">
                  <WasteAnalysis
                    issues={session.wasteIssues}
                    wastedCalls={session.wastedCalls}
                    totalCalls={session.totalCalls}
                    wastedCost={session.wastedCost}
                  />
                </div>
              </section>
            </Reveal>

            <Reveal delay={0.3}>
              <section className="rounded-lg border border-border-subtle bg-bg-surface/70 bg-panel p-6 shadow-card">
                <ToolHeatmap heatmap={session.heatmap} />
              </section>
            </Reveal>

            <Reveal delay={0.4}>
              <section className="rounded-lg border border-border-subtle bg-bg-surface/70 bg-panel p-6 shadow-card">
                <OptimizationLoop loop={session.optimizationLoop} />
              </section>
            </Reveal>

            <Reveal delay={0.45}>
              <section className="grid gap-6 lg:grid-cols-2">
                <div className="rounded-lg border border-border-subtle bg-bg-surface/70 bg-panel p-6 shadow-card">
                  <ScopeMap scope={session.scope} />
                </div>
                <div className="rounded-lg border border-border-subtle bg-bg-surface/70 bg-panel p-6 shadow-card">
                  <EventStream events={session.events} />
                </div>
              </section>
            </Reveal>

            <Reveal delay={0.55}>
              <section className="rounded-lg border border-border-subtle bg-bg-surface/70 bg-panel p-6 shadow-card">
                <NarrativeSummary paragraphs={session.narrative} />
              </section>
            </Reveal>
          </div>
        </main>
    </div>
  );
}
