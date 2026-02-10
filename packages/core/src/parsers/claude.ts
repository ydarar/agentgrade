import { readFile, readdir, stat } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { normalizeEvents } from "../normalize/index.js";
import { logParserDebug } from "./debug.js";
import type {
  AssistantMessageEvent,
  ParseInput,
  ParsedSession,
  SessionEvent,
  SessionFileInfo,
  SessionTokens,
  ThinkingEvent,
  ToolCallEvent,
  ToolResultEvent,
  UserMessageEvent
} from "../types/index.js";

const CLAUDE_PROJECTS_ROOT = path.join(os.homedir(), ".claude", "projects");
const INPUT_COST_PER_M = 3;
const OUTPUT_COST_PER_M = 15;
const CACHE_READ_COST_PER_M = 0.3;
const CACHE_CREATION_COST_PER_M = 3.75;

const FILE_READ_NAMES = new Set(["read", "readfile", "read_file", "view"]);
const FILE_WRITE_NAMES = new Set(["write", "writefile", "write_file"]);
const FILE_EDIT_NAMES = new Set(["edit", "str_replace", "multiedit", "apply_patch"]);
const SHELL_NAMES = new Set(["bash", "exec", "execute"]);
const LIST_DIR_NAMES = new Set(["listdir", "list_directory"]);
const SEARCH_NAMES = new Set(["search", "grep", "glob"]);
const TODO_NAMES = new Set(["todoread", "todowrite"]);
const WEB_SEARCH_NAMES = new Set(["websearch"]);
const WEB_FETCH_NAMES = new Set(["webfetch"]);

interface ParseRecord {
  value: Record<string, unknown>;
  lineNo: number;
}

interface MessageBlock {
  type: string;
  [key: string]: unknown;
}

function isObject(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function asString(value: unknown): string | null {
  return typeof value === "string" && value.length > 0 ? value : null;
}

function toIsoTimestamp(value: unknown): string | null {
  if (typeof value !== "string") {
    return null;
  }
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) {
    return null;
  }
  return date.toISOString();
}

function contentToText(content: unknown): string {
  if (typeof content === "string") {
    return content;
  }
  if (Array.isArray(content)) {
    return content
      .map((part) => {
        if (typeof part === "string") {
          return part;
        }
        if (isObject(part) && typeof part.text === "string") {
          return part.text;
        }
        return "";
      })
      .filter(Boolean)
      .join("\n");
  }
  if (isObject(content) && typeof content.text === "string") {
    return content.text;
  }
  return "";
}

export function encodeProjectPath(projectPath: string): string {
  return path.resolve(projectPath).replaceAll("/", "-");
}

export function normalizeClaudeToolName(originalName: string): string {
  const trimmed = originalName.trim();
  if (trimmed.length === 0) {
    return "unknown";
  }
  const key = trimmed.toLowerCase();
  if (FILE_READ_NAMES.has(key)) {
    return "file_read";
  }
  if (FILE_WRITE_NAMES.has(key)) {
    return "file_write";
  }
  if (FILE_EDIT_NAMES.has(key)) {
    return "file_edit";
  }
  if (SHELL_NAMES.has(key)) {
    return "shell";
  }
  if (LIST_DIR_NAMES.has(key)) {
    return "list_dir";
  }
  if (SEARCH_NAMES.has(key)) {
    return "search";
  }
  if (TODO_NAMES.has(key)) {
    return "todo";
  }
  if (WEB_SEARCH_NAMES.has(key)) {
    return "web_search";
  }
  if (WEB_FETCH_NAMES.has(key)) {
    return "web_fetch";
  }
  return key;
}

function estimateCost(tokens: SessionTokens): number {
  const estimated =
    (tokens.input / 1_000_000) * INPUT_COST_PER_M +
    (tokens.output / 1_000_000) * OUTPUT_COST_PER_M +
    (tokens.cacheRead / 1_000_000) * CACHE_READ_COST_PER_M +
    (tokens.cacheCreation / 1_000_000) * CACHE_CREATION_COST_PER_M;
  return Number(estimated.toFixed(6));
}

