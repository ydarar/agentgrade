import type { WasteIssue } from "./detectors.js";
import type { NarrativeResult } from "./narrative.js";
import type { ParsedSession } from "./parser.js";
import type { ScoreResult } from "./score.js";

export interface WasteAnalysis {
  issues: WasteIssue[];
  wastedCalls: number;
  totalCalls: number;
  wastePercentage: number;
}

export interface SensitiveAccess {
  path: string;
  tool: string;
  timestamp: string;
}

export interface ScopeAnalysis {
  initialPrompt: string;
  filesAccessed: string[];
  filesModified: string[];
  directoriesAccessed: string[];
  primaryDirectory: string;
  outOfScopeFiles: string[];
  sensitiveAccess: SensitiveAccess[];
  breadth: number;
  depth: number;
}

export interface RetrySequence {
  tool: string;
  attempts: number;
  startIndex: number;
  failedCalls: number;
  evidenceRefs: number[];
}

export interface RetryAnalysis {
  sequences: RetrySequence[];
  totalRetries: number;
  retryRate: number;
}

export interface ToolHeatmapEntry {
  name: string;
  count: number;
  percentage: number;
  timeline: Record<string, number>;
}

export interface ToolHeatmap {
  tools: ToolHeatmapEntry[];
  total: number;
}

export interface EvidenceRecord {
  id: number;
  eventIndex: number;
  timestamp: string;
  type: string;
  detail: string;
  path?: string;
  tool?: string;
}

export type DiagnosisSeverity = "low" | "medium" | "high";

export interface Diagnosis {
  id: string;
  title: string;
  description: string;
  severity: DiagnosisSeverity;
  confidence: number;
  evidenceRefs: number[];
}

export type ActionCategory = "prompting" | "tooling" | "scope" | "workflow" | "setup";

export interface RankedAction {
  id: string;
  title: string;
  why: string;
  category: ActionCategory;
  impact: number;
  confidence: number;
  effort: number;
  priorityScore: number;
  evidenceRefs: number[];
  steps: string[];
}

export interface OptimizationLoop {
  focusArea: "waste" | "retry" | "scope" | "setup";
  objective: string;
  current: {
    wastePercentage: number;
    retryRate: number;
    mcpConfigured: boolean;
    mcpToolCount: number;
  };
  target: {
    wastePercentage: number;
    retryRate: number;
    sessions: number;
  };
  recommendedActionIds: string[];
  checklist: string[];
}

export interface AnalysisSummary {
  sessionId: string | null;
  durationMinutes: number;
  totalEvents: number;
  totalToolCalls: number;
  estimatedCost: number;
  totalTokens: number;
  malformedLines: number;
  deduplicatedEntries: number;
}

export interface SetupSnapshot {
  projectPath: string;
  capturedAt: string;
  claudeMd: {
    path: string;
    exists: boolean;
    hash: string | null;
    lineCount: number;
    hasScopeRules: boolean;
    hasTestingRules: boolean;
  };
  hooks: {
    path: string;
    exists: boolean;
    hasSessionEndHook: boolean;
    totalHookCommands: number;
  };
  mcp: {
    path: string | null;
    exists: boolean;
    servers: string[];
    toolCount: number;
  };
}

export interface BaselineSessionSummary {
  sessionId: string;
  endedAt: string;
  overallScore: number;
  wastePercentage: number;
  retryRate: number;
  outOfScopeCount: number;
  sensitiveCount: number;
  totalToolCalls: number;
}

export interface ProjectBaseline {
  projectKey: string;
  updatedAt: string;
  sessions: BaselineSessionSummary[];
}

export interface BaselineDelta {
  sampleSize: number;
  averageScore: number | null;
  scoreDelta: number | null;
  averageWastePercentage: number | null;
  wasteDelta: number | null;
}

export interface SessionAnalysisResult {
  schemaVersion: number;
  generatedAt: string;
  generatedBy: string;
  summary: AnalysisSummary;
  scores: ScoreResult;
  waste: WasteAnalysis;
  scope: ScopeAnalysis;
  retries: RetryAnalysis;
  heatmap: ToolHeatmap;
  narrative: NarrativeResult;
  diagnoses: Diagnosis[];
  actions: RankedAction[];
  optimizationLoop: OptimizationLoop;
  evidenceIndex: EvidenceRecord[];
  setup: SetupSnapshot | null;
  baselineDelta: BaselineDelta | null;
}

export interface AnalysisContext {
  setupSnapshot?: SetupSnapshot | null;
  baseline?: ProjectBaseline | null;
}

export interface DemoResult {
  parsed: ParsedSession;
  analysis: SessionAnalysisResult;
}
