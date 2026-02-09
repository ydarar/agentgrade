import type { AnalysisResult, ScoreResult } from "../types/index.js";

export const DEFAULT_WEIGHTS = {
  waste: 0.35,
  scope: 0.25,
  retries: 0.2,
  efficiency: 0.2
};

export function scoreAnalysis(_analysis: AnalysisResult): ScoreResult {
  return {
    score: 0,
    grade: "F",
    components: {
      waste: 0,
      scope: 0,
      retries: 0,
      efficiency: 0
    },
    weights: DEFAULT_WEIGHTS
  };
}
