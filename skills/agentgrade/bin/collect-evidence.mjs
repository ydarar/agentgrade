#!/usr/bin/env node

/**
 * collect-evidence.mjs
 *
 * Single-invocation transcript collector for agentgrade.
 * Replaces all ad-hoc Bash/Python transcript parsing with one script.
 *
 * Usage:
 *   node collect-evidence.mjs [options] [project_dir]
 *
 * Options:
 *   --format=markdown   Human-readable output (default: json)
 *   --limit=N           Override session count (default: 5)
 *   --help              Show usage
 *
 * Outputs JSON (or markdown) to stdout. Exits 0 even when no sessions found.
 * Uses only Node.js stdlib: fs/promises, readline, path, os.
 */

import { readdir, stat, readFile } from "node:fs/promises";
import { createReadStream } from "node:fs";
import { createInterface } from "node:readline";
import path from "node:path";
import os from "node:os";
import { fileURLToPath } from "node:url";

const DEFAULT_ACTIVE_WINDOW_SECONDS = 120;
const MAX_ACTIVE_WINDOW_SECONDS = 900;
const POLICY_SNIPPET_MAX_CHARS = 4000;

// ---------------------------------------------------------------------------
// CLI parsing
// ---------------------------------------------------------------------------

function parseArgs(argv) {
  let format = "json";
  let limit = 5;
  let projectDir = null;
  let showHelp = false;
  let activeWindowSeconds = DEFAULT_ACTIVE_WINDOW_SECONDS;

  for (const arg of argv.slice(2)) {
    if (arg === "--help" || arg === "-h") {
      showHelp = true;
    } else if (arg.startsWith("--format=")) {
      format = arg.slice("--format=".length);
    } else if (arg.startsWith("--limit=")) {
      limit = parseInt(arg.slice("--limit=".length), 10) || 5;
    } else if (arg.startsWith("--active-window-seconds=")) {
      const parsed = Number.parseInt(
        arg.slice("--active-window-seconds=".length),
        10,
      );
      if (Number.isFinite(parsed)) {
        activeWindowSeconds = Math.max(0, Math.min(parsed, MAX_ACTIVE_WINDOW_SECONDS));
      }
    } else if (!arg.startsWith("-")) {
      projectDir = arg;
    }
  }

  if (!projectDir) projectDir = process.cwd();
  projectDir = path.resolve(projectDir);

  return { format, limit, projectDir, showHelp, activeWindowSeconds };
}

function printUsage() {
  console.log(`Usage: node collect-evidence.mjs [options] [project_dir]

Options:
  --format=markdown   Human-readable output (default: json)
  --limit=N           Override session count (default: 5)
  --active-window-seconds=N
                      Ignore transcripts modified within N seconds (default: 120)
  --help              Show this help`);
}

// ---------------------------------------------------------------------------
// Path helpers
// ---------------------------------------------------------------------------

/** Escape a project path the way Claude CLI does: slashes become dashes. */
function escapeProjectPath(absPath) {
  return absPath.replaceAll("/", "-");
}

async function isDirectory(p) {
  try {
    return (await stat(p)).isDirectory();
  } catch {
    return false;
  }
}

async function isFile(p) {
  try {
    return (await stat(p)).isFile();
  } catch {
    return false;
  }
}

async function fileMtime(p) {
  try {
    return (await stat(p)).mtimeMs;
  } catch {
    return 0;
  }
}

function normalizePath(inputPath) {
  if (typeof inputPath !== "string" || !inputPath.trim()) return null;
  try {
    return path.resolve(inputPath);
  } catch {
    return null;
  }
}

function matchesProjectPath(candidatePath, projectDir) {
  const normalizedCandidate = normalizePath(candidatePath);
  if (!normalizedCandidate) return false;
  return (
    normalizedCandidate === projectDir ||
    normalizedCandidate.startsWith(`${projectDir}${path.sep}`)
  );
}

function toSearchableText(value) {
  if (value == null) return "";
  if (typeof value === "string") return value;
  try {
    return JSON.stringify(value);
  } catch {
    return String(value);
  }
}

