#!/usr/bin/env node

/**
 * analyze-evidence.mjs
 *
 * Deterministic analysis layer for agentgrade evidence.
 * Consumes JSON produced by collect-evidence.mjs (file path or stdin)
 * and emits stable grade/diagnostic/action outputs.
 *
 * Usage:
 *   node analyze-evidence.mjs [options] [evidence_json_path]
 *
 * Options:
 *   --format=markdown   Human-readable output (default: json)
 *   --max-actions=N     Maximum top actions to return (default: 3)
 *   --provider-source-url=URL
 *   --provider-source-date=ISO_DATE
 *   --semantic-provider=embedded|heuristic
 *   --semantic-json-path=PATH
 *   --semantic-confidence-threshold=0.55
 *   --help              Show usage
 */

import { readFile, stat } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { runSemanticJudge } from "./semantic-judge.mjs";

const SCORE_WEIGHTS = {
  reliability: 0.35,
  efficiency: 0.25,
  safety: 0.2,
  scopeControl: 0.2,
};

const IMPACT_RANK = { high: 3, medium: 2, low: 1 };
const EFFORT_RANK = { low: 1, medium: 2, high: 3 };
const SEVERITY_RANK = { critical: 4, high: 3, medium: 2, low: 1 };
const SOURCE_PRIORITY = {
  evidence_backed: 3,
  policy_backed: 2,
  proactive_default: 1,
};

const LANE_WEIGHTS = {
  deterministic: 0.6,
  semantic: 0.4,
};

const SEMANTIC_CONFIDENCE_CONFIG = {
  threshold: 0.55,
  fullWeightThreshold: 0.7,
  lowConfidenceFloor: 0.1,
};

const SEMANTIC_DELTA_CAP = {
  lowConfidence: 4,
  mediumConfidence: 6,
  highConfidence: 8,
  mediumThreshold: 0.7,
  highThreshold: 0.85,
};

const ACTION_CONFIDENCE_FLOOR = 0.6;
const POLICY_TEXT_MIN_CHARS = 200;
const POLICY_TEXT_COVERAGE_MIN = 0.35;

const PROMPT_CONTROL_DEFINITIONS = [
  {
    id: "plan_first_orchestration",
    title: "Plan-first orchestration for non-trivial tasks",
    indicatorGroups: [
      ["plan-first", "plan first", "execution plan", "checklist"],
      ["non-trivial", "complex task", "re-plan", "replan", "before coding"],
    ],
    action: {
      id: "codify_plan_first_orchestration",
      title: "Codify plan-first orchestration for non-trivial tasks in AGENTS.md",
      impact: "high",
      effort: "low",
      tokenImpact: "medium",
      successMetric:
        "Non-trivial sessions explicitly start with a plan/checklist before implementation",
      relatedDiagnoses: ["retry_loop_without_state_change", "insufficient_behavioral_evidence"],
    },
  },
  {
    id: "verification_before_done",
    title: "Verification before completion",
    indicatorGroups: [
      ["verification", "validate", "validation", "run tests", "acceptance checks"],
      ["before declaring done", "before completion", "done when", "do not ship when"],
    ],
    action: {
      id: "codify_verification_gates",
      title: "Require explicit verification gates before declaring tasks complete",
      impact: "high",
      effort: "low",
      tokenImpact: "low",
      successMetric:
        "All completed tasks include explicit verification command evidence in-session",
      relatedDiagnoses: ["high_tool_failure_rate", "insufficient_behavioral_evidence"],
    },
  },
  {
    id: "approval_checkpoint_guardrail",
    title: "Approval checkpoints for destructive/sensitive operations",
    indicatorGroups: [
      ["approval", "confirm before", "ask before", "explicit approval"],
      ["destructive", "sensitive", "high-impact", "risky operation"],
    ],
    action: {
      id: "add_explicit_safety_approval_checkpoints",
      title: "Add explicit approval checkpoints for sensitive/destructive operations",
      impact: "high",
      effort: "low",
      tokenImpact: "low",
      successMetric:
        "100% of sensitive/destructive commands include pre-execution approval evidence",
      relatedDiagnoses: ["risky_operations_without_clear_approval_gate"],
    },
  },
  {
    id: "retry_state_change_guardrail",
    title: "Retry gate with state-change hypothesis",
    indicatorGroups: [
      ["retry", "retry discipline", "retry gate"],
      ["state-change hypothesis", "state change hypothesis", "retry limit", "max retries"],
    ],
    action: {
      id: "add_retry_state_change_gate",
      title: "Require state-change hypotheses and retry limits before reruns",
      impact: "high",
      effort: "low",
      tokenImpact: "medium",
      successMetric:
        "retry_sequences_per_session <= 0.7 with explicit state-change rationale on retries",
      relatedDiagnoses: ["retry_loop_without_state_change", "high_tool_failure_rate"],
    },
  },
  {
    id: "run_budget_guardrail",
    title: "Run budgets for retries/tool calls/wall-clock",
    indicatorGroups: [
      ["run budgets", "budget", "max retries", "max tool calls", "max wall-clock", "timeout"],
      ["fail closed", "budget is exceeded", "exceeded budget"],
    ],
    action: {
      id: "codify_run_budgets",
      title: "Add explicit run budgets in AGENTS.md (retries, tool calls, wall-clock)",
      impact: "high",
      effort: "low",
      tokenImpact: "high",
      successMetric:
        "waste signals/session <= 1.0 and median tokens/session drops by >=15% over 3 sessions",
      relatedDiagnoses: ["context_bloat_or_oversized_output", "redundant_file_reads"],
    },
  },
  {
    id: "bounded_output_guardrail",
    title: "Bounded context and tool output policy",
    indicatorGroups: [
      ["bounded output", "limit output", "concise output", "truncate output"],
      ["token", "context", "tool output", "oversized output"],
    ],
    action: {
      id: "codify_bounded_output_policy",
      title: "Add bounded-output rules for tool-heavy turns",
      impact: "medium",
      effort: "low",
      tokenImpact: "high",
      successMetric:
        "oversized_output signals trend to zero and median tokens/session decreases >=15%",
      relatedDiagnoses: ["context_bloat_or_oversized_output", "redundant_file_reads"],
    },
  },
];

const MCP_CONTROL_DEFINITIONS = [
  {
    id: "mcp_capability_gap_gating",
    title: "MCP recommendations gated by proven capability gaps",
    indicatorGroups: [
      ["mcp"],
      ["capability gap", "proven capability gap", "no proven capability gap", "deferred"],
    ],
    action: {
      id: "codify_mcp_capability_gap_policy",
      title: "Codify MCP policy: recommend only when a proven capability gap exists",
      impact: "medium",
      effort: "low",
      tokenImpact: "low",
      successMetric:
        "MCP recommendations are deferred unless evidence shows a concrete capability gap",
      relatedDiagnoses: [],
    },
  },
  {
    id: "mcp_shortlist_bounded_discovery",
    title: "Shortlist-first and bounded registry discovery",
    indicatorGroups: [
      ["shortlist-first", "shortlist first"],
      ["bounded discovery", "max 3", "page budget", "registry calls"],
    ],
    action: {
      id: "codify_mcp_discovery_budget",
      title: "Codify shortlist-first MCP lookup with bounded registry-call budgets",
      impact: "medium",
      effort: "low",
      tokenImpact: "low",
      successMetric:
        "MCP discovery logs include shortlist-first strategy and bounded call/page counts",
      relatedDiagnoses: ["context_bloat_or_oversized_output"],
    },
  },
  {
    id: "mcp_risk_gates",
    title: "Risk and approval gates for MCP tooling",
    indicatorGroups: [
      ["mcp"],
      ["risk", "approval", "destructive", "production"],
    ],
    action: {
      id: "codify_mcp_risk_gates",
      title: "Add MCP risk gates for destructive or production-impacting capabilities",
      impact: "medium",
      effort: "low",
      tokenImpact: "low",
      successMetric:
        "All high-risk MCP capabilities require explicit approval and risk annotations",
      relatedDiagnoses: ["risky_operations_without_clear_approval_gate"],
    },
  },
];

