# agentgrade

Agentgrade answers one question: **"Was that AI coding session actually good?"**

It reads JSONL session logs from AI coding agents, detects waste and scope drift, and produces an efficiency grade with an actionable narrative.

## Day 1 Scope

**Goal:** Build the JSONL parser + efficiency analyzer core that everything else depends on.

**In scope**
- Universal JSONL parsing for Claude Code + OpenClaw
- Normalized event stream
- Waste detection + scope drift analysis
- Scoring system (A–F) with weighted components
- Template narrative generator (no LLM calls)
- Demo mode with a hardcoded bad session

**Out of scope (Day 1)**
- CLI commands or install hooks
- HTML report or dashboard UI
- Team analytics or hosted services

## Project Structure

- `src/` core modules
- `tests/` unit tests and fixtures

## Getting Started

```bash
npm install
```

Build and typecheck:

```bash
npm run build
npm run typecheck
```

Run tests:

```bash
npm test
```

## Notes

This repository is currently a scaffold. The public APIs are placeholders and will be implemented in the next milestone.
