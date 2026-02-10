import { readdir, readFile, stat } from "node:fs/promises";
import path from "node:path";
import { loadByokEnvironment, resolveRuntimeByokStatus } from "../byok/index.js";
import { buildSetupSnapshot } from "../setup/index.js";
import type {
  RuntimeLatestAnalysis,
  RuntimeStatus,
  RuntimeStatusOptions
} from "../types/index.js";

interface AnalysisFileInfo {
  filePath: string;
  modifiedAt: string;
}

function isObject(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function asString(value: unknown): string | null {
  return typeof value === "string" && value.length > 0 ? value : null;
}

function asNumber(value: unknown): number | null {
  return typeof value === "number" && Number.isFinite(value) ? value : null;
}

function sessionIdFromAnalysisPath(filePath: string): string | null {
  const name = path.basename(filePath);
  const sessionId = name.replace(/\.analysis\.json$/i, "");
  return sessionId.length > 0 ? sessionId : null;
}

async function listMatchingFiles(directory: string, pattern: RegExp): Promise<AnalysisFileInfo[]> {
  let entries: string[] = [];
  try {
    entries = await readdir(directory);
  } catch {
    return [];
  }

  const results: AnalysisFileInfo[] = [];
  for (const entry of entries) {
    if (!pattern.test(entry)) {
      continue;
    }
    const filePath = path.join(directory, entry);
    try {
      const fileStat = await stat(filePath);
      results.push({
        filePath,
        modifiedAt: fileStat.mtime.toISOString()
      });
    } catch {
      continue;
    }
  }

  results.sort((left, right) => right.modifiedAt.localeCompare(left.modifiedAt));
  return results;
}

async function readLatestAnalysis(file: AnalysisFileInfo): Promise<RuntimeLatestAnalysis> {
  try {
    const content = await readFile(file.filePath, "utf8");
    const parsed = JSON.parse(content) as unknown;
    if (!isObject(parsed)) {
      throw new Error("analysis file is not an object");
    }

    const summary = isObject(parsed.summary) ? parsed.summary : null;
    const scores = isObject(parsed.scores) ? parsed.scores : null;
    const waste = isObject(parsed.waste) ? parsed.waste : null;
    const retries = isObject(parsed.retries) ? parsed.retries : null;
    const byok = isObject(parsed.byok) ? parsed.byok : null;
    const projectInference = byok && isObject(byok.projectInference) ? byok.projectInference : null;
    const byokArchetype = asString(projectInference?.archetype);
    const byokConfidence = asNumber(projectInference?.confidence);
    const byokCore = byok && Array.isArray(byok.core) ? byok.core.length : 0;
    const byokHighLeverage = byok && Array.isArray(byok.highLeverage) ? byok.highLeverage.length : 0;
    const byokOptional = byok && Array.isArray(byok.optional) ? byok.optional.length : 0;

    return {
      filePath: file.filePath,
      modifiedAt: file.modifiedAt,
      sessionId: asString(summary?.sessionId) ?? sessionIdFromAnalysisPath(file.filePath),
      grade: asString(scores?.grade),
      overallScore: asNumber(scores?.overall),
      wastePercentage: asNumber(waste?.wastePercentage),
      retryRate: asNumber(retries?.retryRate),
      endedAt: asString(summary?.endTime) ?? null,
      byokArchetype:
        byokArchetype === "web_app" ||
        byokArchetype === "api_service" ||
        byokArchetype === "mobile_app" ||
        byokArchetype === "data_ml" ||
        byokArchetype === "cli_library" ||
        byokArchetype === "infra_devops" ||
        byokArchetype === "unknown"
          ? byokArchetype
          : null,
      byokConfidence,
      byokRecommendationCount: byokCore + byokHighLeverage + byokOptional
    };
  } catch {
    return {
      filePath: file.filePath,
      modifiedAt: file.modifiedAt,
      sessionId: sessionIdFromAnalysisPath(file.filePath),
      grade: null,
      overallScore: null,
      wastePercentage: null,
      retryRate: null,
      endedAt: null,
      byokArchetype: null,
      byokConfidence: null,
      byokRecommendationCount: null
    };
  }
}

export async function getAgentgradeStatus(options: RuntimeStatusOptions = {}): Promise<RuntimeStatus> {
  const projectPath = path.resolve(options.projectPath ?? process.cwd());
  const setup = await buildSetupSnapshot(projectPath, {
    settingsPath: options.configPath
  });

  const analysesDir = path.join(projectPath, ".agentgrade", "sessions");
  const baselineDir = path.join(projectPath, ".agentgrade", "projects");
  const analysisFiles = await listMatchingFiles(analysesDir, /\.analysis\.json$/i);
  const baselineFiles = await listMatchingFiles(baselineDir, /\.baseline\.json$/i);
  const latest = analysisFiles.length > 0 ? await readLatestAnalysis(analysisFiles[0]!) : null;
  const byokEnv = await loadByokEnvironment(projectPath);
  const byokStatus = resolveRuntimeByokStatus(byokEnv);

  return {
    projectPath,
    settingsPath: setup.hooks.path,
    hookInstalled: setup.hooks.hasSessionEndHook,
    totalHookCommands: setup.hooks.totalHookCommands,
    mcpPath: setup.mcp.path,
    mcpConfigured: setup.mcp.exists && setup.mcp.toolCount > 0,
    mcpServerCount: setup.mcp.servers.length,
    mcpToolCount: setup.mcp.toolCount,
    analyses: {
      total: analysisFiles.length,
      latest
    },
    baselines: {
      total: baselineFiles.length
    },
    byok: byokStatus
  };
}
