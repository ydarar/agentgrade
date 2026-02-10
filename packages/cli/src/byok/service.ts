import path from "node:path";
import type {
  ByokProvider,
  ByokRecommendationSet,
  ParsedSession,
  ProjectArchetype,
  RegistryMcpEntry,
  SessionAnalysisResult,
  SetupSnapshot
} from "../types/index.js";
import { buildSetupSnapshot } from "../setup/index.js";
import { buildMcpPatchPlan, writeMcpPatchPlan } from "./patch.js";
import { resolveByokConfig } from "./config.js";
import { collectByokFeatureSummary } from "./features.js";
import type { ByokFeatureSummary } from "./features.js";
import { requestByokDraft } from "./llm.js";
import { loadByokEnvironment } from "./project-env.js";
import { fetchRegistryCatalog } from "./registry.js";
import { buildRecommendationsFromDraft } from "./recommend.js";
import { validateByokDraftResponse } from "./validate.js";
import type { ValidatedByokDraft, ValidatedRecommendationIntent } from "./validate.js";

function recommendationCount(recommendation: ByokRecommendationSet | null): number {
  if (!recommendation) {
    return 0;
  }
  return recommendation.core.length + recommendation.highLeverage.length + recommendation.optional.length;
}

function unknownRecommendation(
  options: {
    provider: ByokProvider | null;
    model: string | null;
    degradedReason: string;
  },
  patchTargetPath: string
): ByokRecommendationSet {
  return {
    generatedAt: new Date().toISOString(),
    provider: options.provider,
    model: options.model,
    registrySource: "unavailable",
    projectInference: {
      archetype: "unknown",
      confidence: 0,
      signals: [],
      ambiguities: ["No validated BYOK inference was available."]
    },
    capabilityGaps: [],
    core: [],
    highLeverage: [],
    optional: [],
    suppressedDueToLowConfidence: true,
    missingCapabilities: [],
    degradedReason: options.degradedReason,
    configPatchPreview: {
      targetPath: patchTargetPath,
      operations: []
    }
  };
}

export interface RunByokIntelligenceOptions {
  projectPath: string;
  provider?: ByokProvider;
  model?: string;
  env?: NodeJS.ProcessEnv;
  setupSnapshot?: SetupSnapshot | null;
  parsedSession?: ParsedSession | null;
  analysis?: SessionAnalysisResult | null;
  writePatch?: boolean;
  signal?: AbortSignal;
}

export interface RunByokIntelligenceResult {
  recommendation: ByokRecommendationSet | null;
  provider: ByokProvider | null;
  model: string | null;
  keyPresent: boolean;
  patchApplied: boolean;
  patchPath: string | null;
  warnings: string[];
}

function clamp(value: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, value));
}

function confidenceForHeuristic(input: {
  hints: string[];
  hasTranscript: boolean;
  mcpToolCount: number;
  ambiguities: string[];
}): number {
  let confidence = input.hints.length > 0 ? 0.56 : 0.34;
  if (input.hasTranscript) {
    confidence += 0.08;
  }
  if (input.mcpToolCount >= 3) {
    confidence += 0.05;
  }
  if (input.ambiguities.length > 0) {
    confidence -= 0.08;
  }
  return Number(clamp(confidence, 0.2, 0.75).toFixed(2));
}

function inferHeuristicArchetype(features: ByokFeatureSummary): {
  archetype: ProjectArchetype;
  confidence: number;
  ambiguities: string[];
} {
  const hints = features.codebase.archetypeHints;
  const ambiguities: string[] = [];
  if (hints.length === 0) {
    ambiguities.push("No strong codebase archetype hints were detected.");
  }
  if (hints.length > 1) {
    ambiguities.push(`Multiple archetype hints detected (${hints.join(", ")}).`);
  }

  const archetype = (hints[0] as ProjectArchetype | undefined) ?? "unknown";
  const confidence = confidenceForHeuristic({
    hints,
    hasTranscript: features.transcript.available,
    mcpToolCount: features.setup.mcpToolCount,
    ambiguities
  });
  return {
    archetype,
    confidence,
    ambiguities
  };
}

