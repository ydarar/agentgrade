export * from "./types/index.js";
export {
  buildSessionEndHookCommand,
  getDefaultClaudeSettingsPath,
  installSessionEndHook,
  uninstallSessionEndHook
} from "./hooks/init.js";
export { runSessionEndHook } from "./hooks/runner.js";
export { generateDeepNarrative } from "./analyzers/index.js";
export { buildSetupSnapshot } from "./setup/index.js";
export { encodeProjectPath, findSessions } from "./parsers/index.js";

import { analyzeParsedSession } from "./analyzers/index.js";
import { getDemoResult } from "./demo/index.js";
import { parseSessionAuto } from "./parsers/index.js";
import type { AnalysisContext, ParseInput, ParsedSession, SessionAnalysisResult } from "./types/index.js";

export async function parseSession(input: ParseInput): Promise<ParsedSession> {
  return parseSessionAuto(input);
}

export function analyzeSession(parsed: ParsedSession, context: AnalysisContext = {}): SessionAnalysisResult {
  return analyzeParsedSession(parsed, context);
}

export function runDemo() {
  return getDemoResult();
}
