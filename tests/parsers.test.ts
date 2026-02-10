import { mkdtemp, mkdir, rm, utimes, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { parseSession } from "../packages/core/src/index.js";
import {
  encodeProjectPath,
  findSessions,
  normalizeClaudeToolName,
  parseClaudeSession,
  parseOpenClawSession,
  parseSessionAuto
} from "../packages/core/src/parsers/index.js";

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
  delete process.env.AGENTGRADE_CLAUDE_PROJECTS_DIR;
});

describe("Claude parser", () => {
  it("parses mixed message content blocks and skips malformed lines", async () => {
    const contents = [
      JSON.stringify({
        uuid: "u1",
        sessionId: "sess-1",
        cwd: "/repo",
        version: "1.0.38",
        gitBranch: "main",
        type: "user",
        timestamp: "2026-02-09T10:00:00.000Z",
        message: {
          role: "user",
          content: "Fix middleware"
        }
      }),
      "{not-valid-json",
      JSON.stringify({
        uuid: "u2",
        sessionId: "sess-1",
        cwd: "/repo",
        version: "1.0.38",
        gitBranch: "main",
        type: "assistant",
        timestamp: "2026-02-09T10:00:03.000Z",
        message: {
          role: "assistant",
          content: [
            { type: "text", text: "Reviewing auth middleware" },
            { type: "thinking", text: "Need to inspect file" },
            { type: "tool_use", id: "toolu_1", name: "Read", input: { path: "src/auth/middleware.js" } },
            { type: "tool_result", tool_use_id: "toolu_1", content: "file contents", is_error: false }
          ],
          usage: {
            input_tokens: 100,
            output_tokens: 50,
            cache_read_input_tokens: 20,
            cache_creation_input_tokens: 10
          }
        }
      })
    ].join("\n");

    const parsed = await parseClaudeSession({ contents, format: "claude-code" });

    expect(parsed.agent).toBe("claude-code");
    expect(parsed.metadata.sessionId).toBe("sess-1");
    expect(parsed.events.map((event) => event.type)).toEqual([
      "user_message",
      "assistant_message",
      "thinking",
      "tool_call",
      "tool_result"
    ]);
    expect(parsed.tokens.total).toBe(180);
    expect(parsed.stats.malformedLines).toBe(1);
    expect(parsed.mcpToolsUsed).toEqual(["Read"]);

    const toolCall = parsed.events.find((event) => event.type === "tool_call");
    expect(toolCall?.type).toBe("tool_call");
    if (toolCall?.type === "tool_call") {
      expect(toolCall.toolName).toBe("file_read");
      expect(toolCall.toolNameOriginal).toBe("Read");
    }
  });

  it("deduplicates duplicate UUID records", async () => {
    const contents = [
      JSON.stringify({
        uuid: "dup-1",
        sessionId: "sess-dup",
        type: "assistant",
        timestamp: "2026-02-09T10:00:00.000Z",
        message: {
          role: "assistant",
          content: "first"
        }
      }),
      JSON.stringify({
        uuid: "dup-1",
        sessionId: "sess-dup",
        type: "assistant",
        timestamp: "2026-02-09T10:00:01.000Z",
        message: {
          role: "assistant",
          content: "second"
        }
      })
    ].join("\n");

    const parsed = await parseClaudeSession({ contents, format: "claude-code" });

    expect(parsed.stats.deduplicatedEntries).toBe(1);
    expect(parsed.events).toHaveLength(1);
    expect(parsed.events[0]?.type).toBe("assistant_message");
    if (parsed.events[0]?.type === "assistant_message") {
      expect(parsed.events[0].text).toBe("second");
    }
  });

  it("normalizes tool names per mapping", () => {
    expect(normalizeClaudeToolName("Read")).toBe("file_read");
    expect(normalizeClaudeToolName("MultiEdit")).toBe("file_edit");
    expect(normalizeClaudeToolName("Bash")).toBe("shell");
    expect(normalizeClaudeToolName("WebSearch")).toBe("web_search");
    expect(normalizeClaudeToolName("CustomTool")).toBe("customtool");
  });

  it("finds sessions and supports project filters", async () => {
    const root = await makeTempDir("agentgrade-sessions-");
    process.env.AGENTGRADE_CLAUDE_PROJECTS_DIR = root;

    const projectA = "/tmp/project-a";
    const projectB = "/tmp/project-b";
    const encodedA = encodeProjectPath(projectA);
    const encodedB = encodeProjectPath(projectB);

    const dirA = path.join(root, encodedA);
    const dirB = path.join(root, encodedB);
    await mkdir(dirA, { recursive: true });
    await mkdir(dirB, { recursive: true });

    const fileA = path.join(dirA, "sess-a.jsonl");
    const fileB = path.join(dirB, "sess-b.jsonl");
    await writeFile(fileA, `${JSON.stringify({ cwd: projectA })}\n`, "utf8");
    await writeFile(fileB, `${JSON.stringify({ cwd: projectB })}\n`, "utf8");

    await utimes(fileA, new Date("2026-02-09T10:00:00.000Z"), new Date("2026-02-09T10:00:00.000Z"));
    await utimes(fileB, new Date("2026-02-09T11:00:00.000Z"), new Date("2026-02-09T11:00:00.000Z"));

    const all = await findSessions();
    const filtered = await findSessions(projectA);

    expect(all).toHaveLength(2);
    expect(all[0]?.sessionId).toBe("sess-b");
    expect(all[0]?.project).toBe(path.resolve(projectB));
    expect(filtered).toHaveLength(1);
    expect(filtered[0]?.sessionId).toBe("sess-a");
    expect(filtered[0]?.project).toBe(path.resolve(projectA));
  });
});

describe("openclaw parser", () => {
  it("parses openclaw lines and supports auto-detect", async () => {
    const contents = [
      JSON.stringify({ event: "user_message", timestamp: "2026-02-09T10:00:00.000Z", content: "start" }),
      JSON.stringify({ event: "assistant_message", timestamp: "2026-02-09T10:00:05.000Z", content: "working" })
    ].join("\n");

    const parsedDirect = await parseOpenClawSession({ contents, format: "openclaw" });
    const parsedAuto = await parseSessionAuto({ contents, format: "openclaw" });
    const parsedViaPublicApi = await parseSession({ contents, format: "openclaw" });

    for (const parsed of [parsedDirect, parsedAuto, parsedViaPublicApi]) {
      expect(parsed.agent).toBe("openclaw");
      expect(parsed.events).toHaveLength(2);
      expect(parsed.events[0]?.type).toBe("user_message");
      expect(parsed.events[1]?.type).toBe("assistant_message");
    }
  });

  it("auto-detects openclaw content without explicit format", async () => {
    const contents = [
      '{ "event": "user_message", "timestamp": "2026-02-09T10:00:00.000Z", "content": "start" }',
      '{ "event": "assistant_message", "timestamp": "2026-02-09T10:00:03.000Z", "content": "done" }'
    ].join("\n");

    const parsed = await parseSessionAuto({ contents });

    expect(parsed.agent).toBe("openclaw");
    expect(parsed.events).toHaveLength(2);
  });

  it("auto-detects openclaw content when format is explicitly auto", async () => {
    const contents = [
      '{ "event": "user_message", "timestamp": "2026-02-09T10:00:00.000Z", "content": "start" }',
      '{ "event": "assistant_message", "timestamp": "2026-02-09T10:00:03.000Z", "content": "done" }'
    ].join("\n");

    const parsed = await parseSession({ contents, format: "auto" });

    expect(parsed.agent).toBe("openclaw");
    expect(parsed.events).toHaveLength(2);
  });
});