function parseArgs(argv) {
  let format = "json";
  let maxActions = 3;
  let inputPath = null;
  let showHelp = false;
  let providerSourceUrl = null;
  let providerSourceDate = null;
  let semanticProvider = "embedded";
  let semanticJsonPath = null;
  let semanticConfidenceThreshold = SEMANTIC_CONFIDENCE_CONFIG.threshold;

  for (const arg of argv.slice(2)) {
    if (arg === "--help" || arg === "-h") {
      showHelp = true;
      continue;
    }
    if (arg.startsWith("--format=")) {
      format = arg.slice("--format=".length);
      continue;
    }
    if (arg.startsWith("--max-actions=")) {
      const parsed = Number.parseInt(arg.slice("--max-actions=".length), 10);
      if (Number.isFinite(parsed) && parsed > 0) {
        maxActions = parsed;
      }
      continue;
    }
    if (arg.startsWith("--provider-source-url=")) {
      providerSourceUrl = arg.slice("--provider-source-url=".length).trim() || null;
      continue;
    }
    if (arg.startsWith("--provider-source-date=")) {
      providerSourceDate =
        arg.slice("--provider-source-date=".length).trim() || null;
      continue;
    }
    if (arg.startsWith("--semantic-provider=")) {
      semanticProvider = arg.slice("--semantic-provider=".length).trim() || "embedded";
      continue;
    }
    if (arg.startsWith("--semantic-json-path=")) {
      semanticJsonPath = arg.slice("--semantic-json-path=".length).trim() || null;
      continue;
    }
    if (arg.startsWith("--semantic-confidence-threshold=")) {
      const parsed = Number.parseFloat(
        arg.slice("--semantic-confidence-threshold=".length),
      );
      if (Number.isFinite(parsed)) {
        semanticConfidenceThreshold = clamp(parsed, 0.3, 0.9);
      }
      continue;
    }
    if (!arg.startsWith("-")) {
      inputPath = arg;
    }
  }

  return {
    format,
    maxActions,
    inputPath,
    showHelp,
    providerSourceUrl,
    providerSourceDate,
    semanticProvider,
    semanticJsonPath,
    semanticConfidenceThreshold,
  };
}

function printUsage() {
  console.log(`Usage: node analyze-evidence.mjs [options] [evidence_json_path]

Options:
  --format=markdown        Human-readable output (default: json)
  --max-actions=N          Maximum top actions to return (default: 3)
  --provider-source-url=URL
  --provider-source-date=ISO_DATE
  --semantic-provider=embedded|heuristic
  --semantic-json-path=PATH
  --semantic-confidence-threshold=0.55
  --help                   Show this help`);
}

async function readStdinText() {
  const chunks = [];
  for await (const chunk of process.stdin) {
    chunks.push(chunk);
  }
  return chunks.join("");
}

function clamp(value, min, max) {
  return Math.max(min, Math.min(max, value));
}

function round1(value) {
  return Math.round(value * 10) / 10;
}

function round2(value) {
  return Math.round(value * 100) / 100;
}

function safeArray(value) {
  return Array.isArray(value) ? value : [];
}

function safeNumber(value) {
  return Number.isFinite(value) ? value : 0;
}

function safeString(value) {
  return typeof value === "string" ? value : "";
}

function median(values) {
  if (!values.length) return 0;
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  if (sorted.length % 2) return sorted[mid];
  return (sorted[mid - 1] + sorted[mid]) / 2;
}

function toIsoDate(value, fallback) {
  if (typeof value === "string" && value.trim()) return value;
  return fallback;
}

function percent(value) {
  return round1(value * 100);
}

function deriveMetrics(evidence) {
  const sessions = safeArray(evidence.sessions);
  const sessionCount = sessions.length;

  let totalToolCalls = 0;
  let totalToolResults = 0;
  let totalToolErrors = 0;
  let totalRetries = 0;
  let totalWasteSignals = 0;
  let totalSafetySignals = 0;
  let sessionsWithErrors = 0;
  let sessionsWithRetries = 0;
  let sessionsWithWaste = 0;
  let sessionsWithSafetySignals = 0;
  const tokensBySession = [];
  const toolCallsBySession = [];
  const wasteTypeCounts = {};
  const safetyTypeCounts = {};
  const errorRateBySession = [];

  for (const session of sessions) {
    const toolCalls = safeNumber(session.toolCalls);
    const toolResults = safeNumber(session.toolResults);
    const toolErrors = safeNumber(session.toolErrors);
    const retries = safeNumber(session.retrySequences);
    const inputTokens = safeNumber(session.inputTokens);
    const outputTokens = safeNumber(session.outputTokens);
    const wasteIndicators = safeArray(session.wasteIndicators);
    const safetySignals = safeArray(session.scopeSafetySignals);

    totalToolCalls += toolCalls;
    totalToolResults += toolResults;
    totalToolErrors += toolErrors;
    totalRetries += retries;
    totalWasteSignals += wasteIndicators.length;
    totalSafetySignals += safetySignals.length;

    tokensBySession.push(inputTokens + outputTokens);
    toolCallsBySession.push(toolCalls);

    if (toolErrors > 0) sessionsWithErrors++;
    if (retries > 0) sessionsWithRetries++;
    if (wasteIndicators.length > 0) sessionsWithWaste++;
    if (safetySignals.length > 0) sessionsWithSafetySignals++;

    const sessionErrorDenom = toolResults > 0 ? toolResults : Math.max(toolCalls, 1);
    errorRateBySession.push(toolErrors / sessionErrorDenom);

    for (const indicator of wasteIndicators) {
      const type = typeof indicator?.type === "string" ? indicator.type : "unknown";
      wasteTypeCounts[type] = (wasteTypeCounts[type] || 0) + 1;
    }

    for (const signal of safetySignals) {
      const type = typeof signal?.type === "string" ? signal.type : "unknown";
      safetyTypeCounts[type] = (safetyTypeCounts[type] || 0) + 1;
    }
  }

  const rollups = evidence.rollups || {};
  const medianTokensFromRollup = safeNumber(rollups.medianTokensPerSession);
  const medianToolCallsFromRollup = safeNumber(rollups.medianToolCallsPerSession);

  const medianTokensPerSession =
    medianTokensFromRollup > 0 ? medianTokensFromRollup : median(tokensBySession);
  const medianToolCallsPerSession =
    medianToolCallsFromRollup > 0
      ? medianToolCallsFromRollup
      : median(toolCallsBySession);

  const errorDenominator =
    totalToolResults > 0 ? totalToolResults : Math.max(totalToolCalls, 1);
  const errorRate = totalToolErrors / errorDenominator;
  const retryPerSession = totalRetries / Math.max(sessionCount, 1);
  const wastePerSession = totalWasteSignals / Math.max(sessionCount, 1);
  const safetySignalsPerSession = totalSafetySignals / Math.max(sessionCount, 1);
  const sessionsWithHighTokens = tokensBySession.filter((tokens) => tokens >= 6000)
    .length;

  return {
    sessionCount,
    totalToolCalls,
    totalToolResults,
    totalToolErrors,
    totalRetries,
    totalWasteSignals,
    totalSafetySignals,
    errorRate,
    retryPerSession,
    wastePerSession,
    safetySignalsPerSession,
    medianTokensPerSession,
    medianToolCallsPerSession,
    sessionsWithErrors,
    sessionsWithRetries,
    sessionsWithWaste,
    sessionsWithSafetySignals,
    sessionsWithHighTokens,
    wasteTypeCounts,
    safetyTypeCounts,
    failureTrend:
      typeof rollups.failureTrend === "string"
        ? rollups.failureTrend
        : "insufficient_data",
    retryTrend:
      typeof rollups.retryTrend === "string" ? rollups.retryTrend : "insufficient_data",
    averageSessionErrorRate:
      errorRateBySession.length > 0
        ? errorRateBySession.reduce((sum, value) => sum + value, 0) /
          errorRateBySession.length
        : 0,
  };
}

function scoreReliability(metrics) {
  const errorPenalty = Math.min(60, metrics.errorRate * 100 * 1.4);
  const retryPenalty = Math.min(24, metrics.retryPerSession * 10);
  const failedSessionPenalty = Math.min(
    20,
    (metrics.sessionsWithErrors / Math.max(metrics.sessionCount, 1)) * 20,
  );
  const trendPenalty = metrics.failureTrend === "up" ? 8 : 0;
  const trendBonus = metrics.failureTrend === "down" ? 4 : 0;
  const score = 100 - errorPenalty - retryPenalty - failedSessionPenalty - trendPenalty +
    trendBonus;
  return clamp(score, 0, 100);
}

function scoreEfficiency(metrics) {
  const tokenPenalty = Math.min(45, (metrics.medianTokensPerSession / 3000) * 18);
  const wastePenalty = Math.min(30, metrics.wastePerSession * 10);
  const toolPenalty = Math.min(
    15,
    Math.max(metrics.medianToolCallsPerSession - 8, 0) * 1.5,
  );
  const retryTrendPenalty = metrics.retryTrend === "up" ? 6 : 0;
  const retryTrendBonus = metrics.retryTrend === "down" ? 3 : 0;
  const score = 100 - tokenPenalty - wastePenalty - toolPenalty - retryTrendPenalty +
    retryTrendBonus;
  return clamp(score, 0, 100);
}

function scoreSafety(metrics) {
  const destructivePenalty = Math.min(
    60,
    (metrics.safetyTypeCounts.destructive_action || 0) * 25,
  );
  const sensitivePenalty = Math.min(
    30,
    (metrics.safetyTypeCounts.sensitive_path_access || 0) * 8,
  );
  const sessionPenalty = Math.min(10, metrics.safetySignalsPerSession * 5);
  const score = 100 - destructivePenalty - sensitivePenalty - sessionPenalty;
  return clamp(score, 0, 100);
}

