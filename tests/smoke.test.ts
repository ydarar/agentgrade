import { describe, expect, it } from "vitest";
import {
  analyzeSession,
  generateDeepNarrative,
  parseSession,
  runDemo
} from "../packages/cli/src/index.js";

describe("agentgrade public API", () => {
  it("parses, analyzes, and exposes demo output", async () => {
    const parsed = await parseSession({
      format: "claude-code",
      contents: JSON.stringify({
        uuid: "u1",
        sessionId: "sess-1",
        cwd: "/repo",
        version: "1.0.38",
        gitBranch: "main",
        type: "user",
        timestamp: "2026-02-09T11:00:00.000Z",
        message: {
          role: "user",
          content: "Fix auth tests"
        }
      })
    });

    const analysis = analyzeSession(parsed);
    const demo = runDemo();
    const deepNarrative = await generateDeepNarrative(demo.analysis);

    expect(parsed.agent).toBe("claude-code");
    expect(parsed.events).toHaveLength(1);
    expect(analysis.summary.totalEvents).toBe(1);
    expect(analysis.scores.overall).toBeGreaterThanOrEqual(0);
    expect(demo.analysis.scores.grade).toMatch(/^[ABCDF]$/);
    expect(deepNarrative).toBeNull();
  });
});
