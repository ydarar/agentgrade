import { describe, expect, it } from "vitest";
import { createCliProgram } from "../src/cli-app.js";

describe("cli app", () => {
  it("hides internal hook command from user help output", () => {
    const program = createCliProgram();
    const help = program.helpInformation();

    expect(help).toContain("init");
    expect(help).toContain("uninstall");
    expect(help).not.toContain("hook-session-end");
  });
});