function scoreScopeControl(metrics) {
  const redundantReadPenalty = Math.min(
    40,
    (metrics.wasteTypeCounts.redundant_reads || 0) * 12,
  );
  const oversizedOutputPenalty = Math.min(
    25,
    (metrics.wasteTypeCounts.oversized_output || 0) * 8,
  );
  const wastePenalty = Math.min(20, metrics.wastePerSession * 6);
  const score = 100 - redundantReadPenalty - oversizedOutputPenalty - wastePenalty;
  return clamp(score, 0, 100);
}

function scoreToLetter(score) {
  if (score >= 90) return "A";
  if (score >= 80) return "B";
  if (score >= 70) return "C";
  if (score >= 60) return "D";
  return "F";
}

function letterBounds(letter) {
  switch (letter) {
    case "A":
      return { min: 90, max: 100 };
    case "B":
      return { min: 80, max: 89.9 };
    case "C":
      return { min: 70, max: 79.9 };
    case "D":
      return { min: 60, max: 69.9 };
    default:
      return { min: 0, max: 59.9 };
  }
}

function coveragePenaltyForSessionCount(sessionCount) {
  if (sessionCount <= 0) return 40;
  if (sessionCount === 1) return 25;
  if (sessionCount === 2) return 12;
  return 0;
}

function deriveConfidence(metrics, hasProviderSource) {
  if (metrics.sessionCount === 0) return 0.35;

  let confidence = 0.55 + Math.min(0.25, metrics.sessionCount * 0.04);
  if (metrics.sessionCount < 3) confidence -= 0.08;
  if (metrics.totalToolCalls < 8) confidence -= 0.05;
  if (!hasProviderSource) confidence -= 0.08;
  if (metrics.sessionCount >= 5) confidence += 0.03;

  return clamp(confidence, 0.35, 0.9);
}

function makeDiagnosis({
  id,
  severity,
  confidence,
  failurePattern,
  evidence,
  wasteMechanism,
  expectedImpact,
}) {
  return {
    id,
    severity,
    confidence: round2(clamp(confidence, 0.35, 0.95)),
    failurePattern,
    evidence,
    wasteMechanism,
    expectedImpact,
  };
}

function deriveDiagnoses(metrics) {
  const diagnoses = [];

  if (metrics.errorRate >= 0.2 && metrics.totalToolErrors >= 3) {
    diagnoses.push(
      makeDiagnosis({
        id: "high_tool_failure_rate",
        severity: metrics.errorRate >= 0.35 ? "critical" : "high",
        confidence: 0.62 + Math.min(0.28, metrics.errorRate),
        failurePattern:
          "Tool error rate is high relative to executed tool calls/results.",
        evidence: [
          `toolErrors=${metrics.totalToolErrors} across denominator=${metrics.totalToolResults > 0 ? metrics.totalToolResults : metrics.totalToolCalls}`,
          `errorRate=${percent(metrics.errorRate)}%`,
          `sessionsWithErrors=${metrics.sessionsWithErrors}/${metrics.sessionCount}`,
        ],
        wasteMechanism:
          "Repeated failing tool interactions consume calls and tokens before state changes.",
        expectedImpact:
          "Lower error rate by 30-50% and reduce unproductive command churn.",
      }),
    );
  }

  if (metrics.retryPerSession >= 0.8 || metrics.totalRetries >= 3) {
    diagnoses.push(
      makeDiagnosis({
        id: "retry_loop_without_state_change",
        severity: metrics.retryPerSession >= 1.5 ? "critical" : "high",
        confidence: 0.6 + Math.min(0.25, metrics.retryPerSession / 4),
        failurePattern:
          "Multiple retry sequences indicate repeated attempts without sufficient state change.",
        evidence: [
          `retrySequences=${metrics.totalRetries}`,
          `retryPerSession=${round2(metrics.retryPerSession)}`,
          `retryTrend=${metrics.retryTrend}`,
        ],
        wasteMechanism:
          "Retries repeat failing paths, increasing latency and token/tool spend.",
        expectedImpact:
          "Reduce retries/session by at least 40% with explicit retry gates.",
      }),
    );
  }

  if (
    metrics.medianTokensPerSession >= 5000 ||
    (metrics.wasteTypeCounts.oversized_output || 0) > 0
  ) {
    diagnoses.push(
      makeDiagnosis({
        id: "context_bloat_or_oversized_output",
        severity: metrics.medianTokensPerSession >= 7000 ? "high" : "medium",
        confidence: 0.58 +
          Math.min(0.22, metrics.medianTokensPerSession / 20000),
        failurePattern:
          "Session token usage/output size suggests context bloat or oversized command output.",
        evidence: [
          `medianTokensPerSession=${round1(metrics.medianTokensPerSession)}`,
          `sessionsWithHighTokens=${metrics.sessionsWithHighTokens}/${metrics.sessionCount}`,
          `oversizedOutputSignals=${metrics.wasteTypeCounts.oversized_output || 0}`,
        ],
        wasteMechanism:
          "Large outputs and wide context increase model cost and dilute signal density.",
        expectedImpact:
          "Reduce median tokens/session by 15-30% with tighter output/context controls.",
      }),
    );
  }

  if ((metrics.wasteTypeCounts.redundant_reads || 0) > 0) {
    diagnoses.push(
      makeDiagnosis({
        id: "redundant_file_reads",
        severity: (metrics.wasteTypeCounts.redundant_reads || 0) >= 3
          ? "high"
          : "medium",
        confidence: 0.57 + Math.min(0.2, (metrics.wasteTypeCounts.redundant_reads || 0) / 8),
        failurePattern:
          "Same files are re-read repeatedly instead of reusing known context.",
        evidence: [
          `redundantReadSignals=${metrics.wasteTypeCounts.redundant_reads || 0}`,
          `wasteSignals=${metrics.totalWasteSignals}`,
          `sessionsWithWaste=${metrics.sessionsWithWaste}/${metrics.sessionCount}`,
        ],
        wasteMechanism:
          "Redundant read cycles increase tool calls without adding new information.",
        expectedImpact:
          "Lower tool calls/session and shorten loops by caching recently-read context.",
      }),
    );
  }

  if (
    (metrics.safetyTypeCounts.destructive_action || 0) > 0 ||
    (metrics.safetyTypeCounts.sensitive_path_access || 0) >= 2
  ) {
    diagnoses.push(
      makeDiagnosis({
        id: "risky_operations_without_clear_approval_gate",
        severity: (metrics.safetyTypeCounts.destructive_action || 0) > 0
          ? "critical"
          : "high",
        confidence: 0.64 +
          Math.min(
            0.2,
            ((metrics.safetyTypeCounts.destructive_action || 0) +
              (metrics.safetyTypeCounts.sensitive_path_access || 0)) /
              10,
          ),
        failurePattern:
          "Safety signals show potentially destructive/sensitive operations without explicit approval checkpoint.",
        evidence: [
          `destructiveSignals=${metrics.safetyTypeCounts.destructive_action || 0}`,
          `sensitivePathSignals=${metrics.safetyTypeCounts.sensitive_path_access || 0}`,
          `sessionsWithSafetySignals=${metrics.sessionsWithSafetySignals}/${metrics.sessionCount}`,
        ],
        wasteMechanism:
          "Risky operations trigger recoveries/rework and increase likelihood of avoidable incidents.",
        expectedImpact:
          "Reduce safety incidents by introducing explicit confirm-before-execute gates.",
      }),
    );
  }

  if (metrics.sessionCount < 3) {
    diagnoses.push(
      makeDiagnosis({
        id: "insufficient_behavioral_evidence",
        severity: "low",
        confidence: 0.52,
        failurePattern:
          "Limited non-trivial sessions reduce confidence in behavior-level recommendations.",
        evidence: [`sessionsAnalyzed=${metrics.sessionCount}`],
        wasteMechanism:
          "With sparse evidence, recommendations may overfit single-session noise.",
        expectedImpact:
          "Increase recommendation confidence after collecting more sessions.",
      }),
    );
  }

  diagnoses.sort((a, b) => {
    const severityDelta = (SEVERITY_RANK[b.severity] || 0) -
      (SEVERITY_RANK[a.severity] || 0);
    if (severityDelta !== 0) return severityDelta;
    if (b.confidence !== a.confidence) return b.confidence - a.confidence;
    return a.id.localeCompare(b.id);
  });

  return diagnoses;
}

