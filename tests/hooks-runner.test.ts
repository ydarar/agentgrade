import { mkdtemp, mkdir, readFile, readdir, rm, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { runSessionEndHook } from "../packages/cli/src/hooks/runner.js";

const tempDirs: string[] = [];

async function makeTempDir(prefix: string): Promise<string> {
  const dir = await mkdtemp(path.join(os.tmpdir(), prefix));
  tempDirs.push(dir);
  return dir;
}

async function readJson(filePath: string): Promise<unknown> {
  const content = await readFile(filePath, "utf8");
  return JSON.parse(content) as unknown;
}

afterEach(async () => {
  while (tempDirs.length > 0) {
    const dir = tempDirs.pop();
    if (!dir) {
      continue;
    }
    await rm(dir, { recursive: true, force: true });
  }
  delete process.env.AGENTGRADE_CLAUDE_PROJECTS_DIR;
});

describe("session-end hook runner", () => {
  it("records skipped events when transcript cannot be resolved", async () => {
    const cwd = await makeTempDir("agentgrade-hook-cwd-");
    const projectsRoot = await makeTempDir("agentgrade-hook-projects-");
    process.env.AGENTGRADE_CLAUDE_PROJECTS_DIR = projectsRoot;

    await runSessionEndHook(
      JSON.stringify({
        cwd,
        session_id: "missing-session"
      })
    );

    const hookEventsPath = path.join(cwd, ".agentgrade", "hook-events.jsonl");
    const lines = (await readFile(hookEventsPath, "utf8")).trim().split("\n");
    const event = JSON.parse(lines[lines.length - 1] ?? "{}") as Record<string, unknown>;

    expect(event.status).toBe("skipped");
    expect(event.reason).toBe("transcript_not_found");
    expect(event.sessionId).toBe("missing-session");
  });

  it("parses transcript, writes analysis, and updates baseline", async () => {
    const cwd = await makeTempDir("agentgrade-hook-project-");
    await mkdir(path.join(cwd, "src"), { recursive: true });

    const transcriptPath = path.join(cwd, "session.jsonl");
    const transcript = [
      JSON.stringify({
        uuid: "u1",
        sessionId: "sess-runner",
        cwd,
        version: "1.0.38",
        gitBranch: "main",
        type: "user",
        timestamp: "2026-02-09T12:00:00.000Z",
        message: { role: "user", content: "Fix auth middleware" }
      }),
      JSON.stringify({
        uuid: "u2",
        sessionId: "sess-runner",
        cwd,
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

    await runSessionEndHook(
      JSON.stringify({
        cwd,
        session_id: "sess-runner",
        transcript_path: transcriptPath
      })
    );

    const analysisPath = path.join(cwd, ".agentgrade", "sessions", "sess-runner.analysis.json");
    const analysis = (await readJson(analysisPath)) as Record<string, unknown>;
    expect(analysis.summary).toBeDefined();
    expect(analysis.scores).toBeDefined();

    const baselineDir = path.join(cwd, ".agentgrade", "projects");
    const baselineFiles = (await readdir(baselineDir)).filter((name) => name.endsWith(".baseline.json"));
    expect(baselineFiles).toHaveLength(1);

    const baselinePath = path.join(baselineDir, baselineFiles[0]!);
    const baseline = (await readJson(baselinePath)) as {
      sessions?: Array<{ sessionId: string }>;
    };
    expect(baseline.sessions?.length).toBe(1);
    expect(baseline.sessions?.[0]?.sessionId).toBe("sess-runner");

    await runSessionEndHook(
      JSON.stringify({
        cwd,
        session_id: "sess-runner",
        transcript_path: transcriptPath
      })
    );

    const baselineAfter = (await readJson(baselinePath)) as {
      sessions?: Array<{ sessionId: string }>;
    };
    expect(baselineAfter.sessions?.length).toBe(1);

    const hookEventsPath = path.join(cwd, ".agentgrade", "hook-events.jsonl");
    const lines = (await readFile(hookEventsPath, "utf8")).trim().split("\n");
    const statuses = lines.map((line) => (JSON.parse(line) as { status?: string }).status);
    expect(statuses.filter((status) => status === "analyzed").length).toBeGreaterThanOrEqual(2);
  });

  it("resolves relative transcript paths against cwd", async () => {
    const cwd = await makeTempDir("agentgrade-hook-relative-");
    const transcriptPath = path.join(cwd, "relative-session.jsonl");
    const transcript = [
      JSON.stringify({
        uuid: "rel-1",
        sessionId: "sess-relative",
        cwd,
        version: "1.0.38",
        type: "user",
        timestamp: "2026-02-09T12:00:00.000Z",
        message: { role: "user", content: "Add health check endpoint" }
      })
    ].join("\n");
    await writeFile(transcriptPath, `${transcript}\n`, "utf8");

    await runSessionEndHook(
      JSON.stringify({
        cwd,
        session_id: "sess-relative",
        transcript_path: "relative-session.jsonl"
      })
    );

    const analysisPath = path.join(cwd, ".agentgrade", "sessions", "sess-relative.analysis.json");
    const analysis = (await readJson(analysisPath)) as Record<string, unknown>;
    expect(analysis.summary).toBeDefined();

    const hookEventsPath = path.join(cwd, ".agentgrade", "hook-events.jsonl");
    const lines = (await readFile(hookEventsPath, "utf8")).trim().split("\n");
    const event = JSON.parse(lines[lines.length - 1] ?? "{}") as Record<string, unknown>;
    expect(event.status).toBe("analyzed");
  });

  it("records failed events when transcript parsing fails", async () => {
    const cwd = await makeTempDir("agentgrade-hook-failed-");
    const missingTranscriptPath = path.join(cwd, "missing-session.jsonl");

    await expect(
      runSessionEndHook(
        JSON.stringify({
          cwd,
          session_id: "sess-failed",
          transcript_path: missingTranscriptPath
        })
      )
    ).resolves.toBeUndefined();

    const hookEventsPath = path.join(cwd, ".agentgrade", "hook-events.jsonl");
    const lines = (await readFile(hookEventsPath, "utf8")).trim().split("\n");
    const event = JSON.parse(lines[lines.length - 1] ?? "{}") as Record<string, unknown>;

    expect(event.status).toBe("failed");
    expect(event.stage).toBe("parse");
    expect(event.sessionId).toBe("sess-failed");
    expect(event.transcriptPath).toBe(missingTranscriptPath);
    expect(typeof event.error).toBe("string");
  });
});
