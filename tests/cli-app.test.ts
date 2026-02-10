import { beforeEach, describe, expect, it, vi } from "vitest";
import type { DoctorReport, RuntimeStatus } from "../packages/contracts/src/index.js";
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
    expect(help).toContain("web");
    expect(help).toContain("uninstall");
    expect(help).not.toContain("hook-session-end");
  });

  it("registers a version flag", () => {
    const program = createCliProgram();
    const help = program.helpInformation();

    expect(help).toContain("-V, --version");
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
      configPath: undefined,
      online: false
    });
    expect(process.exitCode).toBe(1);
    expect(logs.join("\n")).toContain("\"fail\": 1");
  });

  it("passes doctor --online through to runtime", async () => {
    const runDoctor = vi.fn(async () => buildDoctorReport(0));
    const program = createCliProgram({
      dependencies: {
        runDoctor
      }
    });
    vi.spyOn(console, "log").mockImplementation(() => {});

    await program.parseAsync(["node", "agentgrade", "doctor", "--online"]);

    expect(runDoctor).toHaveBeenCalledWith({
      projectPath: undefined,
      configPath: undefined,
      online: true
    });
    expect(process.exitCode).toBe(0);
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

  it("supports init --set-api with provider and api key flags", async () => {
    const installSessionEndHook = vi.fn(async () => ({
      configPath: "/tmp/settings.json",
      command: "node hook-runner.js",
      changed: false
    }));
    const configureByokProject = vi.fn(async () => ({
      path: "/tmp/project/.agentgrade/byok.env",
      updatedKeys: ["AGENTGRADE_LLM_PROVIDER", "AGENTGRADE_OPENAI_API_KEY"]
    }));
    const askConfirmation = vi.fn(async () => "no");
    const program = createCliProgram({
      askConfirmation,
      dependencies: {
        buildSessionEndHookCommand: () => "node hook-runner.js",
        installSessionEndHook,
        configureByokProject
      }
    });
    vi.spyOn(console, "log").mockImplementation(() => {});

    await program.parseAsync([
      "node",
      "agentgrade",
      "init",
      "--yes",
      "--set-api",
      "--project",
      "/tmp/project",
      "--provider",
      "openai",
      "--api-key",
      "sk-test"
    ]);

    expect(askConfirmation).not.toHaveBeenCalled();
    expect(configureByokProject).toHaveBeenCalledWith({
      projectPath: "/tmp/project",
      provider: "openai",
      apiKey: "sk-test",
      model: undefined
    });
    expect(process.exitCode).toBe(0);
  });

  it("fails init --set-api in non-interactive mode when provider is missing", async () => {
    const errors: string[] = [];
    vi.spyOn(console, "error").mockImplementation((value?: unknown) => {
      errors.push(String(value));
    });
    vi.spyOn(console, "log").mockImplementation(() => {});
    const configureByokProject = vi.fn(async () => ({
      path: "/tmp/project/.agentgrade/byok.env",
      updatedKeys: []
    }));
    const installSessionEndHook = vi.fn(async () => ({
      configPath: "/tmp/settings.json",
      command: "node hook-runner.js",
      changed: false
    }));
    const program = createCliProgram({
      dependencies: {
        configureByokProject,
        installSessionEndHook,
        buildSessionEndHookCommand: () => "node hook-runner.js"
      }
    });

    await program.parseAsync([
      "node",
      "agentgrade",
      "init",
      "--yes",
      "--set-api",
      "--api-key",
      "sk-test"
    ]);

    expect(process.exitCode).toBe(1);
    expect(configureByokProject).not.toHaveBeenCalled();
    expect(errors.join("\n")).toContain("BYOK provider is required in non-interactive mode");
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
