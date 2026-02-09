import { describe, expect, it } from "vitest";
import {
  analyzeSession,
  generateNarrative,
  parseSession,
  runDemo,
  scoreSession
} from "../src/index.js";

describe("agentgrade public API", () => {
  it("exposes core functions", () => {
    const events = parseSession({ contents: "" });
    const analysis = analyzeSession(events);
    const score = scoreSession(analysis);
    const narrative = generateNarrative(analysis);
    const demo = runDemo();

    expect(Array.isArray(events)).toBe(true);
    expect(analysis).toBeDefined();
    expect(score).toBeDefined();
    expect(narrative).toBeDefined();
    expect(demo).toBeDefined();
  });
});
