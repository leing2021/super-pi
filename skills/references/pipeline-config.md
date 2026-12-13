# Shared pipeline instructions

Use these rules in all Phase 1 skills: `01-brainstorm` → `02-plan` → `03-work` → `04-review` → `05-learn`.

## Start of skill: model routing

Model routing is handled automatically by the ce-core extension, with two triggers:

1. **Explicit command**: the user types `/skill:01-brainstorm` through `/skill:07-worktree` (the `input` hook).
2. **Model-initiated skill load**: the agent reads a stage's `SKILL.md` (e.g. `.../skills/03-work/SKILL.md`) without an explicit command (the `tool_call` hook).

On either trigger the extension:

1. Records the stage start time (freshness baseline for handoff validation).
2. Reads `.pi/settings.json` from the project root.
3. Parses `modelStrategy[stageKey]` or falls back to `modelStrategy.default`.
4. Runs the capacity-aware tiered routing (below).
5. If switching fails, notifies the user and continues with the current model.

No manual `/model` command is needed. The skill itself does not need to handle model switching.

Supported `modelStrategy` formats in `.pi/settings.json`:
- Full reference: `"02-plan": "anthropic/claude-opus-4-1"`
- Bare model id (reuses current provider): `"02-plan": "claude-opus-4-1"`

### Capacity-aware tiered routing

Verified against 389 unit tests plus live-chain and real-TUI acceptance (fallback prompt visibility, ask_user_question selector, TDD chain, model switches, handoff fulfillment for 03-work and 05-learn). Remaining known limits (tracked, do not widen scope): compaction-guard live triggering depends on pi's internal threshold scheduling; terminate program-level determinism cannot be proven from session files; stage fulfillment for 01/02/04 is not yet live-verified. Before `setModel`, the extension compares actual context usage against the target model's declared window (never theoretical window size alone). Three tiers, in order:

1. **Fit check**: `actual usage + reserve ≤ target window` → switch normally, chain continues.
2. **Prune (deterministic, loss-preserving)**: usage exceeds the target window and a validated stage handoff exists → at the turn boundary the extension omits earlier-stage entries from the model-visible context (session file keeps the full history; `/tree` can recover it), injects a handoff pointer, switches the model, and continues the chain in the same session. A one-shot guard cancels the first automatic compaction after the switch and rolls back to the larger-context model if usage estimates were optimistic.
3. **Stop and switch window**: capacity unknown, handoff validation failed, or pruning impossible → the stage SKILL.md read is blocked before it enters model context, the agent loop stops, and the extension shows a switch-window prompt. No silent lossy compaction ever runs on the default path.

Requirements and cautions:

- Target models should declare `contextWindow` in `models.json`. Pi synthesizes 128000 for undeclared windows, so the declared value is trusted but every capacity-based switch (tier 1 and tier 2) arms the one-shot compaction guard: if the estimate was wrong, the first automatic compaction is cancelled and the larger-context model restored — no silent lossy compaction on the default path.
- Tier 2 requires a handoff saved by the source stage per the contract below; the extension validates existence, freshness, stage-transition consistency (workflow identity is not checked — known limitation), and completeness before pruning. Freshness uses the source stage's start time, so cross-session resumes without an in-session source-stage routing fall to tier 3.
- Manual `/model` selection during a stage locks that stage's model (the hook will not override it) and restores `modelStrategy` at the next stage boundary. To change models durably, edit `modelStrategy`. A manual switch that cannot hold the current context triggers an advisory warning; it is never blocked.

## Recommended pi settings

Super Pi runs long tool executions (03-work) and blocks 2-5 minutes inside `isolated_review` while a fresh reviewer session runs. Two pi settings directly reduce cost in those scenarios — add them to the project `.pi/settings.json`, or to the user-level global settings file for all projects (see README for the exact global path). `cacheWarming` only needs setting on pi < 1.5.1; newer versions already default to the recommended behavior:

