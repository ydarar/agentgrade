/**
 * semantic-judge.mjs
 *
 * Semantic scoring lane for agentgrade.
 *
 * Design:
 * - Embedded runtime first: semantic output is supplied by the active agent runtime
 *   (Codex/Claude) as structured JSON.
 * - No external model/API setup required.
 * - Heuristic fallback is always available and schema-valid.
 */

const SEMANTIC_DIMENSIONS = [
  "promptWorkflowQuality",
  "environmentFit",
  "instructionQuality",
  "decisionQuality",
];

function clamp(value, min, max) {
  return Math.max(min, Math.min(max, value));
}

function round1(value) {
  return Math.round(value * 10) / 10;
}

function round2(value) {
  return Math.round(value * 100) / 100;
}

function safeArray(value) {
  return Array.isArray(value) ? value : [];
}

function safeNumber(value) {
  return Number.isFinite(value) ? value : 0;
}

function safeString(value) {
  return typeof value === "string" ? value : "";
}

function compactPolicyText(policyFiles) {
  return safeArray(policyFiles)
    .map((f) => {
      const name = safeString(f?.name) || "unknown";
      const snippet = safeString(f?.snippet).slice(0, 500);
      return `${name}: ${snippet}`;
    })
    .join("\n")
    .toLowerCase();
}

function keywordCoverage(policyText, keywordGroups) {
  let hit = 0;
  for (const group of keywordGroups) {
    if (group.some((term) => policyText.includes(term))) hit++;
  }
  return keywordGroups.length > 0 ? hit / keywordGroups.length : 0;
}

function pickSessionCitation(evidence, predicate) {
  const sessions = safeArray(evidence?.sessions);
  for (const session of sessions) {
    if (predicate(session)) {
      return {
        sourceType: "session",
        ref: safeString(session?.path) || "session:unknown",
        signal: `tools=${safeNumber(session?.toolCalls)}, errors=${safeNumber(session?.toolErrors)}, retries=${safeNumber(session?.retrySequences)}`,
      };
    }
  }

  if (sessions.length > 0) {
    const fallback = sessions[0];
    return {
      sourceType: "session",
      ref: safeString(fallback?.path) || "session:unknown",
      signal: `tools=${safeNumber(fallback?.toolCalls)}, errors=${safeNumber(fallback?.toolErrors)}, retries=${safeNumber(fallback?.retrySequences)}`,
    };
  }

  return {
    sourceType: "project",
    ref: safeString(evidence?.projectDir) || "project:unknown",
    signal: "no session evidence available",
  };
}

function pickPolicyCitation(evidence) {
  const files = safeArray(evidence?.projectContext?.policyFiles);
  if (files.length > 0) {
    const file = files[0];
    return {
      sourceType: "policy",
      ref: safeString(file?.path) || safeString(file?.name) || "policy:unknown",
      signal: `sizeBytes=${safeNumber(file?.sizeBytes)}`,
    };
  }

  return {
    sourceType: "project",
    ref: safeString(evidence?.projectDir) || "project:unknown",
    signal: "no policy file detected",
  };
}

