export type IssueSeverity = "info" | "warning" | "critical";

export interface WasteIssue {
  type: "redundant_reads" | "command_retries" | "circular_edits" | "tool_errors";
  severity: IssueSeverity;
  detail: string;
  wastedCalls: number;
  occurrences: number;
  evidenceRefs: number[];
}
