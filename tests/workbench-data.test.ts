import { mkdtemp, rm, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { loadWorkbenchData } from "../apps/workbench/lib/data";

const tempDirs: string[] = [];
const ORIGINAL_ANALYSIS_DIR = process.env.AGENTGRADE_ANALYSIS_DIR;
const ORIGINAL_USE_MOCK_DATA = process.env.USE_MOCK_DATA;

async function makeTempDir(prefix: string): Promise<string> {
  const dir = await mkdtemp(path.join(os.tmpdir(), prefix));
  tempDirs.push(dir);
  return dir;
}

async function writeJsonFile(filePath: string, value: unknown): Promise<void> {
  await writeFile(filePath, `${JSON.stringify(value, null, 2)}\n`, "utf8");
}

function buildAnalysis(sessionId: string) {
  return {
    summary: {
      sessionId,
      durationMinutes: 4,
      totalToolCalls: 2,
      estimatedCost: 0.2,
      totalTokens: 1234
    },
    scores: {
      overall: 84,
      grade: "B",
      waste: 83,
      scope: 81,
      retry: 82,
      efficiency: 86
    },
    waste: {
      wastedCalls: 0,
      totalCalls: 2,
      wastePercentage: 6,
      issues: []
    },
    retries: {
      totalRetries: 0,
      retryRate: 0
    },
    narrative: {
      paragraphs: ["Good execution with low waste."]
    },
    evidenceIndex: [
      {
        id: 1,
        eventIndex: 1,
        timestamp: "2026-02-10T12:00:00.000Z",
        type: "user_message",
        detail: "Fix failing tests"
      }
    ]
  };
}

afterEach(async () => {
  process.env.AGENTGRADE_ANALYSIS_DIR = ORIGINAL_ANALYSIS_DIR;
  process.env.USE_MOCK_DATA = ORIGINAL_USE_MOCK_DATA;

  while (tempDirs.length > 0) {
    const dir = tempDirs.pop();
    if (!dir) {
      continue;
    }
    await rm(dir, { recursive: true, force: true });
  }
});

describe("workbench data loading", () => {
  it("returns no sessions when analysis is missing and mock data is disabled", async () => {
    const analysisDir = await makeTempDir("agentgrade-workbench-empty-");
    process.env.AGENTGRADE_ANALYSIS_DIR = analysisDir;
    process.env.USE_MOCK_DATA = "false";

    const result = await loadWorkbenchData();

    expect(result.sessions).toHaveLength(0);
  });

  it("loads demo sessions only when USE_MOCK_DATA is enabled", async () => {
    const analysisDir = await makeTempDir("agentgrade-workbench-demo-");
    process.env.AGENTGRADE_ANALYSIS_DIR = analysisDir;
    process.env.USE_MOCK_DATA = "true";

    const result = await loadWorkbenchData();

    expect(result.sessions.length).toBeGreaterThan(0);
    expect(result.sessions[0]?.id.startsWith("demo-")).toBe(true);
  });

  it("ignores unrelated json files that are not analysis artifacts", async () => {
    const analysisDir = await makeTempDir("agentgrade-workbench-unrelated-");
    process.env.AGENTGRADE_ANALYSIS_DIR = analysisDir;
    process.env.USE_MOCK_DATA = "false";

    await writeJsonFile(path.join(analysisDir, "sessions.json"), {
      sessions: [
        {
          sessionId: "x"
        }
      ]
    });

    const result = await loadWorkbenchData();

    expect(result.sessions).toHaveLength(0);
  });

  it("prefers real analysis sessions even when USE_MOCK_DATA is enabled", async () => {
    const analysisDir = await makeTempDir("agentgrade-workbench-real-");
    process.env.AGENTGRADE_ANALYSIS_DIR = analysisDir;
    process.env.USE_MOCK_DATA = "true";

    await writeJsonFile(path.join(analysisDir, "session-1.analysis.json"), buildAnalysis("session-1"));

    const result = await loadWorkbenchData();

    expect(result.sessions).toHaveLength(1);
    expect(result.sessions[0]?.id).toBe("session-1");
  });
});
