import { describe, expect, it } from "vitest";
import { analyzeSession, generateDeepNarrative } from "../src/index.js";
import { getDemoSession } from "../src/demo/index.js";
import type { AnalysisContext, ProjectBaseline, SetupSnapshot } from "../src/types/index.js";

function buildSetupSnapshot(projectPath: string): SetupSnapshot {
  return {
    projectPath,
    capturedAt: "2026-02-09T10:20:00.000Z",
    claudeMd: {
      path: `${projectPath}/CLAUDE.md`,
      exists: false,
      hash: null,
      lineCount: 0,
      hasScopeRules: false,
      hasTestingRules: false
    },
    hooks: {
      path: "/home/user/.claude/settings.json",
      exists: true,
      hasSessionEndHook: false,
      totalHookCommands: 2
    },
    mcp: {
      path: null,
      exists: false,
      servers: [],
      toolCount: 0
    }
  };
}

function buildBaseline(): ProjectBaseline {
  return {
    projectKey: "project-key",
    updatedAt: "2026-02-09T10:19:00.000Z",
    sessions: [
      {
        sessionId: "b1",
        endedAt: "2026-02-09T09:00:00.000Z",
        overallScore: 88,
        wastePercentage: 12,
        retryRate: 4,
        outOfScopeCount: 0,
        sensitiveCount: 0,
        totalToolCalls: 18
      },
      {
        sessionId: "b2",
        endedAt: "2026-02-09T08:00:00.000Z",
        overallScore: 85,
        wastePercentage: 10,
        retryRate: 3,
        outOfScopeCount: 1,
        sensitiveCount: 0,
        totalToolCalls: 20
      },
      {
        sessionId: "b3",
        endedAt: "2026-02-09T07:00:00.000Z",
        overallScore: 84,
        wastePercentage: 15,
        retryRate: 5,
        outOfScopeCount: 1,
        sensitiveCount: 0,
        totalToolCalls: 19
      },
      {
        sessionId: "b4",
        endedAt: "2026-02-09T06:00:00.000Z",
        overallScore: 87,
        wastePercentage: 11,
        retryRate: 4,
        outOfScopeCount: 0,
        sensitiveCount: 0,
        totalToolCalls: 21
      },
      {
        sessionId: "b5",
        endedAt: "2026-02-09T05:00:00.000Z",
        overallScore: 86,
        wastePercentage: 13,
        retryRate: 4,
        outOfScopeCount: 0,
        sensitiveCount: 0,
        totalToolCalls: 22
      }
    ]
  };
}

describe("efficiency analyzer", () => {
  it("returns rich analysis with diagnoses, actions, and baseline deltas", () => {
    const parsed = getDemoSession();
    const context: AnalysisContext = {
      setupSnapshot: buildSetupSnapshot(parsed.metadata.cwd ?? "/tmp/project"),
      baseline: buildBaseline()
    };

    const result = analyzeSession(parsed, context);

    expect(result.summary.totalEvents).toBe(parsed.events.length);
    expect(result.evidenceIndex).toHaveLength(parsed.events.length);
    expect(result.heatmap.total).toBe(result.waste.totalCalls);
    expect(result.narrative.paragraphs).toHaveLength(7);
    expect(result.baselineDelta?.sampleSize).toBe(5);
    expect(result.baselineDelta?.scoreDelta).toBeLessThan(0);

    const diagnosisIds = new Set(result.diagnoses.map((diagnosis) => diagnosis.id));
    expect(diagnosisIds.has("context-reacquisition-loop")).toBe(true);
    expect(diagnosisIds.has("retry-loop-without-state-change")).toBe(true);
    expect(diagnosisIds.has("edit-oscillation")).toBe(true);
    expect(diagnosisIds.has("execution-friction")).toBe(true);
    expect(diagnosisIds.has("scope-drift")).toBe(true);
    expect(diagnosisIds.has("sensitive-boundary-risk")).toBe(true);
    expect(diagnosisIds.has("missing-claude-guidance")).toBe(true);
    expect(diagnosisIds.has("missing-session-hook")).toBe(true);
    expect(diagnosisIds.has("regression-vs-baseline")).toBe(true);

    expect(result.actions.length).toBeGreaterThan(0);
    for (let index = 1; index < result.actions.length; index += 1) {
      expect(result.actions[index - 1]!.priorityScore).toBeGreaterThanOrEqual(
        result.actions[index]!.priorityScore
      );
    }
  });

  it("deep narrative hook is currently a no-op", async () => {
    const parsed = getDemoSession();
    const analysis = analyzeSession(parsed);
    const deep = await generateDeepNarrative(analysis, {
      claudeMd: "context",
      mcp: "context"
    });

    expect(deep).toBeNull();
  });
});
