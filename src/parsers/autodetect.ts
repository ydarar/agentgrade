import type { NormalizedEvent, ParseInput } from "../types/index.js";
import { parseClaudeSession } from "./claude.js";
import { parseOpenClawSession } from "./openclaw.js";

export function parseSessionAuto(input: ParseInput): NormalizedEvent[] {
  if ("format" in input && input.format === "openclaw") {
    return parseOpenClawSession(input);
  }

  if ("format" in input && input.format === "claude") {
    return parseClaudeSession(input);
  }

  return parseClaudeSession(input);
}
