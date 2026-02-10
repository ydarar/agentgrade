import type { ByokProvider } from "../types/index.js";
import type { ResolvedByokConfig } from "./config.js";
import type { ByokFeatureSummary } from "./features.js";

const REQUEST_TIMEOUT_MS = 20_000;
const MAX_ATTEMPTS = 3;

function sleep(milliseconds: number): Promise<void> {
  return new Promise((resolve) => {
    setTimeout(resolve, milliseconds);
  });
}

function boundedBackoff(attempt: number): number {
  const base = 250 * 2 ** Math.max(0, attempt - 1);
  const jitter = Math.floor(Math.random() * 120);
  return Math.min(1_500, base + jitter);
}

function withTimeout(milliseconds: number): { controller: AbortController; timeout: NodeJS.Timeout } {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), milliseconds);
  return { controller, timeout };
}

function bindAbortSignal(target: AbortController, source?: AbortSignal): (() => void) | null {
  if (!source) {
    return null;
  }
  if (source.aborted) {
    target.abort(source.reason);
    return null;
  }
  const onAbort = () => target.abort(source.reason);
  source.addEventListener("abort", onAbort, { once: true });
  return () => source.removeEventListener("abort", onAbort);
}

function buildSystemPrompt(provider: ByokProvider): string {
  return [
    "You are Agentgrade BYOK intelligence.",
    "Produce only strict JSON. No markdown, no prose, no code fences.",
    "Return object with exact keys:",
    "archetype, confidence, ambiguities, signals, capabilityGaps, recommendationIntents.",
    "archetype enum: web_app, api_service, mobile_app, data_ml, cli_library, infra_devops, unknown.",
    "confidence in [0,1].",
    "signals: array of {source, feature, weight, evidenceRefs}. source enum: codebase, transcript, setup.",
    "capabilityGaps: array of {capability, reason, severity}. severity enum: low, medium, high.",
    "recommendationIntents: array of {name, capability, tier, reason, expectedImpact, confidence, riskLevel}.",
    "tier enum: core, high_leverage, optional. riskLevel enum: low, medium, high.",
    "Base recommendations on project success probability and setup friction reduction.",
    `Provider context: ${provider}.`
  ].join("\n");
}

function buildUserPrompt(features: ByokFeatureSummary): string {
  return [
    "Analyze the following sanitized project and session feature summary.",
    "Prefer conservative recommendations under uncertainty.",
    "JSON input:",
    JSON.stringify(features)
  ].join("\n");
}

function extractOpenAiText(payload: unknown): string | null {
  if (typeof payload !== "object" || payload === null) {
    return null;
  }
  const outputText = (payload as { output_text?: unknown }).output_text;
  if (typeof outputText === "string" && outputText.trim().length > 0) {
    return outputText;
  }

  const output = (payload as { output?: unknown }).output;
  if (!Array.isArray(output)) {
    return null;
  }

  const chunks: string[] = [];
  for (const item of output) {
    if (typeof item !== "object" || item === null) {
      continue;
    }
    const content = (item as { content?: unknown }).content;
    if (!Array.isArray(content)) {
      continue;
    }
    for (const part of content) {
      if (typeof part !== "object" || part === null) {
        continue;
      }
      const text = (part as { text?: unknown }).text;
      if (typeof text === "string" && text.trim().length > 0) {
        chunks.push(text);
      }
    }
  }

  return chunks.length > 0 ? chunks.join("\n") : null;
}

function extractAnthropicText(payload: unknown): string | null {
  if (typeof payload !== "object" || payload === null) {
    return null;
  }
  const content = (payload as { content?: unknown }).content;
  if (!Array.isArray(content)) {
    return null;
  }
  const chunks: string[] = [];
  for (const block of content) {
    if (typeof block !== "object" || block === null) {
      continue;
    }
    const type = (block as { type?: unknown }).type;
    const text = (block as { text?: unknown }).text;
    if (type === "text" && typeof text === "string" && text.trim().length > 0) {
      chunks.push(text);
    }
  }
  return chunks.length > 0 ? chunks.join("\n") : null;
}