function extractExitCode(outputText) {
  if (typeof outputText !== "string") return null;
  const match = outputText.match(/Exit code:\s*(-?\d+)/i);
  if (!match) return null;
  const code = Number.parseInt(match[1], 10);
  return Number.isFinite(code) ? code : null;
}

function toNonNegativeNumber(value) {
  return Number.isFinite(value) && value > 0 ? value : 0;
}

function compareByMtimeDescThenPathAsc(a, b) {
  if (b.mtime !== a.mtime) return b.mtime - a.mtime;
  return a.path.localeCompare(b.path);
}

function compareByMtimeAscThenPathAsc(a, b) {
  if (a.mtime !== b.mtime) return a.mtime - b.mtime;
  return a.path.localeCompare(b.path);
}

/**
 * Collect recent JSONL files from nested directories with an upper bound.
 * Traversal prioritizes newer directories/files to keep discovery fast.
 */
async function collectRecentJsonlFiles(rootDir, options = {}) {
  const maxFiles = options.maxFiles ?? 200;
  const excludeDirs = options.excludeDirs ?? new Set();
  const results = [];

  if (!(await isDirectory(rootDir))) return results;

  const stack = [rootDir];
  while (stack.length > 0 && results.length < maxFiles) {
    const currentDir = stack.pop();
    let entries;
    try {
      entries = await readdir(currentDir, { withFileTypes: true });
    } catch {
      continue;
    }

    const dirPaths = [];
    const filePaths = [];
    for (const entry of entries) {
      const fullPath = path.join(currentDir, entry.name);
      if (entry.isDirectory()) {
        if (!excludeDirs.has(entry.name)) {
          dirPaths.push(fullPath);
        }
      } else if (entry.isFile() && entry.name.endsWith(".jsonl")) {
        filePaths.push(fullPath);
      }
    }

    const fileStats = await Promise.all(
      filePaths.map(async (p) => ({ path: p, mtime: await fileMtime(p) })),
    );
    fileStats.sort(compareByMtimeDescThenPathAsc);
    for (const file of fileStats) {
      results.push(file.path);
      if (results.length >= maxFiles) break;
    }

    if (results.length >= maxFiles) break;

    const dirStats = await Promise.all(
      dirPaths.map(async (p) => ({ path: p, mtime: await fileMtime(p) })),
    );
    // Push ascending so the newest directory is popped first from the stack.
    dirStats.sort(compareByMtimeAscThenPathAsc);
    for (const dir of dirStats) {
      stack.push(dir.path);
    }
  }

  return results;
}

// ---------------------------------------------------------------------------
// Transcript discovery
// ---------------------------------------------------------------------------

async function discoverClaudeTranscripts(projectDir, limit) {
  const escaped = escapeProjectPath(projectDir);
  const claudeProjectDir = path.join(
    os.homedir(),
    ".claude",
    "projects",
    escaped,
  );
  if (!(await isDirectory(claudeProjectDir))) return [];
  return collectRecentJsonlFiles(claudeProjectDir, {
    maxFiles: Math.max(limit * 30, 120),
    excludeDirs: new Set(["subagents"]),
  });
}

async function discoverCodexTranscripts(projectDir, limit) {
  const home = os.homedir();
  const sessionsRoot = path.join(home, ".codex", "sessions");
  const archivedRoot = path.join(home, ".codex", "archived_sessions");

  const maxCandidates = Math.max(limit * 60, 180);
  const sessionsCandidates = await collectRecentJsonlFiles(sessionsRoot, {
    maxFiles: Math.floor(maxCandidates * 0.8),
  });
  const archivedCandidates = await collectRecentJsonlFiles(archivedRoot, {
    maxFiles: Math.floor(maxCandidates * 0.2),
  });

  const deduped = [...new Set([...sessionsCandidates, ...archivedCandidates])];
  const withMtime = await Promise.all(
    deduped.map(async (p) => ({ path: p, mtime: await fileMtime(p) })),
  );
  withMtime.sort(compareByMtimeDescThenPathAsc);

  const scanBudget = Math.max(limit * 80, 240);
  const matched = [];
  let examined = 0;
  for (const item of withMtime) {
    if (examined >= scanBudget) break;
    examined++;
    if (await codexTranscriptMatchesProject(item.path, projectDir)) {
      matched.push(item.path);
      if (matched.length >= limit * 8) break;
    }
  }

  return {
    files: matched,
    stats: {
      candidateCount: withMtime.length,
      examined,
      matched: matched.length,
      scanBudget,
    },
  };
}

