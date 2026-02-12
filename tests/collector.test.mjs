import test from "node:test";
import assert from "node:assert/strict";
import os from "node:os";
import path from "node:path";
import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";

import {
  isLikelyActiveCandidate,
  parseTranscript,
} from "../skills/agentgrade/bin/collect-evidence.mjs";

async function withTempCodexFile(fileName, lines, callback) {
  const root = await mkdtemp(path.join(os.tmpdir(), "agentgrade-collector-"));
  const codexDir = path.join(root, ".codex");
  const sessionFile = path.join(codexDir, fileName);
  await mkdir(codexDir, { recursive: true });
  await writeFile(sessionFile, `${lines.join("\n")}\n`, "utf8");

  try {
    return await callback(sessionFile);
  } finally {
    await rm(root, { recursive: true, force: true });
  }
}

test("collector: Codex token totals use cumulative max instead of duplicated sums", async () => {
  await withTempCodexFile(
    "session-total.jsonl",
    [
      JSON.stringify({
        timestamp: "2026-02-12T00:00:00.000Z",
        type: "event_msg",
        payload: {
          type: "token_count",
          info: {
            total_token_usage: { input_tokens: 1000, output_tokens: 100 },
            last_token_usage: { input_tokens: 1000, output_tokens: 100, total_tokens: 1100 },
          },
        },
      }),
      JSON.stringify({
        timestamp: "2026-02-12T00:00:00.100Z",
        type: "event_msg",
        payload: {
          type: "token_count",
          info: {
            total_token_usage: { input_tokens: 1000, output_tokens: 100 },
            last_token_usage: { input_tokens: 1000, output_tokens: 100, total_tokens: 1100 },
          },
        },
      }),
      JSON.stringify({
        timestamp: "2026-02-12T00:00:01.000Z",
        type: "event_msg",
        payload: {
          type: "token_count",
          info: {
            total_token_usage: { input_tokens: 1500, output_tokens: 240 },
            last_token_usage: { input_tokens: 500, output_tokens: 140, total_tokens: 640 },
          },
        },
      }),
    ],
    async (sessionFile) => {
      const session = await parseTranscript(sessionFile);
      assert.equal(session.provider, "codex");
      assert.equal(session.inputTokens, 1500);
      assert.equal(session.outputTokens, 240);
    },
  );
});

test("collector: Codex fallback deduplicates repeated last_token_usage records", async () => {
  await withTempCodexFile(
    "session-last-usage.jsonl",
    [
      JSON.stringify({
        timestamp: "2026-02-12T00:00:00.000Z",
        type: "event_msg",
        payload: {
          type: "token_count",
          info: {
            last_token_usage: {
              input_tokens: 200,
              output_tokens: 20,
              total_tokens: 220,
              cached_input_tokens: 0,
            },
          },
        },
      }),
      JSON.stringify({
        timestamp: "2026-02-12T00:00:00.100Z",
        type: "event_msg",
        payload: {
          type: "token_count",
          info: {
            last_token_usage: {
              input_tokens: 200,
              output_tokens: 20,
              total_tokens: 220,
              cached_input_tokens: 0,
            },
          },
        },
      }),
      JSON.stringify({
        timestamp: "2026-02-12T00:00:01.000Z",
        type: "event_msg",
        payload: {
          type: "token_count",
          info: {
            last_token_usage: {
              input_tokens: 75,
              output_tokens: 10,
              total_tokens: 85,
              cached_input_tokens: 10,
            },
          },
        },
      }),
    ],
    async (sessionFile) => {
      const session = await parseTranscript(sessionFile);
      assert.equal(session.provider, "codex");
      assert.equal(session.inputTokens, 275);
      assert.equal(session.outputTokens, 30);
    },
  );
});

test("collector: active transcript detection respects window", () => {
  const nowMs = 1_000_000;
  assert.equal(
    isLikelyActiveCandidate(
      { path: "/tmp/s.jsonl", mtime: nowMs - 30_000 },
      { nowMs, activeWindowMs: 60_000 },
    ),
    true,
  );
  assert.equal(
    isLikelyActiveCandidate(
      { path: "/tmp/s.jsonl", mtime: nowMs - 120_000 },
      { nowMs, activeWindowMs: 60_000 },
    ),
    false,
  );
  assert.equal(
    isLikelyActiveCandidate(
      { path: "/tmp/s.jsonl", mtime: nowMs - 1_000 },
      { nowMs, activeWindowMs: 0 },
    ),
    false,
  );
});
