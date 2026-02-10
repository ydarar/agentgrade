import type { SessionEvent, WasteIssue } from "../types/index.js";

function extractCommand(input: Record<string, unknown>): string | null {
  const value = input.command ?? input.cmd;
  return typeof value === "string" && value.trim().length > 0 ? value.trim() : null;
}

export function detectCommandRetries(events: SessionEvent[]): WasteIssue[] {
  const grouped = new Map<string, number[]>();

  for (const event of events) {
    if (event.type !== "tool_call" || event.toolName !== "shell") {
      continue;
    }
    const command = extractCommand(event.input);
    if (!command) {
      continue;
    }
    if (!grouped.has(command)) {
      grouped.set(command, []);
    }
    grouped.get(command)?.push(event.index);
  }

  const issues: WasteIssue[] = [];
  for (const [command, refs] of grouped.entries()) {
    if (refs.length < 3) {
      continue;
    }
    issues.push({
      type: "command_retries",
      severity: "warning",
      detail: `Command "${command}" was repeated ${refs.length} times.`,
      wastedCalls: refs.length - 1,
      occurrences: refs.length,
      evidenceRefs: refs
    });
  }

  issues.sort((left, right) => right.occurrences - left.occurrences);
  return issues;
}
