import type {
  CapabilityGapSeverity,
  InferenceSignal,
  InferenceSignalSource,
  McpRiskLevel,
  ProjectArchetype,
  RecommendationTier
} from "../types/index.js";

const ARCHETYPES: ProjectArchetype[] = [
  "web_app",
  "api_service",
  "mobile_app",
  "data_ml",
  "cli_library",
  "infra_devops",
  "unknown"
];
const SIGNAL_SOURCES: InferenceSignalSource[] = ["codebase", "transcript", "setup"];
const SEVERITIES: CapabilityGapSeverity[] = ["low", "medium", "high"];
const TIERS: RecommendationTier[] = ["core", "high_leverage", "optional"];
const RISK_LEVELS: McpRiskLevel[] = ["low", "medium", "high"];

function isObject(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function asString(value: unknown): string | null {
  return typeof value === "string" && value.trim().length > 0 ? value.trim() : null;
}

function asNumber(value: unknown): number | null {
  return typeof value === "number" && Number.isFinite(value) ? value : null;
}

function clamp(value: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, value));
}

function extractJsonObject(raw: string): string {
  const trimmed = raw.trim();
  if (trimmed.startsWith("{") && trimmed.endsWith("}")) {
    return trimmed;
  }
  const codeFenceMatch = trimmed.match(/```(?:json)?\s*([\s\S]*?)```/i);
  const candidate = codeFenceMatch?.[1]?.trim();
  if (candidate && candidate.startsWith("{") && candidate.endsWith("}")) {
    return candidate;
  }
  const first = trimmed.indexOf("{");
  const last = trimmed.lastIndexOf("}");
  if (first >= 0 && last > first) {
    return trimmed.slice(first, last + 1);
  }
  return trimmed;
}

function parseSignalArray(value: unknown): InferenceSignal[] {
  if (!Array.isArray(value)) {
    return [];
  }
  const result: InferenceSignal[] = [];
  for (const entry of value.slice(0, 20)) {
    if (!isObject(entry)) {
      continue;
    }
    const source = asString(entry.source);
    if (!source || !SIGNAL_SOURCES.includes(source as InferenceSignalSource)) {
      continue;
    }
    const feature = asString(entry.feature);
    if (!feature) {
      continue;
    }
    const weightValue = asNumber(entry.weight) ?? 0;
    const evidenceRefs =
      Array.isArray(entry.evidenceRefs) && entry.evidenceRefs.every((ref) => typeof ref === "number")
        ? (entry.evidenceRefs as number[]).slice(0, 20)
        : undefined;
    result.push({
      source: source as InferenceSignalSource,
      feature,
      weight: Number(clamp(weightValue, 0, 1).toFixed(2)),
      evidenceRefs
    });
  }
  return result;
}

export interface ValidatedCapabilityGap {
  capability: string;
  reason: string;
  severity: CapabilityGapSeverity;
}

export interface ValidatedRecommendationIntent {
  name: string;
  capability: string;
  tier: RecommendationTier;
  reason: string;
  expectedImpact: number;
  confidence: number;
  riskLevel: McpRiskLevel;
}

export interface ValidatedByokDraft {
  archetype: ProjectArchetype;
  confidence: number;
  ambiguities: string[];
  signals: InferenceSignal[];
  capabilityGaps: ValidatedCapabilityGap[];
  recommendationIntents: ValidatedRecommendationIntent[];
}

export function validateByokDraftResponse(raw: string): ValidatedByokDraft {
  const jsonText = extractJsonObject(raw);
  let parsed: unknown;
  try {
    parsed = JSON.parse(jsonText) as unknown;
  } catch {
    throw new Error("BYOK model output was not valid JSON.");
  }
  if (!isObject(parsed)) {
    throw new Error("BYOK model output was not an object.");
  }

  const archetypeValue = asString(parsed.archetype);
  const archetype: ProjectArchetype =
    archetypeValue && ARCHETYPES.includes(archetypeValue as ProjectArchetype)
      ? (archetypeValue as ProjectArchetype)
      : "unknown";
  const confidence = Number(clamp(asNumber(parsed.confidence) ?? 0, 0, 1).toFixed(2));
  const ambiguities = Array.isArray(parsed.ambiguities)
    ? parsed.ambiguities
        .filter((value): value is string => typeof value === "string")
        .map((value) => value.trim())
        .filter((value) => value.length > 0)
        .slice(0, 20)
    : [];
  const signals = parseSignalArray(parsed.signals);

  const capabilityGaps: ValidatedCapabilityGap[] = [];
  if (Array.isArray(parsed.capabilityGaps)) {
    for (const gap of parsed.capabilityGaps.slice(0, 20)) {
      if (!isObject(gap)) {
        continue;
      }
      const capability = asString(gap.capability);
      const reason = asString(gap.reason);
      const severityValue = asString(gap.severity);
      const severity: CapabilityGapSeverity =
        severityValue && SEVERITIES.includes(severityValue as CapabilityGapSeverity)
          ? (severityValue as CapabilityGapSeverity)
          : "medium";
      if (!capability || !reason) {
        continue;
      }
      capabilityGaps.push({
        capability,
        reason,
        severity
      });
    }
  }

  const recommendationIntents: ValidatedRecommendationIntent[] = [];
  if (Array.isArray(parsed.recommendationIntents)) {
    for (const intent of parsed.recommendationIntents.slice(0, 40)) {
      if (!isObject(intent)) {
        continue;
      }
      const name = asString(intent.name);
      const capability = asString(intent.capability);
      const reason = asString(intent.reason);
      if (!name || !capability || !reason) {
        continue;
      }
      const tierValue = asString(intent.tier);
      const tier: RecommendationTier =
        tierValue && TIERS.includes(tierValue as RecommendationTier) ? (tierValue as RecommendationTier) : "optional";
      const impact = asNumber(intent.expectedImpact) ?? 5;
      const confidenceValue = asNumber(intent.confidence) ?? 0.5;
      const riskLevelValue = asString(intent.riskLevel);
      const riskLevel: McpRiskLevel =
        riskLevelValue && RISK_LEVELS.includes(riskLevelValue as McpRiskLevel)
          ? (riskLevelValue as McpRiskLevel)
          : "medium";

      recommendationIntents.push({
        name,
        capability,
        tier,
        reason,
        expectedImpact: Math.round(clamp(impact, 1, 10)),
        confidence: Number(clamp(confidenceValue, 0, 1).toFixed(2)),
        riskLevel
      });
    }
  }

  return {
    archetype,
    confidence,
    ambiguities,
    signals,
    capabilityGaps,
    recommendationIntents
  };
}