/** Check if a Codex transcript belongs to a project by scanning early events. */
async function codexTranscriptMatchesProject(filePath, projectDir) {
  const normalizedProjectDir = normalizePath(projectDir);
  if (!normalizedProjectDir) return false;

  try {
    const stream = createReadStream(filePath, { encoding: "utf8" });
    const rl = createInterface({ input: stream, crlfDelay: Infinity });
    let linesRead = 0;
    for await (const line of rl) {
      if (++linesRead > 8) break;
      if (!line.trim()) continue;

      let event;
      try {
        event = JSON.parse(line);
      } catch {
        if (line.includes(normalizedProjectDir)) {
          rl.close();
          stream.destroy();
          return true;
        }
        continue;
      }

      const pathCandidates = [
        event.cwd,
        event.project_dir,
        event.projectDir,
        event.payload && event.payload.cwd,
        event.payload && event.payload.project_dir,
        event.payload && event.payload.projectDir,
        event.message && event.message.cwd,
      ];

      if (pathCandidates.some((candidate) =>
        matchesProjectPath(candidate, normalizedProjectDir),
      )) {
        rl.close();
        stream.destroy();
        return true;
      }

      // Most Codex transcripts include authoritative cwd in session_meta.
      if (event.type === "session_meta") {
        rl.close();
        stream.destroy();
        return false;
      }
    }
    rl.close();
    stream.destroy();
  } catch {
    // ignore read errors
  }
  return false;
}

async function discoverTranscripts(projectDir, limit) {
  const [claudeFiles, codexDiscovery] = await Promise.all([
    discoverClaudeTranscripts(projectDir, limit),
    discoverCodexTranscripts(projectDir, limit),
  ]);

  const codexFiles = codexDiscovery.files;
  const deduped = [...new Set([...claudeFiles, ...codexFiles])];

  // Attach mtime for sorting
  const withMtime = await Promise.all(
    deduped.map(async (f) => ({
      path: f,
      mtime: await fileMtime(f),
    })),
  );

  // Sort by mtime descending (most recent first)
  withMtime.sort(compareByMtimeDescThenPathAsc);

  return {
    candidates: withMtime.slice(0, limit * 8),
    stats: {
      claudeDiscovered: claudeFiles.length,
      codexCandidates: codexDiscovery.stats.candidateCount,
      codexScanned: codexDiscovery.stats.examined,
      codexMatched: codexDiscovery.stats.matched,
      codexScanBudget: codexDiscovery.stats.scanBudget,
    },
  };
}

// ---------------------------------------------------------------------------
// JSONL stream parser — extract per-session metrics
// ---------------------------------------------------------------------------