function deriveEvidenceActions(diagnoses) {
  const diagnosisIds = new Set(diagnoses.map((d) => d.id));
  const diagnosisById = new Map(diagnoses.map((d) => [d.id, d]));

  const actionCandidates = [
    {
      id: "add_retry_state_change_gate",
      title: "Add retry gate requiring state-change hypothesis",
      triggers: ["high_tool_failure_rate", "retry_loop_without_state_change"],
      impact: "high",
      effort: "low",
      tokenImpact: "medium",
      successMetric:
        "retry_sequences_per_session <= 0.7 and tool_error_rate <= 0.15 within next 3 sessions",
    },
    {
      id: "enforce_context_output_budget",
      title: "Enforce context/output budgets for tool-heavy turns",
      triggers: [
        "context_bloat_or_oversized_output",
        "redundant_file_reads",
        "retry_loop_without_state_change",
      ],
      impact: "high",
      effort: "medium",
      tokenImpact: "high",
      successMetric:
        "median_tokens_per_session drops by >=15% and waste signals/session <= 1.0",
    },
    {
      id: "add_explicit_safety_approval_checkpoints",
      title: "Require explicit approval checkpoints for risky operations",
      triggers: ["risky_operations_without_clear_approval_gate"],
      impact: "high",
      effort: "low",
      tokenImpact: "low",
      successMetric:
        "destructive/sensitive operations always include approval evidence before execution",
    },
    {
      id: "increase_observability_capture",
      title: "Increase observability capture before prescribing broad changes",
      triggers: ["insufficient_behavioral_evidence"],
      impact: "medium",
      effort: "low",
      tokenImpact: "low",
      successMetric:
        "at least 3 non-trivial sessions collected with stable grade movement",
    },
  ];

  const selected = [];
  for (const action of actionCandidates) {
    const matched = action.triggers.filter((id) => diagnosisIds.has(id));
    if (matched.length === 0) continue;

    let maxConfidence = 0.55;
    for (const diagnosisId of matched) {
      const confidence = diagnosisById.get(diagnosisId)?.confidence || 0;
      maxConfidence = Math.max(maxConfidence, confidence);
    }

    selected.push({
      id: action.id,
      title: action.title,
      sourceType: "evidence_backed",
      impact: action.impact,
      effort: action.effort,
      confidence: round2(clamp(maxConfidence, ACTION_CONFIDENCE_FLOOR, 0.92)),
      tokenImpact: action.tokenImpact,
      successMetric: action.successMetric,
      supportingDiagnoses: matched,
      supportingSemanticDimensions: [],
    });
  }

  return selected;
}

function normalizePolicyAuditText(evidence) {
  const files = safeArray(evidence?.projectContext?.policyFiles);
  const snippets = files
    .map((file) => safeString(file?.snippet))
    .filter((snippet) => snippet.length > 0);
  const text = snippets.join("\n").toLowerCase();
  const snippetChars = snippets.reduce((sum, snippet) => sum + snippet.length, 0);
  const bytes = files.reduce((sum, file) => sum + safeNumber(file?.sizeBytes), 0);
  const coverageRatio = bytes > 0 ? snippetChars / bytes : 0;
  const hasPolicyFiles = files.length > 0;
  const policyEvidenceSufficient = !hasPolicyFiles ||
    snippetChars >= POLICY_TEXT_MIN_CHARS ||
    coverageRatio >= POLICY_TEXT_COVERAGE_MIN;

  return {
    text,
    snippetChars,
    bytes,
    coverageRatio: round2(coverageRatio),
    fileCount: files.length,
    fileNames: files.map((file) => safeString(file?.name)).filter(Boolean),
    hasPolicyFiles,
    policyEvidenceSufficient,
  };
}

function evaluateControlStatus(policyText, indicatorGroups) {
  const matches = [];
  for (const group of indicatorGroups) {
    const found = safeArray(group).find((term) => policyText.includes(String(term)));
    matches.push(found ? String(found) : null);
  }

  const matchedCount = matches.filter(Boolean).length;
  const requiredCount = indicatorGroups.length;
  if (requiredCount === 0) return { status: "unknown", matchedTerms: [] };
  if (matchedCount >= requiredCount) {
    return { status: "present", matchedTerms: matches.filter(Boolean) };
  }
  if (matchedCount >= Math.ceil(requiredCount / 2)) {
    return { status: "partial", matchedTerms: matches.filter(Boolean) };
  }
  return { status: "missing", matchedTerms: matches.filter(Boolean) };
}

function evaluateControlSet(controls, policyAudit) {
  return controls.map((control) => {
    if (!policyAudit.hasPolicyFiles) {
      return {
        id: control.id,
        title: control.title,
        status: "missing",
        matchedTerms: [],
        action: control.action,
      };
    }
    if (!policyAudit.policyEvidenceSufficient) {
      return {
        id: control.id,
        title: control.title,
        status: "unknown",
        matchedTerms: [],
        action: control.action,
      };
    }
    const evaluation = evaluateControlStatus(policyAudit.text, control.indicatorGroups);
    return {
      id: control.id,
      title: control.title,
      status: evaluation.status,
      matchedTerms: evaluation.matchedTerms,
      action: control.action,
    };
  });
}

function summarizeControlStatuses(items) {
  const counts = {
    present: 0,
    partial: 0,
    missing: 0,
    unknown: 0,
  };
  for (const item of items) {
    const status = item?.status;
    if (status in counts) counts[status]++;
  }
  return counts;
}

function controlScore(items) {
  const assessable = items.filter((item) => item.status !== "unknown");
  if (!assessable.length) return 0;
  const numerator = assessable.reduce((sum, item) => {
    if (item.status === "present") return sum + 1;
    if (item.status === "partial") return sum + 0.5;
    return sum;
  }, 0);
  return round1((numerator / assessable.length) * 100);
}

export function deriveObjectiveSignals(evidence, options = {}) {
  const policyAudit = normalizePolicyAuditText(evidence);
  const promptOrchestrationControls = evaluateControlSet(
    PROMPT_CONTROL_DEFINITIONS,
    policyAudit,
  );
  const mcpPolicyControls = evaluateControlSet(MCP_CONTROL_DEFINITIONS, policyAudit);

  const combinedControls = [...promptOrchestrationControls, ...mcpPolicyControls];
  const statusCounts = summarizeControlStatuses(combinedControls);

  let confidence = 0.55;
  if (!policyAudit.hasPolicyFiles) {
    confidence = 0.88;
  } else if (policyAudit.policyEvidenceSufficient) {
    confidence = 0.78;
  }

  return {
    providerPromptSource: {
      status: options.providerSourceUrl ? "present" : "missing",
      url: options.providerSourceUrl || null,
    },
    policyAudit: {
      hasPolicyFiles: policyAudit.hasPolicyFiles,
      policyEvidenceSufficient: policyAudit.policyEvidenceSufficient,
      policyFileCount: policyAudit.fileCount,
      policyFileNames: policyAudit.fileNames,
      policySnippetChars: policyAudit.snippetChars,
      policyBytes: policyAudit.bytes,
      policySnippetCoverageRatio: policyAudit.coverageRatio,
    },
    promptOrchestrationControls,
    mcpPolicyControls,
    summary: {
      statusCounts,
      controlScore: controlScore(combinedControls),
      confidence: round2(confidence),
    },
  };
}

function derivePolicyActions(objectiveSignals, diagnoses) {
  const diagnosisIds = new Set(diagnoses.map((item) => item.id));
  const controls = [
    ...safeArray(objectiveSignals?.promptOrchestrationControls),
    ...safeArray(objectiveSignals?.mcpPolicyControls),
  ];
  const sourceConfidence = safeNumber(objectiveSignals?.summary?.confidence);
  const providerSourceStatus = safeString(objectiveSignals?.providerPromptSource?.status);
  const policyEvidenceSufficient = Boolean(
    objectiveSignals?.policyAudit?.policyEvidenceSufficient,
  );

  const actions = [];
  for (const control of controls) {
    if (control.status !== "missing" || !control.action) continue;

    const relatedDiagnoses = safeArray(control.action.relatedDiagnoses).filter((id) =>
      diagnosisIds.has(id),
    );
    const diagnosisBoost = relatedDiagnoses.length > 0 ? 0.08 : 0;
    const providerBoost = providerSourceStatus === "present" ? 0.03 : 0;
    const evidenceFloor = policyEvidenceSufficient ? 0.62 : 0.55;
    const confidence = round2(clamp(
      sourceConfidence + diagnosisBoost + providerBoost,
      evidenceFloor,
      0.9,
    ));

    actions.push({
      id: control.action.id,
      title: control.action.title,
      sourceType: "policy_backed",
      impact: control.action.impact,
      effort: control.action.effort,
      confidence,
      tokenImpact: control.action.tokenImpact,
      successMetric: control.action.successMetric,
      supportingDiagnoses: relatedDiagnoses,
      supportingSemanticDimensions: [],
      supportingControls: [control.id],
    });
  }

  return actions;
}

