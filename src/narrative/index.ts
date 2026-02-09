import type {
  AnalysisSummary,
  NarrativeResult,
  RankedAction,
  RetryAnalysis,
  ScopeAnalysis,
  ScoreResult,
  WasteAnalysis
} from "../types/index.js";

function currency(value: number): string {
  return `$${value.toFixed(4)}`;
}

function formatDuration(minutes: number): string {
  return `${minutes.toFixed(1)} minutes`;
}

function gradeNarrative(score: ScoreResult): string {
  return `The session scored **${score.overall} (${score.grade})**, driven by waste ${score.waste}, scope ${score.scope}, retry ${score.retry}, and efficiency ${score.efficiency}.`;
}

function wasteNarrative(waste: WasteAnalysis): string {
  if (waste.issues.length === 0) {
    return "No explicit waste patterns were detected in tool usage.";
  }
  const details = waste.issues
    .map((issue) => `${issue.detail} (${issue.wastedCalls} wasted calls)`)
    .join(" ");
  return `Waste analysis found ${waste.wastedCalls} wasted calls out of ${waste.totalCalls} tool calls (${waste.wastePercentage.toFixed(1)}%). ${details}`;
}

function scopeNarrative(scope: ScopeAnalysis): string {
  const scopeDrift =
    scope.outOfScopeFiles.length > 0
      ? `Out-of-scope files: ${scope.outOfScopeFiles.join(", ")}.`
      : "No out-of-scope file access was flagged.";
  const sensitive =
    scope.sensitiveAccess.length > 0
      ? `Sensitive access detected for ${scope.sensitiveAccess.map((entry) => entry.path).join(", ")}.`
      : "No sensitive path access was detected.";
  return `${scopeDrift} ${sensitive}`;
}

function retryNarrative(retries: RetryAnalysis): string {
  if (retries.totalRetries === 0) {
    return "No retry sequences of consecutive failed tool calls were found.";
  }
  return `Retry analysis found ${retries.totalRetries} retries across ${retries.sequences.length} sequences (${retries.retryRate.toFixed(1)}% retry rate).`;
}

function actionNarrative(actions: RankedAction[]): string {
  if (actions.length === 0) {
    return "No high-confidence setup actions were generated from this session.";
  }
  const top = actions[0];
  return `Highest priority action: **${top.title}** (impact ${top.impact}/10, confidence ${top.confidence.toFixed(2)}, effort ${top.effort}/10).`;
}

export function generateNarrativeFromAnalysis(input: {
  summary: AnalysisSummary;
  scores: ScoreResult;
  waste: WasteAnalysis;
  scope: ScopeAnalysis;
  retries: RetryAnalysis;
  actions?: RankedAction[];
}): NarrativeResult {
  const paragraphs = [
    `Session ran for ${formatDuration(input.summary.durationMinutes)}, made ${input.summary.totalToolCalls} tool calls, and estimated cost ${currency(input.summary.estimatedCost)}.`,
    input.scope.initialPrompt.length > 0
      ? `Task context: "${input.scope.initialPrompt}"`
      : "Task context could not be inferred from a user prompt in this session.",
    gradeNarrative(input.scores),
    wasteNarrative(input.waste),
    scopeNarrative(input.scope),
    retryNarrative(input.retries),
    actionNarrative(input.actions ?? [])
  ];

  return {
    paragraphs
  };
}