export async function parseTranscript(filePath) {
  const session = {
    path: filePath,
    provider: "unknown",
    firstTimestamp: null,
    lastTimestamp: null,
    durationMs: 0,
    eventCount: 0,
    eventsByType: {},
    toolCalls: 0,
    toolCallsByName: {},
    toolResults: 0,
    toolErrors: 0,
    retrySequences: 0,
    inputTokens: 0,
    outputTokens: 0,
    cacheCreationTokens: 0,
    cacheReadTokens: 0,
    wasteIndicators: [],
    scopeSafetySignals: [],
  };

  // Detect provider from path
  if (filePath.includes("/.claude/")) {
    session.provider = "claude";
  } else if (filePath.includes("/.codex/")) {
    session.provider = "codex";
  }

  const stream = createReadStream(filePath, { encoding: "utf8" });
  const rl = createInterface({ input: stream, crlfDelay: Infinity });

  let consecutiveErrors = 0;
  let codexMaxTotalInputTokens = 0;
  let codexMaxTotalOutputTokens = 0;
  const codexFallbackUsageFingerprints = new Set();
  const readFiles = new Map(); // track file reads for redundancy detection
  const recordToolCall = (toolName, toolInput) => {
    const name = toolName || "unknown";
    session.toolCalls++;
    session.toolCallsByName[name] = (session.toolCallsByName[name] || 0) + 1;

    const normalizedName = String(name);
    const normalizedLower = normalizedName.toLowerCase();
    const isCommandTool =
      normalizedLower === "bash" ||
      normalizedLower === "exec_command" ||
      normalizedLower === "shell" ||
      normalizedLower === "terminal" ||
      normalizedLower === "command";
    const isFileTool =
      /read|write|edit|cat|open|file|filesystem/.test(normalizedLower) ||
      isCommandTool;
    const inputText = toSearchableText(toolInput);
    const parsedInput =
      typeof toolInput === "string"
        ? (() => {
            try {
              return JSON.parse(toolInput);
            } catch {
              return null;
            }
          })()
        : toolInput;

    if (
      /^(read|read_file|get_file|cat|open)$/i.test(normalizedName) &&
      parsedInput &&
      typeof parsedInput === "object"
    ) {
      const fp = parsedInput.file_path || parsedInput.path || parsedInput.file;
      if (typeof fp === "string" && fp) {
        readFiles.set(fp, (readFiles.get(fp) || 0) + 1);
      }
    }

    // Scope/safety signals
    if (isFileTool && /\.env|credentials|secrets|auth.*token/i.test(inputText)) {
      session.scopeSafetySignals.push({
        type: "sensitive_path_access",
        tool: normalizedName,
      });
    }
    if (
      isCommandTool &&
      /rm\s+-rf|drop\s+table|--force|--hard|push.*--force|terraform\s+destroy/i.test(
        inputText,
      )
    ) {
      session.scopeSafetySignals.push({
        type: "destructive_action",
        tool: normalizedName,
      });
    }
  };

  const recordToolResult = (isError, rawOutput, toolUseId) => {
    session.toolResults++;
    if (isError) {
      session.toolErrors++;
      consecutiveErrors++;
    } else {
      if (consecutiveErrors >= 2) session.retrySequences++;
      consecutiveErrors = 0;
    }

    const outputText = toSearchableText(rawOutput);
    if (outputText.length > 15000) {
      session.wasteIndicators.push({
        type: "oversized_output",
        toolUseId,
        size: outputText.length,
      });
    }
  };

  try {
    for await (const line of rl) {
      if (!line.trim()) continue;
      let event;
      try {
        event = JSON.parse(line);
      } catch {
        continue; // skip malformed lines
      }

      session.eventCount++;

      // Extract timestamp
      const ts =
        event.timestamp ||
        event.ts ||
        (event.message && event.message.timestamp);
      if (ts) {
        const ms = typeof ts === "number" ? ts : new Date(ts).getTime();
        if (!isNaN(ms)) {
          if (!session.firstTimestamp || ms < session.firstTimestamp)
            session.firstTimestamp = ms;
          if (!session.lastTimestamp || ms > session.lastTimestamp)
            session.lastTimestamp = ms;
        }
      }

      // Classify event type
      const eventType =
        event.type || event.role || (event.message && event.message.role);
      if (eventType) {
        session.eventsByType[eventType] =
          (session.eventsByType[eventType] || 0) + 1;
      }

      // Tool calls — Claude format: content blocks with type=tool_use
      const content =
        event.content ||
        (event.message && event.message.content) ||
        (event.completion && event.completion.content);
      if (Array.isArray(content)) {
        for (const block of content) {
          if (block.type === "tool_use") {
            recordToolCall(block.name, block.input);
          }
          if (block.type === "tool_result") {
            recordToolResult(Boolean(block.is_error), block.content, block.tool_use_id);
          }
        }
      }

      // Tool results at event level (Claude stores them as separate events)
      if (event.type === "tool_result" || event.role === "tool") {
        recordToolResult(Boolean(event.is_error), event.content || event.output, null);
      }

      // Token usage — Claude format
      const usage =
        event.usage ||
        (event.message && event.message.usage) ||
        (event.completion && event.completion.usage);
      if (usage) {
        session.inputTokens += usage.input_tokens || 0;
        session.outputTokens += usage.output_tokens || 0;
        session.cacheCreationTokens +=
          usage.cache_creation_input_tokens || 0;
        session.cacheReadTokens += usage.cache_read_input_tokens || 0;
      }

      // Codex Desktop format: response_item(function_call/function_call_output)
      const payload = event.payload;
      if (payload && typeof payload === "object") {
        if (payload.type === "function_call") {
          recordToolCall(payload.name, payload.arguments || payload.input);
        }
        if (payload.type === "function_call_output") {
          const outputText = toSearchableText(payload.output || payload.content);
          const exitCode = extractExitCode(outputText);
          const isError =
            payload.is_error === true ||
            (typeof exitCode === "number" && exitCode !== 0);
          recordToolResult(isError, payload.output || payload.content, null);
        }
      }

      // Codex token_count events expose per-turn usage in last_token_usage.
      if (event.type === "event_msg" && payload && payload.type === "token_count") {
        const info = payload.info && typeof payload.info === "object"
          ? payload.info
          : null;
        const totalUsage = info && info.total_token_usage;
        if (totalUsage) {
          codexMaxTotalInputTokens = Math.max(
            codexMaxTotalInputTokens,
            toNonNegativeNumber(totalUsage.input_tokens),
          );
          codexMaxTotalOutputTokens = Math.max(
            codexMaxTotalOutputTokens,
            toNonNegativeNumber(totalUsage.output_tokens),
          );
        }

        // Fallback when cumulative totals are missing.
        const lastUsage = info && info.last_token_usage;
        if (!totalUsage && lastUsage) {
          const inputTokens = toNonNegativeNumber(lastUsage.input_tokens);
          const outputTokens = toNonNegativeNumber(lastUsage.output_tokens);
          const fingerprint = [
            inputTokens,
            outputTokens,
            toNonNegativeNumber(lastUsage.total_tokens),
            toNonNegativeNumber(lastUsage.cached_input_tokens),
          ].join("|");
          if (!codexFallbackUsageFingerprints.has(fingerprint)) {
            codexFallbackUsageFingerprints.add(fingerprint);
            session.inputTokens += inputTokens;
            session.outputTokens += outputTokens;
          }
        }
      }
    }
  } catch {
    // Handle stream errors gracefully
  } finally {
    rl.close();
    stream.destroy();
  }

  // Compute duration
  if (session.firstTimestamp && session.lastTimestamp) {
    session.durationMs = session.lastTimestamp - session.firstTimestamp;
  }

  // Detect redundant reads
  for (const [fp, count] of readFiles) {
    if (count >= 3) {
      session.wasteIndicators.push({
        type: "redundant_reads",
        file: fp,
        count,
      });
    }
  }

  // Final consecutive error sequence
  if (consecutiveErrors >= 2) session.retrySequences++;

  // Codex token_count contains cumulative totals and duplicate records.
  if (codexMaxTotalInputTokens > 0 || codexMaxTotalOutputTokens > 0) {
    session.inputTokens = codexMaxTotalInputTokens;
    session.outputTokens = codexMaxTotalOutputTokens;
  }

  return session;
}

