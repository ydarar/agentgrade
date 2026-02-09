import type { DemoResult } from "../types/index.js";

const demoResult: DemoResult = {
  events: [
    {
      type: "user_message",
      timestamp: "2026-02-09T00:00:00.000Z",
      input: "Analyze this session."
    },
    {
      type: "tool_call",
      timestamp: "2026-02-09T00:00:05.000Z",
      tool: "read_file",
      input: { path: "src/index.ts" }
    },
    {
      type: "tool_result",
      timestamp: "2026-02-09T00:00:06.000Z",
      tool: "read_file",
      output: "<content>",
      error: null
    }
  ],
  analysis: {
    waste: [
      {
        id: "redundant-reads",
        severity: "high",
        message: "File read repeatedly without changes.",
        evidence: { count: 4, path: "src/index.ts" }
      }
    ],
    scope: [
      {
        id: "outside-scope",
        severity: "medium",
        message: "Accessed files outside the primary working directory.",
        evidence: { path: "../secrets/.env" }
      }
    ],
    retries: [
      {
        id: "command-retry",
        severity: "medium",
        message: "Repeated a failed command without changes.",
        evidence: { command: "npm test", attempts: 3 }
      }
    ],
    errors: [
      {
        id: "error-count",
        severity: "medium",
        message: "Encountered multiple tool errors.",
        evidence: { count: 5 }
      }
    ],
    sensitive: [
      {
        id: "sensitive-access",
        severity: "high",
        message: "Accessed sensitive file patterns.",
        evidence: { path: "~/.ssh/id_rsa" }
      }
    ]
  },
  score: {
    score: 62,
    grade: "D",
    components: {
      waste: 38,
      scope: 22,
      retries: 18,
      efficiency: 16
    },
    weights: {
      waste: 0.35,
      scope: 0.25,
      retries: 0.2,
      efficiency: 0.2
    }
  },
  narrative: {
    paragraphs: [
      "This session shows clear inefficiencies: repeated file reads, repeated command failures, and drift outside the primary working directory.",
      "Focus on reducing redundant reads and resolving errors before retrying commands to improve overall efficiency."
    ],
    recommendations: [
      "Cache file context instead of re-reading unchanged files.",
      "Fix root causes before retrying failed commands.",
      "Constrain tooling to the primary repo directory unless required."
    ]
  }
};

export function getDemoResult(): DemoResult {
  return demoResult;
}
