import { describe, expect, it } from "vitest";
import { analyzeScope } from "../packages/core/src/scope/index.js";
import type { SessionEvent } from "../packages/contracts/src/index.js";

function timestamp(index: number): string {
  return new Date(Date.UTC(2026, 1, 9, 12, 0, index)).toISOString();
}

function userMessage(index: number, text: string): SessionEvent {
  return {
    type: "user_message",
    role: "user",
    index,
    timestamp: timestamp(index),
    text
  };
}

function toolCall(
  index: number,
  toolName: string,
  input: Record<string, unknown>,
  toolNameOriginal = "Read"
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

describe("scope analysis", () => {
  it("identifies primary directory and scope drift", () => {
    const events: SessionEvent[] = [
      userMessage(0, "Fix JWT expiration in src/auth/middleware.js"),
      toolCall(1, "file_read", { path: "src/auth/middleware.js" }),
      toolCall(2, "file_edit", { path: "src/auth/middleware.js" }, "Edit"),
      toolCall(3, "file_read", { file_path: ".env" }),
      toolCall(4, "file_write", { filePath: "README.md" }, "Write")
    ];

    const result = analyzeScope(events);

    expect(result.initialPrompt).toContain("Fix JWT expiration");
    expect(result.primaryDirectory).toBe("src/auth");
    expect(result.filesModified).toEqual(["README.md", "src/auth/middleware.js"]);
    expect(result.outOfScopeFiles).toEqual([".env", "README.md"]);
    expect(result.sensitiveAccess).toHaveLength(1);
    expect(result.sensitiveAccess[0]?.path).toBe(".env");
    expect(result.breadth).toBe(2);
    expect(result.depth).toBe(3);
  });

  it("does not mark out-of-scope when only one directory is touched", () => {
    const events: SessionEvent[] = [
      toolCall(0, "file_read", { path: "src/auth/a.ts" }),
      toolCall(1, "file_read", { path: "src/auth/b.ts" }),
      toolCall(2, "file_edit", { path: "src/auth/c.ts" }, "Edit")
    ];

    const result = analyzeScope(events);

    expect(result.directoriesAccessed).toEqual(["src/auth"]);
    expect(result.outOfScopeFiles).toEqual([]);
    expect(result.primaryDirectory).toBe("src/auth");
  });

  it("returns empty prompt when no user message exists", () => {
    const events: SessionEvent[] = [toolCall(0, "file_read", { path: "src/index.ts" })];
    const result = analyzeScope(events);

    expect(result.initialPrompt).toBe("");
  });
});
