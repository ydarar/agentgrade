import path from "node:path";
import { describe, expect, it, vi } from "vitest";
import { launchWorkbench, launchWorkbenchWithDependencies } from "../packages/cli/src/runtime/web.js";

function immediateTimer(callback: () => void): NodeJS.Timeout {
  callback();
  return {
    ref: () => undefined,
    unref: () => undefined,
    hasRef: () => false,
    refresh: () => undefined,
    [Symbol.toPrimitive]: () => 0
  } as unknown as NodeJS.Timeout;
}

describe("runtime web launch", () => {
  it("launches workbench with resolved path and runtime env", async () => {
    const resolveWorkbenchPath = vi.fn(async () => "/tmp/workbench");
    const ensureWorkbenchDependencies = vi.fn(async () => {});
    const runForegroundCommand = vi.fn(async () => {});
    const openBrowser = vi.fn();

    await launchWorkbenchWithDependencies(
      {
        projectPath: "/tmp/project",
        host: "0.0.0.0",
        port: 4401,
        open: true,
        useMockData: true
      },
      {
        resolveWorkbenchPath,
        ensureWorkbenchDependencies,
        runForegroundCommand,
        openBrowser,
        npmCommand: () => "npm-test",
        setTimeout: immediateTimer
      }
    );

    expect(resolveWorkbenchPath).toHaveBeenCalledWith({
      explicitPath: undefined
    });
    expect(ensureWorkbenchDependencies).toHaveBeenCalledWith("/tmp/workbench");
    expect(openBrowser).toHaveBeenCalledWith("http://0.0.0.0:4401");
    expect(runForegroundCommand).toHaveBeenCalledWith(
      "npm-test",
      ["--prefix", "/tmp/workbench", "run", "dev", "--", "--hostname", "0.0.0.0", "--port", "4401"],
      {
        AGENTGRADE_PROJECT_PATH: path.resolve("/tmp/project"),
        USE_MOCK_DATA: "true"
      }
    );
  });

  it("skips browser open when open is false", async () => {
    const openBrowser = vi.fn();

    await launchWorkbenchWithDependencies(
      {
        projectPath: "/tmp/project",
        open: false
      },
      {
        resolveWorkbenchPath: async () => "/tmp/workbench",
        ensureWorkbenchDependencies: async () => {},
        runForegroundCommand: async () => {},
        openBrowser,
        npmCommand: () => "npm-test",
        setTimeout: immediateTimer
      }
    );

    expect(openBrowser).not.toHaveBeenCalled();
  });

  it("rejects invalid port ranges", async () => {
    await expect(
      launchWorkbenchWithDependencies(
        {
          projectPath: "/tmp/project",
          port: 70000
        },
        {
          resolveWorkbenchPath: async () => "/tmp/workbench",
          ensureWorkbenchDependencies: async () => {},
          runForegroundCommand: async () => {}
        }
      )
    ).rejects.toThrow("Port must be an integer between 1 and 65535.");
  });

  it("validates invalid ports in public launch function", async () => {
    await expect(
      launchWorkbench({
        port: 0
      })
    ).rejects.toThrow("Port must be an integer between 1 and 65535.");
  });
});
