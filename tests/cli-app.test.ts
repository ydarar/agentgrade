import { beforeEach, describe, expect, it, vi } from "vitest";
import type { ByokRunResult, DoctorReport, RuntimeStatus } from "../packages/contracts/src/index.js";
import { createCliProgram, runCli } from "../packages/cli/src/cli-app.js";

function buildStatus(): RuntimeStatus {
  return {
    projectPath: "/tmp/project",
    settingsPath: "/tmp/settings.json",
    hookInstalled: true,
    totalHookCommands: 1,
    mcpPath: "/tmp/project/.claude/mcp.json",
    mcpConfigured: true,
    mcpServerCount: 1,
    mcpToolCount: 3,
    analyses: {
      total: 2,
      latest: {
        filePath: "/tmp/project/.agentgrade/sessions/s1.analysis.json",
        modifiedAt: "2026-02-10T12:00:00.000Z",
        sessionId: "s1",
        grade: "B",
        overallScore: 84,
        wastePercentage: 16,
        retryRate: 4,
        endedAt: "2026-02-10T12:00:00.000Z",
        byokArchetype: null,
        byokConfidence: null,
        byokRecommendationCount: null
      }
    },
    baselines: {
      total: 1
    },
    byok: {
      available: false,
      defaultProvider: null,
      providers: {
        openai: {
          keyPresent: false,
          model: "gpt-5"
        },
        anthropic: {
          keyPresent: false,
          model: "claude-sonnet-4-5"
        }
      }
    }
  };
}

function buildDoctorReport(failCount = 0): DoctorReport {
  return {
    projectPath: "/tmp/project",
    generatedAt: "2026-02-10T12:00:00.000Z",
    checks: [
      {
        id: "hook-installed",
        status: failCount > 0 ? "fail" : "pass",
        message: failCount > 0 ? "missing hook" : "hook installed",
        recommendation: failCount > 0 ? "run init" : null
      }
    ],
    summary: {
      pass: failCount > 0 ? 0 : 1,
      warn: 0,
      fail: failCount
    },
    healthy: failCount === 0
  };
}

function buildByokResult(): ByokRunResult {
  return {
    projectPath: "/tmp/project",
    provider: "anthropic",
    model: "claude-sonnet-4-5",
    keyPresent: true,
    byok: {
      generatedAt: "2026-02-10T12:00:00.000Z",
      provider: "anthropic",
      model: "claude-sonnet-4-5",
      registrySource: "https://registry.modelcontextprotocol.io/v0/servers",
      projectInference: {
        archetype: "web_app",
        confidence: 0.79,
        signals: [],
        ambiguities: []
      },
      capabilityGaps: [
        {
          capability: "test_run_debug",
          reason: "Need a tighter validation loop.",
          severity: "medium"
        }
      ],
      core: [
        {
          registryId: "filesystem",
          name: "Filesystem MCP",
          tier: "core",
          reason: "Baseline file operations.",
          expectedImpact: 8,
          confidence: 0.84,
          capabilities: ["code_read_search"],
          riskLevel: "low",
          sourceUrl: null
        }
      ],
      highLeverage: [],
      optional: [],
      suppressedDueToLowConfidence: false,
      missingCapabilities: [],
      degradedReason: null,
      configPatchPreview: {
        targetPath: "/tmp/project/.mcp.json",
        operations: []
      }
    },
    patchApplied: false,
    patchPath: null,
    warnings: []
  };
}

