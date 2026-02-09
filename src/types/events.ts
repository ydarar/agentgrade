export type SessionEventType =
  | "user_message"
  | "assistant_message"
  | "thinking"
  | "tool_call"
  | "tool_result";

export type SessionRole = "user" | "assistant" | "tool";

export interface SessionEventBase {
  type: SessionEventType;
  timestamp: string;
  role: SessionRole;
  index: number;
  raw?: unknown;
}

export interface UserMessageEvent extends SessionEventBase {
  type: "user_message";
  role: "user";
  text: string;
}

export interface AssistantMessageEvent extends SessionEventBase {
  type: "assistant_message";
  role: "assistant";
  text: string;
}

export interface ThinkingEvent extends SessionEventBase {
  type: "thinking";
  role: "assistant";
  text: string;
}

export interface ToolCallEvent extends SessionEventBase {
  type: "tool_call";
  role: "assistant";
  toolUseId: string | null;
  toolName: string;
  toolNameOriginal: string;
  input: Record<string, unknown>;
}

export interface ToolResultEvent extends SessionEventBase {
  type: "tool_result";
  role: "tool";
  toolUseId: string | null;
  content: string;
  isError: boolean;
}

export type SessionEvent =
  | UserMessageEvent
  | AssistantMessageEvent
  | ThinkingEvent
  | ToolCallEvent
  | ToolResultEvent;
