import { mkdtemp, rm, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { SetupSnapshot } from "../packages/contracts/src/index.js";
import { runByokIntelligence } from "../packages/cli/src/byok/service.js";

const tempDirs: string[] = [];

async function makeTempDir(prefix: string): Promise<string> {
  const directory = await mkdtemp(path.join(os.tmpdir(), prefix));
  tempDirs.push(directory);
  return directory;
}

function buildSetupSnapshot(projectPath: string): SetupSnapshot {
  return {
    projectPath,
    capturedAt: "2026-02-10T12:00:00.000Z",
    claudeMd: {
      path: path.join(projectPath, "CLAUDE.md"),
      exists: false,
      hash: null,
      lineCount: 0,
      hasScopeRules: false,
      hasTestingRules: false
    },
    hooks: {
      path: "/tmp/settings.json",
      exists: false,
      hasSessionEndHook: false,
      totalHookCommands: 0
    },
    mcp: {
      path: null,
      exists: false,
      servers: [],
      toolCount: 0
    }
  };
}

afterEach(async () => {
  vi.restoreAllMocks();
  while (tempDirs.length > 0) {
    const directory = tempDirs.pop();
    if (!directory) {
      continue;
    }
    await rm(directory, { recursive: true, force: true });
  }
});

describe("byok service", () => {
  it("returns heuristic recommendations when no key is configured", async () => {
    const projectPath = await makeTempDir("agentgrade-byok-service-");
    await writeFile(
      path.join(projectPath, "package.json"),
      JSON.stringify(
        {
          name: "app",
          dependencies: {
            next: "^15.0.0",
            react: "^19.0.0"
          }
        },
        null,
        2
      ),
      "utf8"
    );

    vi.stubGlobal(
      "fetch",
      vi.fn(async () => {
        return new Response(
          JSON.stringify({
            servers: [
              {
                id: "filesystem",
                name: "Filesystem MCP",
                description: "Read and write files for coding tasks",
                tags: ["files", "code"],
                capabilities: ["code_read_search"]
              },
              {
                id: "test-runner",
                name: "Test Runner MCP",
                description: "Run tests and debug failing suites",
                tags: ["test"],
                capabilities: ["test_run_debug"]
              }
            ]
          }),
          {
            status: 200,
            headers: {
              "content-type": "application/json"
            }
          }
        );
      })
    );

    const result = await runByokIntelligence({
      projectPath,
      setupSnapshot: buildSetupSnapshot(projectPath),
      env: {},
      writePatch: false
    });

    expect(result.keyPresent).toBe(false);
    expect(result.recommendation).not.toBeNull();
    expect(result.recommendation?.projectInference.archetype).toBe("web_app");
    expect(result.recommendation?.degradedReason).toContain("Heuristic recommendation mode");
    const totalRecommendations =
      (result.recommendation?.core.length ?? 0) +
      (result.recommendation?.highLeverage.length ?? 0) +
      (result.recommendation?.optional.length ?? 0);
    expect(totalRecommendations).toBeGreaterThan(0);
    expect(result.warnings.some((warning) => warning.includes("heuristic"))).toBe(true);
  });
});

