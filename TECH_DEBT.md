# Tech Debt Tracker

Last updated: 2026-02-09

This file tracks known technical debt (TODO/FIXME markers, placeholder tests, and deferred work).

## Update Rule

When new debt is introduced or discovered, update this file in the same change:

1. Add a short item under the relevant section.
2. Include a concrete file reference.
3. Mark status as `open` or `closed`.

## Open Items

### Test Coverage Gaps (`it.todo`)

- [ ] `open` Add parser format detection tests (`tests/parsers.test.ts:4`).
- [ ] `open` Add event normalization tests (`tests/parsers.test.ts:5`).
- [ ] `open` Add scope detection test for primary working directory (`tests/scope.test.ts:4`).
- [ ] `open` Add scope detection test for out-of-scope access (`tests/scope.test.ts:5`).
- [ ] `open` Add scope detection test for sensitive file access (`tests/scope.test.ts:6`).
- [ ] `open` Add detector test for redundant file reads (`tests/detectors.test.ts:4`).
- [ ] `open` Add detector test for repeated failed commands (`tests/detectors.test.ts:5`).
- [ ] `open` Add detector test for circular edits (`tests/detectors.test.ts:6`).
- [ ] `open` Add detector test for tool error counting (`tests/detectors.test.ts:7`).
- [ ] `open` Add scoring weight/grade computation tests (`tests/scoring.test.ts:4`).
- [ ] `open` Add narrative recommendation mapping tests (`tests/narrative.test.ts:4`).
