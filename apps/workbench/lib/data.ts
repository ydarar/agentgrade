import { readdir, readFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { cache } from "react";
import {
  GRADE_COLOR_VAR,
  SENSITIVE_PATH_PATTERNS,
  VERDICTS,
  WASTE_PATTERN_TITLES
} from "./constants";
import { formatAbsoluteDate, formatRelativeDate, formatTime } from "./format";
import type {
  Grade,
  HeatmapModel,
  OverviewMetrics,
  RawAnalysisFile,
  RecurringPattern,
  ScopeDirectoryGroup,
  ScopeFileRow,
  ScopeSummary,
  SessionEventRow,
  SessionViewModel,
  WasteIssueRow,
  WasteIssueType,
  WorkbenchData
} from "./types";
import { average, clamp, minutesToLabel, toGrade, truncate } from "./utils";

const REPORT_DIR_CANDIDATES = [
  path.join(os.homedir(), ".agentgrade", "reports"),
  path.join(os.homedir(), ".agentgrade", "sessions"),
  path.join(process.cwd(), ".agentgrade", "reports"),
  path.join(process.cwd(), ".agentgrade", "sessions"),
  path.join(process.cwd(), "..", ".agentgrade", "reports"),
  path.join(process.cwd(), "..", ".agentgrade", "sessions"),
  path.join(process.cwd(), "..", "..", ".agentgrade", "reports"),
  path.join(process.cwd(), "..", "..", ".agentgrade", "sessions")
];

const SCORE_EXPLANATIONS: Record<WasteIssueType, string> = {
  redundant_reads: "File was not modified between repeated reads.",
  command_retries: "Command reran without enough state change first.",
  circular_edits: "Edits oscillated before converging on a final state.",
  tool_errors: "Errors consumed calls without advancing the task."
};

const SEVERITY_ORDER = {
  critical: 0,
  warning: 1,
  info: 2
} as const;

function uniq<T>(values: T[]): T[] {
  return [...new Set(values)];
}

function isSensitivePath(filePath: string): boolean {
  return SENSITIVE_PATH_PATTERNS.some((pattern) => pattern.test(filePath));
}

function asNumber(value: unknown, fallback = 0): number {
  return typeof value === "number" && Number.isFinite(value) ? value : fallback;
}

function asString(value: unknown, fallback: string | null = null): string | null {
  return typeof value === "string" && value.length > 0 ? value : fallback;
}

function deriveGrade(score: number, candidate?: unknown): Grade {
  if (candidate === "A" || candidate === "B" || candidate === "C" || candidate === "D" || candidate === "F") {
    return candidate;
  }
  return toGrade(score);
}

function parseMinute(timestamp: string): string {
  const date = new Date(timestamp);
  if (Number.isNaN(date.getTime())) {
    return "00:00";
  }
  return `${String(date.getHours()).padStart(2, "0")}:${String(date.getMinutes()).padStart(2, "0")}`;
}

function minuteToIndex(minute: string): number {
  const [hours, mins] = minute.split(":").map((value) => Number.parseInt(value, 10));
  if (!Number.isFinite(hours) || !Number.isFinite(mins)) {
    return 0;
  }
  return hours * 60 + mins;
}

function sortMinutes(values: string[]): string[] {
  return values
    .slice()
    .sort((left, right) => {
      const [leftHour, leftMinute] = left.split(":").map(Number);
      const [rightHour, rightMinute] = right.split(":").map(Number);
      return leftHour * 60 + leftMinute - (rightHour * 60 + rightMinute);
    });
}

function expandMinuteRange(minutes: string[]): string[] {
  if (minutes.length === 0) return ["00:00"];
  const sorted = sortMinutes(minutes);
  const start = minuteToIndex(sorted[0]);
  const end = minuteToIndex(sorted[sorted.length - 1]);
  const output: string[] = [];

  for (let minute = start; minute <= end; minute += 1) {
    const hour = Math.floor(minute / 60) % 24;
    const mins = minute % 60;
    output.push(`${String(hour).padStart(2, "0")}:${String(mins).padStart(2, "0")}`);
  }

  return output;
}

async function listAnalysisFiles(): Promise<string[]> {
  const allPaths: string[] = [];
  for (const dir of REPORT_DIR_CANDIDATES) {
    try {
      const entries = await readdir(dir, { withFileTypes: true });
      for (const entry of entries) {
        if (!entry.isFile()) {
          continue;
        }
        if (!entry.name.endsWith(".analysis.json") && !entry.name.endsWith(".json")) {
          continue;
        }
        allPaths.push(path.join(dir, entry.name));
      }
    } catch {
      // Missing directories are expected in fresh setups.
    }
  }
  return uniq(allPaths);
}

async function readAnalysis(filePath: string): Promise<RawAnalysisFile | null> {
  try {
    const raw = await readFile(filePath, "utf8");
    const parsed = JSON.parse(raw) as unknown;
    if (!parsed || typeof parsed !== "object") {
      return null;
    }
    return parsed as RawAnalysisFile;
  } catch {
    return null;
  }
}

function compareByEndedAt(left: SessionViewModel, right: SessionViewModel): number {
  const leftTs = left.endedAt ? new Date(left.endedAt).getTime() : 0;
  const rightTs = right.endedAt ? new Date(right.endedAt).getTime() : 0;
  return rightTs - leftTs;
}

function buildWasteSet(input: RawAnalysisFile): Set<number> {
  const set = new Set<number>();
  for (const issue of input.waste?.issues ?? []) {
    for (const ref of issue.evidenceRefs ?? []) {
      if (typeof ref === "number") {
        set.add(ref);
      }
    }
  }
  return set;
}

function buildEventRows(input: RawAnalysisFile, wasteRefs: Set<number>): SessionEventRow[] {
  const events = (input.evidenceIndex ?? []).slice().sort((a, b) => a.eventIndex - b.eventIndex);

  return events.map((event) => {
    const timestamp = event.timestamp ?? "";
    const toolName = event.tool ?? undefined;
    const pathText = event.path ? ` → ${event.path}` : "";

    let typeLabel: SessionEventRow["typeLabel"] = "think";
    if (event.type === "tool_call" || event.type === "tool_result") typeLabel = "tool";
    if (event.type === "user_message") typeLabel = "user";
    if (event.type === "assistant_message") typeLabel = "asst";

    let content = event.detail;
    if (event.type === "tool_call") {
      content = `${toolName ?? "tool"}${pathText || ` → ${event.detail}`}`;
    }

    const isError = event.type === "tool_result" && /error/i.test(event.detail);
    const isSensitive = typeof event.path === "string" && isSensitivePath(event.path);

    return {
      id: event.id,
      timestamp,
      time: formatTime(timestamp),
      typeLabel,
      toolName,
      content: truncate(content, 80),
      isWaste: wasteRefs.has(event.id),
      isError,
      isSensitive
    };
  });
}

function buildHeatmapModel(input: RawAnalysisFile, wasteRefs: Set<number>): HeatmapModel {
  const wasteKeys = new Set<string>();
  for (const event of input.evidenceIndex ?? []) {
    if (event.type !== "tool_call") continue;
    if (!wasteRefs.has(event.id)) continue;
    const minute = parseMinute(event.timestamp);
    const tool = event.tool ?? "unknown";
    wasteKeys.add(`${tool}::${minute}`);
  }

  const heatmapTools = input.heatmap?.tools ?? [];
  const rawMinutes = uniq(
    heatmapTools.flatMap((tool) => Object.keys(tool.timeline ?? {}))
  );

  const minutes = expandMinuteRange(rawMinutes);

  const rows = heatmapTools.map((tool) => ({
    tool: tool.name,
    total: tool.count,
    cells: minutes.map((minute) => {
      const count = asNumber(tool.timeline?.[minute], 0);
      return {
        minute,
        count,
        isWaste: wasteKeys.has(`${tool.name}::${minute}`)
      };
    })
  }));

  const maxIntensity = Math.max(
    1,
    ...rows.flatMap((row) => row.cells.map((cell) => cell.count))
  );

  const timestamps = (input.evidenceIndex ?? []).map((event) => event.timestamp).filter(Boolean);
  const startLabel = timestamps.length > 0 ? formatTime(timestamps[0]) : "--:--";
  const endLabel = timestamps.length > 0 ? formatTime(timestamps[timestamps.length - 1]) : "--:--";

  return {
    minutes,
    rows,
    maxIntensity,
    startLabel,
    endLabel
  };
}

function buildScopeSummary(input: RawAnalysisFile): ScopeSummary {
  const accessed = input.scope?.filesAccessed ?? [];
  const modified = new Set(input.scope?.filesModified ?? []);
  const outOfScope = new Set(input.scope?.outOfScopeFiles ?? []);
  const sensitiveFromAnalyzer = new Set((input.scope?.sensitiveAccess ?? []).map((entry) => entry.path));

  const accessCounts = new Map<string, number>();
  for (const event of input.evidenceIndex ?? []) {
    if (event.type !== "tool_call" || !event.path) {
      continue;
    }
    accessCounts.set(event.path, (accessCounts.get(event.path) ?? 0) + 1);
  }

  const allFiles = uniq([...accessed, ...accessCounts.keys()]);
  const rows: ScopeFileRow[] = allFiles.map((filePath) => {
    const status: ScopeFileRow["status"] = outOfScope.has(filePath)
      ? "out-of-scope"
      : sensitiveFromAnalyzer.has(filePath) || isSensitivePath(filePath)
        ? "sensitive"
        : modified.has(filePath)
          ? "modified"
          : "read";

    return {
      path: filePath,
      fileName: path.basename(filePath),
      directory: path.dirname(filePath),
      status,
      accessCount: accessCounts.get(filePath) ?? 1
    };
  });

  rows.sort((left, right) => {
    if (left.directory !== right.directory) return left.directory.localeCompare(right.directory);
    if (left.status !== right.status) return left.status.localeCompare(right.status);
    return left.fileName.localeCompare(right.fileName);
  });

  const grouped = new Map<string, ScopeFileRow[]>();
  const outGrouped = new Map<string, ScopeFileRow[]>();

  for (const row of rows) {
    const target = row.status === "out-of-scope" ? outGrouped : grouped;
    const existing = target.get(row.directory) ?? [];
    existing.push(row);
    target.set(row.directory, existing);
  }

  const toGroups = (source: Map<string, ScopeFileRow[]>): ScopeDirectoryGroup[] =>
    [...source.entries()]
      .map(([directory, files]) => ({
        directory,
        files
      }))
      .sort((left, right) => left.directory.localeCompare(right.directory));

  const alerts: ScopeSummary["alerts"] = [];
  const sensitiveFile = rows.find((row) => row.status === "sensitive");
  if (sensitiveFile) {
    alerts.push({
      color: "sensitive",
      text: `${sensitiveFile.fileName} accessed via file_read`
    });
  }

  if (outOfScope.size > 0) {
    const primary = input.scope?.primaryDirectory ?? "primary scope";
    alerts.push({
      color: "waste",
      text: `${outOfScope.size} files accessed outside ${primary}/`
    });
  }

  return {
    filesAccessed: allFiles.length,
    filesModified: modified.size,
    outOfScopeFiles: outOfScope.size,
    groups: toGroups(grouped),
    outOfScopeGroups: toGroups(outGrouped),
    alerts
  };
}

function buildWasteIssues(input: RawAnalysisFile): WasteIssueRow[] {
  const issues = (input.waste?.issues ?? []).map((issue) => ({
    type: issue.type,
    severity: issue.severity,
    detail: issue.detail,
    wastedCalls: issue.wastedCalls,
    explanation: SCORE_EXPLANATIONS[issue.type]
  }));

  issues.sort((left, right) => {
    const severityDiff = SEVERITY_ORDER[left.severity] - SEVERITY_ORDER[right.severity];
    if (severityDiff !== 0) return severityDiff;
    return right.wastedCalls - left.wastedCalls;
  });

  return issues;
}

function inferDurationMinutes(startedAt: string | null, endedAt: string | null, fallback: number): number {
  if (fallback > 0) return fallback;
  if (!startedAt || !endedAt) return 0;
  const startMs = new Date(startedAt).getTime();
  const endMs = new Date(endedAt).getTime();
  if (Number.isNaN(startMs) || Number.isNaN(endMs) || endMs <= startMs) return 0;
  return Math.round((endMs - startMs) / 60000);
}

function fileNameToBranch(filePath: string): string | null {
  const base = path.basename(filePath);
  if (!base.endsWith(".analysis.json")) return null;
  return null;
}

function toSessionView(input: RawAnalysisFile, sourcePath: string): SessionViewModel {
  const wasteRefs = buildWasteSet(input);
  const events = buildEventRows(input, wasteRefs);
  const firstEvent = events[0];
  const lastEvent = events[events.length - 1];

  const score = clamp(asNumber(input.scores?.overall, 0));
  const grade = deriveGrade(score, input.scores?.grade);

  const startedAt = firstEvent?.timestamp ?? null;
  const endedAt = lastEvent?.timestamp ?? startedAt;

  const wasteRate = clamp(asNumber(input.waste?.wastePercentage, 0));
  const cost = asNumber(input.summary?.estimatedCost, 0);
  const durationMinutes = inferDurationMinutes(startedAt, endedAt, asNumber(input.summary?.durationMinutes, 0));

  const userPrompt =
    input.meta?.taskDescription ??
    events.find((event) => event.typeLabel === "user")?.content ??
    "Session analysis";
  const fallbackId = path.basename(sourcePath).replace(/\.analysis\.json$/i, "");
  const resolvedId =
    asString(input.summary?.sessionId) ??
    (fallbackId.length > 0 ? fallbackId : `session-${Math.random().toString(36).slice(2, 9)}`);

  return {
    id: resolvedId,
    score,
    grade,
    gradeColorVar: GRADE_COLOR_VAR[grade],
    startedAt,
    endedAt,
    startedLabel: formatAbsoluteDate(startedAt),
    relativeDate: formatRelativeDate(endedAt),
    taskDescription: truncate(userPrompt, 68),
    branch: input.meta?.branch ?? fileNameToBranch(sourcePath),
    directory: input.meta?.directory ?? input.setup?.projectPath ?? null,
    model: input.meta?.model ?? null,
    cost,
    wastedCost: cost * (wasteRate / 100),
    wasteRate,
    totalCalls: asNumber(input.waste?.totalCalls, asNumber(input.summary?.totalToolCalls, 0)),
    wastedCalls: asNumber(input.waste?.wastedCalls, 0),
    durationMinutes,
    durationLabel: minutesToLabel(durationMinutes),
    scoreBreakdown: {
      waste: clamp(asNumber(input.scores?.waste, 0)),
      scope: clamp(asNumber(input.scores?.scope, 0)),
      retries: clamp(asNumber(input.scores?.retry, 0)),
      efficiency: clamp(asNumber(input.scores?.efficiency, 0))
    },
    verdict: VERDICTS[grade],
    retriesRate: asNumber(input.retries?.retryRate, 0),
    tokens: asNumber(input.summary?.totalTokens, 0),
    narrative: input.narrative?.paragraphs ?? [],
    heatmap: buildHeatmapModel(input, wasteRefs),
    wasteIssues: buildWasteIssues(input),
    scope: buildScopeSummary(input),
    events
  };
}

function buildRecurringPatterns(sessions: SessionViewModel[]): RecurringPattern[] {
  const recent = sessions.slice(0, 10);
  const counts = new Map<WasteIssueType, { frequency: number; wasted: number }>();

  for (const session of recent) {
    const groupedByType = new Map<WasteIssueType, number>();
    for (const issue of session.wasteIssues) {
      groupedByType.set(issue.type, (groupedByType.get(issue.type) ?? 0) + issue.wastedCalls);
    }

    for (const [type, wasted] of groupedByType.entries()) {
      const current = counts.get(type) ?? { frequency: 0, wasted: 0 };
      counts.set(type, {
        frequency: current.frequency + 1,
        wasted: current.wasted + wasted
      });
    }
  }

  return [...counts.entries()]
    .filter(([, value]) => value.frequency >= 3)
    .map(([type, value]) => ({
      type,
      title: WASTE_PATTERN_TITLES[type],
      frequency: value.frequency,
      avgWastedCalls: value.wasted / value.frequency
    }))
    .sort((left, right) => right.frequency - left.frequency);
}

function buildMetrics(sessions: SessionViewModel[]): OverviewMetrics {
  const recentFive = sessions.slice(0, 5);
  const recentTen = sessions.slice(0, 10);

  const currentGradeScore = average(recentFive.map((session) => session.score));

  const newerHalf = recentTen.slice(0, 5);
  const olderHalf = recentTen.slice(5, 10);

  const trendToWaste = average(newerHalf.map((session) => session.wasteRate));
  const trendFromWaste = olderHalf.length > 0 ? average(olderHalf.map((session) => session.wasteRate)) : trendToWaste;

  let trendLabel: OverviewMetrics["trendLabel"] = "stable";
  let trendArrow: OverviewMetrics["trendArrow"] = "→";

  if (trendToWaste < trendFromWaste - 1) {
    trendLabel = "improving";
    trendArrow = "↑";
  } else if (trendToWaste > trendFromWaste + 1) {
    trendLabel = "declining";
    trendArrow = "↓";
  }

  return {
    currentGrade: toGrade(currentGradeScore),
    currentGradeScore,
    currentGradeSessions: recentFive.length,
    avgCostPerSession: average(recentTen.map((session) => session.cost)),
    avgWasteRate: average(recentTen.map((session) => session.wasteRate)),
    trendLabel,
    trendArrow,
    trendFromWaste,
    trendToWaste
  };
}

function buildToolTimeline(start: Date, minutes: number, profile: Record<string, number>): RawAnalysisFile["heatmap"] {
  const tools = Object.entries(profile).map(([name, intensity], toolIndex) => {
    const timeline: Record<string, number> = {};
    let count = 0;
    for (let minute = 0; minute < minutes; minute += 1) {
      const active = (minute + toolIndex) % (Math.max(2, Math.floor(8 / Math.max(1, intensity)))) === 0;
      if (!active) continue;
      const stamp = new Date(start.getTime() + minute * 60_000);
      const key = `${String(stamp.getHours()).padStart(2, "0")}:${String(stamp.getMinutes()).padStart(2, "0")}`;
      const bucket = Math.max(1, Math.round((intensity / 5) * ((minute % 3) + 1)));
      timeline[key] = bucket;
      count += bucket;
    }
    return {
      name,
      count,
      percentage: 0,
      timeline
    };
  });

  const total = tools.reduce((sum, tool) => sum + tool.count, 0);
  for (const tool of tools) {
    tool.percentage = total > 0 ? (tool.count / total) * 100 : 0;
  }

  return {
    total,
    tools: tools.sort((left, right) => right.count - left.count)
  };
}

function createDemoAnalysis(index: number): RawAnalysisFile {
  const definitions = [
    {
      task: "Fix JWT expiration in auth middleware",
      branch: "fix/jwt-expiry",
      score: 41,
      waste: 38,
      cost: 1.42,
      duration: 11,
      grade: "D" as Grade,
      toolCalls: 34,
      wastedCalls: 13
    },
    {
      task: "Add pagination to /api/users endpoint",
      branch: "feat/pagination",
      score: 79,
      waste: 12,
      cost: 0.86,
      duration: 7,
      grade: "B" as Grade,
      toolCalls: 26,
      wastedCalls: 3
    },
    {
      task: "Update README with new API docs",
      branch: "docs/api",
      score: 94,
      waste: 3,
      cost: 0.22,
      duration: 2,
      grade: "A" as Grade,
      toolCalls: 12,
      wastedCalls: 1
    },
    {
      task: "Refactor billing retry handler",
      branch: "refactor/billing-retries",
      score: 66,
      waste: 22,
      cost: 1.08,
      duration: 9,
      grade: "C" as Grade,
      toolCalls: 31,
      wastedCalls: 7
    },
    {
      task: "Stabilize flaky CI check for auth suite",
      branch: "fix/auth-ci",
      score: 72,
      waste: 19,
      cost: 1.11,
      duration: 10,
      grade: "C" as Grade,
      toolCalls: 29,
      wastedCalls: 6
    },
    {
      task: "Implement audit logging for account actions",
      branch: "feat/audit-log",
      score: 84,
      waste: 9,
      cost: 0.92,
      duration: 8,
      grade: "B" as Grade,
      toolCalls: 25,
      wastedCalls: 2
    },
    {
      task: "Patch webhook signature verification",
      branch: "fix/webhook-signature",
      score: 58,
      waste: 29,
      cost: 1.56,
      duration: 13,
      grade: "D" as Grade,
      toolCalls: 37,
      wastedCalls: 11
    },
    {
      task: "Improve dashboard query performance",
      branch: "perf/dashboard-query",
      score: 88,
      waste: 8,
      cost: 0.78,
      duration: 6,
      grade: "B" as Grade,
      toolCalls: 21,
      wastedCalls: 2
    },
    {
      task: "Migrate config parser to strict mode",
      branch: "chore/strict-config",
      score: 76,
      waste: 15,
      cost: 0.95,
      duration: 8,
      grade: "B" as Grade,
      toolCalls: 24,
      wastedCalls: 4
    },
    {
      task: "Fix OAuth callback race condition",
      branch: "fix/oauth-race",
      score: 69,
      waste: 24,
      cost: 1.27,
      duration: 11,
      grade: "C" as Grade,
      toolCalls: 33,
      wastedCalls: 8
    },
    {
      task: "Harden session cleanup logic",
      branch: "fix/session-cleanup",
      score: 81,
      waste: 11,
      cost: 0.83,
      duration: 7,
      grade: "B" as Grade,
      toolCalls: 23,
      wastedCalls: 3
    },
    {
      task: "Extract shared form validation utilities",
      branch: "refactor/forms",
      score: 73,
      waste: 17,
      cost: 0.89,
      duration: 8,
      grade: "B" as Grade,
      toolCalls: 28,
      wastedCalls: 5
    },
    {
      task: "Repair broken schema migration",
      branch: "fix/schema-migration",
      score: 52,
      waste: 33,
      cost: 1.63,
      duration: 14,
      grade: "D" as Grade,
      toolCalls: 39,
      wastedCalls: 12
    },
    {
      task: "Tune model selection defaults",
      branch: "feat/model-defaults",
      score: 86,
      waste: 7,
      cost: 0.74,
      duration: 6,
      grade: "B" as Grade,
      toolCalls: 19,
      wastedCalls: 1
    }
  ] as const;

  const picked = definitions[index % definitions.length];
  const now = Date.now();
  const start = new Date(now - index * 2 * 60 * 60 * 1000 - picked.duration * 60_000);

  const evidence: NonNullable<RawAnalysisFile["evidenceIndex"]> = [];

  for (let i = 0; i < picked.toolCalls; i += 1) {
    const timestamp = new Date(start.getTime() + i * 20_000).toISOString();
    if (i === 0) {
      evidence.push({
        id: 0,
        eventIndex: 0,
        timestamp,
        type: "user_message",
        detail: picked.task
      });
      continue;
    }

    if (i === 1) {
      evidence.push({
        id: 1,
        eventIndex: 1,
        timestamp,
        type: "assistant_message",
        detail: "Inspecting relevant files and running focused checks."
      });
      continue;
    }

    const toolCycle = ["file_read", "shell", "file_edit", "search", "list_dir"] as const;
    const tool = toolCycle[i % toolCycle.length];
    const pathValue =
      i % 11 === 0
        ? ".env"
        : i % 7 === 0
          ? "README.md"
          : `src/auth/module-${(i % 5) + 1}.ts`;

    evidence.push({
      id: i,
      eventIndex: i,
      timestamp,
      type: "tool_call",
      detail: `${tool} called`,
      path: pathValue,
      tool
    });

    evidence.push({
      id: 1000 + i,
      eventIndex: 1000 + i,
      timestamp: new Date(new Date(timestamp).getTime() + 3_000).toISOString(),
      type: "tool_result",
      detail: i % 9 === 0 ? "Tool result returned error" : "Tool result returned success",
      tool
    });
  }

  const redundantRefs = evidence
    .filter((entry) => entry.type === "tool_call" && entry.tool === "file_read")
    .slice(1, 1 + Math.max(1, Math.floor(picked.wastedCalls / 3)))
    .map((entry) => entry.id);

  const retryRefs = evidence
    .filter((entry) => entry.type === "tool_result" && /error/i.test(entry.detail))
    .slice(0, Math.max(1, Math.floor(picked.wastedCalls / 4)))
    .map((entry) => entry.id);

  const issueSet: NonNullable<RawAnalysisFile["waste"]>["issues"] = [
    {
      type: "redundant_reads",
      severity: picked.waste > 25 ? "critical" : "warning",
      detail: `Read src/auth/module-2.ts ${Math.max(3, redundantRefs.length + 1)} times — ${Math.max(2, redundantRefs.length)} reads were redundant`,
      wastedCalls: Math.max(2, Math.floor(picked.wastedCalls * 0.35)),
      occurrences: 1,
      evidenceRefs: redundantRefs
    },
    {
      type: "command_retries",
      severity: picked.waste > 20 ? "warning" : "info",
      detail: `Repeated npm test command ${Math.max(2, retryRefs.length + 1)} times without fixing initial failure`,
      wastedCalls: Math.max(1, Math.floor(picked.wastedCalls * 0.28)),
      occurrences: 1,
      evidenceRefs: retryRefs
    },
    {
      type: "tool_errors",
      severity: picked.waste > 30 ? "critical" : "warning",
      detail: `${Math.max(1, retryRefs.length)} tool errors increased execution churn`,
      wastedCalls: Math.max(1, Math.floor(picked.wastedCalls * 0.22)),
      occurrences: Math.max(1, retryRefs.length),
      evidenceRefs: retryRefs
    }
  ];

  if (picked.waste > 20) {
    issueSet.push({
      type: "circular_edits",
      severity: "warning",
      detail: "Repeated back-and-forth edits in auth middleware before convergence",
      wastedCalls: Math.max(1, Math.floor(picked.wastedCalls * 0.15)),
      occurrences: 1,
      evidenceRefs: redundantRefs.slice(0, 2)
    });
  }

  return {
    meta: {
      branch: picked.branch,
      model: "claude-sonnet-4.5",
      directory: "/Users/dev/myproject",
      taskDescription: picked.task
    },
    summary: {
      sessionId: `demo-${index + 1}`,
      durationMinutes: picked.duration,
      totalEvents: evidence.length,
      totalToolCalls: picked.toolCalls,
      estimatedCost: picked.cost,
      totalTokens: 60000 + index * 1700
    },
    scores: {
      overall: picked.score,
      grade: picked.grade,
      waste: clamp(100 - picked.waste * 2),
      scope: clamp(72 - picked.waste * 0.4),
      retry: clamp(68 - picked.waste * 0.5),
      efficiency: clamp(92 - picked.waste)
    },
    waste: {
      wastedCalls: picked.wastedCalls,
      totalCalls: picked.toolCalls,
      wastePercentage: picked.waste,
      issues: issueSet
    },
    scope: {
      filesAccessed: [
        "src/auth/module-1.ts",
        "src/auth/module-2.ts",
        "src/auth/module-3.ts",
        ".env",
        "README.md"
      ],
      filesModified: ["src/auth/module-2.ts", "src/auth/module-3.ts", "README.md"],
      outOfScopeFiles: ["README.md", ".env"],
      sensitiveAccess: [
        {
          path: ".env",
          tool: "file_read",
          timestamp: new Date(start.getTime() + 200_000).toISOString()
        }
      ],
      primaryDirectory: "src/auth"
    },
    retries: {
      totalRetries: Math.max(0, Math.floor(picked.wastedCalls / 3)),
      retryRate: picked.waste / 2
    },
    heatmap: buildToolTimeline(start, picked.duration + 2, {
      file_read: 5,
      shell: 3,
      file_edit: 3,
      search: 2,
      list_dir: 2
    }),
    narrative: {
      paragraphs: [
        `Session shows **${picked.grade} tier** execution with concentrated waste in repeated tool cycles and retries.`,
        "Most inefficiency came from context re-acquisition and command retries after failures.",
        "Work converged eventually, but fewer redundant reads would materially improve both cost and completion speed."
      ]
    },
    evidenceIndex: evidence,
    setup: {
      projectPath: "/Users/dev/myproject"
    }
  };
}

function createDemoSessions(count = 14): SessionViewModel[] {
  const sessions = Array.from({ length: count }, (_, index) =>
    toSessionView(createDemoAnalysis(index), `demo-${index + 1}.analysis.json`)
  );
  sessions.sort(compareByEndedAt);
  return sessions;
}

const loadSessions = cache(async (): Promise<SessionViewModel[]> => {
  const files = await listAnalysisFiles();
  const sessions: SessionViewModel[] = [];

  for (const filePath of files) {
    const parsed = await readAnalysis(filePath);
    if (!parsed) continue;
    sessions.push(toSessionView(parsed, filePath));
  }

  if (sessions.length === 0) {
    return createDemoSessions(14);
  }

  sessions.sort(compareByEndedAt);
  return sessions;
});

export async function loadWorkbenchData(): Promise<WorkbenchData> {
  const sessions = await loadSessions();
  return {
    sessions,
    metrics: buildMetrics(sessions),
    recurringPatterns: buildRecurringPatterns(sessions)
  };
}

export async function loadSession(id: string): Promise<SessionViewModel | null> {
  const sessions = await loadSessions();
  return sessions.find((session) => session.id === id) ?? null;
}

export async function loadSessionOrFirst(id: string): Promise<SessionViewModel | null> {
  const sessions = await loadSessions();
  return sessions.find((session) => session.id === id) ?? sessions[0] ?? null;
}
