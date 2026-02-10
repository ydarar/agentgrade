import { describe, expect, it } from "vitest";
import {
  detectCircularEdits,
  detectCommandRetries,
  detectErrors,
  detectRedundantFileReads
} from "../packages/core/src/detectors/index.js";
import type { SessionEvent } from "../packages/contracts/src/index.js";

function timestamp(index: number): string {
  return new Date(Date.UTC(2026, 1, 9, 11, 0, index)).toISOString();
}

function toolCall(
  index: number,
  toolName: string,
  input: Record<string, unknown>,
  toolNameOriginal = toolName
): SessionEvent {
  return {
    type: "tool_call",
    role: "assistant",
    index,
    timestamp: timestamp(index),
    toolUseId: `toolu_${index}`,
    toolName,
    toolNameOriginal,
    input
  };
}

function toolResult(index: number, isError: boolean): SessionEvent {
  return {
    type: "tool_result",
    role: "tool",
    index,
    timestamp: timestamp(index),
    toolUseId: `toolu_${index - 1}`,
    content: isError ? "error" : "ok",
    isError
  };
}

describe("detectors", () => {
  it("flags redundant file reads with severity thresholds", () => {
    const events: SessionEvent[] = [
      toolCall(0, "file_read", { path: "src/auth/middleware.ts" }),
      toolCall(1, "file_read", { path: "src/auth/middleware.ts" }),
      toolCall(2, "file_read", { path: "src/auth/middleware.ts" }),
      toolCall(3, "file_read", { path: "src/auth/middleware.ts" }),
      toolCall(4, "file_read", { path: "src/auth/middleware.ts" })
    ];

    const issues = detectRedundantFileReads(events);

    expect(issues).toHaveLength(1);
    expect(issues[0]?.type).toBe("redundant_reads");
    expect(issues[0]?.severity).toBe("critical");
    expect(issues[0]?.wastedCalls).toBe(4);
    expect(issues[0]?.evidenceRefs).toEqual([0, 1, 2, 3, 4]);
  });

  it("flags repeated shell commands as retries", () => {
    const events: SessionEvent[] = [
      toolCall(0, "shell", { command: "npm test -- auth" }, "Bash"),
      toolCall(1, "shell", { cmd: "npm test -- auth" }, "Bash"),
      toolCall(2, "shell", { command: "npm test -- auth" }, "Bash"),
      toolCall(3, "shell", { command: "npm run lint" }, "Bash")
    ];

    const issues = detectCommandRetries(events);

    expect(issues).toHaveLength(1);
    expect(issues[0]?.type).toBe("command_retries");
    expect(issues[0]?.severity).toBe("warning");
    expect(issues[0]?.wastedCalls).toBe(2);
  });

  it("flags circular edits based on edit count", () => {
    const events: SessionEvent[] = [
      toolCall(0, "file_edit", { path: "src/auth/middleware.ts" }, "Edit"),
      toolCall(1, "file_write", { path: "src/auth/middleware.ts" }, "Write"),
      toolCall(2, "file_edit", { path: "src/auth/middleware.ts" }, "Edit"),
      toolCall(3, "file_edit", { path: "src/auth/middleware.ts" }, "Edit")
    ];

    const issues = detectCircularEdits(events);

    expect(issues).toHaveLength(1);
    expect(issues[0]?.type).toBe("circular_edits");
    expect(issues[0]?.wastedCalls).toBe(2);
    expect(issues[0]?.occurrences).toBe(4);
  });

  it("counts tool errors and adjusts severity", () => {
    const infoEvents: SessionEvent[] = [toolResult(0, true), toolResult(1, true), toolResult(2, false)];
    const criticalEvents: SessionEvent[] = [
      toolResult(0, true),
      toolResult(1, true),
      toolResult(2, true),
      toolResult(3, true)
    ];

    const infoIssue = detectErrors(infoEvents);
    const criticalIssue = detectErrors(criticalEvents);

    expect(infoIssue).toHaveLength(1);
    expect(infoIssue[0]?.severity).toBe("info");
    expect(infoIssue[0]?.wastedCalls).toBe(2);
    expect(criticalIssue[0]?.severity).toBe("critical");
    expect(criticalIssue[0]?.wastedCalls).toBe(4);
  });
});
