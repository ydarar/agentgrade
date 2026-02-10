export type Grade = "A" | "B" | "C" | "D" | "F";

export type WasteIssueType = "redundant_reads" | "command_retries" | "circular_edits" | "tool_errors";

export type IssueSeverity = "info" | "warning" | "critical";

export interface RawAnalysisFile {
  schemaVersion?: number;
  generatedAt?: string;
  generatedBy?: string;
  meta?: {
    branch?: string | null;
    model?: string | null;
    directory?: string | null;
    taskDescription?: string | null;
  };
  summary?: {
    sessionId?: string | null;
    durationMinutes?: number;
    totalEvents?: number;
    totalToolCalls?: number;
    estimatedCost?: number;
    totalTokens?: number;
  };
  scores?: {
    overall?: number;
    grade?: Grade;
    waste?: number;
    scope?: number;
    retry?: number;
    efficiency?: number;
  };
  waste?: {
    issues?: Array<{
      type: WasteIssueType;
      severity: IssueSeverity;
      detail: string;
      wastedCalls: number;
      occurrences: number;
      evidenceRefs: number[];
    }>;
    wastedCalls?: number;
    totalCalls?: number;
    wastePercentage?: number;
  };
  scope?: {
    filesAccessed?: string[];
    filesModified?: string[];
    outOfScopeFiles?: string[];
    sensitiveAccess?: Array<{
      path: string;
      tool: string;
      timestamp: string;
    }>;
    primaryDirectory?: string;
  };
  retries?: {
    totalRetries?: number;
    retryRate?: number;
  };
  actions?: Array<{
    id: string;
    title: string;
    why: string;
    category: "prompting" | "tooling" | "scope" | "workflow" | "setup";
    impact: number;
    confidence: number;
    effort: number;
    priorityScore: number;
    evidenceRefs: number[];
    steps: string[];
  }>;
  optimizationLoop?: {
    focusArea?: "waste" | "retry" | "scope" | "setup";
    objective?: string;
    current?: {
      wastePercentage?: number;
      retryRate?: number;
      mcpConfigured?: boolean;
      mcpToolCount?: number;
    };
    target?: {
      wastePercentage?: number;
      retryRate?: number;
      sessions?: number;
    };
    recommendedActionIds?: string[];
    checklist?: string[];
  };
  heatmap?: {
    total?: number;
    tools?: Array<{
      name: string;
      count: number;
      percentage: number;
      timeline: Record<string, number>;
    }>;
  };
  narrative?: {
    paragraphs?: string[];
  };
  evidenceIndex?: Array<{
    id: number;
    eventIndex: number;
    timestamp: string;
    type: string;
    detail: string;
    path?: string;
    tool?: string;
  }>;
  setup?: {
    projectPath?: string;
  } | null;
}

export interface OverviewMetrics {
  currentGrade: Grade;
  currentGradeScore: number;
  currentGradeSessions: number;
  avgCostPerSession: number;
  avgWasteRate: number;
  trendLabel: "improving" | "declining" | "stable";
  trendArrow: "↑" | "↓" | "→";
  trendFromWaste: number;
  trendToWaste: number;
}

export interface RecurringPattern {
  type: WasteIssueType;
  title: string;
  frequency: number;
  avgWastedCalls: number;
}

export type ScopeFileStatus = "modified" | "read" | "sensitive" | "out-of-scope";

export interface ScopeFileRow {
  path: string;
  fileName: string;
  directory: string;
  status: ScopeFileStatus;
  accessCount: number;
}

export interface ScopeDirectoryGroup {
  directory: string;
  files: ScopeFileRow[];
}

export interface ScopeSummary {
  filesAccessed: number;
  filesModified: number;
  outOfScopeFiles: number;
  groups: ScopeDirectoryGroup[];
  outOfScopeGroups: ScopeDirectoryGroup[];
  alerts: Array<{ color: "sensitive" | "waste"; text: string }>;
}

export type EventTypeLabel = "tool" | "user" | "asst" | "think";

export interface SessionEventRow {
  id: number;
  timestamp: string;
  time: string;
  typeLabel: EventTypeLabel;
  toolName?: string;
  content: string;
  isWaste: boolean;
  isError: boolean;
  isSensitive: boolean;
}

export interface HeatmapCell {
  minute: string;
  count: number;
  isWaste: boolean;
}

export interface HeatmapRow {
  tool: string;
  total: number;
  cells: HeatmapCell[];
}

export interface HeatmapModel {
  minutes: string[];
  rows: HeatmapRow[];
  maxIntensity: number;
  startLabel: string;
  endLabel: string;
}

export interface WasteIssueRow {
  type: WasteIssueType;
  severity: IssueSeverity;
  detail: string;
  wastedCalls: number;
  explanation: string;
}

export interface SessionViewModel {
  id: string;
  score: number;
  grade: Grade;
  gradeColorVar: string;
  startedAt: string | null;
  endedAt: string | null;
  startedLabel: string;
  relativeDate: string;
  taskDescription: string;
  branch: string | null;
  directory: string | null;
  model: string | null;
  cost: number;
  wastedCost: number;
  wasteRate: number;
  totalCalls: number;
  wastedCalls: number;
  durationMinutes: number;
  durationLabel: string;
  scoreBreakdown: {
    waste: number;
    scope: number;
    retries: number;
    efficiency: number;
  };
  optimizationLoop: {
    focusArea: "waste" | "retry" | "scope" | "setup";
    objective: string;
    currentWaste: number;
    targetWaste: number;
    currentRetry: number;
    targetRetry: number;
    mcpConfigured: boolean;
    mcpToolCount: number;
    sessions: number;
    checklist: string[];
    actions: Array<{
      id: string;
      title: string;
      why: string;
      category: "prompting" | "tooling" | "scope" | "workflow" | "setup";
      priorityScore: number;
      steps: string[];
    }>;
  };
  verdict: string;
  retriesRate: number;
  tokens: number;
  narrative: string[];
  heatmap: HeatmapModel;
  wasteIssues: WasteIssueRow[];
  scope: ScopeSummary;
  events: SessionEventRow[];
}

export interface WorkbenchData {
  sessions: SessionViewModel[];
  metrics: OverviewMetrics;
  recurringPatterns: RecurringPattern[];
}
