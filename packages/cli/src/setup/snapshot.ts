import { createHash } from "node:crypto";
import { readFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import type { SetupSnapshot } from "../types/index.js";

const DEFAULT_CLAUDE_SETTINGS_PATH = path.join(os.homedir(), ".claude", "settings.json");
const MCP_CANDIDATES = [".mcp.json", "mcp.json", path.join(".claude", "mcp.json"), path.join(".claude", "mcp.jsonc")];

export interface BuildSetupSnapshotOptions {
  settingsPath?: string;
}

function isObject(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

async function readTextIfExists(filePath: string): Promise<string | null> {
  try {
    return await readFile(filePath, "utf8");
  } catch {
    return null;
  }
}

function sha256(value: string): string {
  return createHash("sha256").update(value).digest("hex");
}

function stripJsonComments(content: string): string {
  let result = "";
  let inString = false;
  let isEscaped = false;
  let inLineComment = false;
  let inBlockComment = false;

  for (let index = 0; index < content.length; index += 1) {
    const char = content[index];
    const next = content[index + 1];

    if (inLineComment) {
      if (char === "\n") {
        inLineComment = false;
        result += char;
      }
      continue;
    }

    if (inBlockComment) {
      if (char === "*" && next === "/") {
        inBlockComment = false;
        index += 1;
      }
      continue;
    }

    if (inString) {
      result += char;
      if (isEscaped) {
        isEscaped = false;
      } else if (char === "\\") {
        isEscaped = true;
      } else if (char === "\"") {
        inString = false;
      }
      continue;
    }

    if (char === "/" && next === "/") {
      inLineComment = true;
      index += 1;
      continue;
    }

    if (char === "/" && next === "*") {
      inBlockComment = true;
      index += 1;
      continue;
    }

    if (char === "\"") {
      inString = true;
    }

    result += char;
  }

  return result;
}

function stripTrailingCommas(content: string): string {
  return content.replace(/,\s*([}\]])/g, "$1");
}

function parseJson(content: string): unknown | null {
  const normalized = stripTrailingCommas(stripJsonComments(content)).trim();
  if (normalized.length === 0) {
    return null;
  }

  try {
    return JSON.parse(normalized) as unknown;
  } catch {
    return null;
  }
}

function extractHookCommands(hooksValue: unknown): string[] {
  if (!isObject(hooksValue)) {
    return [];
  }
  const commands: string[] = [];
  for (const groups of Object.values(hooksValue)) {
    if (!Array.isArray(groups)) {
      continue;
    }
    for (const group of groups) {
      if (!isObject(group) || !Array.isArray(group.hooks)) {
        continue;
      }
      for (const hook of group.hooks) {
        if (!isObject(hook)) {
          continue;
        }
        if (hook.type === "command" && typeof hook.command === "string") {
          commands.push(hook.command);
        }
      }
    }
  }
  return commands;
}

function parseMcpServers(parsed: unknown): { servers: string[]; toolCount: number } {
  if (!isObject(parsed) || !isObject(parsed.servers)) {
    return { servers: [], toolCount: 0 };
  }
  const servers = Object.keys(parsed.servers);
  let toolCount = 0;
  for (const server of Object.values(parsed.servers)) {
    if (!isObject(server)) {
      continue;
    }
    if (Array.isArray(server.tools)) {
      toolCount += server.tools.length;
    }
  }
  return { servers, toolCount };
}

export async function buildSetupSnapshot(
  projectPath: string,
  options: BuildSetupSnapshotOptions = {}
): Promise<SetupSnapshot> {
  const resolvedProjectPath = path.resolve(projectPath);
  const settingsPath = options.settingsPath ?? DEFAULT_CLAUDE_SETTINGS_PATH;
  const claudeMdPath = path.join(resolvedProjectPath, "CLAUDE.md");
  const claudeMdContent = await readTextIfExists(claudeMdPath);

  const settingsContent = await readTextIfExists(settingsPath);
  const parsedSettings = settingsContent ? parseJson(settingsContent) : null;
  const hookCommands = parsedSettings && isObject(parsedSettings) ? extractHookCommands(parsedSettings.hooks) : [];

  let mcpPath: string | null = null;
  let mcpContent: string | null = null;
  for (const candidate of MCP_CANDIDATES) {
    const candidatePath = path.join(resolvedProjectPath, candidate);
    const content = await readTextIfExists(candidatePath);
    if (content !== null) {
      mcpPath = candidatePath;
      mcpContent = content;
      break;
    }
  }

  const parsedMcp = mcpContent ? parseJson(mcpContent) : null;
  const mcpInfo = parseMcpServers(parsedMcp);

  return {
    projectPath: resolvedProjectPath,
    capturedAt: new Date().toISOString(),
    claudeMd: {
      path: claudeMdPath,
      exists: claudeMdContent !== null,
      hash: claudeMdContent ? sha256(claudeMdContent) : null,
      lineCount: claudeMdContent ? claudeMdContent.split(/\r?\n/).length : 0,
      hasScopeRules: claudeMdContent ? /(scope|boundary|directory|path|out[- ]of[- ]scope)/i.test(claudeMdContent) : false,
      hasTestingRules: claudeMdContent ? /(test|validate|verification|lint|typecheck)/i.test(claudeMdContent) : false
    },
    hooks: {
      path: settingsPath,
      exists: settingsContent !== null,
      hasSessionEndHook: hookCommands.some((command) => command.includes("--agentgrade-session-end-hook")),
      totalHookCommands: hookCommands.length
    },
    mcp: {
      path: mcpPath,
      exists: mcpContent !== null,
      servers: mcpInfo.servers,
      toolCount: mcpInfo.toolCount
    }
  };
}
