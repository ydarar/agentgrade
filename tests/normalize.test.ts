import { describe, expect, it } from "vitest";
import { normalizeEvents } from "../packages/core/src/normalize/index.js";
import type { SessionEvent } from "../packages/contracts/src/index.js";

function event(index: number, timestamp: string): SessionEvent {
  return {
    type: "assistant_message",
    role: "assistant",
    index,
    timestamp,
    text: `event-${index}`
  };
}

describe("normalize events", () => {
  it("sorts by timestamp and reindexes deterministically", () => {
    const normalized = normalizeEvents([
      event(10, "2026-02-09T10:00:05.000Z"),
      event(5, "2026-02-09T10:00:01.000Z"),
      event(1, "2026-02-09T10:00:03.000Z")
    ]);

    expect(normalized.map((item) => item.timestamp)).toEqual([
      "2026-02-09T10:00:01.000Z",
      "2026-02-09T10:00:03.000Z",
      "2026-02-09T10:00:05.000Z"
    ]);
    expect(normalized.map((item) => item.index)).toEqual([0, 1, 2]);
  });

  it("pushes invalid timestamps to the end", () => {
    const normalized = normalizeEvents([
      event(2, "invalid"),
      event(1, "2026-02-09T10:00:01.000Z")
    ]);

    expect(normalized[0]?.timestamp).toBe("2026-02-09T10:00:01.000Z");
    expect(normalized[1]?.timestamp).toBe("invalid");
  });
});
