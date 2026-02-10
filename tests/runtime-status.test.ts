import { mkdtemp, mkdir, rm, utimes, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { HOOK_MARKER } from "../packages/cli/src/hooks/init.js";
import { getAgentgradeStatus } from "../packages/cli/src/runtime/status.js";

const tempDirs: string[] = [];

async function makeTempDir(prefix: string): Promise<string> {
  const dir = await mkdtemp(path.join(os.tmpdir(), prefix));
  tempDirs.push(dir);
  return dir;
}

afterEach(async () => {
  while (tempDirs.length > 0) {
    const dir = tempDirs.pop();
    if (!dir) {
      continue;
    }
    await rm(dir, { recursive: true, force: true });
  }
});

describe("runtime status", () => {
  it("reports hook, MCP, analyses, and baselines", async () => {
    const projectPath = await makeTempDir("agentgrade-status-");
    const configPath = path.join(projectPath, "settings.json");
    await writeFile(
      configPath,
      JSON.stringify(
        {
          hooks: {
            SessionEnd: [
              {
                hooks: [
                  {
                    type: "command",
                    command: `node ./dist/hook-runner.js ${HOOK_MARKER}`
                  }
                ]
              }
            ]
          }
        },
        null,
        2
      ),
      "utf8"
    );

    await mkdir(path.join(projectPath, ".claude"), { recursive: true });
    await writeFile(
      path.join(projectPath, ".claude", "mcp.json"),
      JSON.stringify(
        {
          servers: {
            local: {
              tools: ["Read", "Edit"]
            }
          }
        },
        null,
        2
      ),
      "utf8"
    );

    const sessionsDir = path.join(projectPath, ".agentgrade", "sessions");
    const baselinesDir = path.join(projectPath, ".agentgrade", "projects");
    await mkdir(sessionsDir, { recursive: true });
    await mkdir(baselinesDir, { recursive: true });

    const olderAnalysis = path.join(sessionsDir, "sess-old.analysis.json");
    const latestAnalysis = path.join(sessionsDir, "sess-new.analysis.json");
    await writeFile(
      olderAnalysis,
      JSON.stringify(
        {
          summary: { sessionId: "sess-old" },
          scores: { grade: "B", overall: 84 },
          waste: { wastePercentage: 18 },
          retries: { retryRate: 5 }
        },
        null,
        2
      ),
      "utf8"
    );
    await writeFile(
      latestAnalysis,
      JSON.stringify(
        {
          summary: { sessionId: "sess-new" },
          scores: { grade: "C", overall: 72 },
          waste: { wastePercentage: 25 },
          retries: { retryRate: 8 }
        },
        null,
        2
      ),
      "utf8"
    );
    await utimes(
      olderAnalysis,
      new Date("2026-02-09T10:00:00.000Z"),
      new Date("2026-02-09T10:00:00.000Z")
    );
    await utimes(
      latestAnalysis,
      new Date("2026-02-09T11:00:00.000Z"),
      new Date("2026-02-09T11:00:00.000Z")
    );

    await writeFile(
      path.join(baselinesDir, "abc.baseline.json"),
      JSON.stringify({ projectKey: "abc", updatedAt: new Date().toISOString(), sessions: [] }, null, 2),
      "utf8"
    );

    const status = await getAgentgradeStatus({
      projectPath,
      configPath
    });

    expect(status.projectPath).toBe(path.resolve(projectPath));
    expect(status.settingsPath).toBe(configPath);
    expect(status.hookInstalled).toBe(true);
    expect(status.totalHookCommands).toBe(1);
    expect(status.mcpConfigured).toBe(true);
    expect(status.mcpServerCount).toBe(1);
    expect(status.mcpToolCount).toBe(2);
    expect(status.analyses.total).toBe(2);
    expect(status.analyses.latest?.sessionId).toBe("sess-new");
    expect(status.analyses.latest?.grade).toBe("C");
    expect(status.analyses.latest?.byokArchetype).toBeNull();
    expect(status.analyses.latest?.byokRecommendationCount).toBe(0);
    expect(status.baselines.total).toBe(1);
    expect(status.byok.providers.openai.model.length).toBeGreaterThan(0);
  });

  it("handles malformed analysis files gracefully", async () => {
    const projectPath = await makeTempDir("agentgrade-status-malformed-");
    const sessionsDir = path.join(projectPath, ".agentgrade", "sessions");
    await mkdir(sessionsDir, { recursive: true });

    const malformedPath = path.join(sessionsDir, "sess-bad.analysis.json");
    await writeFile(malformedPath, "{not-valid-json", "utf8");

    const status = await getAgentgradeStatus({ projectPath });

    expect(status.analyses.total).toBe(1);
    expect(status.analyses.latest?.sessionId).toBe("sess-bad");
    expect(status.analyses.latest?.grade).toBeNull();
    expect(status.analyses.latest?.overallScore).toBeNull();
    expect(status.analyses.latest?.byokConfidence).toBeNull();
    expect(status.byok.providers.anthropic.model.length).toBeGreaterThan(0);
  });
});
