import { describe, expect, it } from "vitest";
import { runDemo } from "../src/index.js";

describe("demo", () => {
  it("returns a demo result", () => {
    const demo = runDemo();
    expect(demo.score.grade).toBe("D");
  });
});
