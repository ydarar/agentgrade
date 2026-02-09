export type DetectorSeverity = "low" | "medium" | "high" | "critical";

export interface DetectorFinding {
  id: string;
  severity: DetectorSeverity;
  message: string;
  evidence?: Record<string, unknown>;
}