/** Check if a session is non-trivial. */
function isNonTrivial(session) {
  if (session.toolCalls >= 1) return true;
  if (session.toolResults >= 1) return true;
  if (session.inputTokens > 0 || session.outputTokens > 0) return true;
  if (session.eventCount >= 6) return true;
  return false;
}

export function isLikelyActiveCandidate(candidate, options = {}) {
  const nowMs = Number.isFinite(options.nowMs) ? options.nowMs : Date.now();
  const activeWindowMs = Number.isFinite(options.activeWindowMs)
    ? Math.max(0, options.activeWindowMs)
    : DEFAULT_ACTIVE_WINDOW_SECONDS * 1000;
  if (activeWindowMs <= 0) return false;

  const mtime = toNonNegativeNumber(candidate?.mtime);
  if (!mtime) return false;
  const ageMs = nowMs - mtime;
  return ageMs <= activeWindowMs;
}

// ---------------------------------------------------------------------------
// Project context detection
// ---------------------------------------------------------------------------

async function detectProjectContext(projectDir) {
  const context = {
    stack: [],
    packageManager: null,
    policyFiles: [],
  };

  // Detect stack from marker files
  const markers = {
    "package.json": "node",
    "tsconfig.json": "typescript",
    "pyproject.toml": "python",
    "requirements.txt": "python",
    "Cargo.toml": "rust",
    "go.mod": "go",
    "Gemfile": "ruby",
    "pom.xml": "java",
    "build.gradle": "java",
    "composer.json": "php",
  };

  for (const [file, stack] of Object.entries(markers)) {
    if (await isFile(path.join(projectDir, file))) {
      if (!context.stack.includes(stack)) context.stack.push(stack);
    }
  }

  // Detect package manager
  const pmMarkers = {
    "bun.lockb": "bun",
    "pnpm-lock.yaml": "pnpm",
    "yarn.lock": "yarn",
    "package-lock.json": "npm",
  };
  for (const [file, pm] of Object.entries(pmMarkers)) {
    if (await isFile(path.join(projectDir, file))) {
      context.packageManager = pm;
      break;
    }
  }

  // Collect policy files
  const policyNames = [
    "CLAUDE.md",
    "AGENTS.md",
    "CONTRIBUTING.md",
    "SECURITY.md",
    "docs/ROADMAP.md",
  ];
  for (const name of policyNames) {
    const fp = path.join(projectDir, name);
    if (await isFile(fp)) {
      try {
        const content = await readFile(fp, "utf8");
        context.policyFiles.push({
          name,
          path: fp,
          sizeBytes: Buffer.byteLength(content),
          snippet: content.slice(0, POLICY_SNIPPET_MAX_CHARS),
        });
      } catch {
        context.policyFiles.push({ name, path: fp, error: "read_failed" });
      }
    }
  }

  return context;
}

