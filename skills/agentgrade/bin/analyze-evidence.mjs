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
  evidence_backed: 2,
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
      confidence: round2(clamp(maxConfidence, 0.55, 0.92)),
      tokenImpact: action.tokenImpact,
      successMetric: action.successMetric,
      supportingDiagnoses: matched,
      supportingSemanticDimensions: [],
    });
  }

  return selected;
}

function deriveProactiveDefaults(evidence, semanticOutput) {
  const defaults = [];
  const stacks = new Set(safeArray(evidence?.projectContext?.stack));
  const hasPolicyFiles = safeArray(evidence?.projectContext?.policyFiles).length > 0;
  const semanticConfidence = safeNumber(semanticOutput?.confidence);
  const environmentScore = safeNumber(semanticOutput?.dimensions?.environmentFit?.score);

  // Project-fit baseline: docs lookup improves quality without hard dependency.
  if (stacks.size > 0) {
    defaults.push({
      id: "proactive_enable_docs_lookup",
      title: "Enable docs-aware MCP lookup aligned to project stack",
      sourceType: "proactive_default",
      impact: environmentScore < 70 ? "high" : "medium",
      effort: "low",
      confidence: round2(clamp(0.56 + semanticConfidence * 0.2, 0.56, 0.78)),
      tokenImpact: "medium",
      successMetric:
        "Documentation queries resolve with fewer broad searches across next 3 sessions",
      supportingDiagnoses: [],
      supportingSemanticDimensions: ["environmentFit", "promptWorkflowQuality"],
    });
  }

  // Policy baseline: ensure instruction file is project-environment specific.
  if (hasPolicyFiles) {
    defaults.push({
      id: "proactive_harden_instruction_environment_contract",
      title: "Harden instruction file with project-specific environment contract",
      sourceType: "proactive_default",
      impact: "medium",
      effort: "low",
      confidence: round2(clamp(0.58 + semanticConfidence * 0.18, 0.58, 0.8)),
      tokenImpact: "low",
      successMetric:
        "Instruction file explicitly defines environment tooling, verification commands, and guardrails",
      supportingDiagnoses: [],
      supportingSemanticDimensions: ["instructionQuality", "decisionQuality"],
    });
  }

  return defaults;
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

function deriveActions(diagnoses, evidence, semanticOutput, maxActions) {
  const evidenceBacked = deriveEvidenceActions(diagnoses);
  const proactiveDefaults = deriveProactiveDefaults(evidence, semanticOutput);
  const ranked = rankActions([...evidenceBacked, ...proactiveDefaults]);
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
  const fusedScore = round1(clamp(
    deterministicScore * deterministicWeightApplied +
      semanticScore * semanticWeightApplied,
    0,
    100,
  ));
  const deltaFromDeterministic = round1(fusedScore - deterministicScore);
  const letterGrade = scoreToLetter(fusedScore);
  const confidence = round2(clamp(
    deterministicConfidence * deterministicWeightApplied +
      semanticConfidence * semanticWeightApplied,
    0.35,
    0.95,
  ));

  const topActions = deriveActions(diagnoses, evidence || {}, semanticOutput, maxActions);
  const actionGateway = deriveActionGateway(topActions);
  const deterministicDrivers = deriveKeyDrivers(categoryScores, diagnoses, {
    sessionCount: metrics.sessionCount,
    coveragePenalty,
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

function semanticPayloadMatchesEvidence(payload, evidence, options = {}) {
  if (!payload || typeof payload !== "object") return false;

  const requireProjectMatch = Boolean(options.requireProjectMatch);
  const evidenceProject = typeof evidence?.projectDir === "string" &&
      evidence.projectDir.trim()
    ? path.resolve(evidence.projectDir)
    : null;
  const payloadProject = typeof payload?.projectDir === "string" &&
      payload.projectDir.trim()
    ? path.resolve(payload.projectDir)
    : null;

  if (requireProjectMatch && evidenceProject && !payloadProject) {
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
        const autoPathIsDefault = autoSemanticPath === "/tmp/agentgrade-semantic.json";
        const compatible = semanticPayloadMatchesEvidence(parsed, evidence, {
          requireProjectMatch: autoPathIsDefault,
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
