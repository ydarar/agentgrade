import type { ByokProvider, RuntimeByokStatus } from "../types/index.js";

const DEFAULT_MODELS: Record<ByokProvider, string> = {
  openai: "gpt-5",
  anthropic: "claude-sonnet-4-5"
};

function hasValue(value: string | undefined): value is string {
  return typeof value === "string" && value.trim().length > 0;
}

function parseProvider(value: string | undefined): ByokProvider | null {
  if (!hasValue(value)) {
    return null;
  }
  const normalized = value.trim().toLowerCase();
  if (normalized === "openai" || normalized === "anthropic") {
    return normalized;
  }
  return null;
}

function readProviderKey(provider: ByokProvider, env: NodeJS.ProcessEnv): string | null {
  if (provider === "openai") {
    if (hasValue(env.AGENTGRADE_OPENAI_API_KEY)) {
      return env.AGENTGRADE_OPENAI_API_KEY.trim();
    }
    if (hasValue(env.OPENAI_API_KEY)) {
      return env.OPENAI_API_KEY.trim();
    }
    return null;
  }

  if (hasValue(env.AGENTGRADE_ANTHROPIC_API_KEY)) {
    return env.AGENTGRADE_ANTHROPIC_API_KEY.trim();
  }
  if (hasValue(env.ANTHROPIC_API_KEY)) {
    return env.ANTHROPIC_API_KEY.trim();
  }
  return null;
}

function modelFromEnv(provider: ByokProvider, env: NodeJS.ProcessEnv): string {
  if (provider === "openai") {
    if (hasValue(env.AGENTGRADE_OPENAI_MODEL)) {
      return env.AGENTGRADE_OPENAI_MODEL.trim();
    }
    if (hasValue(env.OPENAI_MODEL)) {
      return env.OPENAI_MODEL.trim();
    }
    return DEFAULT_MODELS.openai;
  }

  if (hasValue(env.AGENTGRADE_ANTHROPIC_MODEL)) {
    return env.AGENTGRADE_ANTHROPIC_MODEL.trim();
  }
  if (hasValue(env.ANTHROPIC_MODEL)) {
    return env.ANTHROPIC_MODEL.trim();
  }
  return DEFAULT_MODELS.anthropic;
}

function resolveDefaultProvider(env: NodeJS.ProcessEnv): ByokProvider | null {
  const openAiKeyPresent = readProviderKey("openai", env) !== null;
  const anthropicKeyPresent = readProviderKey("anthropic", env) !== null;

  if (openAiKeyPresent && anthropicKeyPresent) {
    return "anthropic";
  }
  if (anthropicKeyPresent) {
    return "anthropic";
  }
  if (openAiKeyPresent) {
    return "openai";
  }
  return null;
}

function modelForProvider(provider: ByokProvider, env: NodeJS.ProcessEnv): string {
  if (hasValue(env.AGENTGRADE_LLM_MODEL)) {
    return env.AGENTGRADE_LLM_MODEL.trim();
  }
  return modelFromEnv(provider, env);
}

export interface ResolveByokConfigOptions {
  provider?: ByokProvider | null;
  model?: string | null;
  env?: NodeJS.ProcessEnv;
}

export interface ResolvedByokConfig {
  provider: ByokProvider | null;
  model: string | null;
  apiKey: string | null;
  status: RuntimeByokStatus;
}

export function resolveRuntimeByokStatus(env: NodeJS.ProcessEnv = process.env): RuntimeByokStatus {
  const openAiModel = modelFromEnv("openai", env);
  const anthropicModel = modelFromEnv("anthropic", env);
  const openAiKeyPresent = readProviderKey("openai", env) !== null;
  const anthropicKeyPresent = readProviderKey("anthropic", env) !== null;

  return {
    available: openAiKeyPresent || anthropicKeyPresent,
    defaultProvider: resolveDefaultProvider(env),
    providers: {
      openai: {
        keyPresent: openAiKeyPresent,
        model: openAiModel
      },
      anthropic: {
        keyPresent: anthropicKeyPresent,
        model: anthropicModel
      }
    }
  };
}

export function resolveByokConfig(options: ResolveByokConfigOptions = {}): ResolvedByokConfig {
  const env = options.env ?? process.env;
  const status = resolveRuntimeByokStatus(env);
  const explicitProvider = options.provider ?? parseProvider(env.AGENTGRADE_LLM_PROVIDER);
  const provider = explicitProvider ?? status.defaultProvider;

  if (!provider) {
    return {
      provider: null,
      model: null,
      apiKey: null,
      status
    };
  }

  const resolvedModel =
    hasValue(options.model ?? undefined) ? (options.model ?? "").trim() : modelForProvider(provider, env);
  const apiKey = readProviderKey(provider, env);

  return {
    provider,
    model: resolvedModel,
    apiKey,
    status
  };
}