describe("cli app", () => {
  beforeEach(() => {
    process.exitCode = 0;
    vi.restoreAllMocks();
  });

  it("shows control-plane commands and hides internal hook command from help", () => {
    const program = createCliProgram();
    const help = program.helpInformation();

    expect(help).toContain("init");
    expect(help).toContain("status");
    expect(help).toContain("doctor");
    expect(help).toContain("byok");
    expect(help).toContain("web");
    expect(help).toContain("uninstall");
    expect(help).not.toContain("hook-session-end");
  });

  it("registers a version flag", () => {
    const program = createCliProgram();
    const help = program.helpInformation();

    expect(help).toContain("-V, --version");
  });

  it("runs byok and prints text output", async () => {
    const logs: string[] = [];
    vi.spyOn(console, "log").mockImplementation((value?: unknown) => {
      logs.push(String(value));
    });
    const runByok = vi.fn(async () => buildByokResult());
    const program = createCliProgram({
      dependencies: {
        runByok
      }
    });

    await program.parseAsync(["node", "agentgrade", "byok", "--project", "/tmp/project"]);

    expect(runByok).toHaveBeenCalledWith({
      projectPath: "/tmp/project",
      configPath: undefined,
      provider: undefined,
      model: undefined,
      write: false
    });
    expect(logs.join("\n")).toContain("Archetype: web_app");
  });

  it("does not fail byok command when key is missing", async () => {
    const logs: string[] = [];
    vi.spyOn(console, "log").mockImplementation((value?: unknown) => {
      logs.push(String(value));
    });
    const runByok = vi.fn(async (): Promise<ByokRunResult> => ({
      projectPath: "/tmp/project",
      provider: null,
      model: null,
      keyPresent: false,
      byok: {
        ...buildByokResult().byok!,
        provider: null,
        model: null,
        degradedReason: "Heuristic recommendation mode is active."
      },
      patchApplied: false,
      patchPath: null,
      warnings: ["No key found; heuristic mode enabled."]
    }));
    const program = createCliProgram({
      dependencies: {
        runByok
      }
    });

    await program.parseAsync(["node", "agentgrade", "byok", "--project", "/tmp/project"]);

    expect(process.exitCode).toBe(0);
    expect(logs.join("\n")).toContain("Heuristic recommendation mode");
  });

  it("runs status and prints JSON output", async () => {
    const logs: string[] = [];
    const logSpy = vi.spyOn(console, "log").mockImplementation((value?: unknown) => {
      logs.push(String(value));
    });
    const getStatus = vi.fn(async () => buildStatus());
    const program = createCliProgram({
      dependencies: {
        getAgentgradeStatus: getStatus
      }
    });

    await program.parseAsync(["node", "agentgrade", "status", "--project", "/tmp/project"]);

    expect(getStatus).toHaveBeenCalledWith({
      projectPath: "/tmp/project",
      configPath: undefined
    });
    expect(logs.join("\n")).toContain("\"hookInstalled\": true");
    expect(logSpy).toHaveBeenCalled();
  });

  it("handles status failures with non-zero exit code", async () => {
    const errors: string[] = [];
    vi.spyOn(console, "error").mockImplementation((value?: unknown) => {
      errors.push(String(value));
    });
    const getStatus = vi.fn(async () => {
      throw new Error("boom");
    });
    const program = createCliProgram({
      dependencies: {
        getAgentgradeStatus: getStatus
      }
    });

    await program.parseAsync(["node", "agentgrade", "status"]);

    expect(process.exitCode).toBe(1);
    expect(errors.join("\n")).toContain("Status failed: boom");
  });

  it("runs doctor and sets non-zero exit code when failures exist", async () => {
    const logs: string[] = [];
    vi.spyOn(console, "log").mockImplementation((value?: unknown) => {
      logs.push(String(value));
    });
    const runDoctor = vi.fn(async () => buildDoctorReport(1));
    const program = createCliProgram({
      dependencies: {
        runDoctor
      }
    });

    await program.parseAsync(["node", "agentgrade", "doctor", "--project", "/tmp/project"]);

    expect(runDoctor).toHaveBeenCalledWith({
      projectPath: "/tmp/project",
      configPath: undefined
    });
    expect(process.exitCode).toBe(1);
    expect(logs.join("\n")).toContain("\"fail\": 1");
  });

  it("handles doctor failures with non-zero exit code", async () => {
    const errors: string[] = [];
    vi.spyOn(console, "error").mockImplementation((value?: unknown) => {
      errors.push(String(value));
    });
    const runDoctor = vi.fn(async () => {
      throw new Error("doctor failed");
    });
    const program = createCliProgram({
      dependencies: {
        runDoctor
      }
    });

    await program.parseAsync(["node", "agentgrade", "doctor"]);

    expect(process.exitCode).toBe(1);
    expect(errors.join("\n")).toContain("Doctor failed: doctor failed");
  });

  it("runs web command with preflight and launch options", async () => {
    const logs: string[] = [];
    vi.spyOn(console, "log").mockImplementation((value?: unknown) => {
      logs.push(String(value));
    });
    const getAgentgradeStatus = vi.fn(async () => ({
      ...buildStatus(),
      hookInstalled: false,
      analyses: {
        total: 0,
        latest: null
      }
    }));
    const launchWorkbench = vi.fn(async () => {});
    const program = createCliProgram({
      dependencies: {
        getAgentgradeStatus,
        launchWorkbench
      }
    });

    await program.parseAsync([
      "node",
      "agentgrade",
      "web",
      "--project",
      "/tmp/project",
      "--config",
      "/tmp/settings.json",
      "--port",
      "4411",
      "--host",
      "0.0.0.0",
      "--no-open",
      "--mock"
    ]);

    expect(getAgentgradeStatus).toHaveBeenCalledWith({
      projectPath: "/tmp/project",
      configPath: "/tmp/settings.json"
    });
    expect(launchWorkbench).toHaveBeenCalledWith({
      projectPath: "/tmp/project",
      host: "0.0.0.0",
      port: 4411,
      open: false,
      useMockData: true
    });
    expect(logs.join("\n")).toContain("Launching workbench at http://0.0.0.0:4411");
    expect(logs.join("\n")).toContain("Claude SessionEnd hook is not installed");
    expect(logs.join("\n")).toContain("No local analysis files found");
  });

  it("handles web launch failures with non-zero exit code", async () => {
    const errors: string[] = [];
    vi.spyOn(console, "error").mockImplementation((value?: unknown) => {
      errors.push(String(value));
    });
    vi.spyOn(console, "log").mockImplementation(() => {});
    const launchWorkbench = vi.fn(async () => {
      throw new Error("workbench missing");
    });
    const program = createCliProgram({
      dependencies: {
        launchWorkbench
      }
    });

    await program.parseAsync(["node", "agentgrade", "web", "--no-open"]);

    expect(process.exitCode).toBe(1);
    expect(errors.join("\n")).toContain("Web failed: workbench missing");
  });

  it("skips prompt with init --yes and installs hook", async () => {
    const askConfirmation = vi.fn(async () => "no");
    const installSessionEndHook = vi.fn(async () => ({
      configPath: "/tmp/settings.json",
      command: "node hook-runner.js",
      changed: true
    }));
    const program = createCliProgram({
      askConfirmation,
      dependencies: {
        buildSessionEndHookCommand: () => "node hook-runner.js",
        installSessionEndHook
      }
    });
    vi.spyOn(console, "log").mockImplementation(() => {});

    await program.parseAsync([
      "node",
      "agentgrade",
      "init",
      "--yes",
      "--config",
      "/tmp/settings.json"
    ]);

    expect(askConfirmation).not.toHaveBeenCalled();
    expect(installSessionEndHook).toHaveBeenCalledWith({
      configPath: "/tmp/settings.json"
    });
  });

  it("handles init failures with non-zero exit code", async () => {
    const errors: string[] = [];
    vi.spyOn(console, "error").mockImplementation((value?: unknown) => {
      errors.push(String(value));
    });
    vi.spyOn(console, "log").mockImplementation(() => {});
    const installSessionEndHook = vi.fn(async () => {
      throw new Error("install failed");
    });
    const program = createCliProgram({
      dependencies: {
        buildSessionEndHookCommand: () => "node hook-runner.js",
        installSessionEndHook
      }
    });

    await program.parseAsync(["node", "agentgrade", "init", "--yes"]);

    expect(process.exitCode).toBe(1);
    expect(errors.join("\n")).toContain("Init failed: install failed");
  });

  it("aborts init in non-interactive mode without --yes", async () => {
    const errors: string[] = [];
    vi.spyOn(console, "error").mockImplementation((value?: unknown) => {
      errors.push(String(value));
    });
    vi.spyOn(console, "log").mockImplementation(() => {});
    const installSessionEndHook = vi.fn(async () => ({
      configPath: "/tmp/settings.json",
      command: "node hook-runner.js",
      changed: true
    }));
    const program = createCliProgram({
      dependencies: {
        installSessionEndHook
      }
    });

    await program.parseAsync(["node", "agentgrade", "init"]);

    expect(installSessionEndHook).not.toHaveBeenCalled();
    expect(process.exitCode).toBe(1);
    expect(errors.join("\n")).toContain("Init aborted in non-interactive mode");
  });

  it("skips prompt with uninstall --yes and uninstalls hook", async () => {
    vi.spyOn(console, "log").mockImplementation(() => {});
    const uninstallSessionEndHook = vi.fn(async () => ({
      configPath: "/tmp/settings.json",
      changed: false
    }));
    const program = createCliProgram({
      dependencies: {
        uninstallSessionEndHook
      }
    });

    await program.parseAsync([
      "node",
      "agentgrade",
      "uninstall",
      "--yes",
      "--config",
      "/tmp/settings.json"
    ]);

    expect(uninstallSessionEndHook).toHaveBeenCalledWith({
      configPath: "/tmp/settings.json"
    });
  });

  it("handles uninstall failures with non-zero exit code", async () => {
    const errors: string[] = [];
    vi.spyOn(console, "error").mockImplementation((value?: unknown) => {
      errors.push(String(value));
    });
    vi.spyOn(console, "log").mockImplementation(() => {});
    const uninstallSessionEndHook = vi.fn(async () => {
      throw new Error("uninstall failed");
    });
    const program = createCliProgram({
      dependencies: {
        uninstallSessionEndHook
      }
    });

    await program.parseAsync(["node", "agentgrade", "uninstall", "--yes"]);

    expect(process.exitCode).toBe(1);
    expect(errors.join("\n")).toContain("Uninstall failed: uninstall failed");
  });

  it("runs hidden hook command through runtime runner", async () => {
    const runSessionEndHook = vi.fn(async () => {});
    const program = createCliProgram({
      dependencies: {
        runSessionEndHook
      }
    });

    await program.parseAsync(["node", "agentgrade", "hook-session-end"]);

    expect(runSessionEndHook).toHaveBeenCalledTimes(1);
  });

  it("runs through the runCli wrapper", async () => {
    const logSpy = vi.spyOn(console, "log").mockImplementation(() => {});

    await runCli(["node", "agentgrade", "status", "--project", process.cwd()]);

    expect(logSpy).toHaveBeenCalled();
  });
});
