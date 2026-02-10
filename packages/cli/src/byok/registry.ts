import type { McpRiskLevel, RegistryMcpEntry } from "../types/index.js";

const CATALOG_ENDPOINTS = [
  "https://registry.modelcontextprotocol.io/v0/servers",
  "https://registry.modelcontextprotocol.io/v0/registry",
  "https://registry.modelcontextprotocol.io/servers.json"
];
const FETCH_TIMEOUT_MS = 12_000;

function isObject(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function asString(value: unknown): string | null {
  return typeof value === "string" && value.trim().length > 0 ? value.trim() : null;
}

function asStringArray(value: unknown): string[] {
  if (!Array.isArray(value)) {
    return [];
  }
  return value
    .filter((entry): entry is string => typeof entry === "string")
    .map((entry) => entry.trim())
    .filter((entry) => entry.length > 0);
}

function tokenized(value: string): string[] {
  return value
    .toLowerCase()
    .split(/[^a-z0-9]+/g)
    .map((token) => token.trim())
    .filter((token) => token.length > 0);
}

function inferRiskLevel(entry: Record<string, unknown>, tags: string[]): McpRiskLevel {
  const normalized = tags.map((tag) => tag.toLowerCase());
  const text = JSON.stringify(entry).toLowerCase();
  if (
    normalized.some((tag) => tag.includes("admin") || tag.includes("prod") || tag.includes("destructive")) ||
    text.includes("delete") ||
    text.includes("destroy")
  ) {
    return "high";
  }
  if (normalized.some((tag) => tag.includes("cloud") || tag.includes("deployment") || tag.includes("infra"))) {
    return "medium";
  }
  return "low";
}

function normalizeEntry(entry: Record<string, unknown>): RegistryMcpEntry | null {
  const registryId =
    asString(entry.id) ??
    asString(entry.slug) ??
    asString(entry.serverId) ??
    asString(entry.name)?.toLowerCase().replace(/[^a-z0-9]+/g, "-") ??
    null;
  const name = asString(entry.name) ?? registryId;
  if (!registryId || !name) {
    return null;
  }

  const description = asString(entry.description) ?? "";
  const tags = [
    ...asStringArray(entry.tags),
    ...asStringArray(entry.categories),
    ...asStringArray(entry.useCases),
    ...tokenized(description)
  ];
  const capabilities = [
    ...asStringArray(entry.capabilities),
    ...asStringArray(entry.features),
    ...asStringArray(entry.tools)
  ];

  let sourceUrl =
    asString(entry.url) ??
    asString(entry.homepage) ??
    (isObject(entry.repository) ? asString(entry.repository.url) : null) ??
    null;
  if (sourceUrl && sourceUrl.startsWith("//")) {
    sourceUrl = `https:${sourceUrl}`;
  }

  return {
    registryId,
    name,
    description,
    tags: [...new Set(tags.map((tag) => tag.toLowerCase()))].slice(0, 50),
    capabilities: [...new Set(capabilities.map((capability) => capability.toLowerCase()))].slice(0, 50),
    sourceUrl,
    riskLevel: inferRiskLevel(entry, tags)
  };
}

function extractEntries(payload: unknown): RegistryMcpEntry[] {
  const rawEntries: Record<string, unknown>[] = [];

  if (Array.isArray(payload)) {
    for (const entry of payload) {
      if (isObject(entry)) {
        rawEntries.push(entry);
      }
    }
  } else if (isObject(payload)) {
    if (Array.isArray(payload.items)) {
      for (const entry of payload.items) {
        if (isObject(entry)) {
          rawEntries.push(entry);
        }
      }
    }
    if (Array.isArray(payload.servers)) {
      for (const entry of payload.servers) {
        if (isObject(entry)) {
          rawEntries.push(entry);
        }
      }
    } else if (isObject(payload.servers)) {
      for (const [id, value] of Object.entries(payload.servers)) {
        if (isObject(value)) {
          rawEntries.push({ id, ...value });
        }
      }
    }
    if (Array.isArray(payload.data)) {
      for (const entry of payload.data) {
        if (isObject(entry)) {
          rawEntries.push(entry);
        }
      }
    }
  }

  const deduped = new Map<string, RegistryMcpEntry>();
  for (const entry of rawEntries) {
    const normalized = normalizeEntry(entry);
    if (!normalized) {
      continue;
    }
    deduped.set(normalized.registryId, normalized);
  }
  return [...deduped.values()];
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

async function fetchJson(url: string, signal?: AbortSignal): Promise<unknown> {
  const controller = new AbortController();
  const unbind = bindAbortSignal(controller, signal);
  const timeout = setTimeout(() => controller.abort(), FETCH_TIMEOUT_MS);
  try {
    const response = await fetch(url, {
      method: "GET",
      signal: controller.signal,
      headers: {
        accept: "application/json"
      }
    });
    if (!response.ok) {
      throw new Error(`Registry request failed with status ${response.status}`);
    }
    return (await response.json()) as unknown;
  } finally {
    clearTimeout(timeout);
    unbind?.();
  }
}

export interface RegistryCatalog {
  source: string;
  entries: RegistryMcpEntry[];
}

export async function fetchRegistryCatalog(signal?: AbortSignal): Promise<RegistryCatalog> {
  let lastError: unknown = null;
  for (const endpoint of CATALOG_ENDPOINTS) {
    if (signal?.aborted) {
      throw new Error("Registry fetch aborted.");
    }
    try {
      const payload = await fetchJson(endpoint, signal);
      const entries = extractEntries(payload);
      if (entries.length > 0) {
        return {
          source: endpoint,
          entries
        };
      }
    } catch (error) {
      lastError = error;
    }
  }

  const message = lastError instanceof Error ? lastError.message : "Unable to fetch MCP registry catalog.";
  throw new Error(message);
}
