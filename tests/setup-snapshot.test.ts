import { mkdtemp, mkdir, rm, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";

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
  vi.resetModules();
});

describe("setup snapshot", () => {
  it("captures CLAUDE.md, hooks, and MCP signals", async () => {
    const originalHome = process.env.HOME;
    const fakeHome = await makeTempDir("agentgrade-home-");
    const projectPath = await makeTempDir("agentgrade-project-");

    try {
      process.env.HOME = fakeHome;

      await mkdir(path.join(fakeHome, ".claude"), { recursive: true });
      await writeFile(
        path.join(fakeHome, ".claude", "settings.json"),
        JSON.stringify(
          {
            hooks: {
              SessionEnd: [
                {
                  hooks: [
                    {
                      type: "command",
                      command: "node dist/hook-runner.js --agentgrade-session-end-hook"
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

      await writeFile(
        path.join(projectPath, "CLAUDE.md"),
        [
          "# CLAUDE",
          "Keep scope inside src/auth.",
          "Always run test and typecheck before retries."
        ].join("\n"),
        "utf8"
      );

      await writeFile(
        path.join(projectPath, ".mcp.json"),
        JSON.stringify(
          {
            servers: {
              local: {
                tools: ["Read", "Edit"]
              },
              web: {
                tools: ["WebSearch"]
              }
            }
          },
          null,
          2
        ),
        "utf8"
      );

      vi.resetModules();
      vi.doMock("node:os", () => ({
        default: {
          homedir: () => fakeHome
        }
      }));
      const { buildSetupSnapshot } = await import("../packages/cli/src/setup/snapshot.js");
      const snapshot = await buildSetupSnapshot(projectPath);

      expect(snapshot.projectPath).toBe(path.resolve(projectPath));
      expect(snapshot.claudeMd.exists).toBe(true);
      expect(snapshot.claudeMd.hash).toMatch(/^[a-f0-9]{64}$/);
      expect(snapshot.claudeMd.hasScopeRules).toBe(true);
      expect(snapshot.claudeMd.hasTestingRules).toBe(true);
      expect(snapshot.hooks.exists).toBe(true);
      expect(snapshot.hooks.hasSessionEndHook).toBe(true);
      expect(snapshot.hooks.totalHookCommands).toBe(1);
      expect(snapshot.mcp.exists).toBe(true);
      expect(snapshot.mcp.servers).toEqual(["local", "web"]);
      expect(snapshot.mcp.toolCount).toBe(3);
    } finally {
      vi.doUnmock("node:os");
      process.env.HOME = originalHome;
    }
  });

  it("parses JSONC MCP files and tolerates malformed settings JSON", async () => {
    const originalHome = process.env.HOME;
    const fakeHome = await makeTempDir("agentgrade-home-");
    const projectPath = await makeTempDir("agentgrade-project-");

    try {
      process.env.HOME = fakeHome;
      await mkdir(path.join(fakeHome, ".claude"), { recursive: true });
      await writeFile(path.join(fakeHome, ".claude", "settings.json"), "{invalid-json", "utf8");

      await mkdir(path.join(projectPath, ".claude"), { recursive: true });
      await writeFile(
        path.join(projectPath, ".claude", "mcp.jsonc"),
        [
          "{",
          "  // local tools",
          "  \"servers\": {",
          "    \"local\": {",
          "      \"tools\": [\"Read\", \"Edit\",],",
          "    },",
          "  },",
          "}"
        ].join("\n"),
        "utf8"
      );

      vi.resetModules();
      vi.doMock("node:os", () => ({
        default: {
          homedir: () => fakeHome
        }
      }));

      const { buildSetupSnapshot } = await import("../packages/cli/src/setup/snapshot.js");
      const snapshot = await buildSetupSnapshot(projectPath);

      expect(snapshot.hooks.exists).toBe(true);
      expect(snapshot.hooks.totalHookCommands).toBe(0);
      expect(snapshot.hooks.hasSessionEndHook).toBe(false);
      expect(snapshot.mcp.exists).toBe(true);
      expect(snapshot.mcp.servers).toEqual(["local"]);
      expect(snapshot.mcp.toolCount).toBe(2);
    } finally {
      vi.doUnmock("node:os");
      process.env.HOME = originalHome;
    }
  });
});
