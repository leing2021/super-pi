---
name: 05-learn
description: "Use when the user explicitly asks to preserve a reusable solution or observed engineering friction, or when chained from 04-review. Not for routine task summaries."
disable-model-invocation: true
---

# Learn

See [shared pipeline instructions](../references/pipeline-config.md) for model routing and pipeline behavior.

## Two-track necessity gate (decide FIRST)

**Evaluate both tracks independently** using the current session and its handoff/findings. Skip only the track that does not qualify.

- **Solution** — What reusable technical problem did we solve? Apply the gate below before searching or writing `docs/solutions/`.
- **Engineering friction** — What avoidable stall, detour, or context load can we substantiate? If it had a material impact and could recur, read [friction capture](references/friction-capture.md) to test whether it is actionable and worth recording.

Use existing evidence. No user questionnaire, separate model run, or mandatory report.

## Solution necessity gate

### Worth preserving (ALL must hold)

1. **Non-trivial** — the solution required real investigation, not a one-glance fix.
2. **Reusable** — the root cause or fix pattern could recur in this or another project.
3. **Not already documented** — the knowledge is not trivially findable in framework docs, the codebase, a prior solution artifact, or a commit message.

### Not worth preserving (any ONE is disqualifying)

- **One-off** — a typo, a rename, a personal-environment quirk unlikely to recur.
- **Common knowledge** — standard framework usage, language basics, or anything a competent practitioner would know or find in official docs in under a minute.
- **Already captured** — the learning is fully expressed in the code, its tests, a commit message, or an existing `docs/solutions/` artifact.
- **Trivial refactor** — formatting, import sorting, or mechanical changes with no insight.
- **No root cause insight** — the fix worked but you cannot explain *why* it worked; without the "why", the artifact will not help future readers.

### Outcome

- If **not worth preserving**: skip the solution artifact and continue to workflow closure after evaluating friction.
- If **worth preserving**: proceed to Solution rules below.

## Solution rules

- Every solution MUST include YAML frontmatter per `references/solution-schema.yaml` (title, category, severity, tags, applies_when).
- Use `references/category-map.md` to map the problem to the correct solution category.
- **Cite code by symbol name, not `file:line`** — reference the function, class, or config key plus its file path. Line numbers rot after unrelated edits and mislead staleness checks. A line number may appear only when the prose explicitly marks a pre-fix state (e.g. the bug's original location).
- Check for overlap with nearby solution docs before creating a new artifact.
- Use `references/overlap-rules.md` to decide whether to create, update, consolidate, or retire.
- Before writing, scan existing artifacts yourself for recurring patterns — read the nearby solution docs and note repeated themes (no dedicated tool needed).
- Structure the document with `assets/solution-template.md`.
- Determine storage level:
  - **Project-specific** → `{project-root}/docs/solutions/` (only relevant to current project)
  - **Cross-project (global)** → `~/.pi/agent/docs/solutions/` (applicable to any project)
  - Default to **global** when uncertain.
- **Out-of-scope branch:** if the request was rejected or already implemented, write to `docs/out-of-scope/` (template: `assets/out-of-scope-template.md`, convention: `assets/out-of-scope-convention.md`) instead of `docs/solutions/`.
- Make the result useful to future `02-plan` and `04-review` runs via the search strategy in `references/solution-search-strategy.md`.

## Workflow

1. Load the current handoff. Apply the two-track gate before scanning artifact directories.
2. For a qualifying solution, follow the Solution rules: check overlap, select a category, then write or update the artifact. Note how future `02-plan` and `04-review` runs can use it.
3. For qualifying engineering friction, follow the friction capture reference and record only new evidence or insight.
4. If the plan still sits in `docs/plans/` with work complete (the path skipped 04-review), flip its Status header to `done` and move it to `docs/plans/archive/` — same Close semantics as 04-review step 6.
5. Save handoff-lite under `.context/compound-engineering/handoffs/` even when neither track writes an artifact. Use the shared [Handoff-lite template](../references/pipeline-config.md#handoff-lite-template). Link any relevant solution and friction records. Include `🧠 Context Status`.

Before finishing this skill, apply the completion checklist in [shared pipeline instructions](../references/pipeline-config.md).

## Pipeline terminus

05-learn is the last stage of the pipeline. After saving handoff-lite, summarize the stages executed, artifacts written (or a brief reason for skipping), and verification evidence. Do not load or chain into another stage skill: the chain ends here.