```json
{
  "cacheWarming": "streaming",
  "compaction": {
    "modelOverrides": {
      "anthropic/claude-opus-4-1": { "reserveTokens": 32000, "keepRecentTokens": 20000 }
    }
  }
}
```

- `cacheWarming` — pi ≥ 1.5.1 defaults to `"idle"`, which keeps the cache alive during long tool runs and up to 30 minutes between runs, so the next LLM call after `isolated_review` or a long build/test cycle pays cache-read instead of full input price with no setting needed. On older pi versions set `"cacheWarming": "streaming"` (as in the JSON above); pi only refreshes when the expected savings clear its cost threshold either way.
- `compaction.modelOverrides` — per-model `reserveTokens`/`keepRecentTokens` override the global compaction budgets, useful when stage routing switches between models with different context windows. Since pi 1.4.0, `reserveTokens` only decides when auto-compaction starts; summary requests use the model's output limit, so long summaries no longer fail on the token cap. Omit the block entirely to use pi's global defaults; it is a tuning option, not a requirement.

## Start of skill: context loading

Before reading any project files or running repository-wide scans, load the most recent handoff:

1. Try `context_handoff load` or `context_handoff latest` first.
2. Fallback: `read .context/compound-engineering/handoffs/latest.md` if tool is unavailable.
3. **Handoff found?** Consume its `activeFiles`, `blocker`, `verification`, `currentTruth`, `activeRules` before any broad project reads.
4. **No handoff?** Proceed normally — this is a new project or first run. Do not block.

Core principle: **consume handoff before broad project file reads** — a single handoff read (~500 tokens) avoids 5-10 project file scans (~5K-10K tokens).

## Context hygiene rules

Applies to all Phase 1 skills when preparing context or saving handoff.

1. **Compact resolved errors** — Once an error is diagnosed, fixed, and verified, do not carry the full trace forward. Replace it with `ERROR(resolved): <root cause>` and keep repro/verification only if still relevant.
2. **Fetch obvious prerequisites** — If the next step has an obvious deterministic prerequisite, fetch it before reasoning further instead of spending an LLM round trip asking for it.
3. **Cap repeated failures** — After 3 consecutive failures on the same tool, command, or implementation unit, stop retrying. Summarize evidence and ask the user for direction.
4. **Prune before handoff** — Before saving handoff, keep only what the next stage needs. Move broad history to artifact paths; remove intermediate debug output that is no longer relevant.

## End of skill: save handoff + status + context

Every Phase 1 skill (02-plan through 05-learn) must save context handoff at completion:

```
context_handoff save
  currentStage: <stageKey>
  nextStage: <next stage>
  contextHealth: good | watch | heavy | critical
  activeFiles: [1-5 currently active paths]
  blocker: <blocker or N/A>
  verification: <latest command + result>
  activeRules: [1-5 rules critical for continuation]
  currentTruth: [validated truths]
```

If `context_handoff` is unavailable, manually write the Handoff-lite template to `.context/compound-engineering/handoffs/latest.md`.

Before final completion, always output these blocks (replace placeholders with real values, never output angle-bracket placeholders literally):

```
---
📊 Pipeline Status
- Current: <stageKey>
- Output: <main artifact path or N/A>
- Next: <next skill command or Completed>
---

🧠 Context Status
- Health: good | watch | heavy | critical
- Handoff: <path or N/A>
- Active: <1-5 active files or N/A>
- New session: recommended | not needed
---
```

Next step mapping:
- `01-brainstorm` → `/skill:02-plan`
- `02-plan` → `/skill:03-work`
- `03-work` → `/skill:04-review`
- `04-review` → `/skill:05-learn`
- `05-learn` → `Completed`

## Stage chaining (01-brainstorm onward)

