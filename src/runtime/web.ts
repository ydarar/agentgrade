import { spawn } from "node:child_process";
import { access } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import type { LaunchWorkbenchOptions } from "../types/index.js";

function normalizePort(value: number | undefined): number {
  if (typeof value !== "number" || !Number.isInteger(value)) {
    return 4210;
  }
  if (value < 1 || value > 65535) {
    throw new Error("Port must be an integer between 1 and 65535.");
  }
  return value;
}

function npmCommand(): string {
  return process.platform === "win32" ? "npm.cmd" : "npm";
}

async function pathExists(filePath: string): Promise<boolean> {
  try {
    await access(filePath);
    return true;
  } catch {
    return false;
  }
}

function uniquePaths(paths: string[]): string[] {
  return [...new Set(paths.map((candidate) => path.resolve(candidate)))];
}

function findWorkbenchPathCandidates(explicitPath?: string): string[] {
  const moduleDir = path.dirname(fileURLToPath(import.meta.url));
  return uniquePaths(
    [
      explicitPath,
      path.join(process.cwd(), "apps", "workbench"),
      path.join(process.cwd(), "..", "apps", "workbench"),
      path.join(moduleDir, "..", "..", "apps", "workbench"),
      path.join(moduleDir, "..", "..", "..", "apps", "workbench")
    ].filter((candidate): candidate is string => typeof candidate === "string" && candidate.length > 0)
  );
}

async function resolveWorkbenchPath(explicitPath?: string): Promise<string> {
  const candidates = findWorkbenchPathCandidates(explicitPath);

  for (const candidate of candidates) {
    const packageJsonPath = path.join(candidate, "package.json");
    const exists = await pathExists(packageJsonPath);
    if (exists) {
      return candidate;
    }
  }

  throw new Error(
    [
      "Workbench app not found.",
      "Expected a Next.js app directory with package.json (for example, apps/workbench).",
      "Set AGENTGRADE_WORKBENCH_DIR or run from the repository root."
    ].join(" ")
  );
}

function asExitError(command: string, args: string[], code: number | null, signal: NodeJS.Signals | null): Error {
  if (signal) {
    return new Error(`Command failed: ${command} ${args.join(" ")} (signal ${signal})`);
  }
  return new Error(`Command failed: ${command} ${args.join(" ")} (exit code ${code ?? "unknown"})`);
}

function shouldTreatAsCleanExit(code: number | null, signal: NodeJS.Signals | null): boolean {
  if (signal === "SIGINT" || signal === "SIGTERM") {
    return true;
  }
  return code === 0 || code === 130;
}

async function runForegroundCommand(command: string, args: string[], env?: NodeJS.ProcessEnv): Promise<void> {
  await new Promise<void>((resolve, reject) => {
    const child = spawn(command, args, {
      stdio: "inherit",
      env: env ? { ...process.env, ...env } : process.env
    });

    const forwardSignal = (signal: NodeJS.Signals) => {
      if (!child.killed) {
        child.kill(signal);
      }
    };

    const onSigInt = () => forwardSignal("SIGINT");
    const onSigTerm = () => forwardSignal("SIGTERM");
    process.once("SIGINT", onSigInt);
    process.once("SIGTERM", onSigTerm);

    const cleanup = () => {
      process.off("SIGINT", onSigInt);
      process.off("SIGTERM", onSigTerm);
    };

    child.once("error", (error) => {
      cleanup();
      reject(error);
    });

    child.once("exit", (code, signal) => {
      cleanup();
      if (shouldTreatAsCleanExit(code, signal)) {
        resolve();
        return;
      }
      reject(asExitError(command, args, code, signal));
    });
  });
}

async function ensureWorkbenchDependencies(workbenchPath: string): Promise<void> {
  const nextPath = path.join(workbenchPath, "node_modules", "next");
  if (await pathExists(nextPath)) {
    return;
  }

  await runForegroundCommand(npmCommand(), ["--prefix", workbenchPath, "install"]);
}

function openBrowser(url: string): void {
  let command: string;
  let args: string[];

  if (process.platform === "darwin") {
    command = "open";
    args = [url];
  } else if (process.platform === "win32") {
    command = "cmd";
    args = ["/c", "start", "", url];
  } else {
    command = "xdg-open";
    args = [url];
  }

  try {
    const child = spawn(command, args, {
      detached: true,
      stdio: "ignore"
    });
    child.unref();
  } catch {
    // Browser auto-open is best-effort.
  }
}

export async function launchWorkbench(options: LaunchWorkbenchOptions = {}): Promise<void> {
  const projectPath = path.resolve(options.projectPath ?? process.cwd());
  const host = options.host ?? "127.0.0.1";
  const port = normalizePort(options.port);
  const shouldOpen = options.open !== false;
  const useMockData = options.useMockData === true;

  const explicitWorkbenchPath = options.workbenchPath ?? process.env.AGENTGRADE_WORKBENCH_DIR;
  const workbenchPath = await resolveWorkbenchPath(explicitWorkbenchPath);

  await ensureWorkbenchDependencies(workbenchPath);

  const url = `http://${host}:${port}`;
  if (shouldOpen) {
    const timer = setTimeout(() => openBrowser(url), 1200);
    timer.unref();
  }

  await runForegroundCommand(
    npmCommand(),
    ["--prefix", workbenchPath, "run", "dev", "--", "--hostname", host, "--port", String(port)],
    {
      AGENTGRADE_PROJECT_PATH: projectPath,
      USE_MOCK_DATA: useMockData ? "true" : "false"
    }
  );
}
