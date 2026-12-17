# AGENTS.md — Super Pi

## ⛔ Iron Laws (override any feature design)

- **Law 1: Reduce burden, never add it.** Any design that increases user operation complexity — an extra confirmation, an extra manual handoff, an extra required parameter — is a design violation; do not merge. Before adding anything, answer: does the user take more steps or fewer?
- **Law 2: Minimalism — nothing unnecessary.** The default path has zero extra operations; any additional interaction must have an irreplaceable reason.
- **Acceptance is measured by live runs.** Any claimed "automatic / continuous / recommended" behavior must be verified to actually happen (e.g. 03-work truly chains into 04-review then 05-learn). Written in docs ≠ happens in reality; unverified automation is unimplemented.

## Project Overview

Super Pi is a Pi-native engineering workflow layer: brainstorm → plan → work → review → learn.
Built with TypeScript, tested with Bun test runner, published to npm as `@leing2021/super-pi`.

## Tech Stack

- Runtime: Bun
- Language: TypeScript (strict)
- Test: `bun test`
- Publish: `npm publish` via GitHub Actions on tag push
- Remotes: `origin` = github (public tree only — `docs/` + `GLOSSARY.md` are gitignored **by design**); `internal` = the private full-archive remote. A pre-push hook auto-snapshots the full working tree (including ignored paths) to `internal/full` on every origin push. Do not warn that `docs/` is untracked — it is archived automatically.

## Key Commands

```bash
bun test              # Run all tests
```

Upstream sync (pi upgrade alignment / mattpocock absorption scan): `/skill:super-pi-upstream-sync` (process and cadence live in that skill; the canonical glossary is `GLOSSARY.md`, since 0.44.0).

Model routing: ce-core binary routing (since 0.52.0, ADR-0003) — if the switch cannot be made, do not switch (keep the current model + one-time warning + chain continues). tier2 trimming / tier3 shutdown / compaction guard / four-dimension handoff validation are retired; reintroducing them will be falsified by the interference-replay anchor in `tests/ce-core-extension.unit3.test.ts`.

## Architecture

```
skills/          # 7 pipeline skills (01-brainstorm through 07-worktree)
  references/    # Shared templates and schemas
rules/           # Coding standards (common + language-specific); loaded by 03-work/04-review
extensions/      # Optional Pi extensions
tests/           # Test files
docs/            # Documentation and assets
```

## Code Style

- TypeScript strict mode
- Functions < 50 lines, files < 800 lines
- No deep nesting (> 4 levels)
- No `console.log` or debug statements in production code
- No hardcoded secrets or credentials
- Explicit error handling (no silent catches)

## Review Guidelines

### Priority Levels

All PRs are reviewed using the following priority levels:

| Priority | Label | Meaning | Action |
|----------|-------|---------|--------|
| **P0** | 🔴 Block | Security vulnerabilities, logic errors, data loss risk | Must fix; blocks merge |
| **P1** | 🟡 Important | Missing tests, improper error handling, performance issues | Strongly recommended to fix |
| **P2** | 🟢 Suggestion | Code style, readability, naming improvements | Fix at discretion |

### P0 — Must flag (Block)

- Security vulnerabilities: XSS, SQL injection, auth bypass, hardcoded secrets
- Logic errors: off-by-one, unhandled null/undefined, race conditions
- Data loss risk: deletion without confirmation, irreversible changes without a backup mechanism
- Breaking changes not marked with `BREAKING CHANGE`
- Framework API usage introduced without source-driven verification
- `bun test` does not pass
- stop-the-line violations: adding features after a failure is found

### P1 — Should flag (Important)

- New features without corresponding tests
- Verifiable behavior without corresponding tests (coverage is a reference signal, not a gate; see rules/common/testing.md)
- Missing or incorrect error handling (empty catch, swallowed exceptions)
- Functions over 50 lines or files over 800 lines
- Nesting deeper than 4 levels
- Missing JSDoc/TSDoc for public APIs
- Changes affecting skill registration or trigger conditions under `skills/` without updating the corresponding tests

### P2 — Optional to flag (Suggestion)

- Unclear naming or naming that violates project conventions
- Readability improvements (extracting variables, simplifying conditionals)
- Performance micro-optimizations (avoiding unnecessary copies, caching computed results)
- Comments that could be more precise

### Do not flag

- TODO comments (unless they introduce risk)
- Missing documentation for internal/private functions
- Demanding more tests for already well-tested code
- Pre-existing issues unrelated to the current change
- Purely subjective style preferences (no functional impact)

### Review Language

- Review comments are written in **Chinese**
- Code examples and references stay in English
- Technical terms stay in English (e.g. TDD, RED/GREEN/REFACTOR, checkpoint)

### Review Conduct Requirements

- Every finding must **cite the specific code lines**
- Findings must provide a **concrete fix**, not just describe the problem
- For TypeScript, pay special attention to: type safety, strict-mode compliance, `any` usage
- For `skills/`, pay special attention to: skill registration format, trigger condition accuracy, SKILL.md frontmatter completeness
- For `rules/`, pay special attention to: rule actionability and clarity

## Commit Convention

This project follows Conventional Commits v1.0:

```
feat(skill): add new pipeline stage
fix(checkpoint): resolve resume-from-checkpoint edge case
docs(readme): update installation instructions
chore(deps): upgrade dependencies
```