On completion, each stage immediately reads and executes the next stage's SKILL.md in the same session: `01-brainstorm` → `02-plan` → `03-work` → `04-review` → `05-learn`. The four valves (defined in 03-work) apply chain-wide. The only default-path human confirmations are the 01-brainstorm requirements approval and the 02-plan work gate. 05-learn is the terminus: it outputs the final pipeline summary and stops — no further stage loading.

One boundary is special: when 04-review loads, it spawns a fresh session via the `isolated_review` tool to run the actual review (author-bias-free), blocks until the findings artifact returns, and only degrades to in-session review when the spawn fails (findings frontmatter marked `isolation: degraded` + `spawn_error`).

## End of skill: completion checklist

Before declaring a stage complete, verify every item. A failed item means not done — fix it or stop and report:

1. **Rules loaded and listed** — for stages whose workflow includes a rules-loading step (02-plan, 03-work, 04-review), session output contains a `Rules loaded:` manifest (language + rule files). If missing, load the rules now before finishing.
2. **All workflow steps executed** — every numbered step in the stage's SKILL.md ran, or was explicitly skipped with a stated reason.
3. **Artifacts saved** — plan / checkpoint / findings / handoff written to their artifact paths.
4. **Verification evidence recorded** — exact command plus result in output, not a claim of success. Material items that stayed unverified are declared as `not checked` (tagged `PARTIAL`/`BLOCKED`) instead of being covered by the green-test signal; omit when none
5. **Pipeline Status + Context Status blocks output** — both present, real values, no placeholders.
6. **Stage chaining honored** — next stage executed in-session (read its SKILL.md) or a valve stop recorded; the chain terminates at 05-learn with a final pipeline summary.

### Handoff-lite template

When a stage produces or updates handoff-lite, use this evidence-first structure and keep it concise (target <= 1500 tokens):

```md
## Current Task

## Hot Context
- 1-5 must-know facts for the next step

## Current Truth
- validated truths that must survive compression

## Verified Facts
- already validated facts (do not re-prove)

## Invalidated Assumptions
- assumptions proven wrong this session

## Open Decisions
- pending decisions that affect next steps

## Active Files
- 1-5 file paths only

## Recently Accessed Files
- files recently read or edited

## Git Context
- branch: <current branch or N/A>
- base: <diff base ref, e.g. main / N/A>

## Artifacts
- requirements: <path or N/A>
- plan: <path or N/A>
- checkpoint: <path or N/A>
- proof: <path or N/A>

## Current Blocker
- <blocker or N/A>

## Verification
- <latest command + result or Not run>

## Compression Risk
- context compression risks to watch for

## Do Not Repeat
- what should not be re-read/re-run unless needed

## Next Minimal Step
- exact next command/action
```

Rules:
- Use `N/A` instead of inventing facts.
- Keep broad history in artifact paths, not expanded narrative.
- If `context_handoff` is unavailable, manually write this shape to `.context/compound-engineering/handoffs/latest.md` and mention the path.

### New-session recommendation rule

Recommend a new session only when both are true:

1. Phase is changing (`Current` != next stage)
2. Context health is `heavy` or `critical`

When recommending a new session, include a directly copyable prompt:

```md
## 建议新开 Session

原因：当前 `<current stage>` 已完成，下一步将进入 `<next stage>`。当前窗口已经包含较多已完成阶段上下文，继续执行会降低 Token ROI，并增加旧上下文干扰后续判断的风险。

建议：新开一个窗口，把下面这段 Prompt 复制进去即可继续。

```text
继续这个 Super Pi workflow，不要重新开始。

Repo: <repo path>

请先读取：
- <latest plan/requirements artifact>
- <latest handoff-lite path>
- <latest checkpoint path or summary>

然后继续：
- 执行 <next skill command>

上下文策略：
- hot: 仅保留当前执行必须文件（1-5）
- warm: 通过 artifact path 按需回读
- cold: 不进入当前窗口，除非明确需要

核心原则：
- 不重复已完成阶段
- 优先验证当前阶段输出
- 控制 token，保持高 ROI
```
```
