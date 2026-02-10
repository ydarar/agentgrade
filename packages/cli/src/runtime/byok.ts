import { readdir, readFile, stat } from "node:fs/promises";
import path from "node:path";
import { findSessions, parseSession } from "@agentgrade/core";
import { runByokIntelligence } from "../byok/index.js";
import { buildSetupSnapshot } from "../setup/index.js";
import type { ByokRunResult, RunByokOptions, SessionAnalysisResult } from "../types/index.js";

function isObject(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

async function readLatestAnalysis(projectPath: string): Promise<SessionAnalysisResult | null> {
  const sessionsDir = path.join(projectPath, ".agentgrade", "sessions");
  let entries: string[] = [];
  try {
    entries = await readdir(sessionsDir);
  } catch {
    return null;
  }
  const analysisEntries = entries.filter((entry) => entry.endsWith(".analysis.json"));
  if (analysisEntries.length === 0) {
    return null;
  }
  let latestPath: string | null = null;
  let latestMtime = -1;
  for (const entry of analysisEntries) {
    const candidatePath = path.join(sessionsDir, entry);
    try {
      const candidateStat = await stat(candidatePath);
      const candidateMtime = candidateStat.mtime.getTime();
      if (candidateMtime > latestMtime) {
        latestMtime = candidateMtime;
        latestPath = candidatePath;
      }
    } catch {
      continue;
    }
  }
  if (!latestPath) {
    return null;
  }
  try {
    const content = await readFile(latestPath, "utf8");
    const parsed = JSON.parse(content) as unknown;
    if (!isObject(parsed)) {
      return null;
    }
    return parsed as unknown as SessionAnalysisResult;
  } catch {
    return null;
  }
}

async function parseLatestSession(projectPath: string) {
  const sessions = await findSessions(projectPath);
  if (sessions.length === 0) {
    return null;
  }
  try {
    return await parseSession({
      path: sessions[0]!.path,
      format: "claude-code"
    });
  } catch {
    return null;
  }
}

export async function runByok(options: RunByokOptions = {}): Promise<ByokRunResult> {
  const projectPath = path.resolve(options.projectPath ?? process.cwd());
  const setupSnapshot = await buildSetupSnapshot(projectPath, {
    settingsPath: options.configPath
  });
  const [latestSession, latestAnalysis] = await Promise.all([
    parseLatestSession(projectPath),
    readLatestAnalysis(projectPath)
  ]);

  const result = await runByokIntelligence({
    projectPath,
    provider: options.provider,
    model: options.model,
    setupSnapshot,
    parsedSession: latestSession,
    analysis: latestAnalysis,
    writePatch: options.write === true
  });

  return {
    projectPath,
    provider: result.provider,
    model: result.model,
    keyPresent: result.keyPresent,
    byok: result.recommendation,
    patchApplied: result.patchApplied,
    patchPath: result.patchPath,
    warnings: result.warnings
  };
}
