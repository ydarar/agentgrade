import type { RetryAnalysis, ScoreResult, ScopeAnalysis, WasteAnalysis } from "../types/index.js";

export const DEFAULT_WEIGHTS = {
  waste: 0.35,
  scope: 0.25,
  retry: 0.2,
  efficiency: 0.2
};

function clampScore(value: number): number {
  if (value < 0) {
    return 0;
  }
  if (value > 100) {
    return 100;
  }
  return Math.round(value);
}

function toGrade(score: number): ScoreResult["grade"] {
  if (score >= 90) {
    return "A";
  }
  if (score >= 80) {
    return "B";
  }
  if (score >= 65) {
    return "C";
  }
  if (score >= 50) {
    return "D";
  }
  return "F";
}

export function scoreAnalysis(input: {
  waste: WasteAnalysis;
  scope: ScopeAnalysis;
  retries: RetryAnalysis;
}): ScoreResult {
  const wasteScore = clampScore(100 - input.waste.wastePercentage * 2);
  const scopePenalty = Math.min(
    40,
    input.scope.outOfScopeFiles.length * 10 + input.scope.sensitiveAccess.length * 20
  );
  const scopeScore = clampScore(100 - scopePenalty);
  const retryScore = clampScore(100 - input.retries.retryRate * 3);
  const efficiencyBase =
    input.waste.totalCalls === 0 ? 0 : Math.round((input.waste.wastedCalls / input.waste.totalCalls) * 100);
  const efficiencyScore = clampScore(100 - efficiencyBase);

  const overall = Math.round(
    wasteScore * DEFAULT_WEIGHTS.waste +
      scopeScore * DEFAULT_WEIGHTS.scope +
      retryScore * DEFAULT_WEIGHTS.retry +
      efficiencyScore * DEFAULT_WEIGHTS.efficiency
  );

  return {
    waste: wasteScore,
    scope: scopeScore,
    retry: retryScore,
    efficiency: efficiencyScore,
    overall,
    grade: toGrade(overall),
    weights: DEFAULT_WEIGHTS
  };
}
