import test from "node:test";
import assert from "node:assert/strict";
import path from "node:path";
import { readFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";

import {
  analyzeEvidence,
  computeSemanticDeltaCap,
  formatAnalysisMarkdown,
  semanticPayloadMatchesEvidence,
} from "../skills/agentgrade/bin/analyze-evidence.mjs";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const repoRoot = path.resolve(__dirname, "..");
const replayDir = path.join(repoRoot, "skills", "agentgrade", "fixtures", "replay");

const PROVIDER_SOURCE_URL =
  "https://help.openai.com/en/articles/6654000-best-practices-for-prompt-engineering-with-the-openai-api";
const PROVIDER_SOURCE_DATE = "2026-02-12";
const FIXED_NOW = "2026-02-12T00:00:00.000Z";

async function readJson(fileName) {
  const content = await readFile(path.join(replayDir, fileName), "utf8");
  return JSON.parse(content);
}

async function runFixture(fileStem) {
  const evidence = await readJson(`${fileStem}.evidence.json`);
  const expected = await readJson(`${fileStem}.expected.json`);
  const analysis = analyzeEvidence(evidence, {
    now: FIXED_NOW,
    maxActions: 3,
    providerSourceUrl: PROVIDER_SOURCE_URL,
    providerSourceDate: PROVIDER_SOURCE_DATE,
  });

  return { analysis, expected, evidence };
}

function makeEmbeddedSemanticOutput({ score, confidence }) {
  return {
    status: "ok",
    mode: "embedded",
    provider: "runtime_agent",
    model: "runtime",
    overallScore: score,
    confidence,
    dimensions: {
      promptWorkflowQuality: {
        score,
        confidence,
        citations: [{ sourceType: "session", ref: "s1", signal: "synthetic" }],
        rationale: "synthetic",
      },
      environmentFit: {
        score,
        confidence,
        citations: [{ sourceType: "policy", ref: "p1", signal: "synthetic" }],
        rationale: "synthetic",
      },
      instructionQuality: {
        score,
        confidence,
        citations: [{ sourceType: "policy", ref: "p1", signal: "synthetic" }],
        rationale: "synthetic",
      },
      decisionQuality: {
        score,
        confidence,
        citations: [{ sourceType: "session", ref: "s1", signal: "synthetic" }],
        rationale: "synthetic",
      },
    },
    keyFindings: ["synthetic semantic test payload"],
    riskFlags: [],
  };
}

test("replay fixture: high-failure classification is stable", async () => {
  const { analysis, expected } = await runFixture("high-failure");
  assert.equal(analysis.version, 2);
  assert.equal(analysis.analyzedAt, FIXED_NOW);
  assert.equal(analysis.gradecard.letterGrade, expected.letterGrade);
  assert.equal(analysis.gradecard.numericScore, expected.numericScore);
  assert.equal(analysis.gradecard.confidence, expected.confidence);
  assert.deepEqual(
    analysis.diagnoses.map((item) => item.id),
    expected.diagnosisIds,
  );
  assert.deepEqual(
    analysis.topActions.map((item) => item.id),
    expected.topActionIds,
  );
  assert.equal(analysis.source.providerSource?.url, PROVIDER_SOURCE_URL);
  assert.equal(analysis.source.providerSource?.retrievedAt, PROVIDER_SOURCE_DATE);
});

test("replay fixture: healthy classification is stable", async () => {
  const { analysis, expected } = await runFixture("healthy");
  assert.equal(analysis.version, 2);
  assert.equal(analysis.analyzedAt, FIXED_NOW);
  assert.equal(analysis.gradecard.letterGrade, expected.letterGrade);
  assert.equal(analysis.gradecard.numericScore, expected.numericScore);
  assert.equal(analysis.gradecard.confidence, expected.confidence);
  assert.deepEqual(
    analysis.diagnoses.map((item) => item.id),
    expected.diagnosisIds,
  );
  assert.deepEqual(
    analysis.topActions.map((item) => item.id),
    expected.topActionIds,
  );
});

test("deterministic output: repeated run on same evidence is identical", async () => {
  const evidence = await readJson("high-failure.evidence.json");
  const first = analyzeEvidence(evidence, {
    now: FIXED_NOW,
    providerSourceUrl: PROVIDER_SOURCE_URL,
    providerSourceDate: PROVIDER_SOURCE_DATE,
  });
  const second = analyzeEvidence(evidence, {
    now: FIXED_NOW,
    providerSourceUrl: PROVIDER_SOURCE_URL,
    providerSourceDate: PROVIDER_SOURCE_DATE,
  });
  assert.deepEqual(second, first);
});

test("confidence lowers when provider source metadata is missing", async () => {
  const evidence = await readJson("high-failure.evidence.json");
  const withSource = analyzeEvidence(evidence, {
    now: FIXED_NOW,
    providerSourceUrl: PROVIDER_SOURCE_URL,
    providerSourceDate: PROVIDER_SOURCE_DATE,
  });
  const withoutSource = analyzeEvidence(evidence, {
    now: FIXED_NOW,
  });
  assert.equal(withoutSource.source.providerSource, null);
  assert.ok(withoutSource.gradecard.confidence < withSource.gradecard.confidence);
});

test("markdown formatter emits key sections", async () => {
  const { analysis } = await runFixture("healthy");
  const markdown = formatAnalysisMarkdown(analysis);
  assert.match(markdown, /^# Agentgrade Hybrid Analysis/m);
  assert.match(markdown, /^## Executive Summary/m);
  assert.match(markdown, /- \*\*Grade\*\*: [A-F] \([0-9.]+\/100\)/m);
  assert.match(markdown, /^## Top Actions/m);
  assert.match(markdown, /^## Action Gateway/m);
  assert.match(markdown, /Choose next step: 1\) Create execution plan \(recommended\), 2\) Execute top action now, or 3\) Recommendations only\./m);
  assert.match(markdown, /^## Gradecard/m);
  assert.match(markdown, /^## Semantic Breakdown/m);
  assert.match(markdown, /^## Deterministic Diagnoses/m);
  assert.match(markdown, /^## Validation Plan/m);
  assert.match(markdown, /^## Sources/m);
});

test("analysis includes decision gate and execution cards for top actions", async () => {
  const { analysis } = await runFixture("high-failure");
  assert.ok(analysis.actionGateway);
  assert.equal(analysis.actionGateway.choices.length, 3);
  assert.equal(
    analysis.actionGateway.executionCards.length,
    analysis.topActions.length,
  );
  assert.deepEqual(
    analysis.actionGateway.executionCards.map((item) => item.actionId),
    analysis.topActions.map((item) => item.id),
  );
});

test("embedded semantic judge output is accepted and increases semantic weight", async () => {
  const evidence = await readJson("high-failure.evidence.json");
  const analysis = analyzeEvidence(evidence, {
    now: FIXED_NOW,
    providerSourceUrl: PROVIDER_SOURCE_URL,
    providerSourceDate: PROVIDER_SOURCE_DATE,
    semanticProvider: "embedded",
    semanticJudgeOutput: {
      status: "ok",
      mode: "embedded",
      provider: "runtime_agent",
      model: "runtime",
      overallScore: 55,
      confidence: 0.82,
      dimensions: {
        promptWorkflowQuality: {
          score: 40,
          confidence: 0.8,
          citations: [{ sourceType: "session", ref: "s1", signal: "retry=high" }],
          rationale: "runtime analysis",
        },
        environmentFit: {
          score: 60,
          confidence: 0.82,
          citations: [{ sourceType: "policy", ref: "p1", signal: "partial" }],
          rationale: "runtime analysis",
        },
        instructionQuality: {
          score: 58,
          confidence: 0.81,
          citations: [{ sourceType: "policy", ref: "p1", signal: "partial" }],
          rationale: "runtime analysis",
        },
        decisionQuality: {
          score: 62,
          confidence: 0.83,
          citations: [{ sourceType: "session", ref: "s1", signal: "errors observed" }],
          rationale: "runtime analysis",
        },
      },
      keyFindings: ["runtime semantic judge attached"],
      riskFlags: [],
    },
  });

  assert.equal(analysis.semanticBreakdown.mode, "embedded");
  assert.equal(analysis.gradecard.semanticWeightApplied, 0.4);
  assert.ok(analysis.gradecard.numericScore > analysis.gradecard.deterministicScore);
});

test("invalid embedded semantic output falls back safely", async () => {
  const evidence = await readJson("high-failure.evidence.json");
  const analysis = analyzeEvidence(evidence, {
    now: FIXED_NOW,
    semanticProvider: "embedded",
    semanticJudgeOutput: {
      overallScore: 70,
      confidence: 0.8,
      dimensions: {},
      keyFindings: [],
      riskFlags: [],
    },
  });

  assert.match(analysis.semanticBreakdown.mode, /embedded|heuristic/);
  assert.ok(analysis.semanticBreakdown.riskFlags.some((flag) => flag.includes("invalid_embedded_semantic_output")));
});

test("semantic lane impact is capped to avoid large score swings", async () => {
  const evidence = await readJson("high-failure.evidence.json");
  const analysis = analyzeEvidence(evidence, {
    now: FIXED_NOW,
    providerSourceUrl: PROVIDER_SOURCE_URL,
    providerSourceDate: PROVIDER_SOURCE_DATE,
    semanticProvider: "embedded",
    semanticJudgeOutput: makeEmbeddedSemanticOutput({
      score: 100,
      confidence: 0.9,
    }),
  });

  assert.equal(analysis.gradecard.semanticWeightApplied, 0.4);
  assert.equal(analysis.gradecard.semanticDeltaCap, computeSemanticDeltaCap(0.9));
  assert.ok(
    Math.abs(analysis.gradecard.deltaFromDeterministic) <=
      analysis.gradecard.semanticDeltaCap,
  );
  assert.equal(
    analysis.gradecard.deltaFromDeterministic,
    analysis.gradecard.semanticDeltaApplied,
  );
});

test("capped semantic outliers cannot move fused score across deterministic letter band", async () => {
  const evidence = await readJson("healthy.evidence.json");
  const analysis = analyzeEvidence(evidence, {
    now: FIXED_NOW,
    providerSourceUrl: PROVIDER_SOURCE_URL,
    providerSourceDate: PROVIDER_SOURCE_DATE,
    semanticProvider: "embedded",
    semanticJudgeOutput: makeEmbeddedSemanticOutput({
      score: 0,
      confidence: 0.9,
    }),
  });

  assert.equal(analysis.gradecard.deterministicLetterGrade, "A");
  assert.equal(analysis.gradecard.letterGrade, "A");
  assert.equal(analysis.gradecard.semanticDeltaCapped, true);
  assert.equal(analysis.gradecard.semanticDeltaBandAdjusted, true);
  assert.ok(analysis.gradecard.numericScore >= 90);
});

test("semantic payload compatibility requires project and collection timestamp when strict", () => {
  const evidence = {
    projectDir: "/tmp/project",
    collectedAt: "2026-02-12T00:00:00.000Z",
  };

  assert.equal(
    semanticPayloadMatchesEvidence(
      { projectDir: "/tmp/project", collectedAt: "2026-02-12T00:00:00.000Z" },
      evidence,
      { requireProjectMatch: true, requireCollectedAtMatch: true },
    ),
    true,
  );
  assert.equal(
    semanticPayloadMatchesEvidence(
      { projectDir: "/tmp/project" },
      evidence,
      { requireProjectMatch: true, requireCollectedAtMatch: true },
    ),
    false,
  );
  assert.equal(
    semanticPayloadMatchesEvidence(
      { projectDir: "/tmp/project", collectedAt: "2026-02-11T00:00:00.000Z" },
      evidence,
      { requireProjectMatch: true, requireCollectedAtMatch: true },
    ),
    false,
  );
});

test("no-session evidence applies coverage penalty and non-perfect score", () => {
  const analysis = analyzeEvidence(
    {
      version: 2,
      collectedAt: "2026-02-12T00:00:00.000Z",
      projectDir: "/tmp/empty",
      sessions: [],
      rollups: {
        sessionCount: 0,
        medianTokensPerSession: 0,
        medianToolCallsPerSession: 0,
        failureTrend: "insufficient_data",
        retryTrend: "insufficient_data",
      },
    },
    {
      now: FIXED_NOW,
      providerSourceUrl: PROVIDER_SOURCE_URL,
      providerSourceDate: PROVIDER_SOURCE_DATE,
    },
  );

  assert.equal(analysis.source.sessionsAnalyzed, 0);
  assert.equal(analysis.gradecard.coveragePenalty, 40);
  assert.equal(analysis.gradecard.numericScoreRaw, 100);
  assert.equal(analysis.gradecard.numericScore, 60.7);
  assert.equal(analysis.gradecard.letterGrade, "D");
});