function heuristicCapabilityGaps(features: ByokFeatureSummary): ValidatedByokDraft["capabilityGaps"] {
  const gaps = [];
  if (features.setup.mcpToolCount < 2) {
    gaps.push({
      capability: "code_read_search",
      reason: "Current MCP setup has limited code navigation/read capabilities.",
      severity: "high" as const
    });
  }
  if ((features.metrics.retryRate ?? 0) >= 6) {
    gaps.push({
      capability: "test_run_debug",
      reason: "Retry rate is elevated; better test/debug tooling can reduce churn.",
      severity: "high" as const
    });
  }
  if ((features.metrics.wastePercentage ?? 0) >= 20) {
    gaps.push({
      capability: "code_edit_refactor",
      reason: "Waste percentage is elevated; stronger edit/refactor tooling may improve convergence.",
      severity: "medium" as const
    });
  }
  if (features.codebase.archetypeHints.includes("infra_devops")) {
    gaps.push({
      capability: "infra_cloud_ops",
      reason: "Infra projects benefit from explicit deployment/infra MCP integrations.",
      severity: "medium" as const
    });
  }
  if (gaps.length === 0) {
    gaps.push({
      capability: "test_run_debug",
      reason: "A baseline test/debug capability is recommended for reliable task completion.",
      severity: "low" as const
    });
  }
  return gaps;
}

function heuristicIntents(archetype: ProjectArchetype): ValidatedRecommendationIntent[] {
  const base: ValidatedRecommendationIntent[] = [
    {
      name: "filesystem",
      capability: "code_read_search",
      tier: "core",
      reason: "Baseline file read/search capability for any code project.",
      expectedImpact: 8,
      confidence: 0.68,
      riskLevel: "low"
    },
    {
      name: "test runner",
      capability: "test_run_debug",
      tier: "high_leverage",
      reason: "Automated test loop helps reduce retries and failed iterations.",
      expectedImpact: 8,
      confidence: 0.66,
      riskLevel: "low"
    }
  ];

  if (archetype === "web_app" || archetype === "api_service") {
    base.push({
      name: "http",
      capability: "api_http_inspect",
      tier: "high_leverage",
      reason: "API/web projects benefit from request inspection and endpoint tooling.",
      expectedImpact: 7,
      confidence: 0.63,
      riskLevel: "medium"
    });
  } else if (archetype === "data_ml") {
    base.push({
      name: "python",
      capability: "db_data_ops",
      tier: "optional",
      reason: "Data workflows often need data and notebook oriented tooling.",
      expectedImpact: 6,
      confidence: 0.58,
      riskLevel: "medium"
    });
  } else if (archetype === "infra_devops") {
    base.push({
      name: "docker",
      capability: "infra_cloud_ops",
      tier: "high_leverage",
      reason: "Infra workflows benefit from container/cloud execution tools.",
      expectedImpact: 7,
      confidence: 0.62,
      riskLevel: "medium"
    });
  }

  return base;
}

function buildHeuristicDraft(features: ByokFeatureSummary): ValidatedByokDraft {
  const inferred = inferHeuristicArchetype(features);
  const signals = [];
  if (features.codebase.frameworks.length > 0) {
    signals.push({
      source: "codebase" as const,
      feature: `frameworks:${features.codebase.frameworks.slice(0, 4).join(",")}`,
      weight: 0.62
    });
  }
  if (features.codebase.languages.length > 0) {
    signals.push({
      source: "codebase" as const,
      feature: `languages:${features.codebase.languages.slice(0, 4).join(",")}`,
      weight: 0.44
    });
  }
  if (features.transcript.available && features.transcript.initialPrompt.length > 0) {
    signals.push({
      source: "transcript" as const,
      feature: `initial_prompt:${features.transcript.initialPrompt.slice(0, 120)}`,
      weight: 0.38
    });
  }
  signals.push({
    source: "setup" as const,
    feature: `mcp_tool_count:${features.setup.mcpToolCount}`,
    weight: 0.3
  });

  return {
    archetype: inferred.archetype,
    confidence: inferred.confidence,
    ambiguities: inferred.ambiguities,
    signals,
    capabilityGaps: heuristicCapabilityGaps(features),
    recommendationIntents: heuristicIntents(inferred.archetype)
  };
}

