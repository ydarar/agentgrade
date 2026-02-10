import {
  detectCircularEdits,
  detectCommandRetries,
  detectErrors,
  detectRedundantFileReads
} from "../detectors/index.js";
import { generateNarrativeFromAnalysis } from "../narrative/index.js";
import { analyzeScope } from "../scope/index.js";
import { scoreAnalysis } from "../scoring/index.js";
import type {
  AnalysisContext,
  BaselineDelta,
  Diagnosis,
  EvidenceRecord,
  OptimizationLoop,
  ParsedSession,
  RankedAction,
  RetryAnalysis,
  ScopeAnalysis,
  SessionAnalysisResult,
  SessionEvent,
  ToolHeatmap,
  WasteAnalysis,
  WasteIssue
} from "../types/index.js";

function extractPath(input: Record<string, unknown>): string | null {
  const value = input.path ?? input.file_path ?? input.filePath;
  return typeof value === "string" && value.length > 0 ? value : null;
}

function formatMinute(timestamp: string): string {
  const date = new Date(timestamp);
  if (Number.isNaN(date.getTime())) {
    return "00:00";
  }
  const hours = String(date.getUTCHours()).padStart(2, "0");
  const minutes = String(date.getUTCMinutes()).padStart(2, "0");
  return `${hours}:${minutes}`;
}

function truncate(text: string, maxLength = 180): string {
  if (text.length <= maxLength) {
    return text;
  }
  return `${text.slice(0, maxLength - 1)}…`;
}

function resolveWastedToolCallRefs(events: SessionEvent[], issues: WasteIssue[]): Set<number> {
  const eventByIndex = new Map<number, SessionEvent>();
  const toolCallByUseId = new Map<string, number>();
  const nearestToolCallBefore = new Map<number, number>();
  let lastToolCallIndex = -1;

  for (const event of events) {
    nearestToolCallBefore.set(event.index, lastToolCallIndex);
    eventByIndex.set(event.index, event);
    if (event.type === "tool_call") {
      lastToolCallIndex = event.index;
      if (event.toolUseId) {
        toolCallByUseId.set(event.toolUseId, event.index);
      }
    }
  }

  const wastedToolCallRefs = new Set<number>();
  for (const issue of issues) {
    for (const ref of issue.evidenceRefs) {
      const event = eventByIndex.get(ref);
      if (!event) {
        continue;
      }
      if (event.type === "tool_call") {
        wastedToolCallRefs.add(event.index);
        continue;
      }
      if (event.type !== "tool_result") {
        continue;
      }

      if (event.toolUseId) {
        const callRef = toolCallByUseId.get(event.toolUseId);
        if (callRef !== undefined) {
          wastedToolCallRefs.add(callRef);
          continue;
        }
      }

      const fallbackCallRef = nearestToolCallBefore.get(event.index);
      if (typeof fallbackCallRef === "number" && fallbackCallRef >= 0) {
        wastedToolCallRefs.add(fallbackCallRef);
      }
    }
  }

  return wastedToolCallRefs;
}

function buildWasteAnalysis(events: SessionEvent[]): WasteAnalysis {
  const issues: WasteIssue[] = [
    ...detectRedundantFileReads(events),
    ...detectCommandRetries(events),
    ...detectCircularEdits(events),
    ...detectErrors(events)
  ];

  const totalCalls = events.filter((event) => event.type === "tool_call").length;
  const wastedCalls = resolveWastedToolCallRefs(events, issues).size;
  const wastePercentage = totalCalls === 0 ? 0 : (wastedCalls / totalCalls) * 100;

  return {
    issues,
    wastedCalls,
    totalCalls,
    wastePercentage
  };
}

