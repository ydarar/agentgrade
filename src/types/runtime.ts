export interface RuntimeLatestAnalysis {
  filePath: string;
  modifiedAt: string;
  sessionId: string | null;
  grade: string | null;
  overallScore: number | null;
  wastePercentage: number | null;
  retryRate: number | null;
  endedAt: string | null;
}

export interface RuntimeStatus {
  projectPath: string;
  settingsPath: string;
  hookInstalled: boolean;
  totalHookCommands: number;
  mcpPath: string | null;
  mcpConfigured: boolean;
  mcpServerCount: number;
  mcpToolCount: number;
  analyses: {
    total: number;
    latest: RuntimeLatestAnalysis | null;
  };
  baselines: {
    total: number;
  };
}

export interface RuntimeStatusOptions {
  projectPath?: string;
  configPath?: string;
}

export interface LaunchWorkbenchOptions {
  projectPath?: string;
  host?: string;
  port?: number;
  open?: boolean;
  useMockData?: boolean;
  workbenchPath?: string;
}

export type DoctorCheckStatus = "pass" | "warn" | "fail";

export interface DoctorCheck {
  id: string;
  status: DoctorCheckStatus;
  message: string;
  recommendation: string | null;
}

export interface DoctorReport {
  projectPath: string;
  generatedAt: string;
  checks: DoctorCheck[];
  summary: {
    pass: number;
    warn: number;
    fail: number;
  };
  healthy: boolean;
}
