import { spawn } from "node:child_process";
import { access } from "node:fs/promises";
import { createRequire } from "node:module";
import path from "node:path";
import { fileURLToPath } from "node:url";
import type { LaunchWorkbenchOptions } from "../types/index.js";

const requireFromHere = createRequire(import.meta.url);
export const WORKBENCH_PACKAGE_NAMES = ["@agentgrade/workbench", "agentgrade-workbench"] as const;

export interface ResolveWorkbenchPathOptions {
  explicitPath?: string;
  cwd?: string;
  moduleUrl?: string;
  packageJsonResolver?: (specifier: string, searchPaths: string[]) => string | null;
}

export interface LaunchWorkbenchDependencies {
  resolveWorkbenchPath?: typeof resolveWorkbenchPath;
  ensureWorkbenchDependencies?: (workbenchPath: string) => Promise<void>;
  runForegroundCommand?: (command: string, args: string[], env?: NodeJS.ProcessEnv) => Promise<void>;
  openBrowser?: (url: string) => void;
  npmCommand?: () => string;
  setTimeout?: typeof globalThis.setTimeout;
}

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

function defaultPackageJsonResolver(specifier: string, searchPaths: string[]): string | null {
  for (const basePath of searchPaths) {
    try {
      return requireFromHere.resolve(specifier, {
        paths: [basePath]
      });
    } catch {
      continue;
    }
  }
  return null;
}

function findLocalWorkbenchPathCandidates(cwd: string, moduleDir: string): string[] {
  return uniquePaths(
    [
      path.join(cwd, "apps", "workbench"),
      path.join(cwd, "..", "apps", "workbench"),
      path.join(moduleDir, "..", "..", "apps", "workbench"),
      path.join(moduleDir, "..", "..", "..", "apps", "workbench")
    ]
  );
}

async function hasPackageJson(directory: string): Promise<boolean> {
  const packageJsonPath = path.join(directory, "package.json");
  return pathExists(packageJsonPath);
}

function installedWorkbenchCandidate(
  resolver: (specifier: string, searchPaths: string[]) => string | null,
  searchPaths: string[]
): string | null {
  for (const packageName of WORKBENCH_PACKAGE_NAMES) {
    const packageJsonPath = resolver(`${packageName}/package.json`, searchPaths);
    if (!packageJsonPath) {
      continue;
    }
    return path.dirname(packageJsonPath);
  }
  return null;
}

export async function resolveWorkbenchPath(options: ResolveWorkbenchPathOptions = {}): Promise<string> {
  const cwd = path.resolve(options.cwd ?? process.cwd());
  const moduleUrl = options.moduleUrl ?? import.meta.url;
  const moduleDir = path.dirname(fileURLToPath(moduleUrl));
  const explicitPath = options.explicitPath ?? process.env.AGENTGRADE_WORKBENCH_DIR;
  const resolver = options.packageJsonResolver ?? defaultPackageJsonResolver;

  if (explicitPath) {
    const resolvedExplicitPath = path.resolve(explicitPath);
    if (await hasPackageJson(resolvedExplicitPath)) {
      return resolvedExplicitPath;
    }
    throw new Error(
      [
        `Workbench package not found at ${resolvedExplicitPath}.`,
        "Ensure the path contains a workbench package.json."
      ].join(" ")
    );
  }

  const installedCandidate = installedWorkbenchCandidate(resolver, [cwd, moduleDir]);
  if (installedCandidate && (await hasPackageJson(installedCandidate))) {
    return installedCandidate;
  }

  for (const candidate of findLocalWorkbenchPathCandidates(cwd, moduleDir)) {
    if (await hasPackageJson(candidate)) {
      return candidate;
    }
  }

  throw new Error(
    [
      "Workbench package not found.",
      "Install a dashboard package (for example, `npm install -g @agentgrade/workbench`) or set AGENTGRADE_WORKBENCH_DIR."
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
  throw new Error(
    [
      `Workbench dependencies are missing in ${workbenchPath}.`,
      `Run \`npm install --prefix ${workbenchPath}\` before launching the dashboard.`
    ].join(" ")
  );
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
    child.once("error", () => {
      // Browser auto-open is best-effort.
    });
    child.unref();
  } catch {
    // Browser auto-open is best-effort.
  }
}

export async function launchWorkbenchWithDependencies(
  options: LaunchWorkbenchOptions = {},
  dependencies: LaunchWorkbenchDependencies = {}
): Promise<void> {
  const resolveWorkbenchPathImpl = dependencies.resolveWorkbenchPath ?? resolveWorkbenchPath;
  const ensureWorkbenchDependenciesImpl = dependencies.ensureWorkbenchDependencies ?? ensureWorkbenchDependencies;
  const runForegroundCommandImpl = dependencies.runForegroundCommand ?? runForegroundCommand;
  const openBrowserImpl = dependencies.openBrowser ?? openBrowser;
  const npmCommandImpl = dependencies.npmCommand ?? npmCommand;
  const setTimeoutImpl = dependencies.setTimeout ?? globalThis.setTimeout;
  const projectPath = path.resolve(options.projectPath ?? process.cwd());
  const host = options.host ?? "127.0.0.1";
  const port = normalizePort(options.port);
  const shouldOpen = options.open !== false;
  const useMockData = options.useMockData === true;

  const explicitWorkbenchPath = options.workbenchPath ?? process.env.AGENTGRADE_WORKBENCH_DIR;
  const workbenchPath = await resolveWorkbenchPathImpl({
    explicitPath: explicitWorkbenchPath
  });

  await ensureWorkbenchDependenciesImpl(workbenchPath);

  const url = `http://${host}:${port}`;
  if (shouldOpen) {
    const timer = setTimeoutImpl(() => openBrowserImpl(url), 1200);
    timer.unref();
  }

  await runForegroundCommandImpl(
    npmCommandImpl(),
    ["--prefix", workbenchPath, "run", "dev", "--", "--hostname", host, "--port", String(port)],
    {
      AGENTGRADE_PROJECT_PATH: projectPath,
      USE_MOCK_DATA: useMockData ? "true" : "false"
    }
  );
}

export async function launchWorkbench(options: LaunchWorkbenchOptions = {}): Promise<void> {
  await launchWorkbenchWithDependencies(options);
}
