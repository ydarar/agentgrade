import type { DetectorFinding, NormalizedEvent } from "../types/index.js";

export interface ScopeAnalysis {
  primaryRoot?: string | null;
  outsideFiles: DetectorFinding[];
  sensitiveAccess: DetectorFinding[];
}

export function analyzeScope(_events: NormalizedEvent[]): ScopeAnalysis {
  return {
    primaryRoot: null,
    outsideFiles: [],
    sensitiveAccess: []
  };
}
