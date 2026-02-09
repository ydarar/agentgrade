import type { DetectorFinding } from "./detectors.js";

export interface AnalysisResult {
  waste: DetectorFinding[];
  scope: DetectorFinding[];
  retries: DetectorFinding[];
  errors: DetectorFinding[];
  sensitive: DetectorFinding[];
}
