export * from "./types/index.js";

import type { AnalysisResult, NarrativeResult, NormalizedEvent, ParseInput, ScoreResult } from "./types/index.js";
import { parseSessionAuto } from "./parsers/index.js";
import {
  detectCircularEdits,
  detectCommandRetries,
  detectErrors,
  detectRedundantFileReads
} from "./detectors/index.js";
import { analyzeScope } from "./scope/index.js";
import { scoreAnalysis } from "./scoring/index.js";
import { generateNarrativeFromAnalysis } from "./narrative/index.js";
import { getDemoResult } from "./demo/index.js";

export function parseSession(input: ParseInput): NormalizedEvent[] {
  return parseSessionAuto(input);
}

export function analyzeSession(events: NormalizedEvent[]): AnalysisResult {
  const waste = [
    ...detectRedundantFileReads(events),
    ...detectCircularEdits(events)
  ];
  const retries = detectCommandRetries(events);
  const errors = detectErrors(events);
  const scope = analyzeScope(events);

  return {
    waste,
    scope: scope.outsideFiles,
    retries,
    errors,
    sensitive: scope.sensitiveAccess
  };
}

export function scoreSession(analysis: AnalysisResult): ScoreResult {
  return scoreAnalysis(analysis);
}

export function generateNarrative(analysis: AnalysisResult): NarrativeResult {
  return generateNarrativeFromAnalysis(analysis);
}

export function runDemo() {
  return getDemoResult();
}
