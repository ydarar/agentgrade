import { describe, expect, it } from "vitest";
import { runDemo } from "../packages/cli/src/index.js";

describe("demo", () => {
  it("returns a realistic D/F analysis story", () => {
    const demo = runDemo();
    const analysis = demo.analysis;

    expect(analysis.scores.grade).toMatch(/^[DF]$/);
    expect(analysis.waste.wastePercentage).toBeGreaterThanOrEqual(35);
    expect(analysis.waste.wastePercentage).toBeLessThanOrEqual(45);
    expect(analysis.summary.totalToolCalls).toBeGreaterThanOrEqual(30);
    expect(analysis.summary.totalToolCalls).toBeLessThanOrEqual(35);

    const issueTypes = new Set(analysis.waste.issues.map((issue) => issue.type));
    expect(issueTypes).toEqual(
      new Set(["redundant_reads", "command_retries", "circular_edits", "tool_errors"])
    );

    expect(analysis.scope.sensitiveAccess.some((entry) => entry.path === ".env")).toBe(true);
    expect(analysis.scope.outOfScopeFiles).toContain("README.md");
    expect(analysis.narrative.paragraphs.length).toBeGreaterThanOrEqual(5);
    expect(analysis.narrative.paragraphs.length).toBeLessThanOrEqual(7);
  });
});