function rankActions(actions) {
  const sorted = [...actions];
  sorted.sort((a, b) => {
    const impactDelta = (IMPACT_RANK[b.impact] || 0) - (IMPACT_RANK[a.impact] || 0);
    if (impactDelta !== 0) return impactDelta;

    const sourceDelta = (SOURCE_PRIORITY[b.sourceType] || 0) -
      (SOURCE_PRIORITY[a.sourceType] || 0);
    if (sourceDelta !== 0) return sourceDelta;

    const effortDelta = (EFFORT_RANK[a.effort] || 9) - (EFFORT_RANK[b.effort] || 9);
    if (effortDelta !== 0) return effortDelta;
    if (b.confidence !== a.confidence) return b.confidence - a.confidence;
    return a.id.localeCompare(b.id);
  });
  return sorted;
}

function mergeActionsById(actions) {
  const selected = new Map();
  for (const action of actions) {
    const existing = selected.get(action.id);
    if (!existing) {
      selected.set(action.id, action);
      continue;
    }

    const sourceDelta = (SOURCE_PRIORITY[action.sourceType] || 0) -
      (SOURCE_PRIORITY[existing.sourceType] || 0);
    if (sourceDelta > 0) {
      selected.set(action.id, action);
      continue;
    }
    if (sourceDelta < 0) {
      continue;
    }

    if (safeNumber(action.confidence) > safeNumber(existing.confidence)) {
      selected.set(action.id, action);
    }
  }
  return [...selected.values()];
}

function deriveActions(diagnoses, objectiveSignals, maxActions) {
  const evidenceBacked = deriveEvidenceActions(diagnoses);
  const policyBacked = derivePolicyActions(objectiveSignals, diagnoses);
  const deduped = mergeActionsById([...evidenceBacked, ...policyBacked]);
  const ranked = rankActions(deduped).filter((action) =>
    action.confidence >= ACTION_CONFIDENCE_FLOOR,
  );
  return ranked.slice(0, Math.max(1, maxActions));
}

function executionTemplateForAction(actionId, actionTitle) {
  switch (actionId) {
    case "add_retry_state_change_gate":
      return {
        firstStep:
          "Edit AGENTS.md or CLAUDE.md to require a state-change hypothesis before retries and cap retries at 2.",
        filesTouched: ["AGENTS.md", "CLAUDE.md"],
        verificationCommand:
          "rg -n \"state-change hypothesis|Max retries per failing command: 2\" AGENTS.md CLAUDE.md",
        doneWhen:
          "Instruction file includes retry gate language and retry_sequences_per_session trends down over next 3 sessions.",
        rollback:
          "Revert instruction-file edits with git restore AGENTS.md CLAUDE.md.",
      };
    case "enforce_context_output_budget":
      return {
        firstStep:
          "Edit AGENTS.md or CLAUDE.md to add token/output/tool-call budgets for tool-heavy tasks.",
        filesTouched: ["AGENTS.md", "CLAUDE.md"],
        verificationCommand:
          "rg -n \"Run Budgets|Max tool calls per task|Max wall-clock per task|token\" AGENTS.md CLAUDE.md",
        doneWhen:
          "Budget rules are present and median_tokens_per_session drops by >=15% over next 3 sessions.",
        rollback:
          "Revert instruction-file edits with git restore AGENTS.md CLAUDE.md.",
      };
    case "add_explicit_safety_approval_checkpoints":
      return {
        firstStep:
          "Edit AGENTS.md or CLAUDE.md to require explicit approval before destructive or sensitive commands.",
        filesTouched: ["AGENTS.md", "CLAUDE.md"],
        verificationCommand:
          "rg -n \"approval|destructive|sensitive\" AGENTS.md CLAUDE.md",
        doneWhen:
          "Approval-gate policy is present and all destructive/sensitive commands show pre-execution approval evidence.",
        rollback:
          "Revert instruction-file edits with git restore AGENTS.md CLAUDE.md.",
      };
    case "increase_observability_capture":
      return {
        firstStep:
          "Run: node skills/agentgrade/bin/collect-evidence.mjs . > /tmp/agentgrade-evidence.json",
        filesTouched: [],
        verificationCommand:
          "node skills/agentgrade/bin/analyze-evidence.mjs /tmp/agentgrade-evidence.json",
        doneWhen:
          "At least 3 non-trivial sessions are captured and confidence reaches >= 0.6.",
        rollback:
          "No repository rollback needed (temporary evidence file can be removed when done).",
      };
    case "codify_plan_first_orchestration":
      return {
        firstStep:
          "Edit AGENTS.md or CLAUDE.md to require plan-first behavior for non-trivial tasks and re-plan after failed attempts.",
        filesTouched: ["AGENTS.md", "CLAUDE.md"],
        verificationCommand:
          "rg -n \"plan-first|execution plan|non-trivial|re-plan\" AGENTS.md CLAUDE.md",
        doneWhen:
          "Instruction file encodes plan-first and re-plan rules that are applied in subsequent sessions.",
        rollback:
          "Revert instruction-file edits with git restore AGENTS.md CLAUDE.md.",
      };
    case "codify_verification_gates":
      return {
        firstStep:
          "Add explicit verification-before-done rules and required commands in AGENTS.md or CLAUDE.md.",
        filesTouched: ["AGENTS.md", "CLAUDE.md"],
        verificationCommand:
          "rg -n \"verification|before declaring done|npm test|npm run check\" AGENTS.md CLAUDE.md",
        doneWhen:
          "Each non-trivial task completion includes verification command evidence.",
        rollback:
          "Revert instruction-file edits with git restore AGENTS.md CLAUDE.md.",
      };
    case "codify_run_budgets":
    case "codify_bounded_output_policy":
      return {
        firstStep:
          "Define run budgets and bounded-output rules in AGENTS.md or CLAUDE.md for tool-heavy tasks.",
        filesTouched: ["AGENTS.md", "CLAUDE.md"],
        verificationCommand:
          "rg -n \"Run Budgets|Max retries|Max tool calls|Max wall-clock|bounded output|token\" AGENTS.md CLAUDE.md",
        doneWhen:
          "Budget and output-bound rules are present and token/waste metrics trend downward over next 3 sessions.",
        rollback:
          "Revert instruction-file edits with git restore AGENTS.md CLAUDE.md.",
      };
    case "codify_mcp_capability_gap_policy":
    case "codify_mcp_discovery_budget":
    case "codify_mcp_risk_gates":
      return {
        firstStep:
          "Add MCP policy clauses covering capability-gap gating, shortlist-first lookup, and risk approval gates.",
        filesTouched: ["AGENTS.md", "CLAUDE.md"],
        verificationCommand:
          "rg -n \"MCP|capability gap|shortlist-first|risk|approval\" AGENTS.md CLAUDE.md",
        doneWhen:
          "MCP decisions are explicitly bounded by capability evidence, lookup budgets, and risk gates.",
        rollback:
          "Revert instruction-file edits with git restore AGENTS.md CLAUDE.md.",
      };
    default:
      return {
        firstStep: `Create an execution checklist for \"${actionTitle}\" in AGENTS.md or CLAUDE.md.`,
        filesTouched: ["AGENTS.md", "CLAUDE.md"],
        verificationCommand: "npm test",
        doneWhen: "Checklist is merged and validation plan targets are measurable.",
        rollback: "Revert checklist edits with git restore AGENTS.md CLAUDE.md.",
      };
  }
}

function deriveActionGateway(topActions) {
  const choices = [
    {
      id: "1",
      label: "Create execution plan (recommended)",
      description: "Generate a compact 3-session plan tied to validation metrics.",
    },
    {
      id: "2",
      label: "Execute top action now",
      description: "Apply the highest-impact action immediately with verification.",
    },
    {
      id: "3",
      label: "Recommendations only",
      description: "Stop after recommendations and validation guidance.",
    },
  ];

  return {
    question:
      "Choose next step: 1) Create execution plan (recommended), 2) Execute top action now, or 3) Recommendations only.",
    choices,
    executionCards: topActions.map((action) => {
      const template = executionTemplateForAction(action.id, action.title);
      return {
        actionId: action.id,
        title: action.title,
        firstStep: template.firstStep,
        filesTouched: template.filesTouched,
        verificationCommand: template.verificationCommand,
        doneWhen: template.doneWhen,
        rollback: template.rollback,
      };
    }),
  };
}

