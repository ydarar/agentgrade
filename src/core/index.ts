import { analyzeParsedSession, generateDeepNarrative } from "../analyzers/index.js";
import { getDemoResult } from "../demo/index.js";
import { encodeProjectPath, findSessions, parseSessionAuto } from "../parsers/index.js";
import type { AnalysisContext, ParseInput, ParsedSession, SessionAnalysisResult } from "../types/index.js";

export { encodeProjectPath, findSessions, generateDeepNarrative };

export async function parseSession(input: ParseInput): Promise<ParsedSession> {
  return parseSessionAuto(input);
}

export function analyzeSession(parsed: ParsedSession, context: AnalysisContext = {}): SessionAnalysisResult {
  return analyzeParsedSession(parsed, context);
}

export function runDemo() {
  return getDemoResult();
}