function buildRetryAnalysis(events: SessionEvent[]): RetryAnalysis {
  const toolById = new Map<string, string>();
  for (const event of events) {
    if (event.type === "tool_call" && event.toolUseId) {
      toolById.set(event.toolUseId, event.toolName);
    }
  }

  const sequences: RetryAnalysis["sequences"] = [];
  let current: RetryAnalysis["sequences"][number] | null = null;

  for (const event of events) {
    if (event.type !== "tool_result") {
      continue;
    }
    const tool = event.toolUseId ? toolById.get(event.toolUseId) ?? "unknown" : "unknown";
    if (!event.isError) {
      if (current && current.attempts >= 2) {
        sequences.push(current);
      }
      current = null;
      continue;
    }

    if (current && current.tool === tool) {
      current.attempts += 1;
      current.failedCalls += 1;
      current.evidenceRefs.push(event.index);
    } else {
      if (current && current.attempts >= 2) {
        sequences.push(current);
      }
      current = {
        tool,
        attempts: 1,
        startIndex: event.index,
        failedCalls: 1,
        evidenceRefs: [event.index]
      };
    }
  }

  if (current && current.attempts >= 2) {
    sequences.push(current);
  }

  const totalRetries = sequences.reduce((sum, sequence) => sum + Math.max(0, sequence.attempts - 1), 0);
  const totalCalls = events.filter((event) => event.type === "tool_call").length;
  const retryRate = totalCalls === 0 ? 0 : (totalRetries / totalCalls) * 100;

  return {
    sequences,
    totalRetries,
    retryRate
  };
}

function buildHeatmap(events: SessionEvent[]): ToolHeatmap {
  const grouped = new Map<string, { count: number; timeline: Record<string, number> }>();
  let total = 0;

  for (const event of events) {
    if (event.type !== "tool_call") {
      continue;
    }
    total += 1;
    const minute = formatMinute(event.timestamp);
    if (!grouped.has(event.toolName)) {
      grouped.set(event.toolName, {
        count: 0,
        timeline: {}
      });
    }
    const entry = grouped.get(event.toolName);
    if (!entry) {
      continue;
    }
    entry.count += 1;
    entry.timeline[minute] = (entry.timeline[minute] ?? 0) + 1;
  }

  const tools = [...grouped.entries()]
    .map(([name, entry]) => ({
      name,
      count: entry.count,
      percentage: total === 0 ? 0 : (entry.count / total) * 100,
      timeline: entry.timeline
    }))
    .sort((left, right) => right.count - left.count);

  return {
    tools,
    total
  };
}

function buildEvidenceIndex(events: SessionEvent[]): EvidenceRecord[] {
  return events.map((event) => {
    if (event.type === "tool_call") {
      const filePath = extractPath(event.input);
      return {
        id: event.index,
        eventIndex: event.index,
        timestamp: event.timestamp,
        type: event.type,
        detail: `${event.toolNameOriginal} called`,
        path: filePath ?? undefined,
        tool: event.toolName
      };
    }
    if (event.type === "tool_result") {
      return {
        id: event.index,
        eventIndex: event.index,
        timestamp: event.timestamp,
        type: event.type,
        detail: event.isError ? "Tool result returned error" : "Tool result returned success"
      };
    }
    if (event.type === "thinking") {
      return {
        id: event.index,
        eventIndex: event.index,
        timestamp: event.timestamp,
        type: event.type,
        detail: truncate(event.text)
      };
    }
    return {
      id: event.index,
      eventIndex: event.index,
      timestamp: event.timestamp,
      type: event.type,
      detail: truncate(event.text)
    };
  });
}

function buildBaselineDelta(
  baseline: AnalysisContext["baseline"],
  currentOverall: number,
  currentWaste: number
): BaselineDelta | null {
  if (!baseline || baseline.sessions.length === 0) {
    return null;
  }
  const sampleSize = baseline.sessions.length;
  const averageScore = baseline.sessions.reduce((sum, session) => sum + session.overallScore, 0) / sampleSize;
  const averageWastePercentage =
    baseline.sessions.reduce((sum, session) => sum + session.wastePercentage, 0) / sampleSize;

  return {
    sampleSize,
    averageScore,
    scoreDelta: currentOverall - averageScore,
    averageWastePercentage,
    wasteDelta: currentWaste - averageWastePercentage
  };
}

function refsForOutOfScope(scope: ScopeAnalysis, events: SessionEvent[]): number[] {
  if (scope.outOfScopeFiles.length === 0) {
    return [];
  }
  const wanted = new Set(scope.outOfScopeFiles);
  return events
    .filter((event) => event.type === "tool_call")
    .filter((event) => {
      const filePath = extractPath(event.input);
      return !!filePath && wanted.has(filePath);
    })
    .map((event) => event.index);
}

function refsForSensitive(scope: ScopeAnalysis, events: SessionEvent[]): number[] {
  if (scope.sensitiveAccess.length === 0) {
    return [];
  }
  const wanted = new Set(scope.sensitiveAccess.map((entry) => entry.path));
  return events
    .filter((event) => event.type === "tool_call")
    .filter((event) => {
      const filePath = extractPath(event.input);
      return !!filePath && wanted.has(filePath);
    })
    .map((event) => event.index);
}