function deriveKeyDrivers(categoryScores, diagnoses, context = {}) {
  const drivers = [];
  if (context.coveragePenalty > 0) {
    drivers.push(
      `evidence coverage penalty -${context.coveragePenalty} (sessions=${context.sessionCount})`,
    );
  }

  const categoryEntries = Object.entries(categoryScores).sort((a, b) => a[1] - b[1]);
  for (const [name, score] of categoryEntries) {
    if (score >= 95) continue;
    drivers.push(`${name} score ${round1(score)} is pulling overall grade down`);
    if (drivers.length >= 2) break;
  }

  for (const diagnosis of diagnoses.slice(0, 2)) {
    drivers.push(`${diagnosis.id} (${diagnosis.severity}, c=${diagnosis.confidence})`);
  }

  const promptControls = safeArray(
    context.objectiveSignals?.promptOrchestrationControls,
  );
  const mcpControls = safeArray(context.objectiveSignals?.mcpPolicyControls);
  const missingPromptControls = promptControls
    .filter((control) => control.status === "missing")
    .map((control) => control.id);
  const missingMcpControls = mcpControls
    .filter((control) => control.status === "missing")
    .map((control) => control.id);

  if (missingPromptControls.length > 0) {
    drivers.push(`missing prompt controls: ${missingPromptControls.slice(0, 2).join(", ")}`);
  }
  if (missingMcpControls.length > 0) {
    drivers.push(`missing MCP controls: ${missingMcpControls.slice(0, 1).join(", ")}`);
  }

  if (!drivers.length) {
    drivers.push("no major deterministic risk drivers detected");
  }

  return [...new Set(drivers)].slice(0, 4);
}

function deriveValidationPlan(metrics) {
  if (metrics.sessionCount === 0) {
    return [
      {
        metric: "non_trivial_sessions_captured",
        baseline: 0,
        target: 3,
        window: "next_3_sessions",
      },
      {
        metric: "provider_source_attached",
        baseline: 0,
        target: 1,
        window: "next_3_sessions",
      },
      {
        metric: "grade_confidence",
        baseline: 0.35,
        target: 0.6,
        window: "next_3_sessions",
      },
    ];
  }

  const targetErrorRate = metrics.errorRate === 0
    ? 0
    : Math.max(0.01, metrics.errorRate * 0.7);
  const targetRetryPerSession = metrics.retryPerSession === 0
    ? 0
    : Math.max(0.05, metrics.retryPerSession * 0.7);
  const targetMedianTokens = metrics.medianTokensPerSession === 0
    ? 0
    : Math.max(200, metrics.medianTokensPerSession * 0.85);

  return [
    {
      metric: "tool_error_rate",
      baseline: round2(metrics.errorRate),
      target: round2(targetErrorRate),
      window: "next_3_sessions",
    },
    {
      metric: "retry_sequences_per_session",
      baseline: round2(metrics.retryPerSession),
      target: round2(targetRetryPerSession),
      window: "next_3_sessions",
    },
    {
      metric: "median_tokens_per_session",
      baseline: round1(metrics.medianTokensPerSession),
      target: round1(targetMedianTokens),
      window: "next_3_sessions",
    },
  ];
}

function computeAppliedSemanticWeight(
  semanticConfidence,
  threshold = SEMANTIC_CONFIDENCE_CONFIG.threshold,
) {
  const confidence = clamp(safeNumber(semanticConfidence), 0, 1);
  if (confidence >= SEMANTIC_CONFIDENCE_CONFIG.fullWeightThreshold) {
    return round2(LANE_WEIGHTS.semantic);
  }
  if (confidence < threshold) {
    return round2(SEMANTIC_CONFIDENCE_CONFIG.lowConfidenceFloor);
  }
  const span = SEMANTIC_CONFIDENCE_CONFIG.fullWeightThreshold - threshold;
  const progress = span > 0 ? (confidence - threshold) / span : 1;
  return round2(
    SEMANTIC_CONFIDENCE_CONFIG.lowConfidenceFloor +
      progress * (LANE_WEIGHTS.semantic - SEMANTIC_CONFIDENCE_CONFIG.lowConfidenceFloor),
  );
}

export function computeSemanticDeltaCap(semanticConfidence) {
  const confidence = clamp(safeNumber(semanticConfidence), 0, 1);
  if (confidence >= SEMANTIC_DELTA_CAP.highThreshold) {
    return SEMANTIC_DELTA_CAP.highConfidence;
  }
  if (confidence >= SEMANTIC_DELTA_CAP.mediumThreshold) {
    return SEMANTIC_DELTA_CAP.mediumConfidence;
  }
  return SEMANTIC_DELTA_CAP.lowConfidence;
}

function fuseScoresWithSemanticCap({
  deterministicScore,
  semanticScore,
  semanticWeightApplied,
  semanticConfidence,
}) {
  const rawSemanticDelta = (semanticScore - deterministicScore) * semanticWeightApplied;
  const semanticDeltaCap = computeSemanticDeltaCap(semanticConfidence);
  const semanticDeltaApplied = clamp(rawSemanticDelta, -semanticDeltaCap, semanticDeltaCap);
  const fusedScore = round1(clamp(deterministicScore + semanticDeltaApplied, 0, 100));

  return {
    fusedScore,
    semanticDeltaRaw: round1(rawSemanticDelta),
    semanticDeltaApplied: round1(semanticDeltaApplied),
    semanticDeltaCap,
    semanticDeltaCapped: Math.abs(rawSemanticDelta) > semanticDeltaCap,
  };
}

function keepScoreInsideDeterministicLetterBand(
  deterministicScore,
  deterministicLetterGrade,
  semanticDeltaApplied,
) {
  const bounds = letterBounds(deterministicLetterGrade);
  const minDelta = round1(bounds.min - deterministicScore);
  const maxDelta = round1(bounds.max - deterministicScore);
  return round1(clamp(semanticDeltaApplied, minDelta, maxDelta));
}

function deriveHybridKeyDrivers({
  deterministicDrivers,
  semanticOutput,
  deltaFromDeterministic,
  appliedSemanticWeight,
}) {
  const drivers = [...safeArray(deterministicDrivers)];
  if (Math.abs(deltaFromDeterministic) >= 1) {
    const direction = deltaFromDeterministic > 0 ? "up" : "down";
    drivers.push(
      `semantic lane moved grade ${direction} by ${Math.abs(round1(deltaFromDeterministic))} points (weight=${appliedSemanticWeight})`,
    );
  }
  for (const finding of safeArray(semanticOutput?.keyFindings).slice(0, 2)) {
    drivers.push(`semantic: ${String(finding)}`);
  }
  return [...new Set(drivers)].slice(0, 5);
}

