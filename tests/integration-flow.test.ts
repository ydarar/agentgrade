import { mkdtemp, mkdir, readdir, readFile, rm, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { HOOK_MARKER, installSessionEndHook } from "../packages/cli/src/hooks/init.js";
import { runSessionEndHook } from "../packages/cli/src/hooks/runner.js";
import { runDoctor } from "../packages/cli/src/runtime/doctor.js";
import { getAgentgradeStatus } from "../packages/cli/src/runtime/status.js";
import { resolveWorkbenchPath } from "../packages/cli/src/runtime/web.js";

const tempDirs: string[] = [];

async function makeTempDir(prefix: string): Promise<string> {
  const dir = await mkdtemp(path.join(os.tmpdir(), prefix));
  tempDirs.push(dir);
  return dir;
}

async function writeTranscript(projectPath: string, sessionId: string): Promise<string> {
  const transcriptPath = path.join(projectPath, `${sessionId}.jsonl`);
  const transcript = [
    JSON.stringify({
      uuid: "u1",
      sessionId,
      cwd: projectPath,
      version: "1.0.38",
      gitBranch: "main",
      type: "user",
      timestamp: "2026-02-09T12:00:00.000Z",
      message: { role: "user", content: "Fix auth middleware" }
    }),
    JSON.stringify({
      uuid: "u2",
      sessionId,
      cwd: projectPath,
      version: "1.0.38",
      gitBranch: "main",
      type: "assistant",
      timestamp: "2026-02-09T12:00:03.000Z",
      message: {
        role: "assistant",
        content: [
          { type: "tool_use", id: "toolu_1", name: "Read", input: { path: "src/auth.js" } },
          { type: "tool_result", tool_use_id: "toolu_1", content: "ok", is_error: false }
        ]
      }
    })
  ].join("\n");
  await writeFile(transcriptPath, `${transcript}\n`, "utf8");
  return transcriptPath;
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
});

describe("integration flow", () => {
  it("supports init -> session analysis -> status/doctor -> web path resolution", async () => {
    const root = await makeTempDir("agentgrade-integration-");
    const projectPath = path.join(root, "project");
    await mkdir(path.join(projectPath, "src"), { recursive: true });

    const workbenchPath = path.join(projectPath, "apps", "workbench");
    await mkdir(workbenchPath, { recursive: true });
    await writeFile(
      path.join(workbenchPath, "package.json"),
      JSON.stringify(
        {
          name: "@agentgrade/workbench",
          version: "0.1.0"
        },
        null,
        2
      ),
      "utf8"
    );

    const settingsPath = path.join(root, ".claude", "settings.json");
    const installResult = await installSessionEndHook({
      configPath: settingsPath,
      nodePath: "/usr/bin/node",
      scriptPath: "/tmp/hook-runner.js"
    });

    expect(installResult.changed).toBe(true);
    expect(installResult.command).toContain(HOOK_MARKER);

    const sessionId = "sess-int";
    const transcriptPath = await writeTranscript(projectPath, sessionId);
    await runSessionEndHook(
      JSON.stringify({
        cwd: projectPath,
        session_id: sessionId,
        transcript_path: transcriptPath
      })
    );

    const analyses = await readdir(path.join(projectPath, ".agentgrade", "sessions"));
    expect(analyses.some((name) => name.endsWith(".analysis.json"))).toBe(true);

    const status = await getAgentgradeStatus({
      projectPath,
      configPath: settingsPath
    });
    expect(status.hookInstalled).toBe(true);
    expect(status.analyses.total).toBe(1);
    expect(status.baselines.total).toBe(1);

    const doctor = await runDoctor({
      projectPath,
      configPath: settingsPath
    });
    expect(doctor.summary.fail).toBe(0);

    const resolvedWorkbenchPath = await resolveWorkbenchPath({
      cwd: projectPath,
      moduleUrl: "file:///tmp/agentgrade/dist/runtime/web.js",
      packageJsonResolver: () => null
    });
    expect(resolvedWorkbenchPath).toBe(path.resolve(workbenchPath));

    const settings = await readFile(settingsPath, "utf8");
    expect(settings).toContain(HOOK_MARKER);
  });
});
