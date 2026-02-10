# Changelog

All notable changes to this project will be documented in this file.

The format is based on Keep a Changelog, and this project follows Semantic Versioning.

## [Unreleased]

### Added
- Monorepo package boundaries for contracts, core, and CLI.
- BYOK scaffolding and runtime surfaces (in progress).
- Local-first workbench launch command and runtime diagnostics.

### Changed
- Build outputs now align with published package `bin` and `exports` paths.
- Planning docs are consolidated into `docs/ROADMAP.md`.
- Hook/parser silent catches now emit actionable diagnostics.

### Fixed
- CLI now exposes `--version`.
- Removed committed `firebase-debug.log` from source control.
- Internal package dependency ranges are publish-safe (`^0.1.0`).

## [0.1.0] - 2026-02-10

### Added
- Initial OSS release for local-first session analysis.
- CLI commands: `init`, `uninstall`, `status`, `doctor`, `web`.
- Core parsing/scoring/analysis engine with JSON artifacts.
- Optional workbench app for local visualization.