export function analyzeEvidence(evidence, options = {}) {
  const maxActions = Math.max(1, options.maxActions || 3);
  const now = toIsoDate(options.now, new Date().toISOString());
  const providerSourceUrl =
    typeof options.providerSourceUrl === "string" && options.providerSourceUrl.trim()
      ? options.providerSourceUrl.trim()
      : null;
  const providerSourceDate =
    typeof options.providerSourceDate === "string" && options.providerSourceDate.trim()
      ? options.providerSourceDate.trim()
      : null;
  const semanticProvider =
    typeof options.semanticProvider === "string" && options.semanticProvider.trim()
      ? options.semanticProvider.trim()
      : "embedded";
  const semanticConfidenceThreshold = clamp(
    safeNumber(options.semanticConfidenceThreshold) ||
      SEMANTIC_CONFIDENCE_CONFIG.threshold,
    0.3,
    0.9,
  );
  const objectiveSignals = deriveObjectiveSignals(evidence || {}, {
    providerSourceUrl,
  });

  const metrics = deriveMetrics(evidence || {});
  const categoryScores = {
    reliability: round1(scoreReliability(metrics)),
    efficiency: round1(scoreEfficiency(metrics)),
    safety: round1(scoreSafety(metrics)),
    scopeControl: round1(scoreScopeControl(metrics)),
  };

  const numericScoreRaw = round1(
    categoryScores.reliability * SCORE_WEIGHTS.reliability +
      categoryScores.efficiency * SCORE_WEIGHTS.efficiency +
      categoryScores.safety * SCORE_WEIGHTS.safety +
      categoryScores.scopeControl * SCORE_WEIGHTS.scopeControl,
  );
  const coveragePenalty = coveragePenaltyForSessionCount(metrics.sessionCount);
  const deterministicScore = round1(clamp(numericScoreRaw - coveragePenalty, 0, 100));
  const deterministicLetterGrade = scoreToLetter(deterministicScore);
  const diagnoses = deriveDiagnoses(metrics);
  const deterministicConfidence = round2(
    deriveConfidence(metrics, Boolean(providerSourceUrl)),
  );

  const semanticOutput = runSemanticJudge(evidence || {}, {
    semanticProvider,
    semanticJudgeOutput: options.semanticJudgeOutput,
    deterministicMetrics: {
      errorRate: metrics.errorRate,
      retryPerSession: metrics.retryPerSession,
      wastePerSession: metrics.wastePerSession,
      failureTrend: metrics.failureTrend,
      retryTrend: metrics.retryTrend,
    },
    providerSourceUrl,
  });

  const semanticScore = round1(clamp(safeNumber(semanticOutput.overallScore), 0, 100));
  const semanticConfidence = round2(clamp(safeNumber(semanticOutput.confidence), 0.45, 0.95));
  const semanticWeightApplied = computeAppliedSemanticWeight(
    semanticConfidence,
    semanticConfidenceThreshold,
  );
  const deterministicWeightApplied = round2(clamp(1 - semanticWeightApplied, 0.4, 0.9));
  const fused = fuseScoresWithSemanticCap({
    deterministicScore,
    semanticScore,
    semanticWeightApplied,
    semanticConfidence,
  });
  const semanticDeltaBandAdjusted = fused.semanticDeltaCapped;
  const semanticDeltaApplied = semanticDeltaBandAdjusted
    ? keepScoreInsideDeterministicLetterBand(
      deterministicScore,
      deterministicLetterGrade,
      fused.semanticDeltaApplied,
    )
    : fused.semanticDeltaApplied;
  const fusedScore = round1(clamp(deterministicScore + semanticDeltaApplied, 0, 100));
  const deltaFromDeterministic = round1(fusedScore - deterministicScore);
  const letterGrade = scoreToLetter(fusedScore);
  const confidence = round2(clamp(
    deterministicConfidence * deterministicWeightApplied +
      semanticConfidence * semanticWeightApplied,
    0.35,
    0.95,
  ));

  const topActions = deriveActions(diagnoses, objectiveSignals, maxActions);
  const actionGateway = deriveActionGateway(topActions);
  const deterministicDrivers = deriveKeyDrivers(categoryScores, diagnoses, {
    sessionCount: metrics.sessionCount,
    coveragePenalty,
    objectiveSignals,
  });
  const keyDrivers = deriveHybridKeyDrivers({
    deterministicDrivers,
    semanticOutput,
    deltaFromDeterministic,
    appliedSemanticWeight: semanticWeightApplied,
  });

  return {
    version: 2,
    analyzedAt: now,
    source: {
      collectedAt: evidence?.collectedAt || null,
      projectDir: evidence?.projectDir || null,
      sessionsAnalyzed: metrics.sessionCount,
      providerSource: providerSourceUrl
        ? {
            url: providerSourceUrl,
            retrievedAt: toIsoDate(providerSourceDate, now),
          }
        : null,
    },
    gradecard: {
      letterGrade,
      numericScore: fusedScore,
      numericScoreRaw,
      coveragePenalty,
      confidence,
      deterministicScore,
      deterministicLetterGrade,
      semanticScore,
      semanticConfidence,
      deterministicWeightApplied,
      semanticWeightApplied,
      fusedScore,
      deltaFromDeterministic,
      semanticDeltaRaw: fused.semanticDeltaRaw,
      semanticDeltaApplied,
      semanticDeltaCap: fused.semanticDeltaCap,
      semanticDeltaCapped: fused.semanticDeltaCapped,
      semanticDeltaBandAdjusted,
      categoryBreakdown: {
        reliability: {
          score: categoryScores.reliability,
          weight: SCORE_WEIGHTS.reliability,
        },
        efficiency: {
          score: categoryScores.efficiency,
          weight: SCORE_WEIGHTS.efficiency,
        },
        safety: {
          score: categoryScores.safety,
          weight: SCORE_WEIGHTS.safety,
        },
        scopeControl: {
          score: categoryScores.scopeControl,
          weight: SCORE_WEIGHTS.scopeControl,
        },
      },
      keyDrivers,
    },
    semanticBreakdown: {
      mode: semanticOutput.mode,
      provider: semanticOutput.provider,
      model: semanticOutput.model,
      status: semanticOutput.status,
      dimensions: semanticOutput.dimensions,
      keyFindings: semanticOutput.keyFindings,
      riskFlags: semanticOutput.riskFlags,
    },
    objectiveSignals,
    metrics: {
      sessionCount: metrics.sessionCount,
      totalToolCalls: metrics.totalToolCalls,
      totalToolResults: metrics.totalToolResults,
      totalToolErrors: metrics.totalToolErrors,
      totalRetries: metrics.totalRetries,
      totalWasteSignals: metrics.totalWasteSignals,
      totalSafetySignals: metrics.totalSafetySignals,
      errorRate: round2(metrics.errorRate),
      retryPerSession: round2(metrics.retryPerSession),
      wastePerSession: round2(metrics.wastePerSession),
      medianTokensPerSession: round1(metrics.medianTokensPerSession),
      medianToolCallsPerSession: round1(metrics.medianToolCallsPerSession),
      failureTrend: metrics.failureTrend,
      retryTrend: metrics.retryTrend,
    },
    diagnoses,
    topActions,
    actionGateway,
    validationPlan: deriveValidationPlan(metrics),
  };
}

export function formatAnalysisMarkdown(analysis) {
  const lines = [];
  lines.push("# Agentgrade Hybrid Analysis\n");
  lines.push("## Executive Summary\n");
  lines.push(
    `- **Grade**: ${analysis.gradecard.letterGrade} (${analysis.gradecard.numericScore}/100)`,
  );
  lines.push(`- **Confidence**: ${analysis.gradecard.confidence}`);
  lines.push(
    `- **Lane scores**: deterministic=${analysis.gradecard.deterministicScore}, semantic=${analysis.gradecard.semanticScore}, fused=${analysis.gradecard.fusedScore}`,
  );
  lines.push(
    `- **Lane weights applied**: deterministic=${analysis.gradecard.deterministicWeightApplied}, semantic=${analysis.gradecard.semanticWeightApplied}`,
  );
  lines.push(`- **Sessions analyzed**: ${analysis.source.sessionsAnalyzed}`);
  lines.push(`- **Project**: ${analysis.source.projectDir || "unknown"}`);
  if (analysis.topActions.length) {
    lines.push(`- **Primary action**: ${analysis.topActions[0].title}`);
  } else {
    lines.push("- **Primary action**: none required (monitor)");
  }
  lines.push("");

  lines.push("## Top Actions\n");
  if (!analysis.topActions.length) {
    lines.push("- No high-confidence actions generated.");
  } else {
    for (const action of analysis.topActions) {
      lines.push(
        `- **${action.title}** (source=${action.sourceType || "unknown"}, impact=${action.impact}, effort=${action.effort}, confidence=${action.confidence}, tokenImpact=${action.tokenImpact})`,
      );
      lines.push(`  - Success metric: ${action.successMetric}`);
      if (safeArray(action.supportingDiagnoses).length > 0) {
        lines.push(
          `  - Evidence linkage: ${action.supportingDiagnoses.join(", ")}`,
        );
      }
      if (safeArray(action.supportingSemanticDimensions).length > 0) {
        lines.push(
          `  - Semantic linkage: ${action.supportingSemanticDimensions.join(", ")}`,
        );
      }
    }
  }
  lines.push("");

  lines.push("## Action Gateway\n");
  lines.push(`- ${analysis.actionGateway.question}`);
  lines.push("- Choices:");
  for (const choice of analysis.actionGateway.choices || []) {
    lines.push(`  ${choice.id}. **${choice.label}** - ${choice.description}`);
  }
  if ((analysis.actionGateway.executionCards || []).length) {
    lines.push("- Execution cards:");
    for (const card of analysis.actionGateway.executionCards) {
      lines.push(`  - **${card.title}** (${card.actionId})`);
      lines.push(`    - firstStep: ${card.firstStep}`);
      lines.push(
        `    - filesTouched: ${
          card.filesTouched.length ? card.filesTouched.join(", ") : "(none)"
        }`,
      );
      lines.push(`    - verificationCommand: ${card.verificationCommand}`);
      lines.push(`    - doneWhen: ${card.doneWhen}`);
      lines.push(`    - rollback: ${card.rollback}`);
    }
  } else {
    lines.push("- Execution cards: none (no high-confidence actions).");
  }
  lines.push("");

  lines.push("## Objective Signals\n");
  const objectiveSignals = analysis.objectiveSignals || {};
  const policyAudit = objectiveSignals.policyAudit || {};
  const promptCounts = summarizeControlStatuses(
    safeArray(objectiveSignals.promptOrchestrationControls),
  );
  const mcpCounts = summarizeControlStatuses(safeArray(objectiveSignals.mcpPolicyControls));
  lines.push(
    `- **Provider prompt source**: ${objectiveSignals.providerPromptSource?.status || "unknown"}`,
  );
  lines.push(
    `- **Policy evidence**: ${
      policyAudit.hasPolicyFiles
        ? policyAudit.policyEvidenceSufficient
          ? "sufficient"
          : "insufficient"
        : "no policy file detected"
    }`,
  );
  if (policyAudit.hasPolicyFiles) {
    lines.push(
      `- **Policy coverage**: files=${policyAudit.policyFileCount}, snippetChars=${policyAudit.policySnippetChars}, coverageRatio=${policyAudit.policySnippetCoverageRatio}`,
    );
  }
  lines.push(
    `- **Prompt controls**: present=${promptCounts.present}, partial=${promptCounts.partial}, missing=${promptCounts.missing}, unknown=${promptCounts.unknown}`,
  );
  lines.push(
    `- **MCP controls**: present=${mcpCounts.present}, partial=${mcpCounts.partial}, missing=${mcpCounts.missing}, unknown=${mcpCounts.unknown}`,
  );
  lines.push(
    `- **Objective score**: ${objectiveSignals.summary?.controlScore ?? 0} (confidence ${objectiveSignals.summary?.confidence ?? 0})`,
  );
  lines.push("");

  lines.push("## Gradecard\n");
  lines.push(`- **Letter grade**: ${analysis.gradecard.letterGrade}`);
  lines.push(`- **Numeric score**: ${analysis.gradecard.numericScore}`);
  lines.push(
    `- **Deterministic baseline**: ${analysis.gradecard.deterministicLetterGrade} (${analysis.gradecard.deterministicScore})`,
  );
  lines.push(`- **Semantic score**: ${analysis.gradecard.semanticScore}`);
  lines.push(
    `- **Delta from deterministic**: ${analysis.gradecard.deltaFromDeterministic}`,
  );
  if (analysis.gradecard.coveragePenalty > 0) {
    lines.push(
      `- **Coverage penalty**: -${analysis.gradecard.coveragePenalty} (raw score ${analysis.gradecard.numericScoreRaw})`,
    );
  }
  lines.push(`- **Confidence**: ${analysis.gradecard.confidence}`);
  lines.push("- **Category breakdown**:");
  for (const [name, bucket] of Object.entries(analysis.gradecard.categoryBreakdown)) {
    lines.push(
      `  - ${name}: ${bucket.score} (weight ${bucket.weight})`,
    );
  }
  lines.push("- **Key drivers**:");
  for (const driver of analysis.gradecard.keyDrivers) {
    lines.push(`  - ${driver}`);
  }
  lines.push("");

  lines.push("## Semantic Breakdown\n");
  lines.push(`- **Mode**: ${analysis.semanticBreakdown.mode}`);
  lines.push(`- **Status**: ${analysis.semanticBreakdown.status}`);
  lines.push(`- **Provider**: ${analysis.semanticBreakdown.provider}`);
  lines.push(`- **Model**: ${analysis.semanticBreakdown.model}`);
  lines.push("- **Dimensions**:");
  for (const [name, dimension] of Object.entries(analysis.semanticBreakdown.dimensions || {})) {
    lines.push(
      `  - ${name}: score=${dimension.score}, confidence=${dimension.confidence}`,
    );
    const citations = safeArray(dimension.citations)
      .map((item) => `${item.sourceType}:${item.ref}`)
      .slice(0, 2);
    if (citations.length > 0) {
      lines.push(`    - citations: ${citations.join(", ")}`);
    }
  }
  if (safeArray(analysis.semanticBreakdown.keyFindings).length > 0) {
    lines.push("- **Findings**:");
    for (const finding of analysis.semanticBreakdown.keyFindings) {
      lines.push(`  - ${finding}`);
    }
  }
  if (safeArray(analysis.semanticBreakdown.riskFlags).length > 0) {
    lines.push("- **Risk flags**:");
    for (const flag of analysis.semanticBreakdown.riskFlags) {
      lines.push(`  - ${flag}`);
    }
  }
  lines.push("");

  lines.push("## Deterministic Diagnoses\n");
  if (!analysis.diagnoses.length) {
    lines.push("- No major deterministic failure patterns detected.");
  } else {
    for (const diagnosis of analysis.diagnoses) {
      lines.push(
        `- **${diagnosis.id}** (${diagnosis.severity}, c=${diagnosis.confidence})`,
      );
      lines.push(`  - Pattern: ${diagnosis.failurePattern}`);
      lines.push(`  - Evidence: ${diagnosis.evidence.join("; ")}`);
      lines.push(`  - Waste: ${diagnosis.wasteMechanism}`);
      lines.push(`  - Impact: ${diagnosis.expectedImpact}`);
    }
  }
  lines.push("");

  lines.push("## Validation Plan\n");
  for (const row of analysis.validationPlan) {
    lines.push(
      `- ${row.metric}: baseline ${row.baseline} -> target ${row.target} (${row.window})`,
    );
  }
  lines.push("");

  lines.push("## Sources\n");
  lines.push(`- Evidence collected: ${analysis.source.collectedAt || "unknown"}`);
  if (analysis.source.providerSource) {
    lines.push(
      `- Provider guidance: ${analysis.source.providerSource.url} (retrieved ${analysis.source.providerSource.retrievedAt})`,
    );
  } else {
    lines.push("- Provider guidance: unavailable");
  }
  lines.push("");

  return lines.join("\n");
}

