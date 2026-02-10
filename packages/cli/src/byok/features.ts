import { readdir, readFile } from "node:fs/promises";
import path from "node:path";
import type { ParsedSession, SessionAnalysisResult, SetupSnapshot } from "../types/index.js";

function isObject(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function lowerSet(values: string[]): Set<string> {
  return new Set(values.map((value) => value.toLowerCase()));
}

function pushUnique(target: string[], value: string): void {
  if (!target.includes(value)) {
    target.push(value);
  }
}

async function readProjectTopLevel(projectPath: string): Promise<string[]> {
  try {
    const entries = await readdir(projectPath, { withFileTypes: true });
    return entries
      .filter((entry) => entry.name !== ".git")
      .map((entry) => entry.name)
      .sort((left, right) => left.localeCompare(right));
  } catch {
    return [];
  }
}

async function readPackageJson(projectPath: string): Promise<Record<string, unknown> | null> {
  const packageJsonPath = path.join(projectPath, "package.json");
  try {
    const content = await readFile(packageJsonPath, "utf8");
    const parsed = JSON.parse(content) as unknown;
    return isObject(parsed) ? parsed : null;
  } catch {
    return null;
  }
}

function collectDependencyNames(packageJson: Record<string, unknown> | null): Set<string> {
  if (!packageJson) {
    return new Set();
  }

  const names: string[] = [];
  for (const field of ["dependencies", "devDependencies", "peerDependencies", "optionalDependencies"] as const) {
    const value = packageJson[field];
    if (!isObject(value)) {
      continue;
    }
    names.push(...Object.keys(value));
  }
  return lowerSet(names);
}

function detectFrameworks(topLevelFiles: string[], dependencyNames: Set<string>): string[] {
  const frameworks: string[] = [];
  const topLevel = lowerSet(topLevelFiles);

  if (
    topLevel.has("next.config.js") ||
    topLevel.has("next.config.mjs") ||
    topLevel.has("next.config.ts") ||
    dependencyNames.has("next")
  ) {
    frameworks.push("nextjs");
  }
  if (dependencyNames.has("react")) {
    frameworks.push("react");
  }
  if (dependencyNames.has("vue")) {
    frameworks.push("vue");
  }
  if (dependencyNames.has("@nestjs/core")) {
    frameworks.push("nestjs");
  }
  if (dependencyNames.has("express")) {
    frameworks.push("express");
  }
  if (dependencyNames.has("fastify")) {
    frameworks.push("fastify");
  }
  if (topLevel.has("pyproject.toml") || topLevel.has("requirements.txt")) {
    frameworks.push("python");
  }
  if (topLevel.has("go.mod")) {
    frameworks.push("go");
  }
  if (topLevel.has("cargo.toml")) {
    frameworks.push("rust");
  }
  if (topLevel.has("dockerfile") || topLevel.has("docker-compose.yml")) {
    frameworks.push("containerized");
  }
  if (topLevel.has("terraform") || topLevel.has("main.tf")) {
    frameworks.push("terraform");
  }

  return frameworks;
}

function detectLanguages(topLevelFiles: string[], dependencyNames: Set<string>): string[] {
  const languages: string[] = [];
  const topLevel = lowerSet(topLevelFiles);

  if (
    topLevel.has("package.json") ||
    dependencyNames.size > 0 ||
    topLevel.has("tsconfig.json") ||
    topLevel.has("jsconfig.json")
  ) {
    pushUnique(languages, "javascript_typescript");
  }
  if (topLevel.has("pyproject.toml") || topLevel.has("requirements.txt")) {
    pushUnique(languages, "python");
  }
  if (topLevel.has("go.mod")) {
    pushUnique(languages, "go");
  }
  if (topLevel.has("cargo.toml")) {
    pushUnique(languages, "rust");
  }
  if (topLevel.has("pom.xml") || topLevel.has("build.gradle") || topLevel.has("build.gradle.kts")) {
    pushUnique(languages, "jvm");
  }
  if (topLevel.has("gemfile")) {
    pushUnique(languages, "ruby");
  }

  return languages;
}

function detectArchetypeHints(topLevelFiles: string[], dependencyNames: Set<string>): string[] {
  const hints: string[] = [];
  const topLevel = lowerSet(topLevelFiles);

  if (dependencyNames.has("next") || dependencyNames.has("react") || topLevel.has("app")) {
    hints.push("web_app");
  }
  if (dependencyNames.has("express") || dependencyNames.has("fastify") || dependencyNames.has("@nestjs/core")) {
    hints.push("api_service");
  }
  if (
    dependencyNames.has("react-native") ||
    topLevel.has("android") ||
    topLevel.has("ios") ||
    topLevel.has("app.json")
  ) {
    hints.push("mobile_app");
  }
  if (
    dependencyNames.has("tensorflow") ||
    dependencyNames.has("torch") ||
    topLevel.has("notebooks") ||
    topLevel.has("models")
  ) {
    hints.push("data_ml");
  }
  if (
    dependencyNames.has("commander") ||
    dependencyNames.has("yargs") ||
    topLevel.has("bin") ||
    topLevel.has("cli.ts")
  ) {
    hints.push("cli_library");
  }
  if (topLevel.has("terraform") || topLevel.has("k8s") || topLevel.has("helm") || topLevel.has(".github")) {
    hints.push("infra_devops");
  }

  return hints;
}

function sessionToolUsage(parsedSession: ParsedSession | null): Record<string, number> {
  const usage: Record<string, number> = {};
  if (!parsedSession) {
    return usage;
  }
  for (const event of parsedSession.events) {
    if (event.type !== "tool_call") {
      continue;
    }
    usage[event.toolName] = (usage[event.toolName] ?? 0) + 1;
  }
  return usage;
}

function initialPrompt(parsedSession: ParsedSession | null): string {
  if (!parsedSession) {
    return "";
  }
  const firstUserMessage = parsedSession.events.find((event) => event.type === "user_message");
  if (!firstUserMessage || firstUserMessage.type !== "user_message") {
    return "";
  }
  return firstUserMessage.text.slice(0, 500);
}

export interface ByokFeatureSummary {
  projectPath: string;
  codebase: {
    topLevelFiles: string[];
    frameworks: string[];
    languages: string[];
    archetypeHints: string[];
  };
  transcript: {
    available: boolean;
    initialPrompt: string;
    toolUsage: Record<string, number>;
    mcpToolsUsed: string[];
  };
  setup: {
    hasClaudeMd: boolean;
    hasSessionEndHook: boolean;
    mcpServers: string[];
    mcpToolCount: number;
  };
  metrics: {
    wastePercentage: number | null;
    retryRate: number | null;
    outOfScopeCount: number | null;
  };
}

export interface CollectByokFeatureSummaryOptions {
  projectPath: string;
  setupSnapshot: SetupSnapshot;
  parsedSession?: ParsedSession | null;
  analysis?: SessionAnalysisResult | null;
}

export async function collectByokFeatureSummary(
  options: CollectByokFeatureSummaryOptions
): Promise<ByokFeatureSummary> {
  const topLevelFiles = await readProjectTopLevel(options.projectPath);
  const packageJson = await readPackageJson(options.projectPath);
  const dependencyNames = collectDependencyNames(packageJson);
  const frameworks = detectFrameworks(topLevelFiles, dependencyNames);
  const languages = detectLanguages(topLevelFiles, dependencyNames);
  const archetypeHints = detectArchetypeHints(topLevelFiles, dependencyNames);

  return {
    projectPath: path.resolve(options.projectPath),
    codebase: {
      topLevelFiles,
      frameworks,
      languages,
      archetypeHints
    },
    transcript: {
      available: !!options.parsedSession,
      initialPrompt: initialPrompt(options.parsedSession ?? null),
      toolUsage: sessionToolUsage(options.parsedSession ?? null),
      mcpToolsUsed: options.parsedSession?.mcpToolsUsed ?? []
    },
    setup: {
      hasClaudeMd: options.setupSnapshot.claudeMd.exists,
      hasSessionEndHook: options.setupSnapshot.hooks.hasSessionEndHook,
      mcpServers: options.setupSnapshot.mcp.servers,
      mcpToolCount: options.setupSnapshot.mcp.toolCount
    },
    metrics: {
      wastePercentage: options.analysis ? Number(options.analysis.waste.wastePercentage.toFixed(2)) : null,
      retryRate: options.analysis ? Number(options.analysis.retries.retryRate.toFixed(2)) : null,
      outOfScopeCount: options.analysis ? options.analysis.scope.outOfScopeFiles.length : null
    }
  };
}
