export type NormalizedEventType =
  | "user_message"
  | "assistant_message"
  | "thinking"
  | "tool_call"
  | "tool_result";

export interface NormalizedEvent {
  type: NormalizedEventType;
  timestamp: string;
  tool?: string;
  input?: unknown;
  output?: unknown;
  error?: string | null;
  raw?: unknown;
}