async function callOpenAi(
  config: ResolvedByokConfig,
  features: ByokFeatureSummary,
  signal?: AbortSignal
): Promise<string> {
  const { controller, timeout } = withTimeout(REQUEST_TIMEOUT_MS);
  const unbind = bindAbortSignal(controller, signal);
  const response = await fetch("https://api.openai.com/v1/responses", {
    method: "POST",
    signal: controller.signal,
    headers: {
      "content-type": "application/json",
      authorization: `Bearer ${config.apiKey ?? ""}`
    },
    body: JSON.stringify({
      model: config.model,
      temperature: 0,
      input: [
        {
          role: "system",
          content: [{ type: "input_text", text: buildSystemPrompt("openai") }]
        },
        {
          role: "user",
          content: [{ type: "input_text", text: buildUserPrompt(features) }]
        }
      ]
    })
  }).finally(() => {
    clearTimeout(timeout);
    unbind?.();
  });

  if (!response.ok) {
    throw new Error(`OpenAI request failed with status ${response.status}.`);
  }

  const payload = (await response.json()) as unknown;
  const text = extractOpenAiText(payload);
  if (!text) {
    throw new Error("OpenAI response did not include a text payload.");
  }
  return text;
}

async function callAnthropic(
  config: ResolvedByokConfig,
  features: ByokFeatureSummary,
  signal?: AbortSignal
): Promise<string> {
  const { controller, timeout } = withTimeout(REQUEST_TIMEOUT_MS);
  const unbind = bindAbortSignal(controller, signal);
  const response = await fetch("https://api.anthropic.com/v1/messages", {
    method: "POST",
    signal: controller.signal,
    headers: {
      "content-type": "application/json",
      "x-api-key": config.apiKey ?? "",
      "anthropic-version": "2023-06-01"
    },
    body: JSON.stringify({
      model: config.model,
      max_tokens: 1600,
      temperature: 0,
      system: buildSystemPrompt("anthropic"),
      messages: [
        {
          role: "user",
          content: [{ type: "text", text: buildUserPrompt(features) }]
        }
      ]
    })
  }).finally(() => {
    clearTimeout(timeout);
    unbind?.();
  });

  if (!response.ok) {
    throw new Error(`Anthropic request failed with status ${response.status}.`);
  }

  const payload = (await response.json()) as unknown;
  const text = extractAnthropicText(payload);
  if (!text) {
    throw new Error("Anthropic response did not include text content.");
  }
  return text;
}

async function callProvider(
  config: ResolvedByokConfig,
  features: ByokFeatureSummary,
  signal?: AbortSignal
): Promise<string> {
  if (!config.provider || !config.apiKey || !config.model) {
    throw new Error("BYOK provider configuration is incomplete.");
  }

  if (config.provider === "openai") {
    return callOpenAi(config, features, signal);
  }
  return callAnthropic(config, features, signal);
}

export async function requestByokDraft(
  config: ResolvedByokConfig,
  features: ByokFeatureSummary,
  signal?: AbortSignal
): Promise<string> {
  let lastError: unknown = null;
  for (let attempt = 1; attempt <= MAX_ATTEMPTS; attempt += 1) {
    if (signal?.aborted) {
      throw new Error("BYOK provider call aborted.");
    }
    try {
      return await callProvider(config, features, signal);
    } catch (error) {
      lastError = error;
      if (attempt >= MAX_ATTEMPTS) {
        break;
      }
      if (signal?.aborted) {
        break;
      }
      await sleep(boundedBackoff(attempt));
    }
  }
  const message = lastError instanceof Error ? lastError.message : "Unknown BYOK provider failure.";
  throw new Error(message);
}
