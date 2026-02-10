import { describe, expect, it } from "vitest";
import { generateNarrativeFromAnalysis } from "../packages/core/src/narrative/index.js";

describe("narrative", () => {
  it("produces a 7-paragraph factual summary", () => {
    const result = generateNarrativeFromAnalysis({
      summary: {
        sessionId: "sess-1",
        durationMinutes: 11,
        totalEvents: 50,
        totalToolCalls: 30,
        estimatedCost: 0.42,
        totalTokens: 12345,
        malformedLines: 1,
        deduplicatedEntries: 2
      },
      scores: {
        waste: 42,
        scope: 70,
        retry: 80,
        efficiency: 65,
        overall: 62,
        grade: "D",
        weights: {
          waste: 0.35,
          scope: 0.25,
          retry: 0.2,
          efficiency: 0.2
        }
      },
      waste: {
        issues: [
          {
            type: "redundant_reads",
            severity: "warning",
            detail: "middleware.js was read 5 times.",
            wastedCalls: 4,
            occurrences: 5,
            evidenceRefs: [1, 2, 3, 4, 5]
          }
        ],
        wastedCalls: 8,
        totalCalls: 30,
        wastePercentage: 26.67
      },
      scope: {
        initialPrompt: "Fix auth middleware expiry",
        filesAccessed: ["src/auth/middleware.js", ".env"],
        filesModified: ["src/auth/middleware.js"],
        directoriesAccessed: [".", "src/auth"],
        primaryDirectory: "src/auth",
        outOfScopeFiles: [".env"],
        sensitiveAccess: [{ path: ".env", tool: "Read", timestamp: "2026-02-09T00:00:00.000Z" }],
        breadth: 2,
        depth: 2
      },
      retries: {
        sequences: [{ tool: "shell", attempts: 3, startIndex: 9, failedCalls: 3, evidenceRefs: [10, 12, 14] }],
        totalRetries: 2,
        retryRate: 6.67
      },
      actions: [
        {
          id: "action-1",
          title: "Add retry guardrails",
          why: "Too many retries",
          category: "workflow",
          impact: 9,
          confidence: 0.8,
          effort: 3,
          priorityScore: 57.6,
          evidenceRefs: [10, 12, 14],
          steps: ["Record root cause before retry"]
        }
      ]
    });

    expect(result.paragraphs).toHaveLength(7);
    expect(result.paragraphs[0]).toContain("11.0 minutes");
    expect(result.paragraphs[1]).toContain("Task context");
    expect(result.paragraphs[2]).toContain("(D)");
    expect(result.paragraphs[3]).toContain("middleware.js was read 5 times");
    expect(result.paragraphs[4]).toContain("Sensitive access");
    expect(result.paragraphs[5]).toContain("Retry analysis found 2 retries");
    expect(result.paragraphs[6]).toContain("Highest priority action");
  });

  it("handles sessions with no issues", () => {
    const result = generateNarrativeFromAnalysis({
      summary: {
        sessionId: "sess-2",
        durationMinutes: 1,
        totalEvents: 2,
        totalToolCalls: 0,
        estimatedCost: 0,
        totalTokens: 0,
        malformedLines: 0,
        deduplicatedEntries: 0
      },
      scores: {
        waste: 100,
        scope: 100,
        retry: 100,
        efficiency: 100,
        overall: 100,
        grade: "A",
        weights: {
          waste: 0.35,
          scope: 0.25,
          retry: 0.2,
          efficiency: 0.2
        }
      },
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
      },
      actions: []
    });

    expect(result.paragraphs[3]).toContain("No explicit waste patterns");
    expect(result.paragraphs[5]).toContain("No retry sequences");
    expect(result.paragraphs[6]).toContain("No high-confidence setup actions");
  });
});
