import { appendFile, mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { analyzeSession, findSessions, parseSession } from "@agentgrade/core";
import { runByokIntelligence } from "../byok/index.js";
import { buildSetupSnapshot } from "../setup/index.js";
import type { BaselineSessionSummary, ProjectBaseline } from "../types/index.js";
import type { RunByokIntelligenceResult } from "../byok/index.js";

interface SessionEndPayload {
  cwd?: unknown;
  session_id?: unknown;
  sessionId?: unknown;
  transcript_path?: unknown;
}

type HookExecutionStage = "resolve" | "parse" | "analyze" | "write";

function isObject(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function asString(value: unknown): string | null {
  return typeof value === "string" && value.length > 0 ? value : null;
}

function debugLoggingEnabled(): boolean {
  const raw = process.env.AGENTGRADE_DEBUG;
  if (!raw) {
    return false;
  }
  const normalized = raw.trim().toLowerCase();
  return normalized === "1" || normalized === "true" || normalized === "yes" || normalized === "on";
}

function logHookDebug(message: string, error?: unknown): void {
  if (!debugLoggingEnabled()) {
    return;
  }
  const suffix = error ? ` ${formatHookError(error)}` : "";
  console.error(`[agentgrade][hook][debug] ${message}${suffix}`);
}

async function readStdin(): Promise<string> {
  const chunks: Buffer[] = [];
  for await (const chunk of process.stdin) {
    chunks.push(typeof chunk === "string" ? Buffer.from(chunk) : chunk);
  }
  return Buffer.concat(chunks).toString("utf8");
}

function pickCwd(payload: SessionEndPayload | null): string {
  if (payload && typeof payload.cwd === "string" && payload.cwd.length > 0) {
    return payload.cwd;
  }
  return process.cwd();
}

function pickSessionId(payload: SessionEndPayload | null): string | null {
  if (payload && typeof payload.session_id === "string" && payload.session_id.length > 0) {
    return payload.session_id;
  }
  if (payload && typeof payload.sessionId === "string" && payload.sessionId.length > 0) {
    return payload.sessionId;
  }
  return null;
}

async function resolveTranscriptPath(payload: SessionEndPayload | null, cwd: string): Promise<string | null> {
  const explicit = payload ? asString(payload.transcript_path) : null;
  if (explicit) {
    if (path.isAbsolute(explicit)) {
      return explicit;
    }
    return path.resolve(cwd, explicit);
  }

  const requestedSessionId = pickSessionId(payload);
  const projectSessions = await findSessions(cwd);
  if (requestedSessionId) {
    const matched = projectSessions.find((session) => session.sessionId === requestedSessionId);
    if (matched) {
      return matched.path;
    }
  }
  if (projectSessions.length > 0) {
    return projectSessions[0].path;
  }

  if (requestedSessionId) {
    const allSessions = await findSessions();
    const matched = allSessions.find((session) => session.sessionId === requestedSessionId);
    if (matched) {
      return matched.path;
    }
  }
  return null;
}

function projectKey(projectPath: string): string {
  return Buffer.from(path.resolve(projectPath)).toString("base64url");
}

async function readBaseline(filePath: string): Promise<ProjectBaseline | null> {
  try {
    const content = await readFile(filePath, "utf8");
    const parsed = JSON.parse(content) as unknown;
    if (!isObject(parsed) || !Array.isArray(parsed.sessions)) {
      return null;
    }
    return {
      projectKey: typeof parsed.projectKey === "string" ? parsed.projectKey : "",
      updatedAt: typeof parsed.updatedAt === "string" ? parsed.updatedAt : new Date(0).toISOString(),
      sessions: parsed.sessions
        .filter((entry) => isObject(entry))
        .map((entry) => ({
          sessionId: typeof entry.sessionId === "string" ? entry.sessionId : "unknown",
          endedAt: typeof entry.endedAt === "string" ? entry.endedAt : new Date(0).toISOString(),
          overallScore: typeof entry.overallScore === "number" ? entry.overallScore : 0,
          wastePercentage: typeof entry.wastePercentage === "number" ? entry.wastePercentage : 0,
          retryRate: typeof entry.retryRate === "number" ? entry.retryRate : 0,
          outOfScopeCount: typeof entry.outOfScopeCount === "number" ? entry.outOfScopeCount : 0,
          sensitiveCount: typeof entry.sensitiveCount === "number" ? entry.sensitiveCount : 0,
          totalToolCalls: typeof entry.totalToolCalls === "number" ? entry.totalToolCalls : 0
        }))
    };
  } catch (error) {
    logHookDebug(`Unable to read baseline file at ${filePath}. Starting fresh baseline.`, error);
    return null;
  }
}

function updateBaselineSessions(
  current: ProjectBaseline | null,
  nextSummary: BaselineSessionSummary,
  key: string
): ProjectBaseline {
  const sessions = current ? [...current.sessions] : [];
  const existingIndex = sessions.findIndex((session) => session.sessionId === nextSummary.sessionId);
  if (existingIndex >= 0) {
    sessions[existingIndex] = nextSummary;
  } else {
    sessions.push(nextSummary);
  }

  sessions.sort((left, right) => right.endedAt.localeCompare(left.endedAt));

  return {
    projectKey: key,
    updatedAt: new Date().toISOString(),
    sessions: sessions.slice(0, 20)
  };
}

async function writeJson(filePath: string, value: unknown): Promise<void> {
  await mkdir(path.dirname(filePath), { recursive: true });
  await writeFile(filePath, `${JSON.stringify(value, null, 2)}\n`, "utf8");
}

function formatHookError(error: unknown): string {
  const message = error instanceof Error ? error.message : String(error);
  return message.replace(/\s+/g, " ").trim();
}

function timedOutByokResult(): RunByokIntelligenceResult {
  return {
    recommendation: null,
    provider: null,
    model: null,
    keyPresent: false,
    patchApplied: false,
    patchPath: null,
    warnings: ["BYOK analysis skipped in hook due to runtime timeout."]
  };
}

async function runByokWithTimeout(
  input: Parameters<typeof runByokIntelligence>[0],
  timeoutMs = 4_000
): Promise<RunByokIntelligenceResult> {
  const controller = new AbortController();
  const handle = setTimeout(() => controller.abort(new Error("BYOK hook timeout")), timeoutMs);
  try {
    return await runByokIntelligence({
      ...input,
      signal: controller.signal
    });
  } catch (error) {
    if (!controller.signal.aborted) {
      return {
        recommendation: null,
        provider: null,
        model: null,
        keyPresent: false,
        patchApplied: false,
        patchPath: null,
        warnings: [`BYOK analysis failed in hook: ${formatHookError(error)}`]
      };
    }
    return timedOutByokResult();
  } finally {
    clearTimeout(handle);
  }
}

async function appendHookEvent(hookEventsPath: string, event: Record<string, unknown>): Promise<void> {
  await mkdir(path.dirname(hookEventsPath), { recursive: true });
  await appendFile(hookEventsPath, `${JSON.stringify(event)}\n`, "utf8");
}

export async function runSessionEndHook(rawInput?: string): Promise<void> {
  const source = rawInput ?? (await readStdin());
  let payload: SessionEndPayload | null = null;

  if (source.trim().length > 0) {
    try {
      const parsed = JSON.parse(source) as unknown;
      payload = isObject(parsed) ? (parsed as SessionEndPayload) : null;
    } catch (error) {
      logHookDebug("Invalid SessionEnd hook payload JSON. Falling back to defaults.", error);
      payload = null;
    }
  }

  const cwd = pickCwd(payload);
  const sessionIdFromPayload = pickSessionId(payload);
  const transcriptPath = await resolveTranscriptPath(payload, cwd);
  const outputRoot = path.join(cwd, ".agentgrade");
  const hookEventsPath = path.join(outputRoot, "hook-events.jsonl");
  const hookTimestamp = new Date().toISOString();

  if (!transcriptPath) {
    await appendHookEvent(hookEventsPath, {
      event: "SessionEnd",
      timestamp: hookTimestamp,
      cwd,
      sessionId: sessionIdFromPayload,
      transcriptPath: null,
      status: "skipped",
      reason: "transcript_not_found"
    });
    return;
  }

  let stage: HookExecutionStage = "resolve";
  let resolvedSessionId = sessionIdFromPayload;
  let sessionAnalysisPath: string | null = null;
  let baselinePath: string | null = null;

  try {
    stage = "parse";
    const parsedSession = await parseSession({
      path: transcriptPath,
      format: "claude-code"
    });

    stage = "analyze";
    const effectiveProjectPath = parsedSession.metadata.cwd ?? cwd;
    const setupSnapshot = await buildSetupSnapshot(effectiveProjectPath);
    const baselineDir = path.join(outputRoot, "projects");
    const projectId = projectKey(effectiveProjectPath);
    baselinePath = path.join(baselineDir, `${projectId}.baseline.json`);
    const baseline = await readBaseline(baselinePath);

    const analysis = analyzeSession(parsedSession, {
      setupSnapshot,
      baseline
    });
    const byokResult = await runByokWithTimeout({
      projectPath: effectiveProjectPath,
      setupSnapshot,
      parsedSession,
      analysis,
      writePatch: false
    });
    const analysisWithByok = {
      ...analysis,
      byok: byokResult.recommendation
    };

    resolvedSessionId =
      parsedSession.metadata.sessionId ?? sessionIdFromPayload ?? `session-${Date.now().toString(36)}`;
    sessionAnalysisPath = path.join(outputRoot, "sessions", `${resolvedSessionId}.analysis.json`);

    stage = "write";
    await writeJson(sessionAnalysisPath, analysisWithByok);

    const nextSummary: BaselineSessionSummary = {
      sessionId: resolvedSessionId,
      endedAt: parsedSession.endTime ?? hookTimestamp,
      overallScore: analysisWithByok.scores.overall,
      wastePercentage: analysisWithByok.waste.wastePercentage,
      retryRate: analysisWithByok.retries.retryRate,
      outOfScopeCount: analysisWithByok.scope.outOfScopeFiles.length,
      sensitiveCount: analysisWithByok.scope.sensitiveAccess.length,
      totalToolCalls: analysisWithByok.summary.totalToolCalls
    };
    const updatedBaseline = updateBaselineSessions(baseline, nextSummary, projectId);
    await writeJson(baselinePath, updatedBaseline);

    await appendHookEvent(hookEventsPath, {
      event: "SessionEnd",
      timestamp: hookTimestamp,
      cwd,
      sessionId: resolvedSessionId,
      transcriptPath,
      status: "analyzed",
      analysisPath: sessionAnalysisPath,
      baselinePath,
      byok: {
        provider: byokResult.provider,
        model: byokResult.model,
        keyPresent: byokResult.keyPresent,
        recommendationCount: byokResult.recommendation
          ? byokResult.recommendation.core.length +
            byokResult.recommendation.highLeverage.length +
            byokResult.recommendation.optional.length
          : 0,
        warnings: byokResult.warnings
      }
    });
  } catch (error) {
    console.error(`[agentgrade][hook] SessionEnd analysis failed at stage ${stage}: ${formatHookError(error)}`);
    try {
      await appendHookEvent(hookEventsPath, {
        event: "SessionEnd",
        timestamp: hookTimestamp,
        cwd,
        sessionId: resolvedSessionId,
        transcriptPath,
        status: "failed",
        stage,
        error: formatHookError(error),
        analysisPath: sessionAnalysisPath,
        baselinePath
      });
    } catch (appendError) {
      // Hooks must stay non-blocking even if diagnostics cannot be persisted.
      console.error(
        `[agentgrade][hook] Failed to persist SessionEnd failure diagnostics: ${formatHookError(appendError)}`
      );
    }
  }
}
