import type { SessionEvent, WasteIssue } from "../types/index.js";

export function detectErrors(events: SessionEvent[]): WasteIssue[] {
  const refs: number[] = [];
  for (const event of events) {
    if (event.type === "tool_result" && event.isError) {
      refs.push(event.index);
    }
  }

  if (refs.length === 0) {
    return [];
  }

  return [
    {
      type: "tool_errors",
      severity: refs.length >= 4 ? "critical" : "info",
      detail: `${refs.length} tool calls returned errors.`,
      wastedCalls: refs.length,
      occurrences: refs.length,
      evidenceRefs: refs
    }
  ];
}
