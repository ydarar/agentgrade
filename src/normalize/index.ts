import type { SessionEvent } from "../types/index.js";

function eventTime(event: SessionEvent): number {
  const timestamp = new Date(event.timestamp).getTime();
  if (Number.isNaN(timestamp)) {
    return Number.MAX_SAFE_INTEGER;
  }
  return timestamp;
}

export function normalizeEvents(events: SessionEvent[]): SessionEvent[] {
  return [...events]
    .sort((left, right) => {
      const leftTime = eventTime(left);
      const rightTime = eventTime(right);
      if (leftTime !== rightTime) {
        return leftTime - rightTime;
      }
      return left.index - right.index;
    })
    .map((event, index) => ({
      ...event,
      index
    }));
}