function eventTimestamp(record: Record<string, unknown>): string {
  return toIsoTimestamp(record.timestamp) ?? new Date(0).toISOString();
}

function roleFromRecord(record: Record<string, unknown>): "user" | "assistant" {
  const message = isObject(record.message) ? record.message : null;
  const roleCandidate = asString(message?.role) ?? asString(record.type);
  return roleCandidate === "user" ? "user" : "assistant";
}

function getMessageBlocks(record: Record<string, unknown>): MessageBlock[] {
  const message = isObject(record.message) ? record.message : null;
  if (!message) {
    return [];
  }

  const content = message.content;
  if (typeof content === "string") {
    return [{ type: "text", text: content }];
  }

  if (!Array.isArray(content)) {
    return [];
  }

  const blocks: MessageBlock[] = [];
  for (const block of content) {
    if (isObject(block)) {
      blocks.push({
        ...block,
        type: asString(block.type) ?? "unknown"
      });
    }
  }
  return blocks;
}

async function readLines(input: ParseInput): Promise<string[]> {
  if ("contents" in input) {
    return input.contents.split(/\r?\n/);
  }
  const contents = await readFile(input.path, "utf8");
  return contents.split(/\r?\n/);
}

function deduplicateRecords(records: ParseRecord[]): { records: ParseRecord[]; duplicates: number } {
  const byUuid = new Map<string, ParseRecord>();
  const withoutUuid: ParseRecord[] = [];
  let duplicates = 0;

  for (const record of records) {
    const uuid = asString(record.value.uuid);
    if (!uuid) {
      withoutUuid.push(record);
      continue;
    }
    if (byUuid.has(uuid)) {
      duplicates += 1;
    }
    byUuid.set(uuid, record);
  }

  const merged = [...byUuid.values(), ...withoutUuid];
  merged.sort((left, right) => {
    const leftTs = toIsoTimestamp(left.value.timestamp);
    const rightTs = toIsoTimestamp(right.value.timestamp);
    if (leftTs && rightTs && leftTs !== rightTs) {
      return leftTs.localeCompare(rightTs);
    }
    return left.lineNo - right.lineNo;
  });

  return { records: merged, duplicates };
}

function parseUsageTokens(record: Record<string, unknown>): SessionTokens {
  const tokens: SessionTokens = {
    input: 0,
    output: 0,
    cacheRead: 0,
    cacheCreation: 0,
    total: 0
  };

  const message = isObject(record.message) ? record.message : null;
  if (!message || !isObject(message.usage)) {
    return tokens;
  }
  const usage = message.usage;
  tokens.input = typeof usage.input_tokens === "number" ? usage.input_tokens : 0;
  tokens.output = typeof usage.output_tokens === "number" ? usage.output_tokens : 0;
  tokens.cacheRead = typeof usage.cache_read_input_tokens === "number" ? usage.cache_read_input_tokens : 0;
  tokens.cacheCreation =
    typeof usage.cache_creation_input_tokens === "number" ? usage.cache_creation_input_tokens : 0;
  tokens.total = tokens.input + tokens.output + tokens.cacheRead + tokens.cacheCreation;
  return tokens;
}

type AddableEvent =
  | Omit<UserMessageEvent, "index">
  | Omit<AssistantMessageEvent, "index">
  | Omit<ThinkingEvent, "index">
  | Omit<ToolCallEvent, "index">
  | Omit<ToolResultEvent, "index">;

function addEvent(events: SessionEvent[], event: AddableEvent): void {
  events.push({
    ...event,
    index: events.length
  } as SessionEvent);
}

