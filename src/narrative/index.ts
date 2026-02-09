import type { AnalysisResult, NarrativeResult } from "../types/index.js";

export function generateNarrativeFromAnalysis(_analysis: AnalysisResult): NarrativeResult {
  return {
    paragraphs: [],
    recommendations: []
  };
}
