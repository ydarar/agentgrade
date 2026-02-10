import { describe, expect, it } from "vitest";
import { resolveByokConfig, resolveRuntimeByokStatus } from "../packages/cli/src/byok/config.js";

describe("byok config", () => {
  it("defaults to anthropic when both provider keys are present", () => {
    const env: NodeJS.ProcessEnv = {
      AGENTGRADE_OPENAI_API_KEY: "openai-key",
      AGENTGRADE_ANTHROPIC_API_KEY: "anthropic-key"
    };

    const status = resolveRuntimeByokStatus(env);
    const resolved = resolveByokConfig({ env });

    expect(status.available).toBe(true);
    expect(status.defaultProvider).toBe("anthropic");
    expect(resolved.provider).toBe("anthropic");
    expect(resolved.model).toBe("claude-sonnet-4-5");
  });

  it("uses provider-native defaults for explicit provider selection", () => {
    const env: NodeJS.ProcessEnv = {
      AGENTGRADE_OPENAI_API_KEY: "openai-key"
    };

    const resolved = resolveByokConfig({
      provider: "openai",
      env
    });

    expect(resolved.provider).toBe("openai");
    expect(resolved.model).toBe("gpt-5");
    expect(resolved.apiKey).toBe("openai-key");
  });

  it("returns no provider when no keys are available", () => {
    const resolved = resolveByokConfig({
      env: {}
    });

    expect(resolved.provider).toBeNull();
    expect(resolved.apiKey).toBeNull();
    expect(resolved.status.available).toBe(false);
  });
});