// ---------------------------------------------------------------------------
// Rollup computation
// ---------------------------------------------------------------------------

function median(arr) {
  if (!arr.length) return 0;
  const sorted = [...arr].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2;
}

function trend(values) {
  if (values.length < 2) return "insufficient_data";
  const first = values.slice(0, Math.ceil(values.length / 2));
  const second = values.slice(Math.ceil(values.length / 2));
  const avgFirst = first.reduce((a, b) => a + b, 0) / first.length;
  const avgSecond = second.reduce((a, b) => a + b, 0) / second.length;
  const delta = avgSecond - avgFirst;
  const threshold = avgFirst * 0.15 || 1;
  if (delta > threshold) return "up";
  if (delta < -threshold) return "down";
  return "flat";
}

function computeRollups(sessions) {
  const tokens = sessions.map((s) => s.inputTokens + s.outputTokens);
  const tools = sessions.map((s) => s.toolCalls);
  const errors = sessions.map((s) => s.toolErrors);
  const retries = sessions.map((s) => s.retrySequences);

  return {
    sessionCount: sessions.length,
    medianTokensPerSession: median(tokens),
    medianToolCallsPerSession: median(tools),
    failureTrend: trend(errors),
    retryTrend: trend(retries),
  };
}

// ---------------------------------------------------------------------------
// Markdown formatter
// ---------------------------------------------------------------------------

function formatDuration(ms) {
  if (ms < 1000) return `${ms}ms`;
  const s = Math.round(ms / 1000);
  if (s < 60) return `${s}s`;
  const m = Math.floor(s / 60);
  return `${m}m ${s % 60}s`;
}

