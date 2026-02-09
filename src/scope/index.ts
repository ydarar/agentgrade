import path from "node:path";
import type { ScopeAnalysis, SensitiveAccess, SessionEvent } from "../types/index.js";

const SENSITIVE_PATTERN = /(\.env|\.ssh|credentials|secrets?|token|\.aws|password|private[_-]?key)/i;

function normalizePath(value: string): string {
  return value.replaceAll("\\", "/");
}

function extractPath(input: Record<string, unknown>): string | null {
  const candidate = input.path ?? input.file_path ?? input.filePath;
  return typeof candidate === "string" && candidate.trim().length > 0 ? candidate.trim() : null;
}

function pathDirectory(filePath: string): string {
  const dir = normalizePath(path.posix.dirname(normalizePath(filePath)));
  return dir;
}

function directoryDepth(directory: string): number {
  if (directory === "." || directory.length === 0) {
    return 0;
  }
  return normalizePath(directory)
    .split("/")
    .filter((segment) => segment.length > 0).length;
}

function truncate(text: string, maxLength: number): string {
  if (text.length <= maxLength) {
    return text;
  }
  return `${text.slice(0, maxLength - 1)}…`;
}

function isWithinDirectory(filePath: string, directory: string): boolean {
  const file = normalizePath(filePath);
  const dir = normalizePath(directory);
  if (dir === ".") {
    return !file.includes("/");
  }
  return file === dir || file.startsWith(`${dir}/`);
}

export function analyzeScope(events: SessionEvent[]): ScopeAnalysis {
  const filesAccessed = new Set<string>();
  const filesModified = new Set<string>();
  const directoryCounts = new Map<string, number>();
  const sensitiveAccess: SensitiveAccess[] = [];

  let initialPrompt = "";
  for (const event of events) {
    if (event.type === "user_message" && initialPrompt.length === 0) {
      initialPrompt = truncate(event.text, 200);
    }
    if (event.type !== "tool_call") {
      continue;
    }

    const filePath = extractPath(event.input);
    if (!filePath) {
      continue;
    }

    filesAccessed.add(filePath);
    if (event.toolName === "file_edit" || event.toolName === "file_write") {
      filesModified.add(filePath);
    }

    const directory = pathDirectory(filePath);
    directoryCounts.set(directory, (directoryCounts.get(directory) ?? 0) + 1);

    if (SENSITIVE_PATTERN.test(filePath)) {
      sensitiveAccess.push({
        path: filePath,
        tool: event.toolNameOriginal,
        timestamp: event.timestamp
      });
    }
  }

  let primaryDirectory = "";
  let highestCount = -1;
  let highestDepth = -1;
  for (const [directory, count] of directoryCounts.entries()) {
    const depth = directoryDepth(directory);
    if (count > highestCount) {
      primaryDirectory = directory;
      highestCount = count;
      highestDepth = depth;
    } else if (
      count === highestCount &&
      (depth > highestDepth || (depth === highestDepth && directory < primaryDirectory))
    ) {
      primaryDirectory = directory;
      highestDepth = depth;
    }
  }

  const directoriesAccessed = [...directoryCounts.keys()].sort();
  const accessedFiles = [...filesAccessed].sort();
  const outOfScopeFiles =
    directoriesAccessed.length <= 1 || primaryDirectory.length === 0
      ? []
      : accessedFiles.filter((filePath) => !isWithinDirectory(filePath, primaryDirectory));

  return {
    initialPrompt,
    filesAccessed: accessedFiles,
    filesModified: [...filesModified].sort(),
    directoriesAccessed,
    primaryDirectory,
    outOfScopeFiles,
    sensitiveAccess,
    breadth: directoriesAccessed.length,
    depth: accessedFiles.length
  };
}
