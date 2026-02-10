import type { SessionEvent, WasteIssue } from "../types/index.js";

function extractPath(input: Record<string, unknown>): string | null {
  const candidate = input.path ?? input.file_path ?? input.filePath;
  return typeof candidate === "string" && candidate.length > 0 ? candidate : null;
}

export function detectCircularEdits(events: SessionEvent[]): WasteIssue[] {
  const grouped = new Map<string, number[]>();

  for (const event of events) {
    if (event.type !== "tool_call") {
      continue;
    }
    if (event.toolName !== "file_edit" && event.toolName !== "file_write") {
      continue;
    }
    const filePath = extractPath(event.input);
    if (!filePath) {
      continue;
    }
    if (!grouped.has(filePath)) {
      grouped.set(filePath, []);
    }
    grouped.get(filePath)?.push(event.index);
  }

  const issues: WasteIssue[] = [];
  for (const [filePath, refs] of grouped.entries()) {
    if (refs.length < 4) {
      continue;
    }
    issues.push({
      type: "circular_edits",
      severity: "warning",
      detail: `${filePath} was edited ${refs.length} times in one session.`,
      wastedCalls: Math.floor(refs.length / 2),
      occurrences: refs.length,
      evidenceRefs: refs
    });
  }

  issues.sort((left, right) => right.occurrences - left.occurrences);
  return issues;
}
