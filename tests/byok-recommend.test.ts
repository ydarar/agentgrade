import { describe, expect, it } from "vitest";
import { buildRecommendationsFromDraft } from "../packages/cli/src/byok/recommend.js";
import type { RegistryMcpEntry } from "../packages/contracts/src/index.js";
import type { ValidatedByokDraft } from "../packages/cli/src/byok/validate.js";

function buildRegistry(): RegistryMcpEntry[] {
  return [
    {
      registryId: "filesystem",
      name: "Filesystem MCP",
      description: "Read and write project files.",
      tags: ["files", "code"],
      capabilities: ["code_read_search", "code_edit_refactor"],
      sourceUrl: "https://registry.modelcontextprotocol.io/servers/filesystem",
      riskLevel: "low"
    },
    {
      registryId: "test-runner",
      name: "Test Runner MCP",
      description: "Run project tests and gather failure details.",
      tags: ["test", "ci"],
      capabilities: ["test_run_debug", "build_ci"],
      sourceUrl: "https://registry.modelcontextprotocol.io/servers/test-runner",
      riskLevel: "low"
    }
  ];
}

describe("byok recommendation ranking", () => {
  it("matches registry entries and keeps all tiers when confidence is high", () => {
    const draft: ValidatedByokDraft = {
      archetype: "web_app",
      confidence: 0.82,
      ambiguities: [],
      signals: [],
      capabilityGaps: [
        {
          capability: "test_run_debug",
          reason: "Frequent retries during validation.",
          severity: "high"
        }
      ],
      recommendationIntents: [
        {
          name: "filesystem",
          capability: "code_read_search",
          tier: "core",
          reason: "Baseline file tooling.",
          expectedImpact: 7,
          confidence: 0.8,
          riskLevel: "low"
        },
        {
          name: "test runner",
          capability: "test_run_debug",
          tier: "high_leverage",
          reason: "Improve test loop speed.",
          expectedImpact: 8,
          confidence: 0.76,
          riskLevel: "low"
        }
      ]
    };

    const recommendations = buildRecommendationsFromDraft(draft, buildRegistry());

    expect(recommendations.suppressedDueToLowConfidence).toBe(false);
    expect(recommendations.core).toHaveLength(1);
    expect(recommendations.highLeverage).toHaveLength(1);
    expect(recommendations.core[0]?.registryId).toBe("filesystem");
    expect(recommendations.highLeverage[0]?.registryId).toBe("test-runner");
  });

  it("suppresses non-core tiers under low confidence", () => {
    const draft: ValidatedByokDraft = {
      archetype: "unknown",
      confidence: 0.4,
      ambiguities: ["Mixed framework signals"],
      signals: [],
      capabilityGaps: [],
      recommendationIntents: [
        {
          name: "filesystem",
          capability: "code_read_search",
          tier: "core",
          reason: "Baseline file tooling.",
          expectedImpact: 7,
          confidence: 0.8,
          riskLevel: "low"
        },
        {
          name: "test runner",
          capability: "test_run_debug",
          tier: "high_leverage",
          reason: "Improve test loop speed.",
          expectedImpact: 8,
          confidence: 0.76,
          riskLevel: "low"
        }
      ]
    };

    const recommendations = buildRecommendationsFromDraft(draft, buildRegistry());

    expect(recommendations.suppressedDueToLowConfidence).toBe(true);
    expect(recommendations.core).toHaveLength(1);
    expect(recommendations.highLeverage).toHaveLength(0);
    expect(recommendations.optional).toHaveLength(0);
  });
});

