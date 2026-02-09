import { appendFile, mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { analyzeParsedSession } from "../analyzers/index.js";
import { findSessions, parseClaudeSession } from "../parsers/index.js";
import { buildSetupSnapshot } from "../setup/index.js";
import type { BaselineSessionSummary, ProjectBaseline } from "../types/index.js";

interface SessionEndPayload {
  cwd?: unknown;
  session_id?: unknown;
  sessionId?: unknown;
  transcript_path?: unknown;
}

function isObject(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function asString(value: unknown): string | null {
  return typeof value === "string" && value.length > 0 ? value : null;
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
    return explicit;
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
  } catch {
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

export async function runSessionEndHook(rawInput?: string): Promise<void> {
  const source = rawInput ?? (await readStdin());
  let payload: SessionEndPayload | null = null;

  if (source.trim().length > 0) {
    try {
      const parsed = JSON.parse(source) as unknown;
      payload = isObject(parsed) ? (parsed as SessionEndPayload) : null;
    } catch {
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
    await mkdir(path.dirname(hookEventsPath), { recursive: true });
    await appendFile(
      hookEventsPath,
      `${JSON.stringify({
        event: "SessionEnd",
        timestamp: hookTimestamp,
        cwd,
        sessionId: sessionIdFromPayload,
        transcriptPath: null,
        status: "skipped",
        reason: "transcript_not_found"
      })}\n`,
      "utf8"
    );
    return;
  }

  const parsedSession = await parseClaudeSession({
    path: transcriptPath,
    format: "claude-code"
  });

  const effectiveProjectPath = parsedSession.metadata.cwd ?? cwd;
  const setupSnapshot = await buildSetupSnapshot(effectiveProjectPath);
  const baselineDir = path.join(outputRoot, "projects");
  const projectId = projectKey(effectiveProjectPath);
  const baselinePath = path.join(baselineDir, `${projectId}.baseline.json`);
  const baseline = await readBaseline(baselinePath);

  const analysis = analyzeParsedSession(parsedSession, {
    setupSnapshot,
    baseline
  });

  const resolvedSessionId =
    parsedSession.metadata.sessionId ?? sessionIdFromPayload ?? `session-${Date.now().toString(36)}`;
  const sessionAnalysisPath = path.join(outputRoot, "sessions", `${resolvedSessionId}.analysis.json`);
  await writeJson(sessionAnalysisPath, analysis);

  const nextSummary: BaselineSessionSummary = {
    sessionId: resolvedSessionId,
    endedAt: parsedSession.endTime ?? hookTimestamp,
    overallScore: analysis.scores.overall,
    wastePercentage: analysis.waste.wastePercentage,
    retryRate: analysis.retries.retryRate,
    outOfScopeCount: analysis.scope.outOfScopeFiles.length,
    sensitiveCount: analysis.scope.sensitiveAccess.length,
    totalToolCalls: analysis.summary.totalToolCalls
  };
  const updatedBaseline = updateBaselineSessions(baseline, nextSummary, projectId);
  await writeJson(baselinePath, updatedBaseline);

  await mkdir(path.dirname(hookEventsPath), { recursive: true });
  await appendFile(
    hookEventsPath,
    `${JSON.stringify({
      event: "SessionEnd",
      timestamp: hookTimestamp,
      cwd,
      sessionId: resolvedSessionId,
      transcriptPath,
      status: "analyzed",
      analysisPath: sessionAnalysisPath,
      baselinePath
    })}\n`,
    "utf8"
  );
}
