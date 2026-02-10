import { chmod, mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import type { ByokProvider } from "../types/index.js";

const BYOK_ENV_FILE = path.join(".agentgrade", "byok.env");

function parseLine(line: string): { key: string; value: string } | null {
  const trimmed = line.trim();
  if (trimmed.length === 0 || trimmed.startsWith("#")) {
    return null;
  }
  const separator = trimmed.indexOf("=");
  if (separator <= 0) {
    return null;
  }
  const key = trimmed.slice(0, separator).trim();
  const value = trimmed.slice(separator + 1).trim();
  if (key.length === 0) {
    return null;
  }
  return { key, value };
}

function parseEnvContent(content: string): Record<string, string> {
  const values: Record<string, string> = {};
  for (const line of content.split(/\r?\n/)) {
    const parsed = parseLine(line);
    if (!parsed) {
      continue;
    }
    values[parsed.key] = parsed.value;
  }
  return values;
}

function encodeEnv(values: Record<string, string>): string {
  const lines = ["# Agentgrade BYOK project configuration"];
  const keys = Object.keys(values).sort((left, right) => left.localeCompare(right));
  for (const key of keys) {
    lines.push(`${key}=${values[key]}`);
  }
  return `${lines.join("\n")}\n`;
}

export async function loadByokEnvironment(
  projectPath: string,
  baseEnv: NodeJS.ProcessEnv = process.env
): Promise<NodeJS.ProcessEnv> {
  const resolved = path.resolve(projectPath);
  const envPath = path.join(resolved, BYOK_ENV_FILE);
  let parsed: Record<string, string> = {};
  try {
    const content = await readFile(envPath, "utf8");
    parsed = parseEnvContent(content);
  } catch {
    parsed = {};
  }

  const merged: NodeJS.ProcessEnv = {
    ...baseEnv
  };
  for (const [key, value] of Object.entries(parsed)) {
    if (typeof merged[key] === "string" && merged[key]!.trim().length > 0) {
      continue;
    }
    merged[key] = value;
  }
  return merged;
}

export interface ConfigureByokProjectOptions {
  projectPath: string;
  provider: ByokProvider;
  apiKey: string;
  model?: string;
}

export interface ConfigureByokProjectResult {
  path: string;
  updatedKeys: string[];
}

function providerKeyVariable(provider: ByokProvider): string {
  return provider === "openai" ? "AGENTGRADE_OPENAI_API_KEY" : "AGENTGRADE_ANTHROPIC_API_KEY";
}

function providerModelVariable(provider: ByokProvider): string {
  return provider === "openai" ? "AGENTGRADE_OPENAI_MODEL" : "AGENTGRADE_ANTHROPIC_MODEL";
}

export async function configureByokProject(options: ConfigureByokProjectOptions): Promise<ConfigureByokProjectResult> {
  const projectPath = path.resolve(options.projectPath);
  const envPath = path.join(projectPath, BYOK_ENV_FILE);
  let existing: Record<string, string> = {};

  try {
    const current = await readFile(envPath, "utf8");
    existing = parseEnvContent(current);
  } catch {
    existing = {};
  }

  const keyName = providerKeyVariable(options.provider);
  const modelName = providerModelVariable(options.provider);
  const updated: Record<string, string> = {
    ...existing,
    AGENTGRADE_LLM_PROVIDER: options.provider,
    [keyName]: options.apiKey.trim()
  };
  if (options.model && options.model.trim().length > 0) {
    updated[modelName] = options.model.trim();
  }

  await mkdir(path.dirname(envPath), { recursive: true });
  await writeFile(envPath, encodeEnv(updated), "utf8");
  try {
    await chmod(envPath, 0o600);
  } catch {
    // Non-fatal on platforms that do not support POSIX permissions.
  }

  const changed = ["AGENTGRADE_LLM_PROVIDER", keyName];
  if (options.model && options.model.trim().length > 0) {
    changed.push(modelName);
  }

  return {
    path: envPath,
    updatedKeys: changed
  };
}

