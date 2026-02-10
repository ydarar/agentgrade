import type {
  CapabilityGap,
  ProjectInference,
  RecommendedMcp,
  RegistryMcpEntry
} from "../types/index.js";
import type { ValidatedByokDraft, ValidatedRecommendationIntent } from "./validate.js";

const LOW_CONFIDENCE_THRESHOLD = 0.65;

function tokenize(value: string): string[] {
  return value
    .toLowerCase()
    .split(/[^a-z0-9]+/g)
    .map((part) => part.trim())
    .filter((part) => part.length > 0);
}

function includesAny(haystack: string, needles: string[]): boolean {
  const text = haystack.toLowerCase();
  return needles.some((needle) => needle.length > 0 && text.includes(needle));
}

function entryText(entry: RegistryMcpEntry): string {
  return [entry.registryId, entry.name, entry.description, ...entry.tags, ...entry.capabilities].join(" ").toLowerCase();
}

function scoreEntry(intent: ValidatedRecommendationIntent, entry: RegistryMcpEntry): number {
  const tokens = [...tokenize(intent.name), ...tokenize(intent.capability), ...tokenize(intent.reason)];
  const text = entryText(entry);
  let score = 0;
  if (includesAny(entry.name.toLowerCase(), tokens)) {
    score += 6;
  }
  if (includesAny(entry.registryId.toLowerCase(), tokens)) {
    score += 5;
  }
  if (includesAny(entry.description.toLowerCase(), tokens)) {
    score += 3;
  }
  if (includesAny(entry.capabilities.join(" "), tokens)) {
    score += 4;
  }
  if (includesAny(entry.tags.join(" "), tokens)) {
    score += 2;
  }
  return score;
}

function toCapabilityGap(gaps: ValidatedByokDraft["capabilityGaps"]): CapabilityGap[] {
  return gaps.map((gap) => ({
    capability: gap.capability,
    reason: gap.reason,
    severity: gap.severity
  }));
}

function normalizeRecommendation(intent: ValidatedRecommendationIntent, entry: RegistryMcpEntry): RecommendedMcp {
  return {
    registryId: entry.registryId,
    name: entry.name,
    tier: intent.tier,
    reason: intent.reason,
    expectedImpact: intent.expectedImpact,
    confidence: Number(intent.confidence.toFixed(2)),
    capabilities: entry.capabilities.length > 0 ? entry.capabilities : [intent.capability.toLowerCase()],
    riskLevel: intent.riskLevel,
    sourceUrl: entry.sourceUrl
  };
}

function tierPriority(tier: ValidatedRecommendationIntent["tier"]): number {
  if (tier === "core") {
    return 0;
  }
  if (tier === "high_leverage") {
    return 1;
  }
  return 2;
}

export interface BuiltRecommendations {
  projectInference: ProjectInference;
  capabilityGaps: CapabilityGap[];
  core: RecommendedMcp[];
  highLeverage: RecommendedMcp[];
  optional: RecommendedMcp[];
  missingCapabilities: string[];
  suppressedDueToLowConfidence: boolean;
}

export function buildRecommendationsFromDraft(
  draft: ValidatedByokDraft,
  registryEntries: RegistryMcpEntry[]
): BuiltRecommendations {
  const sortedIntents = [...draft.recommendationIntents].sort((left, right) => {
    const tierDiff = tierPriority(left.tier) - tierPriority(right.tier);
    if (tierDiff !== 0) {
      return tierDiff;
    }
    return right.expectedImpact - left.expectedImpact;
  });
  const usedEntryIds = new Set<string>();
  const recommendations: RecommendedMcp[] = [];
  const missingCapabilities = new Set<string>();

  for (const intent of sortedIntents) {
    let bestEntry: RegistryMcpEntry | null = null;
    let bestScore = 0;
    for (const entry of registryEntries) {
      if (usedEntryIds.has(entry.registryId)) {
        continue;
      }
      const score = scoreEntry(intent, entry);
      if (score > bestScore) {
        bestScore = score;
        bestEntry = entry;
      }
    }
    if (!bestEntry || bestScore <= 0) {
      missingCapabilities.add(intent.capability.toLowerCase());
      continue;
    }
    usedEntryIds.add(bestEntry.registryId);
    recommendations.push(normalizeRecommendation(intent, bestEntry));
  }

  const confidenceSuppressed = draft.confidence < LOW_CONFIDENCE_THRESHOLD;
  const core = recommendations.filter((recommendation) => recommendation.tier === "core");
  const highLeverage = confidenceSuppressed
    ? []
    : recommendations.filter((recommendation) => recommendation.tier === "high_leverage");
  const optional = confidenceSuppressed
    ? []
    : recommendations.filter((recommendation) => recommendation.tier === "optional");

  return {
    projectInference: {
      archetype: draft.archetype,
      confidence: draft.confidence,
      signals: draft.signals,
      ambiguities: draft.ambiguities
    },
    capabilityGaps: toCapabilityGap(draft.capabilityGaps),
    core,
    highLeverage,
    optional,
    missingCapabilities: [...missingCapabilities].slice(0, 20),
    suppressedDueToLowConfidence: confidenceSuppressed
  };
}