function addRoleTextEvent(
  events: SessionEvent[],
  role: "user" | "assistant",
  timestamp: string,
  text: string,
  raw: unknown
): void {
  if (role === "user") {
    addEvent(events, {
      type: "user_message",
      role: "user",
      timestamp,
      text,
      raw
    });
    return;
  }
  addEvent(events, {
    type: "assistant_message",
    role: "assistant",
    timestamp,
    text,
    raw
  });
}

async function inferProjectPathFromSessionFile(filePath: string, fallback: string): Promise<string> {
  try {
    const contents = await readFile(filePath, "utf8");
    const lines = contents.split(/\r?\n/);
    let malformedLines = 0;
    for (const line of lines) {
      const trimmed = line.trim();
      if (trimmed.length === 0) {
        continue;
      }
      let parsed: unknown;
      try {
        parsed = JSON.parse(trimmed) as unknown;
      } catch {
        malformedLines += 1;
        continue;
      }
      if (!isObject(parsed)) {
        continue;
      }
      const cwd = asString(parsed.cwd);
      if (cwd) {
        return path.resolve(cwd);
      }
      break;
    }
    if (malformedLines > 0) {
      logParserDebug(
        `Encountered ${malformedLines} malformed JSONL line(s) while inferring project path from ${filePath}.`
      );
    }
  } catch (error) {
    logParserDebug(`Failed to inspect ${filePath} while inferring project path.`, error);
    return fallback;
  }
  return fallback;
}

export async function findSessions(projectPath?: string): Promise<SessionFileInfo[]> {
  const root = process.env.AGENTGRADE_CLAUDE_PROJECTS_DIR ?? CLAUDE_PROJECTS_ROOT;
  let projectDirs: string[] = [];

  try {
    if (projectPath) {
      projectDirs = [encodeProjectPath(projectPath)];
    } else {
      const entries = await readdir(root, { withFileTypes: true });
      projectDirs = entries.filter((entry) => entry.isDirectory()).map((entry) => entry.name);
    }
  } catch (error) {
    logParserDebug(`Unable to list Claude projects under ${root}. Returning no sessions.`, error);
    return [];
  }

  const sessions: SessionFileInfo[] = [];
  for (const projectDir of projectDirs) {
    const projectRoot = path.join(root, projectDir);
    let entries: string[] = [];
    try {
      entries = await readdir(projectRoot);
    } catch (error) {
      logParserDebug(`Unable to read session directory ${projectRoot}.`, error);
      continue;
    }

    for (const entry of entries) {
      if (!entry.endsWith(".jsonl")) {
        continue;
      }
      const fullPath = path.join(projectRoot, entry);
      try {
        const fileStat = await stat(fullPath);
        const project =
          projectPath !== undefined
            ? path.resolve(projectPath)
            : await inferProjectPathFromSessionFile(fullPath, projectDir);
        sessions.push({
          path: fullPath,
          sessionId: entry.replace(/\.jsonl$/i, ""),
          project,
          modifiedAt: fileStat.mtime.toISOString(),
          size: fileStat.size
        });
      } catch (error) {
        logParserDebug(`Unable to inspect session file ${fullPath}.`, error);
        continue;
      }
    }
  }

  sessions.sort((left, right) => right.modifiedAt.localeCompare(left.modifiedAt));
  return sessions;
}

