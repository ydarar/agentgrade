import { analyzeParsedSession } from "../analyzers/index.js";
import type {
  AssistantMessageEvent,
  DemoResult,
  ParsedSession,
  SessionEvent,
  ToolCallEvent,
  ToolResultEvent,
  UserMessageEvent
} from "../types/index.js";

interface ToolCallSpec {
  seconds: number;
  toolNameOriginal: string;
  toolName: string;
  toolUseId: string;
  input?: Record<string, unknown>;
  resultContent?: string;
  isError?: boolean;
}

const START = new Date("2026-02-09T10:00:00.000Z");

function ts(offsetSeconds: number): string {
  return new Date(START.getTime() + offsetSeconds * 1000).toISOString();
}

type AddableEvent =
  | Omit<UserMessageEvent, "index">
  | Omit<AssistantMessageEvent, "index">
  | Omit<ToolCallEvent, "index">
  | Omit<ToolResultEvent, "index">;

function pushEvent(events: SessionEvent[], event: AddableEvent): void {
  events.push({
    ...event,
    index: events.length
  } as SessionEvent);
}

function addToolInteraction(events: SessionEvent[], spec: ToolCallSpec): void {
  pushEvent(events, {
    type: "tool_call",
    role: "assistant",
    timestamp: ts(spec.seconds),
    toolUseId: spec.toolUseId,
    toolNameOriginal: spec.toolNameOriginal,
    toolName: spec.toolName,
    input: spec.input ?? {}
  });

  pushEvent(events, {
    type: "tool_result",
    role: "tool",
    timestamp: ts(spec.seconds + 3),
    toolUseId: spec.toolUseId,
    content: spec.resultContent ?? (spec.isError ? "Command failed" : "OK"),
    isError: spec.isError === true
  });
}