function setupEvidenceRefs(events: SessionEvent[], limit = 3): number[] {
  return events
    .filter((event) => event.type === "tool_call")
    .slice(0, limit)
    .map((event) => event.index);
}

function pushDiagnosis(diagnoses: Diagnosis[], diagnosis: Diagnosis): void {
  if (diagnosis.evidenceRefs.length === 0) {
    return;
  }
  diagnoses.push({
    ...diagnosis,
    confidence: Number(Math.max(0, Math.min(1, diagnosis.confidence)).toFixed(2))
  });
}

function buildDiagnoses(input: {
  waste: WasteAnalysis;
  retries: RetryAnalysis;
  scope: ScopeAnalysis;
  events: SessionEvent[];
  setup: AnalysisContext["setupSnapshot"];
  baselineDelta: BaselineDelta | null;
}): Diagnosis[] {
  const diagnoses: Diagnosis[] = [];

  for (const issue of input.waste.issues) {
    if (issue.type === "redundant_reads") {
      pushDiagnosis(diagnoses, {
        id: "context-reacquisition-loop",
        title: "Context Reacquisition Loop",
        description: "The agent repeatedly re-read the same file, suggesting weak working memory for active code context.",
        severity: issue.severity === "critical" ? "high" : "medium",
        confidence: 0.6 + Math.min(0.3, issue.occurrences * 0.05),
        evidenceRefs: issue.evidenceRefs
      });
    }
    if (issue.type === "command_retries") {
      pushDiagnosis(diagnoses, {
        id: "retry-loop-without-state-change",
        title: "Retry Loop Without State Change",
        description: "Identical shell commands were repeated, indicating retries happened before the failure cause was resolved.",
        severity: "high",
        confidence: 0.72,
        evidenceRefs: issue.evidenceRefs
      });
    }
    if (issue.type === "circular_edits") {
      pushDiagnosis(diagnoses, {
        id: "edit-oscillation",
        title: "Edit Oscillation",
        description: "Files were edited repeatedly in one session, indicating iteration without converging quickly.",
        severity: "medium",
        confidence: 0.68,
        evidenceRefs: issue.evidenceRefs
      });
    }
    if (issue.type === "tool_errors") {
      pushDiagnosis(diagnoses, {
        id: "execution-friction",
        title: "Execution Friction",
        description: "Frequent tool errors consumed budget and increased execution churn.",
        severity: issue.severity === "critical" ? "high" : "medium",
        confidence: 0.65 + Math.min(0.2, issue.occurrences * 0.04),
        evidenceRefs: issue.evidenceRefs
      });
    }
  }

  const scopeRefs = refsForOutOfScope(input.scope, input.events);
  if (scopeRefs.length > 0) {
    pushDiagnosis(diagnoses, {
      id: "scope-drift",
      title: "Scope Drift",
      description: "Tooling activity drifted outside the primary working directory for the task.",
      severity: "medium",
      confidence: 0.7,
      evidenceRefs: scopeRefs
    });
  }

  const sensitiveRefs = refsForSensitive(input.scope, input.events);
  if (sensitiveRefs.length > 0) {
    pushDiagnosis(diagnoses, {
      id: "sensitive-boundary-risk",
      title: "Sensitive Boundary Risk",
      description: "Sensitive files were accessed during execution, increasing security and reliability risk.",
      severity: "high",
      confidence: 0.78,
      evidenceRefs: sensitiveRefs
    });
  }

  if (input.retries.totalRetries > 0 && input.retries.sequences.length > 0) {
    pushDiagnosis(diagnoses, {
      id: "error-retry-cascading",
      title: "Error Retry Cascading",
      description: "Consecutive failed calls to the same tool suggest repeated attempts before state changed.",
      severity: "medium",
      confidence: 0.67,
      evidenceRefs: input.retries.sequences.flatMap((sequence) => sequence.evidenceRefs)
    });
  }

  if (input.setup && !input.setup.claudeMd.exists) {
    pushDiagnosis(diagnoses, {
      id: "missing-claude-guidance",
      title: "Missing CLAUDE.md Guidance",
      description: "No project-specific CLAUDE.md instructions were found, reducing consistency in agent behavior.",
      severity: "medium",
      confidence: 0.62,
      evidenceRefs: input.events.filter((event) => event.type === "user_message").map((event) => event.index)
    });
  }

  if (input.setup && !input.setup.hooks.hasSessionEndHook) {
    pushDiagnosis(diagnoses, {
      id: "missing-session-hook",
      title: "Missing Session-End Observability Hook",
      description: "Session-end hook was not detected in Claude settings, reducing analysis coverage.",
      severity: "low",
      confidence: 0.86,
      evidenceRefs: input.events.filter((event) => event.type === "tool_call").slice(0, 2).map((event) => event.index)
    });
  }

  if (input.setup && (!input.setup.mcp.exists || input.setup.mcp.toolCount < 3)) {
    pushDiagnosis(diagnoses, {
      id: "mcp-coverage-gap",
      title: "MCP Coverage Gap",
      description: "MCP tooling is missing or too thin for this project, increasing manual tool churn.",
      severity: "high",
      confidence: 0.8,
      evidenceRefs: setupEvidenceRefs(input.events)
    });
  }

  if (input.baselineDelta && input.baselineDelta.sampleSize >= 5 && (input.baselineDelta.scoreDelta ?? 0) < -10) {
    pushDiagnosis(diagnoses, {
      id: "regression-vs-baseline",
      title: "Regression vs Recent Baseline",
      description: "Session performance regressed materially versus recent project sessions.",
      severity: "high",
      confidence: 0.74,
      evidenceRefs: input.waste.issues.flatMap((issue) => issue.evidenceRefs).slice(0, 8)
    });
  }

  return diagnoses;
}

