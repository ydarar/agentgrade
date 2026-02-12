import test from "node:test";
import assert from "node:assert/strict";
import path from "node:path";
import { readFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";

import {
  analyzeEvidence,
  formatAnalysisMarkdown,
} from "../skills/agentgrade/bin/analyze-evidence.mjs";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const repoRoot = path.resolve(__dirname, "..");
const replayDir = path.join(repoRoot, "skills", "agentgrade", "fixtures", "replay");

const PROVIDER_SOURCE_URL =
  "https://help.openai.com/en/articles/6654000-best-practices-for-prompt-engineering-with-the-openai-api";
const PROVIDER_SOURCE_DATE = "2026-02-12";
const FIXED_NOW = "2026-02-12T00:00:00.000Z";

const IMPACT_RANK = { high: 3, medium: 2, low: 1 };
const EFFORT_RANK = { low: 1, medium: 2, high: 3 };
const SOURCE_RANK = { evidence_backed: 3, policy_backed: 2, proactive_default: 1 };

function round1(value) {
  return Math.round(value * 10) / 10;
}

async function readJson(fileName) {
  const content = await readFile(path.join(replayDir, fileName), "utf8");
  return JSON.parse(content);
}

async function readRepoFile(relPath) {
  return readFile(path.join(repoRoot, relPath), "utf8");
}

async function runFixture(fileStem, options = {}) {
  const evidence = await readJson(`${fileStem}.evidence.json`);
  const analysis = analyzeEvidence(evidence, {
    now: FIXED_NOW,
    maxActions: 3,
    ...options,
  });
  return { evidence, analysis };
}

function assertActionRanking(actions) {
  const sorted = [...actions].sort((a, b) => {
    const impactDelta = (IMPACT_RANK[b.impact] || 0) - (IMPACT_RANK[a.impact] || 0);
    if (impactDelta !== 0) return impactDelta;
    const sourceDelta = (SOURCE_RANK[b.sourceType] || 0) - (SOURCE_RANK[a.sourceType] || 0);
    if (sourceDelta !== 0) return sourceDelta;
    const effortDelta = (EFFORT_RANK[a.effort] || 9) - (EFFORT_RANK[b.effort] || 9);
    if (effortDelta !== 0) return effortDelta;
    if (b.confidence !== a.confidence) return b.confidence - a.confidence;
    return a.id.localeCompare(b.id);
  });
  assert.deepEqual(actions, sorted);
}

test("eval: grading math and analysis wiring remain valid", async () => {
  const { analysis } = await runFixture("high-failure", {
    providerSourceUrl: PROVIDER_SOURCE_URL,
    providerSourceDate: PROVIDER_SOURCE_DATE,
  });

  assert.equal(analysis.gradecard.letterGrade, "F");
  assert.ok(analysis.gradecard.numericScore < 40);
  assert.ok(analysis.gradecard.numericScoreRaw >= analysis.gradecard.deterministicScore);
  assert.equal(analysis.gradecard.numericScore, analysis.gradecard.fusedScore);
  assert.ok(analysis.gradecard.semanticScore >= 0);
  assert.ok(analysis.gradecard.semanticWeightApplied >= 0.1);

  const weighted = Object.values(analysis.gradecard.categoryBreakdown).reduce(
    (sum, bucket) => sum + bucket.score * bucket.weight,
    0,
  );
  assert.equal(round1(weighted), analysis.gradecard.numericScoreRaw);

  const diagnosisIds = new Set(analysis.diagnoses.map((item) => item.id));
  for (const action of analysis.topActions) {
    assert.ok(action.supportingDiagnoses.length > 0);
    for (const diagnosisId of action.supportingDiagnoses) {
      assert.ok(diagnosisIds.has(diagnosisId));
    }
  }
});

test("eval: prompt recommendations are grounded, ranked, and constrained", async () => {
  const { analysis } = await runFixture("high-failure", {
    providerSourceUrl: PROVIDER_SOURCE_URL,
    providerSourceDate: PROVIDER_SOURCE_DATE,
  });

  assert.ok(analysis.topActions.length > 0);
  assert.ok(analysis.topActions.length <= 3);
  assertActionRanking(analysis.topActions);
  assert.equal(analysis.source.providerSource?.url, PROVIDER_SOURCE_URL);
  assert.equal(analysis.source.providerSource?.retrievedAt, PROVIDER_SOURCE_DATE);

  const diagnosisIds = new Set(analysis.diagnoses.map((item) => item.id));
  for (const action of analysis.topActions) {
    assert.match(action.id, /^[a-z0-9_]+$/);
    assert.ok(action.title.length > 0);
    assert.match(action.sourceType, /^(evidence_backed|policy_backed|proactive_default)$/);
    assert.match(action.impact, /^(high|medium|low)$/);
    assert.match(action.effort, /^(low|medium|high)$/);
    assert.match(action.tokenImpact, /^(high|medium|low)$/);
    assert.ok(action.confidence >= 0.6);
    assert.ok(action.confidence <= 0.92);
    assert.ok(action.successMetric.length > 0);
    for (const diagnosisId of action.supportingDiagnoses) {
      assert.ok(diagnosisIds.has(diagnosisId));
    }
  }
});

test("eval: objective signals are emitted for prompt and MCP control coverage", async () => {
  const { analysis } = await runFixture("high-failure", {
    providerSourceUrl: PROVIDER_SOURCE_URL,
    providerSourceDate: PROVIDER_SOURCE_DATE,
  });

  assert.ok(analysis.objectiveSignals);
  assert.match(
    analysis.objectiveSignals.providerPromptSource.status,
    /^(present|missing)$/,
  );
  assert.ok(Array.isArray(analysis.objectiveSignals.promptOrchestrationControls));
  assert.ok(Array.isArray(analysis.objectiveSignals.mcpPolicyControls));
  assert.ok(Number.isFinite(analysis.objectiveSignals.summary.controlScore));
  assert.ok(Number.isFinite(analysis.objectiveSignals.summary.confidence));
});

test("eval: prompt guidance source availability changes confidence and source output", async () => {
  const { evidence } = await runFixture("high-failure");
  const withSource = analyzeEvidence(evidence, {
    now: FIXED_NOW,
    providerSourceUrl: PROVIDER_SOURCE_URL,
    providerSourceDate: PROVIDER_SOURCE_DATE,
  });
  const withoutSource = analyzeEvidence(evidence, {
    now: FIXED_NOW,
  });

  assert.ok(withSource.gradecard.confidence > withoutSource.gradecard.confidence);
  assert.equal(withSource.source.providerSource?.url, PROVIDER_SOURCE_URL);
  assert.equal(withoutSource.source.providerSource, null);

  const markdownWithSource = formatAnalysisMarkdown(withSource);
  const markdownWithoutSource = formatAnalysisMarkdown(withoutSource);
  assert.match(markdownWithSource, /## Semantic Breakdown/m);
  assert.match(markdownWithSource, /Provider guidance: https:\/\/help\.openai\.com\//);
  assert.match(markdownWithoutSource, /Provider guidance: unavailable/);
});

test("eval: MCP recommendation workflow contract is present and enforceable", async () => {
  const [skillMd, mcpPolicy, openaiAgent] = await Promise.all([
    readRepoFile("skills/agentgrade/SKILL.md"),
    readRepoFile("skills/agentgrade/references/mcp-policy.md"),
    readRepoFile("skills/agentgrade/agents/openai.yaml"),
  ]);

  assert.match(skillMd, /MCP recommendations \(capability-gap only\)/i);
  assert.match(skillMd, /Deferred: No Proven Capability Gap/i);
  assert.match(skillMd, /Budget: up to 3 WebFetch calls for shortlist verification/i);
  assert.match(skillMd, /shortlist-first/i);

  assert.match(mcpPolicy, /Stage 1: Shortlist-first lookup/i);
  assert.match(mcpPolicy, /Stage 2: Bounded discovery fallback/i);
  assert.match(mcpPolicy, /GET \/v0\.1\/servers\/\{serverName\}\/versions\/latest/i);
  assert.match(mcpPolicy, /Recommend only servers found in the live registry response/i);
  assert.match(mcpPolicy, /If registry is unavailable, return no MCP recommendations/i);
  assert.match(mcpPolicy, /registryId/i);
  assert.match(mcpPolicy, /searchStrategy/i);
  assert.match(mcpPolicy, /pagesScanned/i);

  assert.match(openaiAgent, /MCP recommendation\/defer/i);
});

test("eval: prompt recommendation policy remains provider-aware and live-source gated", async () => {
  const promptPolicy = await readRepoFile(
    "skills/agentgrade/references/prompt-guidance.md",
  );

  assert.match(
    promptPolicy,
    /Codex\/OpenAI runtime ->\s*`?https:\/\/help\.openai\.com/i,
  );
  assert.match(
    promptPolicy,
    /Claude\/Anthropic runtime ->\s*`?https:\/\/platform\.claude\.com/i,
  );
  assert.match(promptPolicy, /Fetch exactly one mapped URL/i);
  assert.match(promptPolicy, /Do not substitute static\/hardcoded suggestion lists/i);
  assert.match(
    promptPolicy,
    /confidence to\s*`?<= 0\.55`?\s*until live source retrieval succeeds/i,
  );
});
