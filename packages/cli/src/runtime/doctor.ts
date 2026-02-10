import path from "node:path";
import { buildSetupSnapshot } from "../setup/index.js";
import type { ByokProvider, DoctorCheck, DoctorOptions, DoctorReport } from "../types/index.js";
import { loadByokEnvironment, resolveByokConfig } from "../byok/index.js";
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

interface ProviderConnectivityResult {
  provider: ByokProvider;
  ok: boolean;
  statusCode: number | null;
  detail: string | null;
}

function sanitizeDetail(value: string): string {
  return value.replace(/\s+/g, " ").trim();
}

async function readFailureDetail(response: Response): Promise<string | null> {
  try {
    const text = await response.text();
    if (!text || text.trim().length === 0) {
      return null;
    }
    return sanitizeDetail(text).slice(0, 240);
  } catch {
    return null;
  }
}

async function fetchWithTimeout(url: string, init: RequestInit, timeoutMs = 10_000): Promise<Response> {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetch(url, {
      ...init,
      signal: controller.signal
    });
  } finally {
    clearTimeout(timeout);
  }
}

async function checkOpenAiConnectivity(apiKey: string): Promise<ProviderConnectivityResult> {
  try {
    const response = await fetchWithTimeout("https://api.openai.com/v1/models?limit=1", {
      method: "GET",
      headers: {
        authorization: `Bearer ${apiKey}`
      }
    });
    if (response.ok) {
      return {
        provider: "openai",
        ok: true,
        statusCode: response.status,
        detail: null
      };
    }
    return {
      provider: "openai",
      ok: false,
      statusCode: response.status,
      detail: await readFailureDetail(response)
    };
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    return {
      provider: "openai",
      ok: false,
      statusCode: null,
      detail: sanitizeDetail(message)
    };
  }
}

async function checkAnthropicConnectivity(apiKey: string): Promise<ProviderConnectivityResult> {
  try {
    const response = await fetchWithTimeout("https://api.anthropic.com/v1/models?limit=1", {
      method: "GET",
      headers: {
        "x-api-key": apiKey,
        "anthropic-version": "2023-06-01"
      }
    });
    if (response.ok) {
      return {
        provider: "anthropic",
        ok: true,
        statusCode: response.status,
        detail: null
      };
    }
    return {
      provider: "anthropic",
      ok: false,
      statusCode: response.status,
      detail: await readFailureDetail(response)
    };
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    return {
      provider: "anthropic",
      ok: false,
      statusCode: null,
      detail: sanitizeDetail(message)
    };
  }
}

async function checkProviderConnectivity(provider: ByokProvider, apiKey: string): Promise<ProviderConnectivityResult> {
  if (provider === "openai") {
    return checkOpenAiConnectivity(apiKey);
  }
  return checkAnthropicConnectivity(apiKey);
}

function formatConnectivityMessage(result: ProviderConnectivityResult): string {
  if (result.ok) {
    return `${result.provider} provider key validated with live API check.`;
  }
  if (result.statusCode !== null) {
    return `${result.provider} provider connectivity failed (HTTP ${result.statusCode}).`;
  }
  return `${result.provider} provider connectivity failed before receiving a response.`;
}

function formatConnectivityRecommendation(result: ProviderConnectivityResult): string | null {
  if (result.ok) {
    return null;
  }
  const base = `Update the ${result.provider} key with \`agentgrade init --set-api --provider ${result.provider}\`, then re-run \`agentgrade doctor --online\`.`;
  if (result.detail && result.detail.length > 0) {
    return `${base} Detail: ${result.detail}`;
  }
  return base;
}

export async function runDoctor(options: DoctorOptions = {}): Promise<DoctorReport> {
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

  addCheck(checks, {
    id: "byok-key-present",
    status: status.byok.available ? "pass" : "warn",
    message: status.byok.available
      ? "BYOK API key detected for at least one provider."
      : "No BYOK API key detected for OpenAI or Anthropic.",
    recommendation: status.byok.available
      ? null
      : "Run `agentgrade init --set-api` to save a provider key locally, or set AGENTGRADE_OPENAI_API_KEY / AGENTGRADE_ANTHROPIC_API_KEY."
  });

  addCheck(checks, {
    id: "byok-provider-health",
    status: status.byok.defaultProvider ? "pass" : "warn",
    message: status.byok.defaultProvider
      ? `Default BYOK provider is ${status.byok.defaultProvider} (${status.byok.providers[status.byok.defaultProvider].model}).`
      : "No default BYOK provider is available because no provider key was detected.",
    recommendation: status.byok.defaultProvider
      ? null
      : "Configure one provider key with `agentgrade init --set-api`."
  });

  if (options.online) {
    const env = await loadByokEnvironment(projectPath);
    const providerConfigs = [
      resolveByokConfig({ provider: "anthropic", env }),
      resolveByokConfig({ provider: "openai", env })
    ];
    const availableProviders: Array<{ provider: ByokProvider; apiKey: string }> = [];
    for (const providerConfig of providerConfigs) {
      if (!providerConfig.provider || !providerConfig.apiKey) {
        continue;
      }
      availableProviders.push({
        provider: providerConfig.provider,
        apiKey: providerConfig.apiKey
      });
    }

    if (availableProviders.length === 0) {
      addCheck(checks, {
        id: "byok-provider-online",
        status: "warn",
        message: "Online BYOK provider check skipped because no provider key is configured.",
        recommendation: "Configure a provider key with `agentgrade init --set-api` and re-run with `--online`."
      });
    } else {
      for (const providerConfig of availableProviders) {
        const connectivity = await checkProviderConnectivity(providerConfig.provider, providerConfig.apiKey);
        addCheck(checks, {
          id: `byok-provider-online-${providerConfig.provider}`,
          status: connectivity.ok ? "pass" : "fail",
          message: formatConnectivityMessage(connectivity),
          recommendation: formatConnectivityRecommendation(connectivity)
        });
      }
    }
  }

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

  if (latest && latest.byokRecommendationCount !== null) {
    addCheck(checks, {
      id: "byok-recommendations-ready",
      status: latest.byokRecommendationCount > 0 ? "pass" : "warn",
      message:
        latest.byokRecommendationCount > 0
          ? `Latest analysis includes ${latest.byokRecommendationCount} BYOK recommendation(s).`
          : "Latest analysis did not include BYOK recommendations.",
      recommendation:
        latest.byokRecommendationCount > 0
          ? null
          : "Run another Claude session after `agentgrade init`; the SessionEnd hook writes recommendations automatically."
    });
  } else {
    addCheck(checks, {
      id: "byok-recommendations-ready",
      status: "warn",
      message: "No BYOK recommendation artifact was found in the latest analysis.",
      recommendation: "Run a Claude session so the SessionEnd hook can generate recommendations."
    });
  }

  if (latest && typeof latest.byokConfidence === "number") {
    addCheck(checks, {
      id: "byok-inference-confidence",
      status: latest.byokConfidence >= 0.65 ? "pass" : "warn",
      message: `Latest BYOK inference confidence: ${latest.byokConfidence.toFixed(2)}.`,
      recommendation:
        latest.byokConfidence >= 0.65
          ? null
          : "Confidence is low; collect more representative sessions and run a concrete task transcript."
    });
  } else {
    addCheck(checks, {
      id: "byok-inference-confidence",
      status: "warn",
      message: "BYOK inference confidence is not available yet.",
      recommendation: "Run a Claude session to generate an analysis with confidence-scored project inference."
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