export async function runByokIntelligence(
  options: RunByokIntelligenceOptions
): Promise<RunByokIntelligenceResult> {
  const projectPath = path.resolve(options.projectPath);
  const env = await loadByokEnvironment(projectPath, options.env);
  const resolvedConfig = resolveByokConfig({
    provider: options.provider,
    model: options.model,
    env
  });
  const warnings: string[] = [];

  if (options.signal?.aborted) {
    throw new Error("BYOK analysis aborted.");
  }

  const setupSnapshot =
    options.setupSnapshot ?? (await buildSetupSnapshot(projectPath));

  const featureSummary = await collectByokFeatureSummary({
    projectPath,
    setupSnapshot,
    parsedSession: options.parsedSession ?? null,
    analysis: options.analysis ?? null
  });

  const keyPresent = !!(resolvedConfig.provider && resolvedConfig.apiKey && resolvedConfig.model);
  let draft: ValidatedByokDraft;
  let heuristicMode = false;
  if (!keyPresent) {
    heuristicMode = true;
    warnings.push(
      "No BYOK provider key detected. Using heuristic recommendation mode. Add a key for higher-confidence LLM analysis."
    );
    draft = buildHeuristicDraft(featureSummary);
  } else {
    let draftText: string;
    try {
      draftText = await requestByokDraft(resolvedConfig, featureSummary, options.signal);
    } catch (error) {
      const message = error instanceof Error ? error.message : "Unknown BYOK model error.";
      warnings.push(`Model request failed: ${message}`);
      const targetPath = setupSnapshot.mcp.path ?? path.join(projectPath, ".mcp.json");
      return {
        recommendation: unknownRecommendation(
          {
            provider: resolvedConfig.provider,
            model: resolvedConfig.model,
            degradedReason: "BYOK model call failed."
          },
          targetPath
        ),
        provider: resolvedConfig.provider,
        model: resolvedConfig.model,
        keyPresent: true,
        patchApplied: false,
        patchPath: null,
        warnings
      };
    }

    try {
      draft = validateByokDraftResponse(draftText);
    } catch (error) {
      const message = error instanceof Error ? error.message : "Invalid BYOK output.";
      warnings.push(`Model output validation failed: ${message}`);
      const targetPath = setupSnapshot.mcp.path ?? path.join(projectPath, ".mcp.json");
      return {
        recommendation: unknownRecommendation(
          {
            provider: resolvedConfig.provider,
            model: resolvedConfig.model,
            degradedReason: "BYOK model output was invalid."
          },
          targetPath
        ),
        provider: resolvedConfig.provider,
        model: resolvedConfig.model,
        keyPresent: true,
        patchApplied: false,
        patchPath: null,
        warnings
      };
    }
  }

  let catalogSource = "unavailable";
  let registryEntries: RegistryMcpEntry[] = [];
  try {
    const catalog = await fetchRegistryCatalog(options.signal);
    catalogSource = catalog.source;
    registryEntries = catalog.entries;
  } catch (error) {
    const message = error instanceof Error ? error.message : "Unable to read MCP registry.";
    warnings.push(`MCP registry fetch failed: ${message}`);
  }

  const built = buildRecommendationsFromDraft(draft, registryEntries);
  const patchPlan = await buildMcpPatchPlan({
    projectPath,
    setupSnapshot,
    recommendations: {
      core: built.core,
      highLeverage: built.highLeverage,
      optional: built.optional
    }
  });

  const recommendation: ByokRecommendationSet = {
    generatedAt: new Date().toISOString(),
    provider: resolvedConfig.provider,
    model: resolvedConfig.model,
    registrySource: catalogSource,
    projectInference: built.projectInference,
    capabilityGaps: built.capabilityGaps,
    core: built.core,
    highLeverage: built.highLeverage,
    optional: built.optional,
    suppressedDueToLowConfidence: built.suppressedDueToLowConfidence,
    missingCapabilities: built.missingCapabilities,
    degradedReason:
      registryEntries.length === 0
        ? "Registry catalog unavailable or empty."
        : heuristicMode
          ? "Heuristic recommendation mode is active because no BYOK key is configured."
          : null,
    configPatchPreview: patchPlan.preview
  };

  let patchApplied = false;
  let patchPath: string | null = null;
  if (options.writePatch && patchPlan.preview.operations.some((operation) => operation.op !== "noop")) {
    await writeMcpPatchPlan(patchPlan);
    patchApplied = true;
    patchPath = patchPlan.preview.targetPath;
  }

  if (recommendationCount(recommendation) === 0 && !recommendation.degradedReason) {
    recommendation.degradedReason = "No registry entries matched model recommendation intents.";
  }

  return {
    recommendation,
    provider: resolvedConfig.provider,
    model: resolvedConfig.model,
    keyPresent,
    patchApplied,
    patchPath,
    warnings
  };
}
