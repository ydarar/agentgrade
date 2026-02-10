#!/usr/bin/env bash
set -euo pipefail

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)"
PACK_DIR="$(mktemp -d)"
CLI_TMP=""
CORE_TMP=""
export npm_config_cache="${PACK_DIR}/npm-cache"

cleanup() {
  rm -rf "${PACK_DIR}"
  if [[ -n "${CLI_TMP}" ]]; then
    rm -rf "${CLI_TMP}"
  fi
  if [[ -n "${CORE_TMP}" ]]; then
    rm -rf "${CORE_TMP}"
  fi
}

trap cleanup EXIT

cd "${ROOT_DIR}"

echo "Packing workspace tarballs..."
contracts_tgz="$(npm pack --workspace packages/contracts --pack-destination "${PACK_DIR}" | tail -n 1)"
core_tgz="$(npm pack --workspace packages/core --pack-destination "${PACK_DIR}" | tail -n 1)"
cli_tgz="$(npm pack --workspace packages/cli --pack-destination "${PACK_DIR}" | tail -n 1)"

echo "CLI install smoke test..."
CLI_TMP="$(mktemp -d)"
cd "${CLI_TMP}"
npm init -y >/dev/null
npm install --no-audit --no-fund \
  "${PACK_DIR}/${contracts_tgz}" \
  "${PACK_DIR}/${core_tgz}" \
  "${PACK_DIR}/${cli_tgz}" >/dev/null
./node_modules/.bin/agentgrade --version >/dev/null

echo "Core import/analysis smoke test..."
CORE_TMP="$(mktemp -d)"
cd "${CORE_TMP}"
npm init -y >/dev/null
npm install --no-audit --no-fund \
  "${PACK_DIR}/${contracts_tgz}" \
  "${PACK_DIR}/${core_tgz}" >/dev/null

FIXTURE_PATH="${ROOT_DIR}/tests/fixtures/claude.sample.jsonl" node --input-type=module <<'EOF'
import { analyzeSession, parseSession } from "@agentgrade/core";

const fixturePath = process.env.FIXTURE_PATH;
if (!fixturePath) {
  throw new Error("Missing FIXTURE_PATH");
}

const parsed = await parseSession({
  path: fixturePath,
  format: "auto"
});
const analysis = analyzeSession(parsed);

if (!analysis?.scores?.grade) {
  throw new Error("Expected analysis score grade");
}
EOF

echo "Consumer smoke tests passed."
