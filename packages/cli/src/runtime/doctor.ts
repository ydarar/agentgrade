import path from "node:path";
import { buildSetupSnapshot } from "../setup/index.js";
import type { DoctorCheck, DoctorReport, RuntimeStatusOptions } from "../types/index.js";
import { getAgentgradeStatus } from "./status.js";

function addCheck(checks: DoctorCheck[], check: DoctorCheck): void {
  checks.push(check);
}

function summarize(checks: DoctorCheck[]): { pass: number; warn: number; fail: number } {
  const summary = { pass: 0, warn: 0, fail: 0 };
  for (const check of checks) {
    if (check.status === "pass") {
      summary.pass += 1;
      continue;
    }
    if (check.status === "warn") {
      summary.warn += 1;
      continue;
    }
    summary.fail += 1;
  }
  return summary;
}

export async function runDoctor(options: RuntimeStatusOptions = {}): Promise<DoctorReport> {
  const projectPath = path.resolve(options.projectPath ?? process.cwd());
  const status = await getAgentgradeStatus({
    projectPath,
    configPath: options.configPath
  });
  const setup = await buildSetupSnapshot(projectPath, {
    settingsPath: options.configPath
  });

  const checks: DoctorCheck[] = [];

  addCheck(checks, {
    id: "hook-installed",
    status: status.hookInstalled ? "pass" : "fail",
    message: status.hookInstalled
      ? "Claude SessionEnd hook is installed for agentgrade."
      : "Claude SessionEnd hook is not installed.",
    recommendation: status.hookInstalled ? null : "Run `agentgrade init` to install the background hook."
  });

  addCheck(checks, {
    id: "analysis-output",
    status: status.analyses.total > 0 ? "pass" : "warn",
    message:
      status.analyses.total > 0
        ? `Found ${status.analyses.total} local analysis file(s).`
        : "No local analysis output found in .agentgrade/sessions yet.",
    recommendation:
      status.analyses.total > 0
        ? null
        : "Run at least one Claude session after installing hooks to generate analysis."
  });

  addCheck(checks, {
    id: "claude-md",
    status: setup.claudeMd.exists ? "pass" : "warn",
    message: setup.claudeMd.exists
      ? `CLAUDE.md detected (${setup.claudeMd.lineCount} lines).`
      : "CLAUDE.md is missing in the project root.",
    recommendation:
      setup.claudeMd.exists
        ? null
        : "Add CLAUDE.md with scope boundaries, workflow rules, and testing expectations."
  });

  addCheck(checks, {
    id: "scope-rules",
    status: !setup.claudeMd.exists || setup.claudeMd.hasScopeRules ? "pass" : "warn",
    message: setup.claudeMd.hasScopeRules
      ? "CLAUDE.md includes scope or boundary guidance."
      : "CLAUDE.md does not appear to include scope boundaries.",
    recommendation:
      setup.claudeMd.hasScopeRules
        ? null
        : "Add clear allowed directories/files to reduce out-of-scope edits."
  });

  addCheck(checks, {
    id: "testing-rules",
    status: !setup.claudeMd.exists || setup.claudeMd.hasTestingRules ? "pass" : "warn",
    message: setup.claudeMd.hasTestingRules
      ? "CLAUDE.md includes testing/verification guidance."
      : "CLAUDE.md does not appear to include testing requirements.",
    recommendation:
      setup.claudeMd.hasTestingRules
        ? null
        : "Add explicit testing gates (test commands, typecheck, and failure policy)."
  });

  addCheck(checks, {
    id: "mcp-surface",
    status: status.mcpConfigured ? "pass" : "warn",
    message: status.mcpConfigured
      ? `MCP is configured (${status.mcpServerCount} server(s), ${status.mcpToolCount} tool(s)).`
      : "No active MCP tool surface detected for this project.",
    recommendation:
      status.mcpConfigured
        ? null
        : "Configure MCP tools only if needed, and keep the tool set minimal/least-privilege."
  });

  const latest = status.analyses.latest;
  if (latest && (latest.grade === "D" || latest.grade === "F")) {
    addCheck(checks, {
      id: "latest-grade",
      status: "warn",
      message: `Latest session grade is ${latest.grade} (${latest.overallScore ?? "n/a"}).`,
      recommendation: "Inspect waste/retry/scope sections and fix the highest-confidence issue first."
    });
  } else if (latest) {
    addCheck(checks, {
      id: "latest-grade",
      status: "pass",
      message: `Latest session grade is ${latest.grade ?? "unknown"} (${latest.overallScore ?? "n/a"}).`,
      recommendation: null
    });
  } else {
    addCheck(checks, {
      id: "latest-grade",
      status: "warn",
      message: "No latest session grade is available yet.",
      recommendation: "Run a session and let the hook produce at least one analysis file."
    });
  }

  const summary = summarize(checks);

  return {
    projectPath,
    generatedAt: new Date().toISOString(),
    checks,
    summary,
    healthy: summary.fail === 0
  };
}