function deriveHeuristicDimensions(evidence, deterministicMetrics = {}) {
  const sessions = safeArray(evidence?.sessions);
  const stack = safeArray(evidence?.projectContext?.stack).map((v) => safeString(v));
  const policyFiles = safeArray(evidence?.projectContext?.policyFiles);
  const packageManager = safeString(evidence?.projectContext?.packageManager);

  const sessionCount = sessions.length;
  const errorRate = safeNumber(deterministicMetrics?.errorRate);
  const retryPerSession = safeNumber(deterministicMetrics?.retryPerSession);
  const wastePerSession = safeNumber(deterministicMetrics?.wastePerSession);
  const failureTrend = safeString(deterministicMetrics?.failureTrend);
  const retryTrend = safeString(deterministicMetrics?.retryTrend);

  const policyText = compactPolicyText(policyFiles);
  const orchestrationCoverage = keywordCoverage(policyText, [
    ["plan", "phased", "checklist"],
    ["verify", "test", "validation", "check"],
    ["retry", "state-change", "state change", "budget"],
    ["approval", "scope", "destructive", "sensitive"],
  ]);

  const workflowBase = 85 - Math.min(28, errorRate * 100 * 0.7) -
    Math.min(22, retryPerSession * 9) -
    Math.min(18, wastePerSession * 7);
  const workflowTrendAdj = (failureTrend === "down" ? 4 : 0) +
    (failureTrend === "up" ? -6 : 0);
  const promptWorkflowQuality = round1(clamp(workflowBase + workflowTrendAdj, 0, 100));

  let environmentFit = 72;
  if (stack.length > 0) environmentFit += 7;
  if (packageManager) environmentFit += 4;
  if (policyFiles.length > 0) environmentFit += 4;
  if (retryTrend === "up") environmentFit -= 6;
  if (errorRate > 0.2) environmentFit -= 8;
  environmentFit = round1(clamp(environmentFit, 0, 100));

  let instructionQuality = 48 + orchestrationCoverage * 40;
  if (policyFiles.length === 0) instructionQuality -= 18;
  if (sessionCount >= 3) instructionQuality += 3;
  instructionQuality = round1(clamp(instructionQuality, 0, 100));

  let decisionQuality = 80 - Math.min(30, errorRate * 100 * 0.6) -
    Math.min(20, retryPerSession * 8);
  if (failureTrend === "up") decisionQuality -= 6;
  if (retryTrend === "up") decisionQuality -= 4;
  if (failureTrend === "down") decisionQuality += 3;
  decisionQuality = round1(clamp(decisionQuality, 0, 100));

  return {
    promptWorkflowQuality: {
      score: promptWorkflowQuality,
      confidence: round2(clamp(0.52 + Math.min(0.2, sessionCount * 0.04), 0.45, 0.82)),
      citations: [pickSessionCitation(evidence, (session) => safeNumber(session?.retrySequences) > 0)],
      rationale:
        "Scored from error/retry/waste telemetry and observed trend direction across sessions.",
    },
    environmentFit: {
      score: environmentFit,
      confidence: round2(clamp(
        0.5 + (stack.length > 0 ? 0.08 : 0) + (policyFiles.length > 0 ? 0.05 : 0),
        0.45,
        0.8,
      )),
      citations: [pickPolicyCitation(evidence), pickSessionCitation(evidence, () => true)],
      rationale:
        "Scored from project stack/package-manager context and behavior signals indicating environment adequacy.",
    },
    instructionQuality: {
      score: instructionQuality,
      confidence: round2(clamp(
        0.48 + (policyFiles.length > 0 ? 0.12 : 0) + orchestrationCoverage * 0.15,
        0.45,
        0.82,
      )),
      citations: [pickPolicyCitation(evidence)],
      rationale:
        "Scored from policy-file intent coverage for planning, verification, retry, and safety controls.",
    },
    decisionQuality: {
      score: decisionQuality,
      confidence: round2(clamp(0.5 + Math.min(0.18, sessionCount * 0.03), 0.45, 0.8)),
      citations: [pickSessionCitation(evidence, (session) => safeNumber(session?.toolErrors) > 0)],
      rationale:
        "Scored from failure/retry trends and execution consistency under ambiguous conditions.",
    },
  };
}

function computeOverall(dimensions) {
  const items = Object.values(dimensions || {});
  if (!items.length) return { score: 0, confidence: 0.45 };

  const score = round1(
    items.reduce((sum, item) => sum + safeNumber(item?.score), 0) / items.length,
  );
  const confidence = round2(clamp(
    items.reduce((sum, item) => sum + safeNumber(item?.confidence), 0) / items.length,
    0.45,
    0.9,
  ));

  return { score, confidence };
}