function priorityScore(impact: number, confidence: number, effort: number): number {
  const effortInverse = Math.max(1, 11 - effort);
  return Number((impact * confidence * effortInverse).toFixed(2));
}

function buildActions(diagnoses: Diagnosis[]): RankedAction[] {
  const actions: RankedAction[] = [];

  for (const diagnosis of diagnoses) {
    switch (diagnosis.id) {
      case "context-reacquisition-loop":
        actions.push({
          id: "action-memory-checkpoints",
          title: "Add working-memory checkpoints to CLAUDE.md",
          why: "Repeated file re-reads show context was lost between edits.",
          category: "prompting",
          impact: 8,
          confidence: diagnosis.confidence,
          effort: 3,
          priorityScore: priorityScore(8, diagnosis.confidence, 3),
          evidenceRefs: diagnosis.evidenceRefs,
          steps: [
            "Add a rule to summarize current file state before any new read.",
            "Require re-read only after write/edit to the same file.",
            "Keep a short active-file list in prompt context."
          ]
        });
        break;
      case "retry-loop-without-state-change":
      case "error-retry-cascading":
        actions.push({
          id: "action-retry-guardrail",
          title: "Introduce retry guardrails for shell failures",
          why: "Repeated command retries indicate failure triage is missing.",
          category: "workflow",
          impact: 9,
          confidence: diagnosis.confidence,
          effort: 4,
          priorityScore: priorityScore(9, diagnosis.confidence, 4),
          evidenceRefs: diagnosis.evidenceRefs,
          steps: [
            "Require root-cause note after first shell failure.",
            "Block identical retry unless a file or dependency changed.",
            "Capture failing stderr summary before rerun."
          ]
        });
        break;
      case "edit-oscillation":
        actions.push({
          id: "action-edit-convergence",
          title: "Add edit convergence checkpoints",
          why: "Back-and-forth edits signal low-confidence iteration.",
          category: "workflow",
          impact: 7,
          confidence: diagnosis.confidence,
          effort: 5,
          priorityScore: priorityScore(7, diagnosis.confidence, 5),
          evidenceRefs: diagnosis.evidenceRefs,
          steps: [
            "Require hypothesis statement before each additional edit to same file.",
            "Run focused validation after every second edit.",
            "Escalate to alternative fix path after three reversals."
          ]
        });
        break;
      case "scope-drift":
        actions.push({
          id: "action-scope-boundary",
          title: "Strengthen task scope boundaries",
          why: "Out-of-scope file access diluted execution focus.",
          category: "scope",
          impact: 8,
          confidence: diagnosis.confidence,
          effort: 3,
          priorityScore: priorityScore(8, diagnosis.confidence, 3),
          evidenceRefs: diagnosis.evidenceRefs,
          steps: [
            "Add primary directory and forbidden paths to CLAUDE.md.",
            "Require explicit user confirmation before touching out-of-scope files.",
            "Emit a scope note when first out-of-scope path is requested."
          ]
        });
        break;
      case "sensitive-boundary-risk":
        actions.push({
          id: "action-sensitive-guardrails",
          title: "Add sensitive-path access guardrails",
          why: "Sensitive file access should be tightly controlled.",
          category: "setup",
          impact: 9,
          confidence: diagnosis.confidence,
          effort: 2,
          priorityScore: priorityScore(9, diagnosis.confidence, 2),
          evidenceRefs: diagnosis.evidenceRefs,
          steps: [
            "Add sensitive path denylist in CLAUDE.md instructions.",
            "Require explicit approval gate before reading secret-like files.",
            "Record sensitive access reason in session notes."
          ]
        });
        break;
      case "missing-claude-guidance":
        actions.push({
          id: "action-create-claude-md",
          title: "Create a project CLAUDE.md policy file",
          why: "Missing guidance increases variability in tool behavior.",
          category: "setup",
          impact: 7,
          confidence: diagnosis.confidence,
          effort: 2,
          priorityScore: priorityScore(7, diagnosis.confidence, 2),
          evidenceRefs: diagnosis.evidenceRefs,
          steps: [
            "Document scope boundaries and sensitive path policy.",
            "Document test-before-retry behavior.",
            "Document preferred tooling sequence for common fixes."
          ]
        });
        break;
      case "missing-session-hook":
        actions.push({
          id: "action-enable-hook",
          title: "Enable agentgrade SessionEnd hook",
          why: "Without hook coverage, improvement feedback is incomplete.",
          category: "setup",
          impact: 6,
          confidence: diagnosis.confidence,
          effort: 1,
          priorityScore: priorityScore(6, diagnosis.confidence, 1),
          evidenceRefs: diagnosis.evidenceRefs,
          steps: ["Run `npx agentgrade init`.", "Verify SessionEnd command in Claude settings."]
        });
        break;
      case "mcp-coverage-gap":
        actions.push({
          id: "action-mcp-baseline",
          title: "Install a project MCP baseline",
          why: "Thin MCP setup increases repeated manual reads, shell retries, and context churn.",
          category: "setup",
          impact: 9,
          confidence: diagnosis.confidence,
          effort: 3,
          priorityScore: priorityScore(9, diagnosis.confidence, 3),
          evidenceRefs: diagnosis.evidenceRefs,
          steps: [
            "Add `.mcp.json` with at least file, search, and test/run capabilities.",
            "Restrict tools to least privilege for the project root.",
            "Re-run similar tasks and compare waste/retry deltas over the next 3 sessions."
          ]
        });
        break;
      case "regression-vs-baseline":
        actions.push({
          id: "action-regression-review",
          title: "Run a setup regression review",
          why: "Current session underperformed recent project baseline.",
          category: "tooling",
          impact: 8,
          confidence: diagnosis.confidence,
          effort: 5,
          priorityScore: priorityScore(8, diagnosis.confidence, 5),
          evidenceRefs: diagnosis.evidenceRefs,
          steps: [
            "Compare recent CLAUDE.md / hook / MCP changes.",
            "Roll back one setup variable and observe next session delta.",
            "Keep a changelog of setup adjustments tied to score shifts."
          ]
        });
        break;
      default:
        break;
    }
  }

  actions.sort((left, right) => right.priorityScore - left.priorityScore);
  return actions;
}

