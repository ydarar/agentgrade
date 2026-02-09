import type { SessionEvent, WasteIssue } from "../types/index.js";

function extractPath(input: Record<string, unknown>): string | null {
  const candidate = input.path ?? input.file_path ?? input.filePath;
  return typeof candidate === "string" && candidate.length > 0 ? candidate : null;
}

export function detectRedundantFileReads(events: SessionEvent[]): WasteIssue[] {
  const grouped = new Map<string, number[]>();

  for (const event of events) {
    if (event.type !== "tool_call" || event.toolName !== "file_read") {
      continue;
    }
    const path = extractPath(event.input);
    if (!path) {
      continue;
    }
    if (!grouped.has(path)) {
      grouped.set(path, []);
    }
    grouped.get(path)?.push(event.index);
  }

  const issues: WasteIssue[] = [];
  for (const [filePath, refs] of grouped.entries()) {
    if (refs.length < 3) {
      continue;
    }
    issues.push({
      type: "redundant_reads",
      severity: refs.length >= 5 ? "critical" : "warning",
      detail: `${filePath} was read ${refs.length} times.`,
      wastedCalls: refs.length - 1,
      occurrences: refs.length,
      evidenceRefs: refs
    });
  }

  issues.sort((left, right) => right.occurrences - left.occurrences);
  return issues;
}
