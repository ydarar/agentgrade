import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import {
  HOOK_MARKER,
  applySessionEndHook,
  buildSessionEndHookCommand,
  installSessionEndHook,
  removeSessionEndHook,
  uninstallSessionEndHook
} from "../packages/cli/src/hooks/init.js";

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

describe("hook init", () => {
  it("adds an agentgrade SessionEnd hook", () => {
    const command = buildSessionEndHookCommand({
      nodePath: "/usr/local/bin/node",
      scriptPath: "/tmp/agentgrade/dist/hook-runner.js"
    });
    const { config, changed } = applySessionEndHook({}, command);

    const hooks = (config.hooks as { SessionEnd: Array<{ hooks: Array<{ type: string; command: string }> }> })
      .SessionEnd;

    expect(changed).toBe(true);
    expect(hooks).toHaveLength(1);
    expect(hooks[0]?.hooks[0]?.type).toBe("command");
    expect(hooks[0]?.hooks[0]?.command).toContain(HOOK_MARKER);
  });

  it("is idempotent when agentgrade hook already exists", () => {
    const command = buildSessionEndHookCommand({
      nodePath: "/usr/local/bin/node",
      scriptPath: "/tmp/agentgrade/dist/hook-runner.js"
    });

    const first = applySessionEndHook({}, command);
    const second = applySessionEndHook(first.config, command);

    const hooks = (
      second.config.hooks as { SessionEnd: Array<{ hooks: Array<{ type: string; command: string }> }> }
    ).SessionEnd;

    expect(first.changed).toBe(true);
    expect(second.changed).toBe(false);
    expect(hooks).toHaveLength(1);
    expect(hooks[0]?.hooks).toHaveLength(1);
  });

  it("preserves existing hook events while adding SessionEnd", () => {
    const command = buildSessionEndHookCommand({
      nodePath: "/usr/local/bin/node",
      scriptPath: "/tmp/agentgrade/dist/hook-runner.js"
    });

    const baseConfig = {
      hooks: {
        PreToolUse: [
          {
            matcher: "Read|Edit",
            hooks: [{ type: "command", command: "echo pre-tool" }]
          }
        ]
      }
    };

    const merged = applySessionEndHook(baseConfig, command);
    const hooks = merged.config.hooks as {
      PreToolUse: Array<{ matcher: string; hooks: Array<{ type: string; command: string }> }>;
      SessionEnd: Array<{ hooks: Array<{ type: string; command: string }> }>;
    };

    expect(merged.changed).toBe(true);
    expect(hooks.PreToolUse).toHaveLength(1);
    expect(hooks.SessionEnd).toHaveLength(1);
    expect(hooks.SessionEnd[0]?.hooks[0]?.command).toContain(HOOK_MARKER);
  });

  it("removes only agentgrade SessionEnd hook entries", () => {
    const command = buildSessionEndHookCommand({
      nodePath: "/usr/local/bin/node",
      scriptPath: "/tmp/agentgrade/dist/hook-runner.js"
    });

    const config = {
      hooks: {
        SessionEnd: [
          {
            hooks: [
              { type: "command", command },
              { type: "command", command: "echo keep-me" }
            ]
          }
        ],
        PreToolUse: [
          {
            hooks: [{ type: "command", command: "echo pre" }]
          }
        ]
      }
    };

    const removed = removeSessionEndHook(config);
    const hooks = removed.config.hooks as {
      SessionEnd: Array<{ hooks: Array<{ type: string; command: string }> }>;
      PreToolUse: Array<{ hooks: Array<{ type: string; command: string }> }>;
    };

    expect(removed.changed).toBe(true);
    expect(hooks.PreToolUse).toHaveLength(1);
    expect(hooks.SessionEnd).toHaveLength(1);
    expect(hooks.SessionEnd[0]?.hooks).toHaveLength(1);
    expect(hooks.SessionEnd[0]?.hooks[0]?.command).toBe("echo keep-me");
  });

  it("is idempotent when no agentgrade hook exists", () => {
    const config = {
      hooks: {
        SessionEnd: [
          {
            hooks: [{ type: "command", command: "echo keep-me" }]
          }
        ]
      }
    };

    const removed = removeSessionEndHook(config);
    const hooks = removed.config.hooks as {
      SessionEnd: Array<{ hooks: Array<{ type: string; command: string }> }>;
    };

    expect(removed.changed).toBe(false);
    expect(hooks.SessionEnd).toHaveLength(1);
    expect(hooks.SessionEnd[0]?.hooks[0]?.command).toBe("echo keep-me");
  });

  it("writes config on install and preserves idempotency", async () => {
    const root = await makeTempDir("agentgrade-hook-init-");
    const configPath = path.join(root, "settings.json");

    const first = await installSessionEndHook({
      configPath,
      nodePath: "/usr/local/bin/node",
      scriptPath: "/tmp/agentgrade/dist/hook-runner.js"
    });
    const second = await installSessionEndHook({
      configPath,
      nodePath: "/usr/local/bin/node",
      scriptPath: "/tmp/agentgrade/dist/hook-runner.js"
    });

    const written = JSON.parse(await readFile(configPath, "utf8")) as {
      hooks?: { SessionEnd?: Array<{ hooks: Array<{ command: string }> }> };
    };

    expect(first.changed).toBe(true);
    expect(second.changed).toBe(false);
    expect(written.hooks?.SessionEnd?.length).toBe(1);
    expect(written.hooks?.SessionEnd?.[0]?.hooks?.[0]?.command).toContain(HOOK_MARKER);
  });

  it("removes only agentgrade hooks during uninstall", async () => {
    const root = await makeTempDir("agentgrade-hook-uninstall-");
    const configPath = path.join(root, "settings.json");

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
                    command: "'/usr/local/bin/node' '/tmp/runner.js' --agentgrade-session-end-hook"
                  },
                  {
                    type: "command",
                    command: "echo keep"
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

    const result = await uninstallSessionEndHook({ configPath });
    const written = JSON.parse(await readFile(configPath, "utf8")) as {
      hooks?: { SessionEnd?: Array<{ hooks: Array<{ command: string }> }> };
    };

    expect(result.changed).toBe(true);
    expect(written.hooks?.SessionEnd?.[0]?.hooks).toHaveLength(1);
    expect(written.hooks?.SessionEnd?.[0]?.hooks?.[0]?.command).toBe("echo keep");
  });

  it("throws a clear error when settings.json is malformed", async () => {
    const root = await makeTempDir("agentgrade-hook-malformed-");
    const configPath = path.join(root, "settings.json");
    await writeFile(configPath, "{invalid-json", "utf8");

    await expect(installSessionEndHook({ configPath })).rejects.toThrow(`Invalid JSON in ${configPath}`);
    await expect(uninstallSessionEndHook({ configPath })).rejects.toThrow(`Invalid JSON in ${configPath}`);
  });
});