export function summarizeEvidenceForSemanticJudge(evidence, deterministicMetrics = {}) {
  const sessions = safeArray(evidence?.sessions).slice(0, 5).map((session) => ({
    path: safeString(session?.path),
    provider: safeString(session?.provider),
    toolCalls: safeNumber(session?.toolCalls),
    toolErrors: safeNumber(session?.toolErrors),
    retries: safeNumber(session?.retrySequences),
    tokens: safeNumber(session?.inputTokens) + safeNumber(session?.outputTokens),
    wasteSignals: safeArray(session?.wasteIndicators).length,
    safetySignals: safeArray(session?.scopeSafetySignals).length,
  }));

  const policyFiles = safeArray(evidence?.projectContext?.policyFiles).map((file) => ({
    name: safeString(file?.name),
    path: safeString(file?.path),
    snippet: safeString(file?.snippet).slice(0, 500),
  }));

  return {
    projectDir: safeString(evidence?.projectDir),
    stack: safeArray(evidence?.projectContext?.stack),
    packageManager: safeString(evidence?.projectContext?.packageManager),
    policyFiles,
    sessions,
    deterministicMetrics,
  };
}

export function buildEmbeddedJudgePrompt(evidenceSummary) {
  return [
    "Score semantic workflow quality for this project evidence.",
    "Use only the provided evidence.",
    "Return strict JSON with keys:",
    "status, mode, provider, model, overallScore, confidence, dimensions, keyFindings, riskFlags",
    "Required dimensions:",
    SEMANTIC_DIMENSIONS.join(", "),
    "Each dimension requires: score (0-100), confidence (0-1), citations[], rationale.",
    "At least one citation per dimension.",
    "Evidence summary JSON:",
    JSON.stringify(evidenceSummary),
  ].join("\n");
}

export function validateSemanticJudgeOutput(output) {
  const errors = [];
  if (!output || typeof output !== "object") {
    return { valid: false, errors: ["output must be an object"] };
  }

  if (!SEMANTIC_DIMENSIONS.every((name) => output.dimensions && output.dimensions[name])) {
    errors.push("dimensions must include all required semantic dimensions");
  }

  for (const name of SEMANTIC_DIMENSIONS) {
    const item = output.dimensions?.[name];
    if (!item || typeof item !== "object") {
      errors.push(`dimension ${name} must be an object`);
      continue;
    }

    const score = Number(item.score);
    if (!Number.isFinite(score) || score < 0 || score > 100) {
      errors.push(`dimension ${name}.score must be between 0 and 100`);
    }

    const confidence = Number(item.confidence);
    if (!Number.isFinite(confidence) || confidence < 0 || confidence > 1) {
      errors.push(`dimension ${name}.confidence must be between 0 and 1`);
    }

    if (!Array.isArray(item.citations) || item.citations.length === 0) {
      errors.push(`dimension ${name}.citations must be a non-empty array`);
    }
  }

  const overallScore = Number(output.overallScore);
  if (!Number.isFinite(overallScore) || overallScore < 0 || overallScore > 100) {
    errors.push("overallScore must be between 0 and 100");
  }

  const overallConfidence = Number(output.confidence);
  if (!Number.isFinite(overallConfidence) || overallConfidence < 0 || overallConfidence > 1) {
    errors.push("confidence must be between 0 and 1");
  }

  if (!Array.isArray(output.keyFindings)) {
    errors.push("keyFindings must be an array");
  }

  if (!Array.isArray(output.riskFlags)) {
    errors.push("riskFlags must be an array");
  }

  return {
    valid: errors.length === 0,
    errors,
  };
}