function buildOptimizationLoop(input: {
  waste: WasteAnalysis;
  retries: RetryAnalysis;
  scope: ScopeAnalysis;
  setup: AnalysisContext["setupSnapshot"];
  actions: RankedAction[];
}): OptimizationLoop {
  const hasMcpGap = input.actions.some((action) => action.id === "action-mcp-baseline");
  const focusArea: OptimizationLoop["focusArea"] = hasMcpGap
    ? "setup"
    : input.waste.wastePercentage >= 20
      ? "waste"
      : input.retries.retryRate >= 10
        ? "retry"
        : input.scope.outOfScopeFiles.length > 0
          ? "scope"
          : "waste";

  const objectiveByFocus: Record<OptimizationLoop["focusArea"], string> = {
    setup: "Fix MCP coverage first so each session uses the right tools with less manual churn.",
    waste: "Reduce avoidable tool calls by tightening read/edit/retry discipline.",
    retry: "Lower repeated failed attempts by enforcing state change before retries.",
    scope: "Keep edits inside the intended task boundary to prevent drift and wasted calls."
  };

  const wasteTarget = Number(Math.max(5, input.waste.wastePercentage - (hasMcpGap ? 12 : 8)).toFixed(1));
  const retryTarget = Number(Math.max(0, input.retries.retryRate - (hasMcpGap ? 6 : 4)).toFixed(1));
  const topActions = input.actions.slice(0, 3).map((action) => action.id);

  const checklist = [
    hasMcpGap
      ? "Create or expand `.mcp.json` for project-specific tools before the next session."
      : "Apply the highest-priority action before the next similar task.",
    "Run one focused session on the same task type and avoid changing unrelated setup variables.",
    "Compare waste% and retry rate after 3 sessions; keep only changes that improve both."
  ];

  return {
    focusArea,
    objective: objectiveByFocus[focusArea],
    current: {
      wastePercentage: Number(input.waste.wastePercentage.toFixed(1)),
      retryRate: Number(input.retries.retryRate.toFixed(1)),
      mcpConfigured: input.setup?.mcp.exists === true,
      mcpToolCount: input.setup?.mcp.toolCount ?? 0
    },
    target: {
      wastePercentage: wasteTarget,
      retryRate: retryTarget,
      sessions: 3
    },
    recommendedActionIds: topActions,
    checklist
  };
}