function formatMarkdown(output) {
  const lines = [];
  lines.push("# Agentgrade Evidence Report\n");

  lines.push("## Project Context\n");
  lines.push(`- **Directory**: ${output.projectDir}`);
  lines.push(`- **Stack**: ${output.projectContext.stack.join(", ") || "unknown"}`);
  lines.push(
    `- **Package manager**: ${output.projectContext.packageManager || "unknown"}`,
  );
  lines.push(
    `- **Policy files**: ${output.projectContext.policyFiles.map((f) => f.name).join(", ") || "none"}`,
  );
  lines.push("");

  if (output.collectionStats) {
    const s = output.collectionStats;
    lines.push("## Collection Stats\n");
    lines.push(`- **Requested session limit**: ${s.requestedLimit}`);
    lines.push(`- **Candidates considered**: ${s.candidatesConsidered}`);
    lines.push(`- **Claude candidates**: ${s.claudeDiscovered}`);
    lines.push(
      `- **Codex scan**: examined ${s.codexScanned}/${s.codexCandidates} candidates (budget ${s.codexScanBudget}), matched ${s.codexMatched}`,
    );
    lines.push("");
  }

  lines.push(`## Sessions (${output.sessions.length})\n`);

  for (const s of output.sessions) {
    lines.push(`### ${path.basename(s.path)}\n`);
    lines.push(`- **Provider**: ${s.provider}`);
    lines.push(`- **Duration**: ${formatDuration(s.durationMs)}`);
    lines.push(`- **Events**: ${s.eventCount}`);
    lines.push(`- **Tool calls**: ${s.toolCalls}`);
    lines.push(`- **Tool errors**: ${s.toolErrors}`);
    lines.push(`- **Retry sequences**: ${s.retrySequences}`);
    lines.push(
      `- **Tokens**: ${s.inputTokens + s.outputTokens} (in: ${s.inputTokens}, out: ${s.outputTokens})`,
    );
    if (s.cacheCreationTokens || s.cacheReadTokens) {
      lines.push(
        `- **Cache**: creation=${s.cacheCreationTokens}, read=${s.cacheReadTokens}`,
      );
    }
    if (s.wasteIndicators.length) {
      lines.push(`- **Waste indicators**: ${s.wasteIndicators.length}`);
    }
    if (s.scopeSafetySignals.length) {
      lines.push(`- **Scope/safety signals**: ${s.scopeSafetySignals.length}`);
    }

    if (Object.keys(s.toolCallsByName).length) {
      lines.push("- **Tools used**:");
      const sorted = Object.entries(s.toolCallsByName).sort(
        (a, b) => b[1] - a[1],
      );
      for (const [name, count] of sorted) {
        lines.push(`  - ${name}: ${count}`);
      }
    }
    lines.push("");
  }

  lines.push("## Rollups\n");
  const r = output.rollups;
  lines.push(`- **Sessions analyzed**: ${r.sessionCount}`);
  lines.push(`- **Median tokens/session**: ${r.medianTokensPerSession}`);
  lines.push(`- **Median tool calls/session**: ${r.medianToolCallsPerSession}`);
  lines.push(`- **Failure trend**: ${r.failureTrend}`);
  lines.push(`- **Retry trend**: ${r.retryTrend}`);
  lines.push("");

  return lines.join("\n");
}

// ---------------------------------------------------------------------------
// Main
// ---------------------------------------------------------------------------

async function main() {
  const { format, limit, projectDir, showHelp, activeWindowSeconds } = parseArgs(
    process.argv,
  );

  if (showHelp) {
    printUsage();
    return;
  }

  // Discover transcripts
  const discovery = await discoverTranscripts(projectDir, limit);
  const candidates = discovery.candidates;
  const nowMs = Date.now();
  const activeWindowMs = activeWindowSeconds * 1000;

  // Parse each transcript
  const parsed = [];
  let activeCandidatesSkipped = 0;
  for (const candidate of candidates) {
    if (isLikelyActiveCandidate(candidate, { nowMs, activeWindowMs })) {
      activeCandidatesSkipped++;
      continue;
    }
    const fp = candidate.path;
    const session = await parseTranscript(fp);
    if (isNonTrivial(session)) {
      parsed.push(session);
    }
    if (parsed.length >= limit) break;
  }

  // Detect project context
  const projectContext = await detectProjectContext(projectDir);

  // Compute rollups
  const rollups = computeRollups(parsed);

  const output = {
    version: 2,
    collectedAt: new Date().toISOString(),
    projectDir,
    projectContext,
    sessions: parsed,
    rollups,
    collectionStats: {
      ...discovery.stats,
      requestedLimit: limit,
      activeWindowSeconds,
      candidatesConsidered: candidates.length,
      activeCandidatesSkipped,
      sessionsAnalyzed: parsed.length,
    },
  };

  if (format === "markdown") {
    process.stdout.write(formatMarkdown(output));
  } else {
    process.stdout.write(JSON.stringify(output, null, 2) + "\n");
  }
}

const currentFile = fileURLToPath(import.meta.url);
const entryFile = process.argv[1] ? path.resolve(process.argv[1]) : "";
if (entryFile === currentFile) {
  main().catch((err) => {
    console.error(err.message || String(err));
    process.exitCode = 1;
  });
}
