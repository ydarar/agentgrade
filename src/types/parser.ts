import type { SessionEvent } from "./events.js";

export type SessionFormat = "claude-code" | "openclaw" | "auto";

export type ParseInput =
  | {
      path: string;
      format?: SessionFormat;
    }
  | {
      contents: string;
      format?: SessionFormat;
      sourcePath?: string;
    };

export interface SessionFileInfo {
  path: string;
  sessionId: string;
  project: string;
  modifiedAt: string;
  size: number;
}

export interface SessionMetadata {
  sessionId: string | null;
  cwd: string | null;
  version: string | null;
  gitBranch: string | null;
  sourcePath: string | null;
}

export interface SessionTokens {
  input: number;
  output: number;
  cacheRead: number;
  cacheCreation: number;
  total: number;
}

export interface ParseStats {
  malformedLines: number;
  deduplicatedEntries: number;
  skippedLines: number;
}

export interface ParsedSession {
  agent: "claude-code" | "openclaw";
  metadata: SessionMetadata;
  events: SessionEvent[];
  tokens: SessionTokens;
  estimatedCost: number;
  startTime: string | null;
  endTime: string | null;
  mcpToolsUsed: string[];
  stats: ParseStats;
}
