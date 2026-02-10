import path from "node:path";
import { normalizeEvents } from "../normalize/index.js";
import type { AssistantMessageEvent, ParseInput, ParsedSession, SessionEvent, UserMessageEvent } from "../types/index.js";
import { logParserDebug } from "./debug.js";

function isObject(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function eventTimestamp(value: unknown): string {
  if (typeof value === "string") {
    const date = new Date(value);
    if (!Number.isNaN(date.getTime())) {
      return date.toISOString();
    }
  }
  return new Date(0).toISOString();
}

async function readInputLines(input: ParseInput): Promise<string[]> {
  if ("contents" in input) {
    return input.contents.split(/\r?\n/);
  }
  const { readFile } = await import("node:fs/promises");
  const contents = await readFile(input.path, "utf8");
  return contents.split(/\r?\n/);
}

type AddableEvent = Omit<UserMessageEvent, "index"> | Omit<AssistantMessageEvent, "index">;

function addEvent(events: SessionEvent[], event: AddableEvent): void {
  events.push({
    ...event,
    index: events.length
  } as SessionEvent);
}

export async function parseOpenClawSession(input: ParseInput): Promise<ParsedSession> {
  const lines = await readInputLines(input);
  const events: SessionEvent[] = [];
  let malformedLines = 0;
  let skippedLines = 0;

  lines.forEach((line) => {
    const trimmed = line.trim();
    if (trimmed.length === 0) {
      skippedLines += 1;
      return;
    }

    let parsed: unknown;
    try {
      parsed = JSON.parse(trimmed);
    } catch {
      malformedLines += 1;
      return;
    }
    if (!isObject(parsed)) {
      skippedLines += 1;
      return;
    }

    const timestamp = eventTimestamp(parsed.timestamp);
    const eventType = typeof parsed.event === "string" ? parsed.event : "assistant_message";
    const text = typeof parsed.content === "string" ? parsed.content : "";
    if (eventType === "user_message") {
      addEvent(events, {
        type: "user_message",
        role: "user",
        timestamp,
        text
      });
    } else {
      addEvent(events, {
        type: "assistant_message",
        role: "assistant",
        timestamp,
        text
      });
    }
  });

  if (malformedLines > 0) {
    logParserDebug(`OpenClaw parser skipped ${malformedLines} malformed JSONL line(s).`);
  }

  const normalizedEvents = normalizeEvents(events);
  const sourcePath = "path" in input ? input.path : input.sourcePath ?? null;
  const fallbackSessionId =
    sourcePath && sourcePath.endsWith(".jsonl") ? path.basename(sourcePath, ".jsonl") : null;

  return {
    agent: "openclaw",
    metadata: {
      sessionId: fallbackSessionId,
      cwd: null,
      version: null,
      gitBranch: null,
      sourcePath
    },
    events: normalizedEvents,
    tokens: {
      input: 0,
      output: 0,
      cacheRead: 0,
      cacheCreation: 0,
      total: 0
    },
    estimatedCost: 0,
    startTime: normalizedEvents.length > 0 ? normalizedEvents[0].timestamp : null,
    endTime: normalizedEvents.length > 0 ? normalizedEvents[normalizedEvents.length - 1].timestamp : null,
    mcpToolsUsed: [],
    stats: {
      malformedLines,
      deduplicatedEntries: 0,
      skippedLines
    }
  };
}