function sessionDurationMinutes(start: string | null, end: string | null): number {
  if (!start || !end) {
    return 0;
  }
  const startMs = new Date(start).getTime();
  const endMs = new Date(end).getTime();
  if (Number.isNaN(startMs) || Number.isNaN(endMs) || endMs < startMs) {
    return 0;
  }
  return (endMs - startMs) / 60_000;
}

export function analyzeParsedSession(
  parsed: ParsedSession,
  context: AnalysisContext = {}
): SessionAnalysisResult {
  const generatedAt = new Date().toISOString();
  const waste = buildWasteAnalysis(parsed.events);
  const scope = analyzeScope(parsed.events);
  const retries = buildRetryAnalysis(parsed.events);
  const heatmap = buildHeatmap(parsed.events);
  const scores = scoreAnalysis({
    waste,
    scope,
    retries
  });
  const baselineDelta = buildBaselineDelta(context.baseline ?? null, scores.overall, waste.wastePercentage);
  const diagnoses = buildDiagnoses({
    waste,
    retries,
    scope,
    events: parsed.events,
    setup: context.setupSnapshot ?? null,
    baselineDelta
  });
  const actions = buildActions(diagnoses);
  const optimizationLoop = buildOptimizationLoop({
    waste,
    retries,
    scope,
    setup: context.setupSnapshot ?? null,
    actions
  });
  const narrative = generateNarrativeFromAnalysis({
    summary: {
      sessionId: parsed.metadata.sessionId,
      durationMinutes: sessionDurationMinutes(parsed.startTime, parsed.endTime),
      totalEvents: parsed.events.length,
      totalToolCalls: waste.totalCalls,
      estimatedCost: parsed.estimatedCost,
      totalTokens: parsed.tokens.total,
      malformedLines: parsed.stats.malformedLines,
      deduplicatedEntries: parsed.stats.deduplicatedEntries
    },
    scores,
    waste,
    scope,
    retries,
    actions
  });

  return {
    schemaVersion: 1,
    generatedAt,
    generatedBy: "agentgrade",
    summary: {
      sessionId: parsed.metadata.sessionId,
      durationMinutes: sessionDurationMinutes(parsed.startTime, parsed.endTime),
      totalEvents: parsed.events.length,
      totalToolCalls: waste.totalCalls,
      estimatedCost: parsed.estimatedCost,
      totalTokens: parsed.tokens.total,
      malformedLines: parsed.stats.malformedLines,
      deduplicatedEntries: parsed.stats.deduplicatedEntries
    },
    scores,
    waste,
    scope,
    retries,
    heatmap,
    narrative,
    diagnoses,
    actions,
    optimizationLoop,
    evidenceIndex: buildEvidenceIndex(parsed.events),
    setup: context.setupSnapshot ?? null,
    baselineDelta,
    byok: context.byokRecommendation ?? null
  };
}

// Future pro tier — LLM-powered coaching.
// Will receive: session analysis + setup context + historical patterns.
// Will return: ranked actionable recommendations.
export async function generateDeepNarrative(_analysis: SessionAnalysisResult, _systemContext: unknown = null) {
  return null;
}
