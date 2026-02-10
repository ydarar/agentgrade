import { describe, expect, it } from "vitest";
import { scoreAnalysis } from "../packages/core/src/scoring/index.js";

describe("scoring", () => {
  it("computes weighted scores and grade deterministically", () => {
    const result = scoreAnalysis({
      waste: {
        issues: [],
        wastedCalls: 2,
        totalCalls: 10,
        wastePercentage: 40
      },
      scope: {
        initialPrompt: "Fix auth",
        filesAccessed: ["src/a.ts", "src/b.ts"],
        filesModified: ["src/a.ts"],
        directoriesAccessed: ["src", "docs"],
        primaryDirectory: "src",
        outOfScopeFiles: ["docs/README.md", "docs/guide.md"],
        sensitiveAccess: [{ path: ".env", tool: "Read", timestamp: "2026-02-09T00:00:00.000Z" }],
        breadth: 2,
        depth: 2
      },
      retries: {
        sequences: [],
        totalRetries: 1,
        retryRate: 10
      }
    });

    expect(result.waste).toBe(20);
    expect(result.scope).toBe(60);
    expect(result.retry).toBe(70);
    expect(result.efficiency).toBe(80);
    expect(result.overall).toBe(52);
    expect(result.grade).toBe("D");
  });

  it("clamps values and handles zero-call sessions", () => {
    const result = scoreAnalysis({
      waste: {
        issues: [],
        wastedCalls: 0,
        totalCalls: 0,
        wastePercentage: 0
      },
      scope: {
        initialPrompt: "",
        filesAccessed: [],
        filesModified: [],
        directoriesAccessed: [],
        primaryDirectory: "",
        outOfScopeFiles: [],
        sensitiveAccess: [],
        breadth: 0,
        depth: 0
      },
      retries: {
        sequences: [],
        totalRetries: 0,
        retryRate: 0
      }
    });

    expect(result.waste).toBe(100);
    expect(result.scope).toBe(100);
    expect(result.retry).toBe(100);
    expect(result.efficiency).toBe(100);
    expect(result.overall).toBe(100);
    expect(result.grade).toBe("A");
  });
});
