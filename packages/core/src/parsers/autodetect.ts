import type { ParseInput, ParsedSession } from "../types/index.js";
import { parseClaudeSession } from "./claude.js";
import { logParserDebug } from "./debug.js";
import { parseOpenClawSession } from "./openclaw.js";

function isObject(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function looksLikeOpenClawContent(contents: string): boolean {
  const lines = contents.split(/\r?\n/);
  let malformedLines = 0;
  for (const line of lines) {
    const trimmed = line.trim();
    if (trimmed.length === 0) {
      continue;
    }

    try {
      const parsed = JSON.parse(trimmed) as unknown;
      if (!isObject(parsed)) {
        continue;
      }
      return parsed.event === "assistant_message" || parsed.event === "user_message";
    } catch {
      malformedLines += 1;
      continue;
    }
  }

  if (malformedLines > 0) {
    logParserDebug(
      `OpenClaw auto-detect skipped ${malformedLines} malformed JSONL line(s) while probing transcript format.`
    );
  }

  return /"event"\s*:\s*"(assistant_message|user_message)"/.test(contents);
}

function guessFormat(input: ParseInput): "claude-code" | "openclaw" {
  if ("format" in input && input.format) {
    if (input.format === "openclaw" || input.format === "claude-code") {
      return input.format;
    }
  }
  if ("path" in input && input.path.toLowerCase().includes("openclaw")) {
    return "openclaw";
  }
  if ("contents" in input && looksLikeOpenClawContent(input.contents)) {
    return "openclaw";
  }
  return "claude-code";
}

export async function parseSessionAuto(input: ParseInput): Promise<ParsedSession> {
  const format = guessFormat(input);
  if (format === "openclaw") {
    return parseOpenClawSession(input);
  }
  return parseClaudeSession(input);
}
