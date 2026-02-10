import { mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import type {
  McpConfigPatchOperation,
  McpConfigPatchPreview,
  RecommendedMcp,
  SetupSnapshot
} from "../types/index.js";

function isObject(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function sanitizeServerId(value: string): string {
  return value
    .toLowerCase()
    .replace(/[^a-z0-9_-]+/g, "-")
    .replace(/^-+/, "")
    .replace(/-+$/, "")
    .slice(0, 80);
}

function stripJsonComments(content: string): string {
  let result = "";
  let inString = false;
  let escaped = false;
  let inLineComment = false;
  let inBlockComment = false;

  for (let index = 0; index < content.length; index += 1) {
    const current = content[index];
    const next = content[index + 1];

    if (inLineComment) {
      if (current === "\n") {
        inLineComment = false;
        result += current;
      }
      continue;
    }

    if (inBlockComment) {
      if (current === "*" && next === "/") {
        inBlockComment = false;
        index += 1;
      }
      continue;
    }

    if (inString) {
      result += current;
      if (escaped) {
        escaped = false;
      } else if (current === "\\") {
        escaped = true;
      } else if (current === "\"") {
        inString = false;
      }
      continue;
    }

    if (current === "/" && next === "/") {
      inLineComment = true;
      index += 1;
      continue;
    }
    if (current === "/" && next === "*") {
      inBlockComment = true;
      index += 1;
      continue;
    }
    if (current === "\"") {
      inString = true;
    }
    result += current;
  }

  return result;
}

function parseJsonLoose(content: string): Record<string, unknown> | null {
  const stripped = stripJsonComments(content).replace(/,\s*([}\]])/g, "$1").trim();
  if (stripped.length === 0) {
    return null;
  }
  try {
    const parsed = JSON.parse(stripped) as unknown;
    return isObject(parsed) ? parsed : null;
  } catch {
    return null;
  }
}

async function readConfig(filePath: string): Promise<Record<string, unknown>> {
  try {
    const content = await readFile(filePath, "utf8");
    const parsed = parseJsonLoose(content);
    return parsed ?? {};
  } catch {
    return {};
  }
}

function collectRecommendations(recommendations: {
  core: RecommendedMcp[];
  highLeverage: RecommendedMcp[];
  optional: RecommendedMcp[];
}): RecommendedMcp[] {
  return [...recommendations.core, ...recommendations.highLeverage, ...recommendations.optional];
}

function operationForRecommendation(
  recommendation: RecommendedMcp,
  existingServers: Record<string, unknown>
): McpConfigPatchOperation {
  const serverId = sanitizeServerId(recommendation.registryId);
  if (serverId.length === 0) {
    return {
      op: "noop",
      serverId: recommendation.registryId,
      description: `Skipped ${recommendation.name} because a server identifier could not be derived.`
    };
  }
  if (serverId in existingServers) {
    return {
      op: "noop",
      serverId,
      description: `Server "${serverId}" already exists in MCP config.`
    };
  }
  return {
    op: "add_server_stub",
    serverId,
    description: `Add stub entry for "${recommendation.name}" (${recommendation.registryId}).`,
    value: {
      source: `registry:${recommendation.registryId}`,
      enabled: recommendation.tier !== "optional",
      notes: "Review the registry instructions and replace this stub with provider-specific settings."
    }
  };
}

export interface McpPatchPlan {
  preview: McpConfigPatchPreview;
  nextConfig: Record<string, unknown>;
}

export interface BuildMcpPatchPlanOptions {
  projectPath: string;
  setupSnapshot: SetupSnapshot;
  recommendations: {
    core: RecommendedMcp[];
    highLeverage: RecommendedMcp[];
    optional: RecommendedMcp[];
  };
}

export async function buildMcpPatchPlan(options: BuildMcpPatchPlanOptions): Promise<McpPatchPlan> {
  const targetPath = options.setupSnapshot.mcp.path ?? path.join(options.projectPath, ".mcp.json");
  const existingConfig = await readConfig(targetPath);
  const servers = isObject(existingConfig.servers) ? { ...existingConfig.servers } : {};
  const operations = collectRecommendations(options.recommendations).map((recommendation) =>
    operationForRecommendation(recommendation, servers)
  );

  for (const operation of operations) {
    if (operation.op === "add_server_stub" && operation.value) {
      servers[operation.serverId] = operation.value;
    }
  }

  const nextConfig: Record<string, unknown> = {
    ...existingConfig,
    servers
  };

  return {
    preview: {
      targetPath,
      operations
    },
    nextConfig
  };
}

export async function writeMcpPatchPlan(plan: McpPatchPlan): Promise<void> {
  await mkdir(path.dirname(plan.preview.targetPath), { recursive: true });
  await writeFile(plan.preview.targetPath, `${JSON.stringify(plan.nextConfig, null, 2)}\n`, "utf8");
}