function normalizeSemanticOutput(raw, fallbackMetadata = {}) {
  const dimensions = {};
  for (const name of SEMANTIC_DIMENSIONS) {
    const item = raw?.dimensions?.[name] || {};
    const citations = Array.isArray(item.citations)
      ? item.citations
          .map((citation) => ({
            sourceType: safeString(citation?.sourceType) || "project",
            ref: safeString(citation?.ref) || "unknown",
            signal: safeString(citation?.signal) || "",
          }))
          .filter((citation) => citation.ref)
      : [];

    dimensions[name] = {
      score: round1(clamp(safeNumber(item.score), 0, 100)),
      confidence: round2(clamp(safeNumber(item.confidence), 0.45, 0.95)),
      citations,
      rationale: safeString(item.rationale).slice(0, 500),
    };
  }

  const overall = computeOverall(dimensions);
  return {
    version: 1,
    status: safeString(raw?.status) || "ok",
    mode: safeString(raw?.mode) || fallbackMetadata.mode || "heuristic",
    provider: safeString(raw?.provider) || fallbackMetadata.provider || "local",
    model: safeString(raw?.model) || fallbackMetadata.model || "heuristic-v1",
    overallScore: round1(clamp(safeNumber(raw?.overallScore) || overall.score, 0, 100)),
    confidence: round2(clamp(safeNumber(raw?.confidence) || overall.confidence, 0.45, 0.95)),
    dimensions,
    keyFindings: safeArray(raw?.keyFindings).map((v) => safeString(v)).filter(Boolean),
    riskFlags: safeArray(raw?.riskFlags).map((v) => safeString(v)).filter(Boolean),
  };
}

export function deriveHeuristicSemanticOutput(evidence, options = {}) {
  const dimensions = deriveHeuristicDimensions(evidence, options.deterministicMetrics);
  const overall = computeOverall(dimensions);

  const output = normalizeSemanticOutput(
    {
      status: "ok",
      mode: "heuristic",
      provider: "local",
      model: "heuristic-v1",
      overallScore: overall.score,
      confidence: Math.min(0.82, overall.confidence),
      dimensions,
      keyFindings: [
        "Semantic lane derived from transcript and policy intent signals.",
        "Confidence is capped in heuristic mode until embedded runtime judgment is supplied.",
      ],
      riskFlags: options.providerSourceUrl
        ? []
        : ["provider_prompt_source_unavailable"],
    },
    {
      mode: "heuristic",
      provider: "local",
      model: "heuristic-v1",
    },
  );

  const validation = validateSemanticJudgeOutput(output);
  if (validation.valid) return output;

  return {
    ...output,
    status: "fallback",
    riskFlags: [...new Set([...(output.riskFlags || []), "heuristic_schema_repair_applied"])],
  };
}

export function runSemanticJudge(evidence, options = {}) {
  const semanticProvider = safeString(options.semanticProvider || "embedded");
  const embeddedOutput = options.semanticJudgeOutput;

  if (embeddedOutput && typeof embeddedOutput === "object") {
    const normalized = normalizeSemanticOutput(embeddedOutput, {
      mode: "embedded",
      provider: "runtime_agent",
      model: "runtime",
    });
    const validation = validateSemanticJudgeOutput(normalized);
    if (validation.valid) {
      return {
        ...normalized,
        status: "ok",
      };
    }

    const fallback = deriveHeuristicSemanticOutput(evidence, options);
    return {
      ...fallback,
      status: "fallback",
      riskFlags: [
        ...new Set([
          ...(fallback.riskFlags || []),
          "invalid_embedded_semantic_output",
          ...validation.errors,
        ]),
      ],
    };
  }

  if (semanticProvider === "embedded") {
    const fallback = deriveHeuristicSemanticOutput(evidence, options);
    return {
      ...fallback,
      status: "fallback",
      mode: "embedded_fallback",
      provider: "runtime_agent",
      model: "runtime",
      confidence: round2(Math.min(fallback.confidence, 0.54)),
      riskFlags: [
        ...new Set([...(fallback.riskFlags || []), "embedded_judge_auto_heuristic"]),
      ],
    };
  }

  if (semanticProvider === "heuristic") {
    return deriveHeuristicSemanticOutput(evidence, options);
  }

  const fallback = deriveHeuristicSemanticOutput(evidence, options);
  return {
    ...fallback,
    status: "fallback",
    riskFlags: [
      ...new Set([...(fallback.riskFlags || []), `unknown_semantic_provider:${semanticProvider}`]),
    ],
  };
}

export { SEMANTIC_DIMENSIONS };
