import path from "node:path";
import type {
  ByokProvider,
  ByokRecommendationSet,
  ParsedSession,
  RegistryMcpEntry,
  SessionAnalysisResult,
  SetupSnapshot
} from "../types/index.js";
import { buildSetupSnapshot } from "../setup/index.js";
import { buildMcpPatchPlan, writeMcpPatchPlan } from "./patch.js";
import { resolveByokConfig } from "./config.js";
import { collectByokFeatureSummary } from "./features.js";
import { requestByokDraft } from "./llm.js";
import { fetchRegistryCatalog } from "./registry.js";
import { buildRecommendationsFromDraft } from "./recommend.js";
import { validateByokDraftResponse } from "./validate.js";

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

export async function runByokIntelligence(
  options: RunByokIntelligenceOptions
): Promise<RunByokIntelligenceResult> {
  const projectPath = path.resolve(options.projectPath);
  const resolvedConfig = resolveByokConfig({
    provider: options.provider,
    model: options.model
  });
  const warnings: string[] = [];

  if (options.signal?.aborted) {
    throw new Error("BYOK analysis aborted.");
  }

  if (!resolvedConfig.provider || !resolvedConfig.apiKey || !resolvedConfig.model) {
    warnings.push(
      "No usable BYOK provider key found. Set AGENTGRADE_OPENAI_API_KEY or AGENTGRADE_ANTHROPIC_API_KEY."
    );
    return {
      recommendation: null,
      provider: resolvedConfig.provider,
      model: resolvedConfig.model,
      keyPresent: false,
      patchApplied: false,
      patchPath: null,
      warnings
    };
  }

  const setupSnapshot =
    options.setupSnapshot ?? (await buildSetupSnapshot(projectPath));

  const featureSummary = await collectByokFeatureSummary({
    projectPath,
    setupSnapshot,
    parsedSession: options.parsedSession ?? null,
    analysis: options.analysis ?? null
  });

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

  let draft;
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
    degradedReason: registryEntries.length === 0 ? "Registry catalog unavailable or empty." : null,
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
    keyPresent: true,
    patchApplied,
    patchPath,
    warnings
  };
}
