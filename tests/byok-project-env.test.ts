import { mkdtemp, readFile, rm } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { configureByokProject, loadByokEnvironment } from "../packages/cli/src/byok/project-env.js";

const tempDirs: string[] = [];

async function makeTempDir(prefix: string): Promise<string> {
  const directory = await mkdtemp(path.join(os.tmpdir(), prefix));
  tempDirs.push(directory);
  return directory;
}

afterEach(async () => {
  while (tempDirs.length > 0) {
    const directory = tempDirs.pop();
    if (!directory) {
      continue;
    }
    await rm(directory, { recursive: true, force: true });
  }
});

describe("byok project env", () => {
  it("writes BYOK settings into project-local env file", async () => {
    const projectPath = await makeTempDir("agentgrade-byok-env-");
    const result = await configureByokProject({
      projectPath,
      provider: "openai",
      apiKey: "sk-test-openai",
      model: "gpt-5"
    });

    expect(result.path).toBe(path.join(projectPath, ".agentgrade", "byok.env"));
    const content = await readFile(result.path, "utf8");
    expect(content).toContain("AGENTGRADE_LLM_PROVIDER=openai");
    expect(content).toContain("AGENTGRADE_OPENAI_API_KEY=sk-test-openai");
    expect(content).toContain("AGENTGRADE_OPENAI_MODEL=gpt-5");
  });

  it("loads project env but keeps explicit process env precedence", async () => {
    const projectPath = await makeTempDir("agentgrade-byok-env-");
    await configureByokProject({
      projectPath,
      provider: "anthropic",
      apiKey: "sk-test-anthropic",
      model: "claude-sonnet-4-5"
    });

    const merged = await loadByokEnvironment(projectPath, {
      AGENTGRADE_ANTHROPIC_API_KEY: "override-key"
    });

    expect(merged.AGENTGRADE_ANTHROPIC_API_KEY).toBe("override-key");
    expect(merged.AGENTGRADE_LLM_PROVIDER).toBe("anthropic");
    expect(merged.AGENTGRADE_ANTHROPIC_MODEL).toBe("claude-sonnet-4-5");
  });
});