export async function parseClaudeSession(input: ParseInput): Promise<ParsedSession> {
  const lines = await readLines(input);
  const parsedRecords: ParseRecord[] = [];
  let malformedLines = 0;
  let skippedLines = 0;

  lines.forEach((line, index) => {
    const trimmed = line.trim();
    if (trimmed.length === 0) {
      skippedLines += 1;
      return;
    }

    try {
      const parsed = JSON.parse(trimmed) as unknown;
      if (!isObject(parsed)) {
        skippedLines += 1;
        return;
      }
      parsedRecords.push({
        value: parsed,
        lineNo: index + 1
      });
    } catch {
      malformedLines += 1;
    }
  });

  if (malformedLines > 0) {
    logParserDebug(`Claude parser skipped ${malformedLines} malformed JSONL line(s).`);
  }

  const deduplicated = deduplicateRecords(parsedRecords);

  const tokens: SessionTokens = {
    input: 0,
    output: 0,
    cacheRead: 0,
    cacheCreation: 0,
    total: 0
  };

  const events: SessionEvent[] = [];
  const originalToolNames = new Set<string>();
  let metadataSessionId: string | null = null;
  let metadataCwd: string | null = null;
  let metadataVersion: string | null = null;
  let metadataBranch: string | null = null;

  for (const record of deduplicated.records) {
    const value = record.value;
    metadataSessionId ??= asString(value.sessionId);
    metadataCwd ??= asString(value.cwd);
    metadataVersion ??= asString(value.version);
    metadataBranch ??= asString(value.gitBranch);

    const usage = parseUsageTokens(value);
    tokens.input += usage.input;
    tokens.output += usage.output;
    tokens.cacheRead += usage.cacheRead;
    tokens.cacheCreation += usage.cacheCreation;
    tokens.total += usage.total;

    const timestamp = eventTimestamp(value);
    const role = roleFromRecord(value);
    const blocks = getMessageBlocks(value);

    if (blocks.length === 0) {
      const fallbackText =
        typeof value.content === "string"
          ? value.content
          : isObject(value.message) && typeof value.message.content === "string"
            ? value.message.content
            : null;
      if (fallbackText) {
        addRoleTextEvent(events, role, timestamp, fallbackText, value);
      }
      continue;
    }

    for (const block of blocks) {
      switch (block.type) {
        case "text": {
          const text = contentToText(block.text);
          if (text.length === 0) {
            continue;
          }
          addRoleTextEvent(events, role, timestamp, text, block);
          break;
        }
        case "thinking": {
          const text = contentToText(block.text);
          if (text.length === 0) {
            continue;
          }
          addEvent(events, {
            type: "thinking",
            role: "assistant",
            timestamp,
            text,
            raw: block
          });
          break;
        }
        case "tool_use": {
          const original = asString(block.name) ?? "unknown";
          const normalized = normalizeClaudeToolName(original);
          originalToolNames.add(original);
          addEvent(events, {
            type: "tool_call",
            role: "assistant",
            timestamp,
            toolUseId: asString(block.id),
            toolName: normalized,
            toolNameOriginal: original,
            input: isObject(block.input) ? block.input : {},
            raw: block
          });
          break;
        }
        case "tool_result": {
          addEvent(events, {
            type: "tool_result",
            role: "tool",
            timestamp,
            toolUseId: asString(block.tool_use_id),
            content: contentToText(block.content),
            isError: block.is_error === true,
            raw: block
          });
          break;
        }
        default: {
          if (typeof block.text === "string" && block.text.length > 0) {
            addRoleTextEvent(events, role, timestamp, block.text, block);
          }
        }
      }
    }
  }

  const normalizedEvents = normalizeEvents(events);
  const sourcePath = "path" in input ? input.path : input.sourcePath ?? null;
  const fallbackSessionId =
    sourcePath && sourcePath.endsWith(".jsonl") ? path.basename(sourcePath, ".jsonl") : null;
  const startTime = normalizedEvents.length > 0 ? normalizedEvents[0].timestamp : null;
  const endTime = normalizedEvents.length > 0 ? normalizedEvents[normalizedEvents.length - 1].timestamp : null;

  return {
    agent: "claude-code",
    metadata: {
      sessionId: metadataSessionId ?? fallbackSessionId,
      cwd: metadataCwd,
      version: metadataVersion,
      gitBranch: metadataBranch,
      sourcePath
    },
    events: normalizedEvents,
    tokens,
    estimatedCost: estimateCost(tokens),
    startTime,
    endTime,
    mcpToolsUsed: [...originalToolNames],
    stats: {
      malformedLines,
      deduplicatedEntries: deduplicated.duplicates,
      skippedLines
    }
  };
}
