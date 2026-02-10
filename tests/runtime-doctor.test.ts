import { mkdtemp, mkdir, rm, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";
import { HOOK_MARKER } from "../packages/cli/src/hooks/init.js";
import { runDoctor } from "../packages/cli/src/runtime/doctor.js";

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
  delete process.env.AGENTGRADE_OPENAI_API_KEY;
  delete process.env.AGENTGRADE_ANTHROPIC_API_KEY;
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe("runtime doctor", () => {
  it("reports failure when hook is missing", async () => {
    const projectPath = await makeTempDir("agentgrade-doctor-missing-hook-");

    const report = await runDoctor({ projectPath });
    const hookCheck = report.checks.find((check) => check.id === "hook-installed");

    expect(hookCheck?.status).toBe("fail");
    expect(report.summary.fail).toBeGreaterThanOrEqual(1);
    expect(report.healthy).toBe(false);
  });

  it("passes setup checks with hook, rules, and MCP configured", async () => {
    const projectPath = await makeTempDir("agentgrade-doctor-healthy-");
    const configPath = path.join(projectPath, "settings.json");
    await writeFile(
      configPath,
      JSON.stringify(
        {
          hooks: {
            SessionEnd: [
              {
                hooks: [{ type: "command", command: `node dist/hook-runner.js ${HOOK_MARKER}` }]
              }
            ]
          }
        },
        null,
        2
      ),
      "utf8"
    );

    await writeFile(
      path.join(projectPath, "CLAUDE.md"),
      [
        "# Agent rules",
        "Scope boundaries: limit edits to src/auth and tests.",
        "Testing: run npm test and npm run typecheck before done."
      ].join("\n"),
      "utf8"
    );

    await mkdir(path.join(projectPath, ".claude"), { recursive: true });
    await writeFile(
      path.join(projectPath, ".claude", "mcp.json"),
      JSON.stringify(
        {
          servers: {
            local: {
              tools: ["Read"]
            }
          }
        },
        null,
        2
      ),
      "utf8"
    );

    await mkdir(path.join(projectPath, ".agentgrade", "sessions"), { recursive: true });
    await writeFile(
      path.join(projectPath, ".agentgrade", "sessions", "sess-1.analysis.json"),
      JSON.stringify(
        {
          summary: { sessionId: "sess-1" },
          scores: { grade: "B", overall: 82 },
          waste: { wastePercentage: 19 },
          retries: { retryRate: 6 }
        },
        null,
        2
      ),
      "utf8"
    );

    const report = await runDoctor({
      projectPath,
      configPath
    });
    const hookCheck = report.checks.find((check) => check.id === "hook-installed");
    const scopeCheck = report.checks.find((check) => check.id === "scope-rules");
    const testCheck = report.checks.find((check) => check.id === "testing-rules");
    const mcpCheck = report.checks.find((check) => check.id === "mcp-surface");

    expect(hookCheck?.status).toBe("pass");
    expect(scopeCheck?.status).toBe("pass");
    expect(testCheck?.status).toBe("pass");
    expect(mcpCheck?.status).toBe("pass");
    expect(report.summary.fail).toBe(0);
  });

  it("reports online check as warn when no BYOK key is configured", async () => {
    const projectPath = await makeTempDir("agentgrade-doctor-online-missing-key-");

    const report = await runDoctor({
      projectPath,
      online: true
    });
    const onlineCheck = report.checks.find((check) => check.id === "byok-provider-online");

    expect(onlineCheck?.status).toBe("warn");
    expect(onlineCheck?.message).toContain("skipped");
  });

  it("runs live openai provider check when doctor --online is enabled", async () => {
    const projectPath = await makeTempDir("agentgrade-doctor-online-openai-");
    process.env.AGENTGRADE_OPENAI_API_KEY = "sk-test";
    const fetchMock = vi.fn(async () => new Response(JSON.stringify({ data: [] }), { status: 200 }));
    vi.stubGlobal("fetch", fetchMock);

    const report = await runDoctor({
      projectPath,
      online: true
    });
    const onlineCheck = report.checks.find((check) => check.id === "byok-provider-online-openai");

    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(onlineCheck?.status).toBe("pass");
    expect(onlineCheck?.message).toContain("validated");
  });
});
