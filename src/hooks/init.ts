import { mkdir, readFile, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

const SESSION_END_EVENT = "SessionEnd";
const DEFAULT_SETTINGS_FILE = path.join(".claude", "settings.json");

export const HOOK_MARKER = "--agentgrade-session-end-hook";

export interface InstallSessionEndHookOptions {
  configPath?: string;
  nodePath?: string;
  scriptPath?: string;
}

export interface InstallSessionEndHookResult {
  configPath: string;
  command: string;
  changed: boolean;
}

export interface UninstallSessionEndHookOptions {
  configPath?: string;
}

export interface UninstallSessionEndHookResult {
  configPath: string;
  changed: boolean;
}

type JsonObject = Record<string, unknown>;

function isJsonObject(value: unknown): value is JsonObject {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function shellEscape(value: string): string {
  return `'${value.replaceAll("'", "'\\''")}'`;
}

function hasAgentgradeSessionEndHook(value: unknown): boolean {
  if (!Array.isArray(value)) {
    return false;
  }

  for (const group of value) {
    if (!isJsonObject(group) || !Array.isArray(group.hooks)) {
      continue;
    }

    for (const hook of group.hooks) {
      if (!isJsonObject(hook)) {
        continue;
      }

      if (hook.type === "command" && typeof hook.command === "string" && hook.command.includes(HOOK_MARKER)) {
        return true;
      }
    }
  }

  return false;
}

export function getDefaultClaudeSettingsPath(): string {
  return path.join(os.homedir(), DEFAULT_SETTINGS_FILE);
}

export function getDefaultSessionEndHookScriptPath(): string {
  return fileURLToPath(new URL("../hook-runner.js", import.meta.url));
}

export function buildSessionEndHookCommand(options: { nodePath?: string; scriptPath?: string } = {}): string {
  const nodePath = options.nodePath ?? process.execPath;
  const scriptPath = options.scriptPath ?? getDefaultSessionEndHookScriptPath();
  return `${shellEscape(nodePath)} ${shellEscape(scriptPath)} ${HOOK_MARKER}`;
}

export function describeInitPlan(configPath: string, command: string): string[] {
  return [
    `This will modify: ${configPath}`,
    "It will add a Claude Code SessionEnd hook for agentgrade.",
    "Existing hook entries are preserved; only a missing agentgrade hook is added.",
    `Hook command to add: ${command}`
  ];
}

export function describeUninstallPlan(configPath: string): string[] {
  return [
    `This will modify: ${configPath}`,
    "It will remove only agentgrade Claude Code SessionEnd hook entries.",
    "All non-agentgrade hooks are preserved."
  ];
}

export function applySessionEndHook(config: unknown, command: string): { config: JsonObject; changed: boolean } {
  const nextConfig: JsonObject = isJsonObject(config) ? { ...config } : {};
  const hooks: JsonObject = isJsonObject(nextConfig.hooks) ? { ...nextConfig.hooks } : {};
  const sessionEndGroups = Array.isArray(hooks[SESSION_END_EVENT]) ? [...hooks[SESSION_END_EVENT]] : [];

  if (hasAgentgradeSessionEndHook(sessionEndGroups)) {
    hooks[SESSION_END_EVENT] = sessionEndGroups;
    nextConfig.hooks = hooks;
    return { config: nextConfig, changed: false };
  }

  sessionEndGroups.push({
    hooks: [
      {
        type: "command",
        command
      }
    ]
  });

  hooks[SESSION_END_EVENT] = sessionEndGroups;
  nextConfig.hooks = hooks;

  return { config: nextConfig, changed: true };
}

export function removeSessionEndHook(config: unknown): { config: JsonObject; changed: boolean } {
  const nextConfig: JsonObject = isJsonObject(config) ? { ...config } : {};
  if (!isJsonObject(nextConfig.hooks)) {
    return { config: nextConfig, changed: false };
  }

  const hooks: JsonObject = { ...nextConfig.hooks };
  const sessionEndGroups = hooks[SESSION_END_EVENT];

  if (!Array.isArray(sessionEndGroups)) {
    nextConfig.hooks = hooks;
    return { config: nextConfig, changed: false };
  }

  let changed = false;
  const keptGroups: unknown[] = [];

  for (const group of sessionEndGroups) {
    if (!isJsonObject(group) || !Array.isArray(group.hooks)) {
      keptGroups.push(group);
      continue;
    }

    const keptHooks = group.hooks.filter((hook) => {
      if (!isJsonObject(hook)) {
        return true;
      }
      if (hook.type !== "command" || typeof hook.command !== "string") {
        return true;
      }
      const shouldRemove = hook.command.includes(HOOK_MARKER);
      if (shouldRemove) {
        changed = true;
      }
      return !shouldRemove;
    });

    if (keptHooks.length > 0) {
      if (keptHooks.length !== group.hooks.length) {
        keptGroups.push({ ...group, hooks: keptHooks });
      } else {
        keptGroups.push(group);
      }
    }
  }

  if (!changed) {
    nextConfig.hooks = hooks;
    return { config: nextConfig, changed: false };
  }

  if (keptGroups.length > 0) {
    hooks[SESSION_END_EVENT] = keptGroups;
  } else {
    delete hooks[SESSION_END_EVENT];
  }

  if (Object.keys(hooks).length > 0) {
    nextConfig.hooks = hooks;
  } else {
    delete nextConfig.hooks;
  }

  return { config: nextConfig, changed: true };
}

async function readConfigFile(configPath: string): Promise<unknown> {
  try {
    const contents = await readFile(configPath, "utf8");
    if (contents.trim() === "") {
      return {};
    }
    return JSON.parse(contents) as unknown;
  } catch (error) {
    const err = error as NodeJS.ErrnoException;
    if (err.code === "ENOENT") {
      return {};
    }
    if (error instanceof SyntaxError) {
      throw new Error(`Invalid JSON in ${configPath}`);
    }
    throw error;
  }
}

export async function installSessionEndHook(
  options: InstallSessionEndHookOptions = {}
): Promise<InstallSessionEndHookResult> {
  const configPath = options.configPath ?? getDefaultClaudeSettingsPath();
  const command = buildSessionEndHookCommand({
    nodePath: options.nodePath,
    scriptPath: options.scriptPath
  });

  const currentConfig = await readConfigFile(configPath);
  const merged = applySessionEndHook(currentConfig, command);

  if (merged.changed) {
    await mkdir(path.dirname(configPath), { recursive: true });
    await writeFile(configPath, `${JSON.stringify(merged.config, null, 2)}\n`, "utf8");
  }

  return {
    configPath,
    command,
    changed: merged.changed
  };
}

export async function uninstallSessionEndHook(
  options: UninstallSessionEndHookOptions = {}
): Promise<UninstallSessionEndHookResult> {
  const configPath = options.configPath ?? getDefaultClaudeSettingsPath();
  const currentConfig = await readConfigFile(configPath);
  const merged = removeSessionEndHook(currentConfig);

  if (merged.changed) {
    await mkdir(path.dirname(configPath), { recursive: true });
    await writeFile(configPath, `${JSON.stringify(merged.config, null, 2)}\n`, "utf8");
  }

  return {
    configPath,
    changed: merged.changed
  };
}
