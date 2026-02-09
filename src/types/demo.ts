import type { AnalysisResult } from "./analysis.js";
import type { NarrativeResult } from "./narrative.js";
import type { NormalizedEvent } from "./events.js";
import type { ScoreResult } from "./score.js";

export interface DemoResult {
  events: NormalizedEvent[];
  analysis: AnalysisResult;
  score: ScoreResult;
  narrative: NarrativeResult;
}
