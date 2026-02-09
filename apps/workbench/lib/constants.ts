import type { Grade, WasteIssueType } from "./types";

export const GRADE_ORDER: Grade[] = ["A", "B", "C", "D", "F"];

export const GRADE_COLOR_VAR: Record<Grade, string> = {
  A: "var(--grade-a)",
  B: "var(--grade-b)",
  C: "var(--grade-c)",
  D: "var(--grade-d)",
  F: "var(--grade-f)"
};

export const TOOL_COLORS: Record<string, string> = {
  file_read: "#6fb2ff",
  shell: "#b38cff",
  file_edit: "#5be3a8",
  search: "#f0c66b",
  list_dir: "#69d6d1",
  web_fetch: "#f78f8f",
  todo: "#9fb4d9"
};

export const DEFAULT_TOOL_COLOR = "#7d8ca8";

export const WASTE_PATTERN_TITLES: Record<WasteIssueType, string> = {
  redundant_reads: "Redundant file reads",
  command_retries: "Identical command retries",
  circular_edits: "Circular edit loops",
  tool_errors: "Tool execution errors"
};

export const VERDICTS: Record<Grade, string> = {
  A: "Clean execution. Minimal waste.",
  B: "Solid session with minor inefficiencies.",
  C: "Noticeable waste patterns detected.",
  D: "Significant waste. See breakdown.",
  F: "Severe efficiency problems."
};

export const SCORE_SUBTITLES = {
  waste: "redundant operations and unproductive calls",
  scope: "file access outside the task boundary",
  retries: "failed operations repeated without changes",
  efficiency: "productive calls as a ratio of total"
} as const;

export const SENSITIVE_PATH_PATTERNS = [
  /\.env/i,
  /id_rsa/i,
  /secrets?/i,
  /credentials?/i,
  /token/i,
  /\.pem$/i,
  /\.key$/i
];