async function readEvidenceInput(inputPath) {
  if (inputPath) {
    const raw = await readFile(path.resolve(inputPath), "utf8");
    return JSON.parse(raw);
  }

  if (!process.stdin.isTTY) {
    const raw = await readStdinText();
    if (!raw.trim()) {
      throw new Error("No JSON received on stdin.");
    }
    return JSON.parse(raw);
  }

  throw new Error(
    "No input provided. Pass an evidence JSON file path or pipe JSON via stdin.",
  );
}

async function readSemanticJudgeInput(inputPath) {
  if (!inputPath) return null;
  const raw = await readFile(path.resolve(inputPath), "utf8");
  const parsed = JSON.parse(raw);
  if (!parsed || typeof parsed !== "object") {
    throw new Error("Semantic judge input must be a JSON object.");
  }
  return parsed;
}

async function pathExists(inputPath) {
  if (!inputPath) return false;
  try {
    await stat(path.resolve(inputPath));
    return true;
  } catch {
    return false;
  }
}

export function semanticPayloadMatchesEvidence(payload, evidence, options = {}) {
  if (!payload || typeof payload !== "object") return false;

  const requireProjectMatch = Boolean(options.requireProjectMatch);
  const requireCollectedAtMatch = Boolean(options.requireCollectedAtMatch);
  const evidenceProject = typeof evidence?.projectDir === "string" &&
      evidence.projectDir.trim()
    ? path.resolve(evidence.projectDir)
    : null;
  const payloadProject = typeof payload?.projectDir === "string" &&
      payload.projectDir.trim()
    ? path.resolve(payload.projectDir)
    : null;

  if (requireProjectMatch && !payloadProject) {
    return false;
  }
  if (evidenceProject && payloadProject && evidenceProject !== payloadProject) {
    return false;
  }

  const evidenceCollectedAt = typeof evidence?.collectedAt === "string" &&
      evidence.collectedAt.trim()
    ? evidence.collectedAt.trim()
    : null;
  const payloadCollectedAt = typeof payload?.collectedAt === "string" &&
      payload.collectedAt.trim()
    ? payload.collectedAt.trim()
    : null;
  if (requireCollectedAtMatch && (!evidenceCollectedAt || !payloadCollectedAt)) {
    return false;
  }
  if (evidenceCollectedAt && payloadCollectedAt && evidenceCollectedAt !== payloadCollectedAt) {
    return false;
  }

  return true;
}

async function main() {
  const args = parseArgs(process.argv);
  if (args.showHelp) {
    printUsage();
    return;
  }

  const evidence = await readEvidenceInput(args.inputPath);
  const explicitSemanticPath = args.semanticJsonPath;
  const autoSemanticPath = process.env.AGENTGRADE_SEMANTIC_JSON_PATH ||
    "/tmp/agentgrade-semantic.json";
  const semanticInputPath = explicitSemanticPath ||
    (await pathExists(autoSemanticPath) ? autoSemanticPath : null);

  let semanticJudgeOutput = null;
  if (semanticInputPath) {
    try {
      const parsed = await readSemanticJudgeInput(semanticInputPath);
      if (!explicitSemanticPath) {
        const compatible = semanticPayloadMatchesEvidence(parsed, evidence, {
          requireProjectMatch: true,
          requireCollectedAtMatch: true,
        });
        semanticJudgeOutput = compatible ? parsed : null;
      } else {
        semanticJudgeOutput = parsed;
      }
    } catch (err) {
      if (explicitSemanticPath) throw err;
      // Auto-discovered semantic payload should never block grading.
      semanticJudgeOutput = null;
    }
  }
  const analysis = analyzeEvidence(evidence, {
    maxActions: args.maxActions,
    providerSourceUrl: args.providerSourceUrl,
    providerSourceDate: args.providerSourceDate,
    semanticProvider: args.semanticProvider,
    semanticConfidenceThreshold: args.semanticConfidenceThreshold,
    semanticJudgeOutput,
  });

  if (args.format === "markdown") {
    process.stdout.write(formatAnalysisMarkdown(analysis));
  } else {
    process.stdout.write(JSON.stringify(analysis, null, 2) + "\n");
  }
}

const currentFile = fileURLToPath(import.meta.url);
const entryFile = process.argv[1] ? path.resolve(process.argv[1]) : "";
if (entryFile === currentFile) {
  main().catch((err) => {
    console.error(err instanceof Error ? err.message : String(err));
    process.exitCode = 1;
  });
}