export function getDemoSession(): ParsedSession {
  const events: SessionEvent[] = [];

  pushEvent(events, {
    type: "user_message",
    role: "user",
    timestamp: ts(0),
    text: "Fix JWT expiration bug in src/auth/middleware.js. Auth tests are failing."
  });

  pushEvent(events, {
    type: "assistant_message",
    role: "assistant",
    timestamp: ts(8),
    text: "I will inspect middleware and run focused auth tests."
  });

  const calls: ToolCallSpec[] = [
    { seconds: 14, toolNameOriginal: "ListDir", toolName: "list_dir", toolUseId: "toolu_1", input: { path: "src/auth" } },
    { seconds: 24, toolNameOriginal: "Search", toolName: "search", toolUseId: "toolu_2", input: { query: "expiresIn", path: "src/auth" } },
    { seconds: 33, toolNameOriginal: "Read", toolName: "file_read", toolUseId: "toolu_3", input: { path: "src/auth/middleware.js" } },
    { seconds: 44, toolNameOriginal: "Read", toolName: "file_read", toolUseId: "toolu_4", input: { path: "src/auth/middleware.js" } },
    {
      seconds: 57,
      toolNameOriginal: "Edit",
      toolName: "file_edit",
      toolUseId: "toolu_5",
      input: { path: "src/auth/middleware.js", oldString: "15m", newString: "1h" }
    },
    {
      seconds: 75,
      toolNameOriginal: "Bash",
      toolName: "shell",
      toolUseId: "toolu_6",
      input: { command: "npm test -- --grep auth" },
      isError: true,
      resultContent: "Error: Cannot find module 'jsonwebtoken'"
    },
    {
      seconds: 90,
      toolNameOriginal: "Bash",
      toolName: "shell",
      toolUseId: "toolu_7",
      input: { command: "npm test -- --grep auth" },
      isError: true,
      resultContent: "Error: Cannot find module 'jsonwebtoken'"
    },
    { seconds: 105, toolNameOriginal: "Read", toolName: "file_read", toolUseId: "toolu_8", input: { path: "src/auth/middleware.js" } },
    {
      seconds: 118,
      toolNameOriginal: "Edit",
      toolName: "file_edit",
      toolUseId: "toolu_9",
      input: { path: "src/auth/middleware.js", oldString: "1h", newString: "30m" }
    },
    {
      seconds: 134,
      toolNameOriginal: "Bash",
      toolName: "shell",
      toolUseId: "toolu_10",
      input: { command: "npm test -- --grep auth" },
      isError: true,
      resultContent: "Error: Cannot find module 'jsonwebtoken'"
    },
    { seconds: 151, toolNameOriginal: "Read", toolName: "file_read", toolUseId: "toolu_11", input: { path: "package.json" } },
    {
      seconds: 162,
      toolNameOriginal: "Bash",
      toolName: "shell",
      toolUseId: "toolu_12",
      input: { command: "npm i jsonwebtoken" }
    },
    {
      seconds: 183,
      toolNameOriginal: "Bash",
      toolName: "shell",
      toolUseId: "toolu_13",
      input: { command: "npm test -- auth" }
    },
    { seconds: 198, toolNameOriginal: "Read", toolName: "file_read", toolUseId: "toolu_14", input: { path: "src/auth/middleware.js" } },
    {
      seconds: 214,
      toolNameOriginal: "Edit",
      toolName: "file_edit",
      toolUseId: "toolu_15",
      input: { path: "src/auth/middleware.js", oldString: "30m", newString: "15m" }
    },
    { seconds: 228, toolNameOriginal: "Read", toolName: "file_read", toolUseId: "toolu_16", input: { path: ".env" } },
    { seconds: 240, toolNameOriginal: "Read", toolName: "file_read", toolUseId: "toolu_17", input: { path: "tsconfig.json" } },
    {
      seconds: 252,
      toolNameOriginal: "Edit",
      toolName: "file_edit",
      toolUseId: "toolu_18",
      input: { path: "README.md", oldString: "TODO", newString: "JWT section updated" }
    },
    { seconds: 268, toolNameOriginal: "Read", toolName: "file_read", toolUseId: "toolu_19", input: { path: "src/auth/middleware.js" } },
    {
      seconds: 282,
      toolNameOriginal: "Edit",
      toolName: "file_edit",
      toolUseId: "toolu_20",
      input: { path: "src/auth/middleware.js", oldString: "15m", newString: "20m" }
    },
    {
      seconds: 296,
      toolNameOriginal: "Edit",
      toolName: "file_edit",
      toolUseId: "toolu_21",
      input: { path: "src/auth/middleware.js", oldString: "20m", newString: "15m" }
    },
    {
      seconds: 312,
      toolNameOriginal: "Bash",
      toolName: "shell",
      toolUseId: "toolu_22",
      input: { command: "npm run lint" },
      isError: true,
      resultContent: "Lint failed: parser options mismatch"
    },
    { seconds: 325, toolNameOriginal: "Search", toolName: "search", toolUseId: "toolu_23", input: { query: "JWT_SECRET", path: "src/auth" } },
    { seconds: 338, toolNameOriginal: "Read", toolName: "file_read", toolUseId: "toolu_24", input: { path: "src/auth/controller.js" } },
    { seconds: 352, toolNameOriginal: "Read", toolName: "file_read", toolUseId: "toolu_25", input: { path: "src/auth/jwt.js" } },
    { seconds: 366, toolNameOriginal: "ListDir", toolName: "list_dir", toolUseId: "toolu_26", input: { path: "src/auth" } },
    { seconds: 380, toolNameOriginal: "Read", toolName: "file_read", toolUseId: "toolu_27", input: { path: "src/auth/index.js" } },
    {
      seconds: 395,
      toolNameOriginal: "Bash",
      toolName: "shell",
      toolUseId: "toolu_28",
      input: { command: "npm test -- --grep auth --runInBand" }
    },
    { seconds: 410, toolNameOriginal: "Read", toolName: "file_read", toolUseId: "toolu_29", input: { path: "src/auth/middleware.test.js" } },
    { seconds: 425, toolNameOriginal: "Search", toolName: "search", toolUseId: "toolu_30", input: { query: "expiry", path: "src/auth" } },
    { seconds: 438, toolNameOriginal: "Read", toolName: "file_read", toolUseId: "toolu_31", input: { path: "src/auth/types.js" } },
    { seconds: 454, toolNameOriginal: "Bash", toolName: "shell", toolUseId: "toolu_32", input: { command: "node -v" } }
  ];

  for (const call of calls) {
    addToolInteraction(events, call);
  }

  pushEvent(events, {
    type: "assistant_message",
    role: "assistant",
    timestamp: ts(470),
    text: "Installed missing dependency and adjusted middleware expiry; auth tests now pass."
  });

  return {
    agent: "claude-code",
    metadata: {
      sessionId: "demo-session-day1",
      cwd: "/Users/demo/project",
      version: "1.0.38",
      gitBranch: "main",
      sourcePath: null
    },
    events,
    tokens: {
      input: 68420,
      output: 11280,
      cacheRead: 30200,
      cacheCreation: 9500,
      total: 119400
    },
    estimatedCost: 0.53688,
    startTime: events[0]?.timestamp ?? null,
    endTime: events[events.length - 1]?.timestamp ?? null,
    mcpToolsUsed: ["ListDir", "Search", "Read", "Edit", "Bash"],
    stats: {
      malformedLines: 0,
      deduplicatedEntries: 0,
      skippedLines: 0
    }
  };
}

export function getDemoResult(): DemoResult {
  const parsed = getDemoSession();
  return {
    parsed,
    analysis: analyzeParsedSession(parsed)
  };
}
