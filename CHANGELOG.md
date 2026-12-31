# Changelog

### 0.56.0 — 2026-12-31: token frugality rule and pending decisions section

- **Added**: `03-work` token-frugality rule for long runs — successful verification collapses to one line, failure logs read per-case, large outputs/files consumed selectively, settled decisions cited instead of re-derived. Context pressure stays owned by chain continuity; the rule reduces bloat, not compaction. Progress update format gains a `Pending decisions` section (blockers, cross-window dependencies, items awaiting authorization).
- **Tests**: `bun test` 397 pass / 0 fail (baseline held), `tsc --noEmit` clean.

### 0.55.1 — clarify engineering friction impact

- **Changed**: the `05-learn` friction capture template lists context waste and user intervention alongside rework and delay as examples of observed impact.

### 0.55.0 — engineering friction capture and honest degraded isolated reviews

- **Added**: `05-learn` evaluates reusable solutions and engineering friction on independent tracks. Qualifying friction is captured as `docs/frictions/<slug>.md` with an evidence gate, observed impact, a candidate improvement, deduplication by mechanism, and no capture-time fixes or extra user questionnaire. Persisted behavior probes and contract tests cover friction-only, dual-track, no-friction, replay, and insufficient-evidence runs.
- **Fixed**: an isolated review that exits 0 without a non-empty findings file now degrades with `child_failed` instead of falsely reporting `completed`. The runner waits for the child process `close` event and reports sanitized last-turn diagnostics, covering Pi JSON-mode failures that exit successfully.
- **Tests**: `bun test` 397 pass / 0 fail, `tsc --noEmit` clean.

### 0.54.1 — keep structured tool evidence when filtering output

- **Fixed**: a `tool_result` handler that replaced `content` without returning `structuredContent` made Pi drop it. Programmatic consumers (codemode scripts, session records) lost `exit_code`, `truncated`, `full_output_path` and the full output while the model still saw only the filtered text; a live repro showed a codemode script receiving a 117-byte string with `exit_code === undefined`. The filter now returns `structuredContent` unchanged.
- **Fixed**: nested tool calls (results carrying `parentToolCallId`, i.e. a codemode script calling `tools.*`) are no longer filtered — those results never enter the model transcript, so filtering bought nothing and destroyed the structured value the script reads.
- **Changed**: the returned patch type is mirrored locally (`JsonValue` / `ToolResultPatch`) so the package still type-checks against the declared peer floor `pi >= 0.85.0`, instead of requiring a type that only exists from `0.99.0`.
- **Tests**: `ceCoreExtension` `tool_result` registration wiring, plus `hasImage`, `fullOutputError`, and `structuredContent` `undefined` / `null` boundaries. `bun test` 392 pass / 0 fail, `tsc --noEmit` clean.

### 0.54.0 — adopt MITNC-1.0

BREAKING CHANGE (license): new releases use MITNC-1.0 for Super Pi’s own work. The rules tree and the listed `ask_user_question` files retain MIT; upstream material retains its original terms. The npm tarball includes the license and notices. Prior MIT grants are unchanged.

### 0.53.0 — pipeline skills hidden from automatic model selection (explicit invocation only)

BREAKING CHANGE (niche): pipeline skills no longer appear in Pi's automatic skill-selection candidates. Natural-language requests ("review my changes", "explore this idea") no longer auto-load a stage skill — use `/skill:<name>`. Everything else is unchanged: explicit `/skill:` commands, the in-session chain (01→02→03→04→05 via direct `SKILL.md` reads), stage model routing, `isolated_review`, and all CE tools work exactly as before.

- **Root cause** (isolated routing experiments + source audit): the `04-review` description clause "Use after implementation is complete and before committing" acted as a generic-commit matcher — a plain git wrap-up task in an environment where the user's own git skill was hidden from selection loaded `04-review`; a "problem solved" scenario reproduced the same activation 2/2. `01-brainstorm`'s "request is ambiguous" mis-fired 7/7 on ordinary underspecified tasks.
- **All 7 skills** now set `disable-model-invocation: true`; `01-brainstorm` / `04-review` / `05-learn` descriptions narrowed to explicit-intent gates with negative examples (routine commits, underspecified tasks, and every solved bug are not triggers).
- **Chain unaffected** (verified in isolation): stage handoff is instruction-based path reading and stage model routing is path-matched in the ce-core `tool_call` hook — neither passes through the candidate list. 03→04→05 handoff sampled 4/4 + 4/4 under an empty candidate list.
- **Contract test** (`tests/skill-contracts.test.ts`): every pipeline skill must declare `disable-model-invocation: true` — a future skill that re-enters auto-selection turns red.
- ADR-0004 records the decision. `bun test` 376 pass / 0 fail, `tsc --noEmit` clean.

### 0.52.0 — subtraction round R3: tiered-fallback routing retired; model routing is binary (switch or stay)

BREAKING CHANGE: the capacity-aware tiered routing introduced in 0.46.0 is retired. Consumers that relied on the post-switch compaction guard (ok-path switches no longer cancel-and-rollback the first automatic compaction — chain continuity owns it) and on the tier-3 stop-and-switch-window exit (removed: unsafe targets now stay on the current model instead of stopping the loop) must adjust. Evidence-gated per Iron Law 3: the trigger-rate audit over 1,378 sessions recorded zero visible tier-2/tier-3 fires; four live acceptance rounds never triggered the guard; a 2026-12-15 event simulation reproduced a guard/manual-lock interference defect (the rollback overrode the user's manual model selection); tier 3 contradicted 0.50.0's chain-continuity ruling. The rationale is anchored to this evidence only — model-capability trends are not a decision input. `bun test` 375 pass / 0 fail, `tsc --noEmit` clean. Net −1,430 lines across 9 files.

- **Binary routing** (`extensions/ce-core/utils/stage-routing.ts`): the capacity check yields exactly two outcomes — fit (usage + reserve ≤ declared `contextWindow`) → switch normally; unsafe (overflow or unknown capacity) → stay on the current model with a one-time warning (target model ref + usage numbers) and the chain continues. If it cannot switch, it does not switch: model routing is a preference, not an obligation.
- **Retired** (`context-pruning.ts` deleted; `validateHandoffForPruning` removed from context-handoff): tier-2 deterministic prune (turn-boundary `context_edit` omission + handoff pointer), tier-3 SKILL.md read block/terminate, the one-shot compaction guard with honest-rollback reporting, the four-dimension handoff validation, the stage-start freshness baseline, and the pending-routing state machine. `session_before_compact` is now wired directly to `handleChainContinuity` (serial single-handler semantics preserved; ADR-0002 untouched).
- **Retained and guarded**: base `modelStrategy`/`thinkingStrategy` routing, dual triggers (input hook + model-initiated SKILL.md reads), `@file` carrier parsing, stderr notices, the manual `/model` override protocol, and chain continuity — all covered by existing tests, unchanged.
- **Interference-replay anchor** (`tests/ce-core-extension.unit3.test.ts`): the reproduced defect (guard rollback overriding a manual model lock) is now a permanent regression test — any reintroduction of a rollback valve turns it red. RED evidence captured against the pre-retirement code.
- **Docs**: README/README_CN/pipeline-config rewritten to binary semantics; ADR-0003 records the decision (ADR-0001 marked superseded); GLOSSARY retires Tiered fallback / Deterministic prune / Compaction guard in favor of Binary routing; evidence archived in `docs/solutions/architecture/2026-12-15-retire-tiered-fallback-routing.md`.
- **Live verification**: headless probes with an isolated `PI_CODING_AGENT_DIR` + stub provider — stay probe (tiny declared window → no switch, one stderr warning JSON, response stream completes, session model unchanged) and ok probe (normal window → "Switched model" notice, chain completes); no guard/rollback stderr output remains. See the solution artifact for probe details.

### 0.51.2 — fix: sanitize control characters in ask_user_question option labels

An LLM-generated option label carrying embedded `\r` rewound the terminal cursor and overwrote the line start — the selector row looked truncated while nothing was actually cut. The earlier normalization layers handled `\n` (first-line split) and display-width truncation but passed C0/C1/DEL controls straight through to the TUI.

- `toOptionDisplayLabel` now sanitizes each label line before trim/width: C0 controls (except `\n`), DEL, and C1 are stripped; tab collapses to one space. Truncation width is measured on the sanitized text. ESC bytes are removed without ANSI-sequence parsing (payload chars become visible inert text).
- Answer round-trip is unaffected: the resolved answer still returns the original option text verbatim; sanitization is display-only.
- Two new tests (RED→GREEN): control-strip matrix on the pure function, plus an execute-level round-trip asserting selector rows are control-free while the answer keeps the raw option.
- Isolated review: 0 high / 0 moderate / 2 low — the JSDoc rules list now documents the sanitization rule; the same-class gap for `question` strings is recorded as a follow-up in the bug ledger.
- `bun test` 415 pass / 0 fail, `tsc --noEmit` clean.

### 0.51.1 — subtraction round R2: correctness fixes — workflow_state navigation, F1 discriminating anchors, README honesty

Second deletion round, correctness batch (scope ruling: behavior-facing tool removals deferred to R3 pending a call-site effectiveness analysis). Isolated review: 0 high / 0 moderate / 2 low — both low findings fixed in-round (scanDir collector parameterization; test isolation via Date.now). `bun test` 413 pass / 0 fail, `tsc --noEmit` clean.

- **workflow_state navigation fix** (`extensions/ce-core/tools/workflow-state.ts`): `plans.latest`/`plans.count` now scan active plans only — the `archive/` subtree is skipped and files require a `YYYY-MM-DD` date prefix. Previously the lexicographic scan surfaced `docs/plans/archive/README.md` as the latest plan on this repo (49 files), poisoning `06-next` recommendations. Other categories keep recursive scanning (solution subcategories are meaningful). Four new tests: mixed archive+active, archive-only (latest null), multi-active newest-wins, noise-file exclusion.
- **R1-F1 discriminating anchors** (`tests/skill-contracts.test.ts`): the R1 wording is now guarded — positive anchors `infer the mode` / `no mode-selection menu` / `Prefer a recommended answer`, negative anchors `determine mode via` / `Skip question if mode` / `blocking violation` (01 and 02). Every anchor falsified against `bb3970a` (positives 0 hits, negatives ≥1); mutation spot-checks confirm discriminating power (breaking the wording turns the anchors red). Falsification-base correction recorded: the plan named `cfbc40a` as base, which already contains the R1 wording — true baseline is `bb3970a`, the state before the guarded change entered.
- **README honesty** (`README.md`, `README_CN.md`): the contradictory token figures (~4,200 vs ~4,130) are unified at ~4,130 with an explicit "measured at v0.24.0, not re-measured; 12 CE tools now vs 14 then" annotation; the detailed-evaluation links now point to `./public/token-cost-evaluation.md` instead of the gitignored `docs/` path (dead link on GitHub).
- **Reviewer docs** (`skills/04-review/references/reviewer-selection.md`): spec-reviewer moved out of the "routed by review_router" section — the review_router tool has no spec rule; the spec axis is decided by the 04-review workflow via spec-source-detection. Content preserved verbatim.

### 0.51.0 — subtraction round R1: brainstorm mode inference by default; recommended answers become advisory guidance

First deletion round against super-pi's own inventory after five consecutive absorption rounds (0.44.0–0.50.0). Evidence-gated per Iron Law 3: a two-arm headless probe battery (baseline `bb3970a` vs candidate, 12 runs, fixed model) plus the pre-existing full suite; the B-item (capacity-tier history audit) ships as a local one-off report, not a runtime change.

- **Mode selection infers by default** (`skills/01-brainstorm/SKILL.md`): the default four-option "What's your goal?" menu is retired. The mode (Startup Diagnostic / Builder Mode / CE Brainstorm) is now inferred from the request via the existing mapping; `ask_user_question` fires only on conflicting signals (e.g. startup validation vs a feature-spec deliverable) or insufficient evidence, one targeted question, never a menu. Mode references, stop conditions, approval gate, one-question-at-a-time all unchanged. Probe evidence: obvious requests never opened the menu in either arm (baseline already skipped); the observable change is on ambiguous/conflicting requests, where the candidate asks a focused goal question instead of a mode menu.
- **Recommended answers are advisory, not a gate** (`skills/01-brainstorm/SKILL.md`, `skills/02-plan/SKILL.md`): "Questions without a recommendation are a blocking violation" retired. Recommendations remain the preferred format (`✓ 推荐「X」：<理由>` in the question text, option labels ≤ 20 chars — display rules unchanged, per the truncation solution). Probe evidence: every actual question in both arms still carried a recommendation — behavior kept, gate removed.
- **Scope discipline**: product diff is exactly the two SKILL.md files (+6/−10); no extension/test/rule changes. Isolated review returned 0 high / 0 moderate / 1 low — the low finding (new wording lacks discriminating contract-test anchors; old anchors now guard only the retained format example) is scheduled for the next round, out of this zero-code-change scope.
- **Verification**: `bun test` 409 pass / 0 fail, `tsc --noEmit` clean, `git diff --check` clean. Declared PARTIAL: headless probes prove first-question generation only — TUI rendering and end-user effort reduction are not verified by this round.

### 0.50.0 — chain continuity (compact-and-continue): mid-chain compaction never stops the pipeline; deterministic chain-state blocks; new-session advice retired from the chain

Source: PU-repo live run 2026-12-14 — 03-work stopped mid-chain at 85% context (heavy) and handed back to the user with a "new session" prompt (four-layer trigger anatomy in `docs/brainstorms/2026-12-14-continuous-chain-context-continuity-requirements.md`, principal ruling: mid-chain window-switching is abolished). Supersedes the new-session recommendation rule of the 2026-04-24 token-context plan (Unit 3 copy + Unit 1 status semantics); lands the ce-core half of `docs/pi-compaction-proposal.md` (problems 1-3: skill blocks folded away by LLM summaries). Architecture record: `docs/adr/0002-session-before-compact-chain-state-block.md`.

- **Mid-stage compaction replaced with a deterministic chain-state block** (`extensions/ce-core/utils/chain-continuity.ts` + `context-pruning.ts` guard handler, pi `session_before_compact` full-compaction replacement — the only deterministic channel; `session_compact` is a post-hoc notification and cannot reshape the payload): when a valid `context-state.json` exists, the default LLM summarizer is bypassed and the compaction summary becomes a deterministic block — current/next stage, unit progress read back from the checkpoint (`loadCheckpointEntry`), plan/handoff paths, activeRules, the four valves, and an explicit "keep executing, never stop mid-chain" directive; `firstKeptEntryId`/`tokensBefore` pass through so recent-context retention is untouched; structured evidence in `details.chainState` (live acceptance anchor). Honest degradation: invalid state → `undefined`, pi's default summary runs. Ownership guard: when both the live session id and `state.sessionId` exist and differ (e.g. the isolated reviewer's fresh session sharing the repo), injection steps aside; missing ids stay eligible (principal ruling, Ownership asymmetry — ADR-0002 Decisions). Serial single-handler semantics with the one-shot compaction guard (cancel wins, never double-fire).
- **New-session advice retired from the chain** (`skills/references/pipeline-config.md` Chain continuity rule + `01/02/03-work` handoff steps + `06-next` scope note): mid-chain agents never stop or suggest a window switch; the `New session:` Context Status line stays as a status footnote for humans; `06-next` keeps its advisory out-of-chain recommendations. `computeRecommendNewSession` normalizes stage ids (`normalizeStageId` in `utils/stage-ids.ts`) so mid-work boundaries like `"03-work（U5 起）"` no longer count as cross-phase (the PU regression) while terminal `05-learn → Completed` keeps true — the field remains a status fact, no longer a stop license.
- **Checkpoint saves refresh the persisted chain state** (`refreshContextStateAfterCheckpoint` in `session-checkpoint.ts`, wired in the tool wrapper): mid-stage checkpoints now update `context-state.json` (currentStage, plan/checkpoint pointers, session ownership-guarded), closing the gap where a compaction between handoff saves found no valid state (live-acceptance observation).
- **`context-handoff.ts` split** (961 → 608 + `utils/handoff-validation.ts` 399): state persistence + validation probes extracted to stay under the 800-line budget; `readState`/`writeState` re-exported for compatibility.
- Live acceptance (Iron Law 3, `docs/reports/2026-12-14-continuous-chain-live-acceptance.md`): forced-compaction full-chain run (reserveTokens-tuned threshold) — 10 CompactionEntry hits, chainState injected when state valid and honest fallback otherwise, zero human interruptions, TDD discipline intact after compaction (mutation-verified RED→GREEN evidence + a real isolated-review fix loop), final suite green. `bun test` 409 pass / `tsc --noEmit` clean.

### 0.49.0 — upstream absorption (diff-scanned round): behavior-first test bar, reference-model escape hatch, live-check targeting, worktree cleanup guard; review cap 2→3

Source: diff-level scan of six fat windows — [garrytan/gstack](https://github.com/garrytan/gstack) 369 commits (#5015 GST-4864 + #5363 absorbed; #5069 confirmed convergence not delta), [obra/superpowers](https://github.com/obra/superpowers) v7.1.0 (safer worktree cleanup absorbed), [EveryInc/compound-engineering-plugin](https://github.com/EveryInc/compound-engineering-plugin) 39 (#2106 absorbed), [alibaba/open-code-review](https://github.com/alibaba/open-code-review) 49 / [addyosmani/agent-skills](https://github.com/addyosmani/agent-skills) 52 / [mattpocock/skills](https://github.com/mattpocock/skills) 36 (rejected after full diff, L2 re-decomposition of the 0.44.0 whole-skill rejections included); ECC `rules/` tip `597d103e` unchanged, ponytail at absorbed baseline `5cc6136`, 12-factor dormant; pi v1.10.0 still latest → process A skipped. User ruling 2026-12-13 (three questions): absorb all four; sync AGENTS.md coverage wording; raise review cap. Full trail in `docs/out-of-scope/2026-12-13-upstream-absorption-review-loop-cap.md`.

- **Behavior-first test bar** (`rules/common/testing.md` rewrite, from gstack #5015): "Coverage is a signal, not the goal" replaces the 80% gate — every new user-visible behavior ships with a test that fails before the fix; post-hoc internal white-box mock choreography (asserting private helper call counts/sequences) joins the antipatterns; multi-service API/webhook/CLI/worker flows route to headless programmatic E2E against contract-backed local twins, browser E2E reserved for UI behavior; knock-out bite check added (stub the function under test, confirm the suite goes red). Ripples (user ruling): `AGENTS.md` review criterion P1 now reads "verifiable behavior lacks tests (coverage as signal)"; `code-review.md`, `development-workflow.md`, rules README, rust/java/react-native one-liners synced; dangling `tdd-guide` agent references swept to zero across `rules/` (negative-anchor scan test).
- **Stateful reference-model escape hatch** (`rules/common/testing.md` advisory section + `skills/03-work/references/debug-discipline.md` Phase 5 escalation, from gstack #5363): for stateful changes (locks/leases/queues/retries/caches/persistence) define externally observable invariants and consider a small independent reference model; cover deterministic interleavings (conflict + expiry, cancellation + retries, starvation, restart recovery); when the same invariant fails again after a fix, stop spot-fixing and compare against the model. Advisory — no new gate.
- **Live verification targets what tests leave open** (`rules/common/testing.md`, from compound #2106 ce-test-browser): before live/manual verification, read what the project's automated tests actually assert for the affected area — a mock marks where coverage stops, unasserted expectations are open by default; spend live checks on open expectations; each live finding gets a recommended regression test. Complements the 0.47.0 not-checked declarations and the Iron-Law-3 live acceptance practice.
- **Worktree cleanup refuses to delete uncommitted work** (`extensions/ce-core/tools/worktree-manager.ts` + `skills/07-worktree/SKILL.md` + lifecycle, from superpowers v7.1.0): `cleanup` now runs `git status --porcelain -uall` first — any uncommitted/untracked file blocks removal and is reported back (`blocked: true` + file list); these files exist nowhere else (no branch, no history), so only the user decides (commit / move to repo root / keep the worktree); no answer means keep. Replaces lifecycle guidance that suggested manual `git worktree remove` on failure — the exact path to force-deletion data loss (P0 class).
- **Review fix-loop cap raised 2→3** (`skills/04-review/SKILL.md` + `references/handoff.md`; structural change, not upstream-sourced): the re-open condition recorded 2026-12-13 ("≥3 session evidence that 2 rounds were not enough") is now met — three independent sessions (2026-09-17 HIGH-2 fix regression, 2026-12-12 F12 residue, 2026-12-13 R-1/R-2) each had P0/P1 remaining at round 2 with fixes never verified by a third isolated round. Ceiling-not-quota, all-green early exit, and stop-the-line semantics unchanged; 10 rounds (ponytail's value) rejected — interactive environment, 2-5 min spawn per round.
- Anchored by contract tests (RED first, then GREEN; mutation-verified on the worktree guard and the behavior-first anchors); `bun test` 393 pass / `tsc --noEmit` clean.

### 0.48.0 — upstream absorption: guard-loosening verdict routing, facts-completion criterion (compound #2137 / mattpocock #1574)

Source: [EveryInc/compound-engineering-plugin](https://github.com/EveryInc/compound-engineering-plugin) (window ee3695a24a → b1c12a3758, 39 commits) + [mattpocock/skills](https://github.com/mattpocock/skills) #1574 (in-window L2 recovery — committed 2026-12-09 inside the 0.44.0 window, buried by the pre-L2 whole-skill rejection of grilling; the L2 protocol formalized 2026-12-13 recovered it). User ruling 2026-12-13: absorb 2, defer 2 with re-open conditions, six fat unscanned windows recorded at commit-subject level (full diff scan next minor round — PARTIAL). Full trail in `docs/out-of-scope/2026-12-13-upstream-absorption-guard-loosening-facts-completion.md`.

- **Guard-loosening is not a fix** (`skills/04-review/SKILL.md` Fix loop + `references/findings-schema.md` autofixable definition, from compound #2137): a fix that would loosen a security or safety check the reviewed change itself adds or tightens — deleting an assertion to make a test pass, relaxing a guard the diff introduced — is never autofixable and never applied by the agent; weakening a guard the diff introduced is a person's decision, handed to the user with the finding (stop-the-line semantics). External evidence: compound issue #2133 — a full `ce-code-review` run routed such a fix as `gated_auto`; upstream's eval probe initially masked the defect's frequency (the probe supplied the finding and fix pre-written, so 8/8 runs answered `manual` — a masking artifact, not the misrouting rate).
- **Facts-completion criterion** (`skills/01-brainstorm/references/premise-challenge.md` interview discipline, from mattpocock #1574): discovery is done only when every fact has been looked up — an agent can no longer finish by parking unchecked facts in a "not verified" list. The brainstorm-side complement of 0.47.0's not-checked declarations: same failure family, opposite end of the pipeline.
- **Upstream tracking metadata**: README/README_CN acknowledgement rows extended (compound: guard-loosening routing; mattpocock: facts-completion); the upstream-sync baseline table gains a compound row and moves the mattpocock baseline to `7dd7987c1` (2026-12-13); this round's trail carries the nine-repo scan baseline (next round's starting point) plus the discovery blind spot (no new-upstream discovery step — a one-time probe may fold into the next scan, zero user operations).
- Anchored by contract tests (RED first, then GREEN; mutation-verified by deleting the guarded Fix-loop rule and watching the anchors fail); full suite + `tsc --noEmit` clean.

### 0.47.0 — ponytail v5.4.0 absorption: limit probing, triage verdicts, not-checked declarations (window ebd8654c → 5cc6136)

Source: [DietrichGebert/ponytail](https://github.com/DietrichGebert/ponytail) v5.4.0 (23 commits / 65 files), scanned per the upstream-sync flow; verdict plan A+ (user ruling 2026-12-13): the `/ponytail-task-to-pr` skill itself rejected (structure already carried by 07-worktree / 03-work / 04-review isolated + incremental + 2-round cap + stop-the-line; PR publishing end and tracker connectors rejected by precedent 0.28.0/0.44.0), three portable methodologies absorbed; 21 band/hooks/config/Windows platform fixes rejected as a class (0.45.x precedent). Full trail in `docs/out-of-scope/2026-12-13-ponytail-5.4.0-absorption.md`.

- **Limit probing in review** (`rules/common/code-review.md`, from ponytail #1634): when a change touches a limit (page size, timeout, retry cap, array bound, cache TTL), probe the value just below, at, and just above it, and check each result against the rule the code declares — the spec or invariant it follows — not only against the ticket's examples, and never by recomputing the implementation's own arithmetic for the expected value.
- **Triage three-verdict system** (`skills/04-review/SKILL.md` Handling findings + Fix loop, `references/findings-schema.md`, from ponytail #1633 §4c): every verified finding gets exactly one verdict — `real` (genuine defect, gets fixed) / `false-positive` (refuted with a concrete case from the code) / `intended` (deliberate design decision, cites its source) — orthogonal to severity and to the fixed / pushed back / deferred verification status. Do not accept a finding just because a reviewer wrote it down; do not reject one just because fixing it costs work. Decided verdicts (with reasons) carry into the incremental re-review, which must not re-report a decided finding without new concrete evidence; the schema gains an optional `verdict` field.
- **Not-checked declarations** (`skills/04-review/references/findings-schema.md` review summary + `skills/references/pipeline-config.md` completion checklist, re-opened deferred item E from the 2026-10-10 scan): reviews and stage completions must declare material claims they could not verify, each tagged `PARTIAL` (indirect or incomplete evidence) or `BLOCKED` (no evidence obtainable); all-green tests are never presented as full acceptance when the field exists. Omitted when everything material is verified — no fixed per-reply footer. Re-open justification: the 0.46.0 cycle showed green-test signals being misread as full acceptance (three live-discovered defects after an all-green suite; three PARTIAL items remaining after fix).
- Anchored by a new skill-contract test (RED first, then GREEN; mutation-verified by deleting the guarded content and watching the anchor fail); the live behavioral check runs in this cycle's own isolated review, whose findings artifact must exercise `verdict` and `not checked`.
- **Upstream tracking metadata**: README/README_CN acknowledgement table extended with the three new ponytail absorptions; the upstream-sync skill gains a per-upstream baseline table (true-source repo, window baseline, structural-reject precedents) plus the L1 artifact / L2 methodology two-level verdict protocol, so future rounds track ponytail (and every acknowledged upstream) at methodology granularity instead of rejecting whole skills blindly.

### 0.46.0 — Capacity-aware tiered model routing (window 2026-12-13)

Stage routing now checks context capacity before every model switch. Verified by 389 unit tests (tsc clean) plus four live-chain rounds and a real-TUI A/B acceptance covering fallback-prompt visibility, ask_user_question selector interaction, the 03-work TDD chain, and handoff fulfillment for 03-work/05-learn.

- **Capacity-aware tiered routing** (`extensions/ce-core/utils/stage-routing.ts` + new `utils/context-pruning.ts`): before `setModel`, actual `ctx.getContextUsage()` (plus a reserve) is compared against the target model's declared `contextWindow` (pi synthesizes 128000 for undeclared windows; no theoretical-window inference). Three tiers, in order: (1) fits → switch normally; (2) overflows with a validated stage handoff → deterministic prune at the turn boundary — earlier-stage entries are omitted from model-visible context (session file keeps full history, `/tree` recovers), a handoff pointer is injected, and the chain continues in the same session; (3) cannot switch safely (unknown capacity, invalid/stale handoff) → the stage SKILL.md read is blocked before entering model context, the agent loop stops, and a switch-window prompt is shown. No silent lossy compaction runs on the default path.
- **Compaction guard (one-shot rollback valve)**: every capacity-based switch (tier 1 and tier 2) arms a guard that cancels the first pi automatic compaction after the switch and rolls back to the larger-context model. Manual `/compact` always passes through (user intent wins). Cancel decisions hold on all paths; rollback failure is reported honestly (`ROLLBACK FAILED` + reason) instead of being swallowed.
- **Stage-level manual override**: an internal-model-switch flag distinguishes extension-initiated `setModel` from user `model_select` events; a manual `/model` during a stage records a lock that the hook honors until the next stage boundary, where `modelStrategy` is restored. A manual switch the context cannot hold produces an advisory warning, never a block.
- **Handoff validation hardening** (`tools/context-handoff.ts`): the stage start time is recorded at routing (freshness baseline); tier 2 validates existence, freshness, stage-transition consistency, and completeness before pruning. Cross-session resumes without an in-session source-stage routing therefore fall to tier 3 (deterministic, no stale-handoff pruning).
- **tsc CI gate**: `typecheck` script + `typescript` devDependency + a `bun run typecheck` step before `bun test` in `.github/workflows/test.yml` — type errors now block CI, not just review.
- **Docs**: README/README_CN routing sections and `skills/references/pipeline-config.md` document the tiered flow, override semantics, and the `contextWindow` declaration requirement.

Known limitations (tracked, not widened this release):

1. Compaction-guard live triggering depends on pi's internal threshold scheduling — it cannot be forced deterministically from the extension side.
2. Terminate's program-level determinism (process exit) cannot be proven from session files alone.
3. Stage fulfillment for 01/02/04 is unit-tested but not yet live-verified (03-work/05-learn are).

### 0.45.0 — ECC rules/ sync round 2 (window 2026-08-29 → 2026-12-10)

Source: [affaan-m/ECC](https://github.com/affaan-m/ECC) (origin of this package's `rules/` tree), 21 commits filtered to 5 content refinements across 4 common rules; rejections recorded in `docs/out-of-scope/2026-12-12-ecc-upstream-rules-sync.md`. Review round 1 exposed that two refinements targeted host-agent-specific files — the de-Claude pass below supersedes them; those bullets were rewritten rather than shipped as intermediate states.

- **BREAKING (rules): Claude Code-specific content removed from common rules** (2026-12-12 de-Claude pass): `rules/common/hooks.md`, `rules/common/agents.md`, and all five language `hooks.md` files deleted — 100% host-agent content (Claude Code hooks/permissions/TodoWrite, `~/.claude/agents/` subagent orchestration) absorbed from the ECC tree where a Claude host gave them context; in this pi-native package they were noise on the default loading chain. The `hooks` topic is removed from the language-detection override mapping. `rules/common/performance.md` is slimmed to the provider-neutral Context Window Management section; model-selection and extended-thinking/effort guidance (Haiku/Sonnet/Opus, `/effort`, `~/.claude/settings.json`, Plan Mode) is deleted — host-agent configuration belongs to the host agent's own docs and changes too fast to mirror here (the upstream 11fdfb14/b95a4170/a8980776 refinements died with the deleted content). Residual host references also cleaned: `git-workflow.md` attribution note, `rules/README.md` install paths (now `<your-rules-root>` placeholders; pi installs pick up package rules automatically), `typescript/coding-style.md` dangling "See hooks" line. Common topics count 12 → 10 (README/rules README/language-detection synced). Downstream projects that forked these files keep working: project-level `rules/` always wins, and deleting a package file cannot break a project-level copy.
- **Speculative-abstraction bar made concrete** (`rules/common/coding-style.md` YAGNI): "no interface extracted from a single implementation, no factory for one product, no config option for a value that never varies — a deliberate boundary is not speculative" (repository interface example included). Upstream 1cf547bf/676f3f3d.
- **800-line cap softened to a maintainability ceiling** (`rules/common/coding-style.md` + `rules/common/code-review.md`): "200-400 typical, with 800 as a soft ceiling; test, generated, and vendored files may exceed it when their size is justified by their role". The review checklist now expects a reason for a deliberate exception instead of auto-flagging. Upstream 676f3f3d.
- **Common-layer naming made language-neutral** (`rules/common/coding-style.md`): JS-specific casing list (`camelCase`/`PascalCase`/`UPPER_SNAKE_CASE`) replaced by language-independent naming principles with a language-note override — casing belongs to the per-language rule. Fixes a structural contradiction (common layer prescribing JS casing). Upstream a0ecb793/013ed0a8/072e4684.
- **Root-cause guidance added to review** (`rules/common/code-review.md`): symptom-level bug fix now flagged with "a guard in the shared function beats a guard repeated in each caller". Upstream 1cf547bf.

Local-only assets preserved (not upstream drift): `code-review.md` Precision Discipline section (super-pi #14), `coding-style.md` The Ladder + debt marker (ponytail absorption 9ad3b35).

- **Casing vacated from common re-homed in TypeScript** (`rules/typescript/coding-style.md` new `Casing` section): the JS-specific list deleted from the common layer now lives where ECC a0ecb793 says it belongs — the language rule. `rules/common/naming.md` gains a TypeScript-context scope note (its role tables are TS-specific). Review "large files" issue line aligned with the soft-ceiling wording. Review round 1 findings F1 (P1) + F2/F3 (P2) fixed; incremental re-review passed.
- **New language rules: PHP, Java, C++** (`rules/php/`, `rules/java/`, `rules/cpp/`, 4 files each, no `hooks.md` per the de-Claude pass): synced from ECC and cleaned. Dangling "See skill" refs to ECC-only skills (java: `springboot-*`/`quarkus-*`/`jpa-patterns`; php: `laravel-*`/`api-design`/`backend-patterns`/`tdd-workflow`; cpp: `cpp-coding-standards`/`cpp-testing`; **legacy wave: rust/python/golang 11 files** — `rust-patterns`/`python-patterns`/`golang-patterns`/`django-security` etc., present since the first absorption) replaced with local `../common/` pointers — the 2026-08-29 rejection reason (dangling refs) is fixed at the source this time, and the contract test sweeps **every** rules directory case-insensitively (java/testing.md escaped once via lowercase "see skill"). Partially reverts the 0.33.1 low-frequency cut: bundled-language count grew back on demand, with ECC as a maintained upstream instead of frozen snapshots. Detection markers wired: `composer.json`→PHP, `pom.xml`/`build.gradle`→Java, `CMakeLists.txt`/`.cpp`→C++; extension mapping `.php`/`.java`/`.cpp`/`.cc` restored in 04-review (the dangling `.java`→java mapping deleted earlier this release is valid again).
- **New framework-overlay protocol + React / React Native / Vue overlays** (`rules/react/`, `rules/react-native/`, `rules/vue/`; `language-detection.md` new "Framework overlay" section): the loading model gains a deps-gated second dimension — when `package.json` lists `react`, `react-native`, or `vue`, the overlay directory loads **in addition to** the language rules (language rules still apply). React Native loads both `react-native/` and `react/`. Vue/Svelte/Angular-without-deps projects load nothing extra — no overlay exists, no noise (the 0.45.0 fastapi rejection concern is addressed by gating on dependency presence rather than bundling framework rules into language dirs). The `Rules loaded:` manifest gains `framework=<react|react-native|vue|N/A>` in both 03-work and 04-review.

Tests: 329 passing (1465 assertions) — +1 contract test with per-anchor baseline falsification — every positive anchor verified 0-hit at HEAD, every negative anchor verified HEAD-hit-then-gone, zero always-true anchors (reviewer-verified each round) + mutation discrimination. `tsc --noEmit` clean.

### 0.44.0 — upstream absorption: tautological-test + mock-drift antipatterns, debug redact, ADR decision-change flow, GLOSSARY.md canonical
- **Glossary convention flipped to `GLOSSARY.md` canonical** (`skills/references/domain-language.md`, all four stage SKILL.md files, `context-glossary.md`, `requirements-template.md`, README/README_CN): completes what 0.43.0 started — that release added compat **reading** but kept `CONTEXT.md` as the create-default. Now `GLOSSARY.md` is the canonical name (mattpocock's rename reason — "CONTEXT" collides with agent context files like `AGENTS.md`/`CLAUDE.md`, and with pi's own `context_handoff`/context-pointer vocabulary) and the multi-context index is `GLOSSARY-MAP.md` pointing at per-context `GLOSSARY.md` files. New glossaries use `GLOSSARY.md`; when both names exist, prefer `GLOSSARY.md` and flag the duplicate; existing `CONTEXT.md`/`CONTEXT-MAP.md` layouts keep working — update in place, never forced to rename. Sourced from mattpocock `domain-modeling`/`wait-what` (GLOSSARY-MAP bounded-context index + ubiquitous-language usage).
- **Test antipatterns added to the testing rules** (`rules/common/testing.md`): new `Test Antipatterns` section naming **Tautological** (the assertion recomputes the expected value the way the code does — passes by construction, can never disagree; expected values must come from an independent source of truth: known-good literal, worked example, the spec) and **Mock drift** (a boundary mock returns/raises/writes something the real dependency never would — the suite passes against behaviour that does not exist; mock behaviour sourced from a recorded response, the dependency's docs or types, or a contract test). Both carry GOOD/BAD contrasts. Sourced from mattpocock/skills tdd `tests.md`/`mocking.md` + the `tdd-mock-drift` changeset (2026-11-27+ window); previously `testing.md` had only one bare line ("Verify mocks are correct") with no failure-mode definition.
- **Debug discipline now requires redacting secrets** (`skills/03-work/references/debug-discipline.md`): new `Redact` section ahead of Phase 1 — this discipline pastes commands, outputs and captured artifacts into sessions, commits and PRs, and Phase 1's completion criterion mandates pasting the loop invocation + output, so unredacted output is a real leak path. Redact every secret as `<REDACTED>`, build loops against env vars so credentials stay in the environment rather than in what is shown, quote only signal-bearing lines of captured artifacts (they carry auth headers), and say so + ask when the redacted output is not enough to diagnose. Sourced from mattpocock diagnosing-bugs' Redact section.
- **ADR template defines what happens when a decision changes** (`skills/02-plan/references/adr-template.md`): new `When a decision changes` section — code stays the source of truth for what; an ADR adds why. When the code moves on: write a new ADR, list the old approach in the new one's Considered Options ("we did this, and dropped it, because..."), delete the old ADR (Git keeps it). Also delete any ADR that no longer clears the three-condition bar. Sourced from mattpocock's `adr-when-a-decision-changes` changeset; previously the template had no supersession flow, so stale ADRs accumulated.
- **Rejection trail recorded** (`docs/out-of-scope/2026-12-11-upstream-absorption-rejections.md`): full-repo scan of mattpocock/skills@main (42 skills, window `70c7fbbbe3`→main, 36 commits) — structural rejections restated with precedent pointers (issue-tracker deps, router/beta buckets), positioning mismatches (teach/wait-what/chief-of-staff/prototype/wizard/research-as-skill), and marginal-value items with re-open conditions (completion-criterion theory, hitl template, PR body conventions, retro environment taxonomy, Design It Twice, fog-of-war). Three absorbed items listed to prevent re-evaluation.
- Tests: 327 passing (1301 assertions) — +3 anchors (testing antipatterns with independent-truth-source bar + GOOD/BAD contrast; debug-discipline redact tokens; ADR decision-change flow). TDD discrimination proven by mutation: renaming the truth-source phrase, the `<REDACTED>` token, and the Git-keeps-it clause each turn the new anchor RED before restore. `tsc --noEmit` clean.

### 0.43.2 — CI verification moved to pi 1.10.0
- **devDependencies moved to `^1.10.0`** (`package.json`): CI now verifies against pi 1.10.x. Breaking changes 1.8.0 → 1.10.0 audited — 1.10.0's codemode `reachesTools` returning no tools (super-pi registers every tool at startup, none from a `tool_call` handler, so nothing needs `pi.registerPendingNamespace()`), and the system-prompt `model` section following model switches (super-pi registers no `before_agent_start`/systemPrompt builder). `tsc --noEmit` clean and 324 tests green on 1.10.0. Peer floor stays `>=0.85.0`, `MIN_PI_VERSION` unchanged.
- **`--mode json` stream re-verified live on 1.10.0**: isolated_review's aggregation assumptions hold — a real spawn emits `message_end` with `message.role: "assistant"`, `message.provider`, `message.model` and `message.usage`; the event-type set (`message_start|update|end`, `tool_execution_*`, `turn_*`, `agent_*`) matches what `aggregateAssistantUsage()` consumes. No shape changes landed in 1.9.0–1.10.0.
- **Free wins absorbed, no code needed**: 1.10.0 no longer loads the same `AGENTS.md` into the system prompt twice through a symlink or Windows casing (#13004 — less context waste per session); 1.10.0 codemode scripts no longer wait for MCP servers they might reach before starting, so the 04-review codemode escape hatch (`tools.isolated_review(...)`) starts faster; 1.9.0 codemode resolves tool names written in any case or punctuation (`tools.Isolated_Review` reaches the same tool), making the escape hatch more robust against model-generation typos.
- **Not applicable, verified by grep**: GPT-6.3 Astra / llama.cpp thinking levels / Google AI Ultra / Radius membership / OpenRouter `POST /images` (no provider references), `pi.getAllTools()` `outputSchema` and `pi.appendUsage()` changes (the sink is feature-detected, unchanged), rendering performance work (pi-internal).

### 0.43.1 — pi 1.8.0 alignment: reviewer usage accounting, full-output loss surfacing, abandoned-branch summaries
- **Reviewer session cost is now visible in the host session** (`extensions/ce-core/tools/isolated-review.ts`, `extensions/ce-core/index.ts`): the spawned 04-review reviewer (2-5 min, six-figure tokens) previously burned tokens invisible to the host footer and `/session` stats. `aggregateAssistantUsage()` sums every assistant `message_end` usage in the reviewer's `--mode json` stream, grouped by (provider, model); `runIsolatedReview` accumulates across timeout retries (every attempt's tokens were really spent) and attaches `reviewerUsage` to all terminal states (completed/degraded/aborted). The tool routes each group into `pi.appendUsage()` — the pi >= 1.8.0 API named for exactly this subagent case — via a feature-detected sink (`typeof pi.appendUsage === "function"`), so the 0.85 peer floor stays loadable: older pi silently keeps the old behavior, usage still reported in the tool result. Guarded against non-finite usage numbers from malformed streams.
- **Truncated bash output with an unsavable full log now says so** (`extensions/ce-core/tools/bash-output-filter.ts`, `extensions/ce-core/index.ts`): pi >= 1.6.1 reports `fullOutputError` when truncated output could not be saved (e.g. a full temp dir) — then `fullOutputPath` is absent and the filter notice silently omitted any pointer. The notice now shows `Full output could not be saved: <reason>`; when both path and error are present the path wins (a stale error must not imply the file is missing).
- **Branch summaries preserve the abandoned branch's request** (`extensions/ce-core/tools/compaction-optimizer.ts`): `COMPACTION_FOCUS_INSTRUCTIONS` gains item 8 — keep the original request verbatim plus the abandonment reason, so `/tree` continuation never re-asks the user. Effective as of pi 1.8.0, which ships the abandoned user/custom message to the summarizer (`preparation.entriesToSummarize`); on older pi it is a harmless no-op instruction.
- **devDependencies moved to `^1.8.0`** (`package.json`): CI now verifies against pi 1.8.x. Breaking changes 1.6.0 → 1.8.0 audited — `getShellConfig()` env transport (Windows-only, unused), `SessionManager.open` `sessionDir` default (unused), OpenRouter image API rename (unused); `tsc --noEmit` clean and the full suite green on 1.8.0. Peer floor stays `>=0.85.0`, `MIN_PI_VERSION` unchanged. Free wins absorbed: skill memory fix (#12649), `!!` context estimate fix (#12513), `/tree` summary fix (#12576), cross-spawn/minimatch security updates.
- **Dispatch-failure escape hatch for isolated_review** (`skills/04-review/SKILL.md`): when the direct `isolated_review` call fails to dispatch twice in a row (the assistant turn degenerates into a no-op tool call — a model-generation failure mode, not an extension error), switch channels immediately via codemode `tools.isolated_review` instead of a third direct attempt. Sourced from the 2026-12-04 post-mortem: 10 consecutive degenerate bash placeholders preceded the codemode switch; session-file evidence located the root cause in model generation (76 bash / 0 isolated_review toolCalls), not in super-pi or pi.
- Tests: 324 passing (1285 assertions) — +2 bash-filter fullOutputError anchors, +4 aggregateAssistantUsage anchors, +3 appendUsage sink anchors (completed routing / no-sink compat / degrade-never-calls), +1 abandoned-branch instruction contract, +2 isolated_review dispatch-failure escape-hatch anchors (SKILL.md guidance: two failed direct dispatches switch to the codemode channel instead of a third retry — sourced from the post-mortem on the 2026-12-04 run where 10 consecutive degenerate bash placeholders preceded the codemode switch; root cause was model-generation, verified by session-file evidence: 76 bash / 0 isolated_review toolCalls). TDD discrimination proven by mutation: deleting the fullOutputError branch, skipping the sink loop, and dropping instruction item 8 each turn the new tests RED before restore. `tsc --noEmit` clean.

### 0.43.0 — upstream absorption: symbol-name citations, multi-guard proof, in-definition glossary relationships
- **Solution docs cite code by symbol name, not `file:line`** (`skills/05-learn/SKILL.md`, `skills/05-learn/references/overlap-rules.md`): solution artifacts now reference the function, class, or config key plus its file path; a line number may appear only when the prose marks a pre-fix state. Retirement checks judge staleness against the cited symbol — a cited line number is never drift evidence by itself, because unrelated edits move lines. Sourced from [compound-engineering-plugin #2086](https://github.com/EveryInc/compound-engineering-plugin/pull/2086) + [#2088](https://github.com/EveryInc/compound-engineering-plugin/pull/2088): every upstream refresh rewrote line numbers after unrelated edits, and a `:500` citation on a 2-line file passed validation silently.
- **Multi-guard proof in debug discipline** (`skills/03-work/references/debug-discipline.md`, Phase 5): when a regression test guards a property that rests on more than one guard, break each guard **alone** (break → red → restore → next) before trusting the proof — one red proves only one guard; single-guard properties keep the one-break rule. Extends the 0.41.0 mutation-landed proof (same family). Sourced from [compound-engineering-plugin #2078](https://github.com/EveryInc/compound-engineering-plugin/pull/2078) — with one guard untested, a second guard could be deleted while every check stayed green.
- **In-definition glossary relationships** (`skills/01-brainstorm/references/context-glossary.md`): a definition that mentions another glossary term bolds it (`**Term2**`) and lets the sentence say how the two relate; the existing `## Relationships` section and `CONTEXT-MAP.md` multi-context convention stay intact. Sourced from [mattpocock/skills #1485](https://github.com/mattpocock/skills/pull/1485), keeping the self-contained glossary copy compatible with their current format.
- Scanned all nine acknowledged upstream repos (window 2026-10-10 → 2026-11-28). Two items deferred with re-open conditions and seven rejections re-verified with per-item reasons, all recorded in `docs/out-of-scope/2026-11-28-upstream-absorption-deferrals.md`: compound #2093 stale-learning marks (third state vs the keep/delete binary; upstream eval showed small measured gain), superpowers #2644 filler-question criteria (premise-challenge's recommended-answer mechanism already structural), superpowers v7.0.1 compaction restructure (Claude Code 20k truncation — no pi equivalent), compound #2101 stdin commits (pipeline never commits), open-code-review language expansion (0.35.0 six-language cut), gstack prompt-router fixes (0.42.2 first-input carrier already covers the class), agent-skills/ECC self-mechanism fixes, ponytail v5.3.x platform fixes.
- Tests: 314 passing (1252 assertions) — +3 citation-discipline anchors on the 05-learn overlap contract, +2 multi-guard anchors on the debug-discipline contract, +1 new context-glossary contract test (in-definition relationships with Relationships-section preservation guard). `tsc --noEmit` clean.

### 0.42.2 — stage routing survives the pi `@file` carrier + headless routing diagnostics
- **`/skill:` routing now works through a sole `pi -p @file` carrier** (`extensions/ce-core/utils/stage-routing.ts`, `extensions/ce-core/index.ts`): pi wraps `@file` arguments as `<file name="...">` plus a fenced body before the first user message, so the input hook's `^/skill:` prefix match never fired for file-carried prompts — an orchestrator (PU devloop daemon) silently ran every stage on the startup default model for two days. The parser now unwraps one complete single-level wrapper only when the whole input is such a wrapper whose body starts with `/skill:` after trimming; nested/multiple/malformed wrappers, surrounding prose, and `/skill:` text inside reference attachments are all rejected (no body scanning). Carrier parsing is opt-in (`allowFileCarrier` defaults to `false`) and the input hook enables it only for the session's first user input (`getBranch()` has no prior user message), so later attachments stay data.
- **Routing notices are now observable in headless modes** (`stage-routing.ts`): the old `shouldNotifyRouting` gate only honored tui/rpc, so print/json swallowed every warning — invalid modelStrategy, model not found, missing API key, unknown thinking level — making failures invisible (the direct reason this bug hid for two days). Notices now route by mode: tui/rpc keep `ui.notify`; print/json write one JSON line per notice to stderr (source/event/stage/level/message fields) while stdout stays the response stream (pi headless redirects extension stdout to stderr via `takeOverStdout`, so stderr is the only correct diagnostics channel).
- **Known limitation documented** (README, README_CN, pipeline-config): an explicit `--model`/`--thinking` CLI flag still does not pin the session against stage routing; orchestrators that must keep a flag authoritative should strip the `/skill:` prefix or omit the stage from `modelStrategy`.
- **Docs synced to pi >= 1.5.1 defaults**: `cacheWarming` now defaults to `"idle"` in pi 1.5.1+ — a superset of the previously recommended `"streaming"` (warm during active runs plus up to 30 minutes between runs) — so no configuration is needed on current pi; the README/README_CN/pipeline-config guidance now targets older pi versions only.
- Tests: 313 passing (1242 assertions) — 33 new stage-routing tests (wrapper positives, 10 malformed/reference negatives, first-user guard, steer/extension skips, idempotence, stderr JSON schema with zero stdout writes, tui/rpc unchanged, CRLF, safe default). Verified against a real pi 1.5.2 CLI: 10/10 smoke matrix (print/json x argv/sole-file/reference/multi-file/warning) on an isolated `PI_CODING_AGENT_DIR` with a stub provider, probe intercepting input before any provider request. `tsc --noEmit` clean. Isolated review: 0 high / 1 moderate (docs, fixed) / 3 low (fixed: safe default, shared prefix predicate, CRLF test).

### 0.42.1 — review round 1 fixes: notice path escaping + boundary tests
- **Embedded quotes in the filter-notice path are now escaped** (`extensions/ce-core/tools/read-output-filter.ts`): 0.42.0 quoted the recovery hint (`bash cat "docs/my settings.md"`) but did not escape `"` inside the path, so a file legally named `docs/a"b.md` still produced an uncopyable hint. The path is escaped before quoting (`bash cat "docs/a\"b.md"`). This was review finding LOW-1 (isolated round 1); it exists as a source-only diff on main after the 0.42.0 tag and was missing from the published package — this patch release is the sync.
- **Boundary tests landed** (repo-only, `tests/` is not part of the npm package): the two plan-listed scenarios missing from 0.42.0's test suite (MOD-1) — unclosed frontmatter keeps the whole file, and 4-space paragraph continuation after a list item is not mistaken for indented code — plus `filtered` state assertions on the two structure tests (LOW-3). Repo tests now 280 passing (1163 assertions); `tsc --noEmit` clean.
- LOW-2 (filterMarkdown length vs the <50-line rule) stays deferred as judged in review. No other behavior changes; runtime diff vs 0.42.0 is the single escaping line.

### 0.42.0 — read filter structure-block fidelity: tables / frontmatter / indented code
- **Markdown structure blocks are no longer paragraph-truncated** (`extensions/ce-core/tools/read-output-filter.ts`): `filterMarkdown()` treated table rows, frontmatter and 4-space-indented code blocks as ordinary paragraphs, silently dropping everything after the third line of the "paragraph". Measured on an 11.5KB settings-table doc: 120 data rows reduced to 1 (>97% loss) with an omit marker that understated the damage — the model then reasons from a config table that no longer exists. All three structures are now recognized as blocks and kept verbatim: `|`-prefixed table runs, a leading `---`…`---` frontmatter block (unclosed frontmatter keeps the whole file), and indented-code runs that start after a blank line (per markdown spec they cannot interrupt a paragraph or list item, so list continuations are unaffected).
- **Large table files now fall through the existing <20% gate instead of being destroyed**: with tables preserved, a pure-table file no longer compresses enough, so `filterReadOutput` returns the original text (`strategy: none (markdown: filtering insufficient, <20% reduction)`) — correct-by-fallback rather than silent truncation. Mixed docs (tables + prose) still compress, with tables intact.
- **Filter notice quotes the path** (`appendFilterNotice`): the recovery hint was `bash cat docs/my settings.md` — unusable for paths with spaces. It is now `bash cat "docs/my settings.md"`.
- **Test suite de-vacuousized** (`tests/read-output-filter.test.ts`): 9 of 11 tests wrapped their assertions in `if (result.filtered)` and their fixtures never crossed the trigger thresholds — including both list-preservation tests added with the 2026-04-25 fix, meaning that regression guard had never actually executed. All conditionals are now unconditional assertions and fixtures sized to actually trigger each strategy. While resizing, two latent fixture traps were found and documented: comment-line padding can never compress (comments are always kept), and the string `todo` in fixture bodies matches the `\bTODO\b/i` keep-rule, so both silently defeat the <20% gate.
- Known adjacent issue, unchanged in this release: `bash-output-filter.ts` has its own notice (`Full output: ${fullOutputPath}`) with the same unquoted-path pattern; fixing it needs its own verified change.
- Tests: 277 passing (1150 assertions); `tsc --noEmit` clean. Live-verified on a real pi session with the local build (`pi -ne -e`): 9.6KB/120-row table doc returns all rows unfiltered; an 18.7KB prose doc still filters (18.3KB → 11.8KB) and its notice quotes the spaced path correctly.

### 0.41.1 — CI verification moved to pi 1.4.0
- **devDependencies moved to `^1.4.0`** (`package.json`): CI now verifies against pi 1.4.x. All changes from 1.0.3 → 1.4.0 were audited and verified to not break super-pi: `tsc --noEmit` clean and 270 tests green on 1.4.0.
- **Audited breaking changes, none affecting super-pi**: 1.0.3's Azure provider rename (unused), 1.2.0's `before_agent_start` `messageType` union (super-pi registers no `before_agent_start` handler), 1.2.0's theme schema migration (no themes shipped), 1.2.0's `pi mcp list --json` resources shape (unused), and the system-message `replace` field removal in message types (only `String.prototype.replace` is used).
- **`--mode json` stream re-verified on 1.4.0**: isolated_review's assumptions hold — `message_end` with `message.role`/`content[].type`, `tool_execution_start|end` shapes unchanged in shipped types; `tool_execution_end` gained an additive `durationMs` field (ignored). bash/read filter `tool_result` shapes (`content` text blocks, `input.command`, `details.fullOutputPath`) unchanged. `SessionBeforeTreeResult.customInstructions`/`replaceInstructions` still exported as-is.
- **Docs synced to pi 1.4.0 semantics**: `skills/references/pipeline-config.md` notes that `compaction.modelOverrides.reserveTokens` now only decides when auto-compaction starts (summaries use the model's output limit, so long summaries no longer hit the token cap — also removes the old failure mode for our injected branch-summary focus instructions); `docs/bug/ask-user-question-parallel-call-silent-failure.md` upstream status updated to fixed in pi 1.4.0 (#11166) — the serialization queue stays for pi ≥ 0.85 installs and the `ctx.ui.select` fallback path.
- **Free wins from pi 1.4.0, no code needed**: resumed sessions keep extension tools active (#11062 — super-pi's tools survive session resume on 1.4.0); branch summaries no longer fail at the fixed output cap (#9512 — benefits `session_before_tree` focus instructions); concurrent extension dialogs queue instead of deadlocking (#11166).
- No runtime code changes — floor stays `pi ≥ 0.85.0`, `MIN_PI_VERSION` unchanged.
- Tests: 270 passing (1085 assertions); `tsc --noEmit` clean against pi 1.4.0.

### 0.41.0 — upstream absorption: plan scope discipline, mutation-landed proof, GLOSSARY.md compat
- **Plan scope discipline** (`skills/02-plan/SKILL.md`): a unit adds only what the requirements name — no unrequested guards, retries, modes, kill switches, or runbooks; no quietly narrowing a named feature. Sourced from [compound-engineering-plugin #1800](https://github.com/EveryInc/compound-engineering-plugin/pull/1800) — their blind-graded scenarios measured ~40% fewer speculative mechanisms in Claude's plans and zero scope-narrowed features after this rule.
- **Mutation-landed proof** (`skills/03-work/references/debug-discipline.md`, Phase 5): when a red is forced by mutating code or a fixture, `diff` against a pristine copy to prove the mutation actually landed before trusting it. Sourced from [mattpocock/skills #1209](https://github.com/mattpocock/skills/pull/1209) — a real incident had `sed -i ''` exit 0 and change nothing, yet the agent still reported the test as mutation-checked.
- **GLOSSARY.md compat read** (`skills/references/domain-language.md`, every consuming skill): mattpocock/skills renamed their `CONTEXT.md` convention to `GLOSSARY.md` repo-wide, `CONTEXT-MAP.md` to `GLOSSARY-MAP.md` ([#876](https://github.com/mattpocock/skills/pull/876)) — repos using their skills now carry a glossary super-pi would not discover. Glossary reads now accept both names across 01/02/03/04 and the multi-context map (prefer `CONTEXT.md` when both exist, flag the duplicate); new glossaries still default to `CONTEXT.md`. No rename churn. Rejected-absorption trail recorded in `docs/out-of-scope/2026-10-10-upstream-absorption-rejections.md` so future 02-plan scans find it.
- Scanned all nine acknowledged upstream repos since 0.40.1; everything else rejected by minimalism with reasons recorded: superpowers v7 rebuilt brainstorming (skip-offer is carried by super-pi's skill trigger conditions; builder check duplicates CEO Review; visual companion conflicts with token cost), compound #1839 CODING_STANDARDS.md and mattpocock #1208 standards-file search (super-pi's `rules/` project-level overrides already implement the idea), ponytail 5.0 rebuild (form-factor mismatch; its "ends every reply with what it skipped" noted but not adopted), mattpocock #1193 yes-accepts-recommendation wording (premise-challenge's recommended-answer mechanism already implements it more structurally), zoom-out/caveman (feature-branch experiments not on main).
- Tests: 270 passing (1085 assertions) +8 contract anchors (scope discipline, mutation proof, GLOSSARY compat incl. per-stage coverage); `tsc --noEmit` clean. Isolated review round 1 (0 high / 1 moderate / 2 low) drove three fixes before this entry was finalized: per-stage GLOSSARY compat (03-work/04-review + domain-language per-skill list), `GLOSSARY-MAP.md` multi-context compat, rejected-absorption trail moved from CHANGELOG prose into a greppable `docs/out-of-scope/` entry.

### 0.40.1 — CI verification moved to pi 1.0.2
- **devDependencies moved to `^1.0.2`** (`package.json`): CI now verifies against pi 1.0.x. All breaking changes since 0.86 (0.87.0's `SessionManager`-canonical context, `ContextEditEntry`, actionable `turn_end` boundaries; 0.99.0's extension-package dependency warnings) were verified to not affect super-pi: `tsc --noEmit` clean and 270 tests green on 1.0.2.
- **`--mode json` stream re-verified on 1.0.2**: isolated_review's assumptions (`message_end` with `message.role`/`content[].type`, `tool_execution_start|end`) hold unchanged in a live spawn; the `tool_result` event shape consumed by the bash/read output filters (`content` text blocks, `input.command`, `details.fullOutputPath`) is also unchanged in the shipped types.
- No runtime code changes — floor stays `pi ≥ 0.85.0`, `MIN_PI_VERSION` unchanged.
- Tests: 270 passing (1077 assertions); `tsc --noEmit` clean against pi 1.0.2.

### 0.40.0 — Pi 0.86 alignment: enforced pi ≥ 0.85 floor + measured context usage in handoffs
- **Peer floor raised to `>=0.85.0`** (`package.json`): isolated_review has required pi ≥ 0.85 since 0.39.0 (its live progress consumes the `--mode json` `tool_execution` event stream), but the declared peer floor still allowed 0.79.10+ — installs on older pi loaded fine while isolated_review always degraded with `spawn_error: version`. The floor now matches the runtime gate; a new regression test imports `MIN_PI_VERSION` and fails if the floor ever trails the gate again, and asserts the `pi-tui` floor stays in lockstep. README states the requirement (`pi update` to upgrade).
- **devDependencies moved to `^0.86.0`**: CI now verifies against the latest pi; the 0.86.0 breaking changes (JSON-only `details`, `TranscriptContext`, fail-closed `user_bash`) were verified to not affect super-pi (`tsc --noEmit` + full suite green on 0.86.0).
- **Measured context usage in `context_handoff`** (`extensions/ce-core/tools/context-handoff.ts`, `index.ts`): `contextHealth` was pure self-assessment. The save path now receives `ctx.getContextUsage()` automatically (new optional `contextUsage` param overrides it): when the agent omits `contextHealth`, the tool classifies from the measured percent (<50 good / 50–75 watch / 75–90 heavy / ≥90 critical); an explicit `contextHealth` always wins, with the measurement recorded as evidence. `tokens: null` (right after compaction) falls back to the `watch` default instead of guessing. New `contextHealthSource` field (`measured`/`explicit`/`default`) and `contextUsage` round-trip through state and every read operation.
- **Recommended pi settings documented** (`skills/references/pipeline-config.md`, README EN/CN): `cacheWarming: "streaming"` keeps the prompt cache alive across long tool runs and the 2–5 min isolated_review block (pi ≥ 0.86), plus a per-model `compaction.modelOverrides` example.
- Tests: 270 passing (1077 assertions) +10; `tsc --noEmit` clean against pi 0.86.0.

### 0.39.2 — ask_user_question options no longer pre-truncated at 60 columns
- **Root cause of “options still clipped”**: the 0.25.0 mitigation truncated every option label to 60 terminal columns in the tool layer (`toOptionDisplayLabel`), before any renderer saw the terminal width. The custom scrollable selector receives the real width in `render(width)` and truncates there — but the text was already destroyed upstream, so even wide terminals showed `…` at ~60 columns.
- **Truncation moved to the renderer that owns the width** (`extensions/ce-core/tools/ask-user-question.ts`, `extensions/ce-core/index.ts`): the `AskUserQuestionUi` adapter now declares an optional `maxLabelWidth`. The built-in `ctx.ui.select()` fallback sets it to 60 (its renderer wraps long text and breaks the one-option-per-row layout); the custom scrollable selector omits it, so labels arrive intact and are truncated against the actual terminal width at draw time. Label→original mapping is computed after the cap, so fallback answers still map back to the full option text.
- **Label normalization keeps full first line** when no `maxWidth` is passed (`toOptionDisplayLabel(option, maxWidth?)`, `normalizeQuestionOptions(options, maxWidth?)`); all width-measurement semantics (CJK/emoji = 2 columns, grapheme-safe cuts) are unchanged and now exercised via explicit-width tests.
- Docs: `docs/bug/ask-user-question-long-options-truncated.md` (repo-local, not in the npm package) status updated — custom selector fixed (0.39.2); fallback mitigated.
- Tests: 260 passing (1041 assertions) +5 (no-cap full label through tool + custom UI, capped fallback mapping, wide-terminal render shows full CJK label, narrow-terminal render stays within width, fallback wiring cap locked at the registration layer); `tsc --noEmit` clean.

### 0.39.1 — isolated_review progress now covers tool executions
- **Tool-only stretches stop freezing the UI** (`extensions/ce-core/tools/isolated-review.ts`): live progress keyed only on assistant `message_end` text, so the minutes the spawned reviewer spent calling tools (reading the diff, rg, loading rules) emitted zero output — the host TUI looked frozen mid-review. `tool_execution_start` now streams a one-line preview (`tool read: <path>`, `tool bash: <command>`), and `tool_execution_end` reports failures only; non-error ends stay silent to avoid noise.
- **Args preview**: picks the primary arg (`file_path`/`path`/`command`/`query`/`pattern`/`url`/`skill`), flattened to one line, capped at 120 chars.
- Verified by a real spawn: progress lines land as the reviewer works (`tool bash: …` → `tool read: …` → final text), not just at message boundaries.
- Tests: 256 passing (1026 assertions) +6; `tsc --noEmit` clean.

### 0.39.0 — terminal-correct truncation + isolated_review live progress & abort evidence
- **Display-width option truncation** (`extensions/ce-core/tools/ask-user-question.ts`): `toOptionDisplayLabel` measured labels with UTF-16 `.length`, so 60 CJK chars (= 120 terminal columns) sailed past the cap and still overflowed the selector row. Truncation now measures in terminal columns via pi-tui `visibleWidth` (CJK/emoji = 2 columns) and cuts at grapheme granularity (`Intl.Segmenter`, code-point fallback) — a ZWJ emoji family crossing the cut point is kept or dropped whole instead of leaving a dangling joiner. pi-tui's own `truncateToWidth` was rejected for this: it wraps output in ANSI codes, which would pollute labels that double as map keys.
- **Prompt-contract root cause fixed** (`skills/01-brainstorm/SKILL.md`, `skills/02-plan/SKILL.md`): since 0.34.0 the rules *required* packing a `✓ 推荐` prefix plus a one-line reason into the option itself — the model complied, so over-long options were born by design and truncation fired on every question. The recommendation and its reason now go into the `question` text on its own line (`✓ 推荐「X」：<reason>`), which the selector renders fully wrapped and never truncated; option labels stay short (≤ 20 chars).
- **isolated_review live progress** (`extensions/ce-core/tools/isolated-review.ts`, `index.ts`): the tool blocked 2-5 minutes with zero visible output while its spawned reviewer session ran, and an abort was the only exit that wrote no findings and carried no reason. `onUpdate` is now forwarded through every layer (registerTool → tool.execute → runIsolatedReview → runOnce): a spawn notice with the expected duration lands immediately, and each assistant `message_end` from the reviewer streams a one-line preview into the host TUI.
- **Abort evidence on disk**: an aborted spawn now writes a findings file (`isolation: aborted` + elapsed time + reviewer stderr tail) instead of vanishing; the result carries `findingsWritten`/`elapsedMs` and the summary reads `aborted after Ns (abort signal); evidence at <path>`. Auto-degrade on abort was deliberately rejected — an interrupt is the user's valve, not a trigger to relaunch a second long-running review.
- Tests: 250 passing (1013 assertions) +7 (display-width/grapheme/mixed-width truncation, progress reporting, abort evidence, onUpdate forwarding + registration contract); `tsc --noEmit` clean. CHANGELOG.md history entries translated to English.

### 0.38.0 — ask_user_question selector UX: 1-9 quick pick, transcript peek, rich options
- **1-9 quick pick**: options carry `1. ` `2. ` prefixes; pressing the digit selects immediately (single-key `/^[1-9]$/` guard), no arrow-key grinding. Community contribution PR #16.
- **Ctrl+] transcript peek**: collapses the dialog to a one-line summary (question first line) so the user can re-read the agent's prior analysis in the terminal before answering; Esc restores the dialog instead of cancelling (prevents accidental context loss); the hint text leads to survive narrow terminals.
- **Rich options**: options accept `{ label, description }` objects, rendered as `label — description`; the LLM only receives the clean label. String options remain fully backward compatible.
- **Enter accepts `\r`** (some terminals send CR).
- Tests: 243 passing (992 assertions) +7 (digit keys, prefix rendering, collapse toggle/Esc restore, rich-options parsing); `tsc --noEmit` clean; merge verified clean.

### 0.37.0 — isolated review: 04-review spawns a fresh session, author bias eliminated
- **Isolated review** (`isolated_review` tool, ce-core): 04-review now first spawns a fresh pi session with zero author context (`pi --mode json --no-session -p`) to run the review, blocking until the findings artifact returns to the main chain. Self-consistency bias from same-session self-review is eliminated structurally, not by prompt discipline. Registered tools: 11 → 12.
- **Reviewer reviews, never fixes**: the spawned reviewer produces findings; fixes belong to the main session (the author has full implementation context). Identity constraints ship in the packaged prompt asset (`skills/04-review/assets/isolated-reviewer-prompt.md`): no code fixes, findings written to a given path, no chaining into 05-learn, full rules loading.
- **Fix loop semantics rewritten**: the 2-round cap is a ceiling, not a quota (any all-green round terminates early); re-review triggers only on a P0 or a P1 with a fix diff awaiting verification — pure P2 findings never re-enter the loop; re-review is an incremental spawn (previous findings + fix diff, not the whole codebase); cap exhausted with P0/P1 remaining → stop-the-line, hand over the latest findings plus the full findings chain.
- **Machine-readable degradation contract**: spawn failures (`cli_not_found` / `version` / `timeout` / `child_failed`) degrade to in-session review, writing `isolation: degraded` + `spawn_error` into the findings frontmatter — downstream stages (05-learn/handoff) can recognize low-confidence evidence. Deterministic failures degrade immediately; timeouts retry once, then degrade; loop semantics are unchanged under degradation.
- **Live acceptance (iron law: unverified = unimplemented)**: a planted off-by-one diff was caught as P0 in 89.1s of isolated review (with sandbox numeric verification); the feature's own 3-round self-review exercised every mechanism — round 1 caught 6 findings (including an npm cross-repo prompt-asset resolution bug), round 2's incremental review caught a regression introduced by the fix (Bun-only `import.meta.dir` killed all 12 tools under pi's Node+jiti runtime while `bun test` stayed green), the cap stop-the-line valve fired, and round 3 terminated early all-green. Fixes: `import.meta.dirname` (safe across all three runtimes), stderr tail diagnostics, AbortSignal pass-through.
- Tests: 236 passing (967 assertions) +19 (13 tool cases: success/four-way degradation/retry+stderrTail/incremental injection/abort/prompt source tri-state; contracts anchoring loop wording and reviewer identity constraints); `tsc --noEmit` clean; verified under real `pi` loading.

### 0.36.0 — pipeline auto-chaining: one entry to 05-learn, worktree off the main flow
- **Auto-chaining**: once a stage passes its gate, the next stage executes in the same session (read the next SKILL.md and run it): 01→02→…→05, with the four valves in force chain-wide. Only two confirmations remain: 01→02 requirements approval (pre-existing) and the 02→03 work gate (review choices folded in, `✓ 开工` preselected). 05-learn is the terminus and emits a final summary.
- **Fix loop closure**: 04-review P0/P1 findings are fixed and re-reviewed in the same round; two consecutive rounds still holding P0/P1 stops and asks (replacing the old max-3-iterations — this is now the repo's only cap).
- **Worktree cleared from the main flow**: 02-plan advisory, 03-work worktree rules, 06-next recommendation chains and references all removed; `07-worktree` remains a standalone skill triggered only by explicit `/skill:07-worktree`.
- **Iron laws codified** (AGENTS.md): Law 1 reduce burden, never add it; Law 2 minimalism — nothing unnecessary; acceptance is measured by live runs.
- Tests: 217 passing (904 assertions), +3 contract tests (chaining instruction presence, worktree absence, shared clauses) guarding against silent regression.

### 0.35.0 — minimalism subtraction: rules language layers cut to 6, pattern_extractor removed (BREAKING)
- **BREAKING: 8 low-traffic language rules removed** (`rules/`): dart, java, kotlin, swift, csharp, cpp, perl, php directories deleted (~3,400 lines). Bundled layers are now common + TypeScript, Python, Go, Rust, Web. Projects needing other languages add a project-level `rules/language-detection.md` marker row plus their own rules directory (append + same-marker wins; loading behavior unchanged). Docs synced: README/README_CN language list, `rules/README.md` structure map, 03-work SKILL inline detection table.
- **BREAKING: `pattern_extractor` tool removed** (ce-core): the extract/categorize two-step ceremony duplicated what LLMs do natively — 05-learn now scans existing solution docs directly (one workflow step instead of two tool calls). Registered tools: 12 → 11.
- **Dedup**: `solution-search.md` was byte-identical in 02-plan and 04-review references — moved to shared `skills/references/`; both skills point there.
- **Review fixes**: README/README_CN skill tables no longer list `pattern_extractor`; test-count snapshot updated; `public/token-cost-evaluation.md` kept as the 0.24.0 baseline snapshot (untouched).
- Tests: 214 passing (892 assertions), 0 regressions; `tsc --noEmit` clean; npm pack 115.2 kB / 108 files.

### 0.34.0 — interaction asymmetry: precise questions up front, continuous execution down the pipeline
- **Recommended answer on every question** (`skills/01-brainstorm/SKILL.md`, `skills/02-plan/SKILL.md`): both skills now require exactly one option prefixed with the `✓ 推荐` (recommended) marker plus a one-line reason for every `ask_user_question` — a missing recommendation is a blocking violation. Previously the discipline lived only in `premise-challenge.md` (since 0.28.0), leaving main-flow questions (mode selection, CEO Review) without recommendations.
- **CEO Review recommends by change scale** (`skills/02-plan/SKILL.md`): small/safe change → A (Just go), cross-cutting or risky change → C (Strict Review).
- **Continuous execution for 03-work** (`skills/03-work/SKILL.md`): no pauses between units — progress goes to `session_checkpoint`, report once at completion. Exactly four enumerated valves may stop and ask: (1) stop-the-line failure that cannot self-heal, (2) 3-failure cap on the same unit, (3) destructive or irreversible operations (delete, overwrite, force-push, no undo path), (4) spec ambiguity / plan gap — record blocker, ask, never guess. Design philosophy: the frontend (01/02) asks little but precisely; the backend (03) doesn't ask — unless a hard valve fires.
- **Worktree advisory at the decision point** (`skills/02-plan/SKILL.md`): when finalizing a plan with units ≥ 5 or files ≥ 8, 02-plan appends one advisory line — "Large task — recommended: run `/skill:07-worktree` first for isolation, then `/skill:03-work`." The hint lands exactly where the user decides whether to launch 03-work, with unlimited time to act, and states the recommended action sequence explicitly. (First implemented inside 03-work post-`task_splitter`, where it displayed and executed in the same breath — a hint with no time to act is noise; moved to the gate the user must cross anyway. Plan artifacts are often uncommitted, so auto-routing into a fresh worktree stays off the table.)
- **100-line guard rail fired and honored**: adding rules pushed 03-work SKILL.md to the ≤100-line contract limit; Error compaction section compressed 4→2 lines with all four points preserved. Guard rail not relaxed.
- **CEO Review proved its worth**: it caught a real transcription loss — the brainstorm's 4th valve was missing from the plan. Captured as a solution artifact (`docs/solutions/workflow/…`, local docs, not shipped).
- **Worktree git prerequisite** (`skills/07-worktree/SKILL.md`): `create` requires git — verify with `git rev-parse --is-inside-work-tree`; if it fails, tell the user why and stop.
- **Tests** (`tests/skill-contracts.test.ts`): +14 contract assertions anchoring the recommended-answer rules, the four-valve enumeration, and the advisory threshold. 219 tests passing, 904 assertions, 0 regressions.

### 0.33.2 — ship 0.33.1 + out-of-scope convention moves into the package
- v0.33.1 was never published to npm: its tag was pushed before CI caught a regression — `docs/` was untracked but a contract test still read `docs/out-of-scope/README.md`, which is absent on clean checkouts. This release ships the same content plus:
- **Out-of-scope convention now lives in the package** (`skills/05-learn/assets/out-of-scope-convention.md`): the convention doc that 05-learn references moved from `docs/out-of-scope/` (now fully local/untracked) into the skill's assets — it ships with npm installs, and the contract test reads it from its product home instead of a path that no longer exists in clean checkouts. Instance decision records stay local.
- Tests: same suite, now green on clean checkouts. 219 tests passing, 890 assertions, 0 regressions.

### 0.33.1 — 05-learn fallback Close + public/ asset split
- **05-learn fallback Close** (`skills/05-learn/SKILL.md`): phases that skip 04-review (doc-only work, small direct pushes, interrupted reviews) left plans stalled in `executing` — non-terminal, invisible to consumer gates, rotting until periodic WARN. 05-learn now flips such plans to `done` and moves them to `docs/plans/archive/` — same Close semantics as 04-review step 6, idempotent (plans already archived are no longer in `docs/plans/`, so it's a no-op). Two-layer closure: 04-review owns the normal path, 05-learn catches the skip path.
- **public/ allowlist** (repo layout): intentionally public assets (logo webp/png, token-cost evaluation) moved to `public/`; `docs/` is now fully local (brainstorms/plans/solutions/reports/out-of-scope) and untracked. README logo path updated. npm package contents unchanged (`files` never included docs/).
- **Tests**: +2 contract assertions (fallback sentence + archive path), mutation-verified. 219 tests passing, 890 assertions, 0 regressions.

### 0.33.0 — plan status header: machine-readable lifecycle across 02/03/04
- **Status header on every plan** (`skills/02-plan/references/plan-template.md`): plans are now born with `> Status: draft` plus a closed-vocabulary comment (draft → ready → executing → done → deprecated). Previously plan state lived only in agent improvisation — four dialects coexisted in the wild, and completed plans had no machine-greppable completion signal (a downstream repo accumulated 91 completed plans with no archive trigger).
- **Lifecycle rules, one line per skill**: 02-plan writes `draft` at creation and flips to `ready` on finalization (Core rule 5); 03-work flips to `executing` before executing (Core rule 6); 04-review flips to `done` and moves the plan to `docs/plans/archive/` when findings are resolved and tests green (Handling findings step 6 "Close"). `deprecated` is human-adjudicated. No new files, no new workflow steps, no new artifact types.
- **done lands at 04-review, not 05-learn**: plan lifecycle ends at implementation acceptance; 05-learn's solution artifacts are a side-channel knowledge product. 04-review sits on the forced handoff chain (03 → 04) while 05-learn can be skipped — archive-on-skippable-stage is exactly how the 91-plan backlog happened. Rework stays consistent: 03-work flips the status back to `executing` automatically.
- **Architecture decisions heading is now mandatory** (`plan-template.md`): "No ADR-worthy decisions" must be stated under the existing heading instead of deleting it — 28/32 existing plans silently dropped the heading, breaking grep-based ADR audits.
- **Tests** (`tests/skill-contracts.test.ts`): +4 assertions anchoring the status header and closed vocabulary across 02-plan/03-work/04-review. Mutation-verified (reverting the 02-plan change turns the suite red). 219 tests passing, 888 assertions, 0 regressions.

### 0.32.0 — rules-loading enforcement: blocking steps, manifest, project-level language extension
- **Rules loading is now a blocking, visible step** (`skills/03-work/`, `skills/04-review/`): the "load project rules" instruction previously lived in Core-rules prose and was silently skipped in practice — agents went straight to implementing/reviewing without reading any rule files. It is now a numbered blocking workflow step ("no manifest, no implementation/findings") with an inline language map (no two-hop reference), and it must emit a visible one-line manifest (`Rules loaded: language=… (via …), common=…, lang=…, web=…`) before any code or finding. Users can now see whether rules actually loaded.
- **Same-session re-entry skips re-reading**: when the transcript already contains a matching `Rules loaded:` manifest, rule files are not re-read — repeated 03-work/04-review rounds in one conversation no longer pay the token cost twice. Cross-session reads are unchanged (new context has no manifest, re-reading is the necessary cost).
- **Dangling completion checklist fixed** (`skills/references/pipeline-config.md`): both skills referenced a "completion checklist in pipeline-config.md" that never existed. The section now exists (rules manifest / workflow steps / artifacts / verification evidence / status blocks), scoped so stages without a rules-loading step aren't force-failed. A new contract test locks reference integrity — the dangling reference had survived multiple releases precisely because nothing asserted it.
- **Project-level language extension point** (`skills/references/language-detection.md`, both skills): projects can support languages outside the built-in 13 by adding `{repo-root}/rules/<lang>/` plus a marker row in `{repo-root}/rules/language-detection.md`. Merge semantics: append + same-marker-wins, consistent with the existing rules override chain. Malformed rows fall back visibly (manifest shows mapping source; missing rules dirs surface as `lang: missing`) — never silently.
- **`rules/typescript/review-checklist.md` added**: TS/JS-specific defect patterns for 04-review (null/undefined, type safety, floating promises, async forEach, event-listener leaks, stale closures, NaN/equality) matching the python/golang checklist structure. 04-review now marks missing per-language checklists as `missing (fell back to common)` instead of skipping silently.
- **Docs synced**: `rules/README.md` (all 13 language dirs listed, install.sh reference removed — script never existed, end-user project-level path documented), both READMEs (12 common topics, extension point, test counts). Upstream ECC `rules/` diffed and evaluated: nothing absorbed (framework-level `fastapi.md` conflicts with whole-directory loading; quarkus refs dangle locally) — recorded in `docs/out-of-scope/` with a re-open condition.
- **Tests** (`tests/skill-contracts.test.ts`): +3 contract tests — manifest requirement + blocking steps + TS checklist presence, project-level extension docs, skill wiring. All RED-verified (breaking the target section fails the suite). 219 tests passing, 0 regressions.

### 0.31.0 — dual-trigger model routing: skill-read hook + aux stage keys
- **Model-initiated skill invocation now routes** (`extensions/ce-core/`): modelStrategy previously triggered only on explicit `/skill:` commands via the `input` hook. When users described the task in natural language and the model read a stage's `SKILL.md` on its own — the most common invocation path — routing silently skipped. New `tool_call` hook fires on reads matching `skills/<stage>/SKILL.md` (absolute, `./`-prefixed, bare-relative, and Windows paths), invoking the same routing logic. `setModel` lands on the LLM request after the read returns, so the whole skill execution runs on the target model. Same-model re-reads are idempotent (no duplicate switches/notifications).
- **Aux stages routable** (`extensions/ce-core/utils/stage-routing.ts`): `PIPELINE_STAGE_KEYS` now includes all 7 stages (01-05 pipeline + 06-next/07-worktree) — configuring `modelStrategy`/`thinkingStrategy` keys for them previously had no effect.
- **Routing extracted** to `extensions/ce-core/utils/stage-routing.ts` (228 lines); `index.ts` shrinks 860 → 718 lines (back under the 800-line file limit it had outgrown). Docs synced (`skills/references/pipeline-config.md`, both READMEs); solution artifact updated with the dual-trigger pattern (`docs/solutions/tooling/2026-04-24-pi-extension-terminate-and-model-routing.md`).
- **Tests** (`tests/ce-core-extension.test.ts`): +4 — 06/07 stage switching, SKILL.md read routing (absolute + bare-relative), non-skill-path negative. Regex boundaries verified against 9 path shapes. 216 tests passing, 0 regressions.

### 0.30.6 — solution retirement + rationalization table: absorb CE #1540 & superpowers v6.2
- **Solution retirement** (`skills/05-learn/references/overlap-rules.md` + `SKILL.md`): `docs/solutions/` had an entrance gate (necessity check) but no exit — artifacts describing code/APIs that no longer exist kept polluting every future solution search. Three retirement exits when staleness is discovered: **superseded** → fold into the replacing artifact (keep old tags searchable there) and delete; **dead reference** → delete outright (git is the archive, no tombstones); **scope narrowed** → update `applies_when` instead of deleting. Sourced from [compound-engineering-plugin #1540](https://github.com/EveryInc/compound-engineering-plugin/pull/1540) — their measured glossary grew +380/−11 across 25 commits because nothing could leave.
- **Rationalization table** (`skills/03-work/SKILL.md`): the one-line anti-rationalization rule ("do not rationalize, downgrade, or explain away") is now backed by a four-row Excuse → Reality table: "close enough" → failed gate means not done; "one more retry converges" → past the 3-failure cap, failure is structural; "tiny fix, skip verify" → unverified fixes are how regressions land; "special case" → no evidence, no exception. Sourced from [superpowers](https://github.com/obra/superpowers) v6.2 SDD (Common Rationalizations), trimmed to 03-work's non-subagent context.
- **README dead-link fix**: the `everything-claude-code` acknowledgement link 404s — the repo was renamed to [ECC](https://github.com/affaan-m/ECC). Link updated in both READMEs; scanned ECC's recent history (installer hardening, host adapters, TasteForge/Nasiko vertical skills) — nothing further to absorb, direction conflicts with minimalism. Acknowledgement rows for superpowers and compound-engineering-plugin updated to credit the two new adoptions.
- Out of scope by minimalism: CE STRATEGY.md (project governance), CE #1537 (skill-editing restatement rules), superpowers five-round breaker + ruling ledger (subagent-specific; 3-failure cap + ask-user already covers it), agent-skills Phase 0 capability map (task_splitter already groups by file dependency). 5 files, +26/−7, zero new skills/tools/commands. 211 tests passing.

### 0.30.5 — absorb ponytail: The Ladder, debt marker, dependency-axis review tags
- **The Ladder** (`rules/common/coding-style.md`): a 7-rung ordered decision chain to run before writing code — (1) does it need to exist (YAGNI) → (2) already in this codebase → (3) stdlib → (4) platform-native → (5) installed dependency → (6) one line → (7) only then, the minimum that works. Two meta-rules anchor it: the ladder runs *after* understanding the problem (lazy about writing, never about reading), and bug fixes target the *root cause* (usually the smaller diff). A never-lazy list (trust-boundary validation, data-loss guards, security, accessibility) is explicitly fenced off.
- **Debt marker** (same file): deliberate shortcuts with a known ceiling (global lock, O(n²) scan) are marked `// debt: <ceiling>, upgrade when <trigger>`. A marker without an upgrade condition is rot risk, not minimalism. Auditable via `rg 'debt:'`.
- **Dependency-axis review tags** (`rules/common/code-smells.md`): three new tags alongside the Fowler 12 — `stdlib:` (hand-rolled what the standard library ships), `native:` (code/dependency doing what the platform provides), `dependency:` (new package for what a few lines can do). They inherit the baseline's binding rules (repo overrides, judgement call, default P2) and flow into 04-review's Standards axis automatically — no SKILL.md changes needed, since the review skill already loads this file.
- Sourced from [ponytail](https://github.com/DietrichGebert/ponytail) (113k stars; measured -54% LOC / -20% cost / 100% safe). Out of scope by minimalism: intensity tiers, hooks/MCP distribution, standalone debt/audit skills, ledger tooling. README / README_CN acknowledgement table updated.
- Test coverage (`tests/skill-contracts.test.ts`): two new contract tests asserting the ladder's rungs, meta-rules, debt convention, and the three tags — 211 tests passing, 0 regressions. 3 files, +70 lines, zero SKILL.md edits.

### 0.30.4 — thinkingStrategy `max` level fix + unknown-value warning
- **Bug fix (medium severity, silent downgrade)**: the hardcoded `levelMap` in `extensions/ce-core/index.ts` (input hook thinking-level switching) was missing the `max` key. Any `thinkingStrategy` value of `"max"` (e.g. `{"02-plan": "max"}`) silently fell back to `medium` via the `?? "medium"` catch-all — no error, no warning. Pi core fully supports `max` (`EXTENDED_THINKING_LEVELS` includes it; GLM-5.3 / DeepSeek V4 Pro recommend `max` for complex agent scenarios), so users on those models could never reach the intended level through super-pi.
- **Unknown values now warn instead of silently downgrading**: a typo like `"ultra"` still falls back to `medium` (behavior preserved) but now emits `Unknown thinking level for <stage>: <value>, falling back to medium` via `ctx.ui.notify` (warning level, TUI/RPC modes only, consistent with the existing notify guard).
- **Type-level safety**: `max: "max"` is valid against `ReturnType<ExtensionAPI["getThinkingLevel"]>` (= `ModelThinkingLevel`, which includes `max`) — the map key was the only gap.
- **Test coverage** (`tests/ce-core-extension.test.ts`): three new tests — (1) `max` maps through and notifies `Switched thinking level for 02-plan: max`; (2) unknown value `"ultra"` produces the warning + medium fallback, in that order; (3) full level matrix regression (off/minimal/low/medium/high/xhigh/max + case-insensitivity `MAX` + numeric aliases `"0"/"1"/"2"`). The unknown-value test mock uses `getThinkingLevel() → "high"` so the fallback switch actually fires (verified via a distinct sentinel in the matrix test).
- 209 tests passing, 0 regressions. Models without a `max` tier (GPT-5.x, Claude) are unaffected: pi core `clampThinkingLevel` maps `max` down to the nearest supported tier as before.

### 0.30.3 — remove stray `grilling` token from premise-challenge
- **Token hygiene (P2)**: the heading `## Interview discipline (from grilling)` in `skills/01-brainstorm/references/premise-challenge.md` referenced `grilling` — a methodology name that was never an independent skill and has been fully absorbed into the Interview discipline section. The dangling token caused LLMs in non-brainstorm sessions (e.g. `03-work`) to hallucinate "grilling" as a callable skill/action (e.g. "which candidate to grill?"). Removed the `(from grilling)` annotation; the three discipline rules themselves are unchanged.
- `rg -i grill` across the repo now returns zero hits. No behavior change; no test impact.

### 0.30.2 — self-contained regression net for skill-level references
- **Test gap closed (P2)**: the existing self-contained scan only covered the top-level `skills/references/` directory. Skill-level references (`skills/*/references/`, `skills/*/assets/`) had no regression net, so a future `~/.pi/...` external-path leak or `/Users/...` absolute path could land silently.
- **New contract test** (`tests/skill-contracts.test.ts`): scans every `.md` under each skill's `references/` and `assets/` directories. Uses a **whitelist** instead of a flat ban — `~/.pi/agent/docs/solutions/` is permitted (the global solution-library convention, legitimately used by 4 solution-search files), while any other `~/.pi` path or any `/Users/` absolute path is a violation. Failure messages pinpoint the offending file.
- **Reverse-verified**: injected a non-whitelisted `~/.pi` path and confirmed the test catches it with a precise `non-whitelisted ~/.pi path` message, then removed the injection. The net is not decorative.
- 206 tests passing, 0 regressions.

### 0.30.1 — extract Spec axis probe into spec-source-detection reference
- **Refactor (P2)**: the four-level spec-source probe (plan → brainstorm → commit issue ref → skip) previously lived inline as a dense single line in `skills/04-review/SKILL.md` Core rule 8, and was duplicated in Workflow step 4. Extracted into `skills/04-review/references/spec-source-detection.md` (35 lines): full probe order, artifact-driven guard (no auto-fetch rationale), standalone-invocation coverage explanation, and the three Spec-axis output classes (missing / scope creep / wrong implementation).
- **SKILL.md slimmed**: Core rule 8 and Workflow step 4 now both point to the reference via a single-line link, removing the duplication. SKILL.md stays at 87 lines (well under the 100-line budget). Behavior unchanged.
- **Test coverage** (`tests/skill-contracts.test.ts`): new contract test asserts the reference exists with the four probe levels and the no-auto-fetch guard, and that SKILL.md links to it. The pre-existing `trace back` assertion migrated from checking SKILL.md to checking the reference (the wording now lives there).
- 205 tests passing, 0 regressions.

### 0.30.0 — 04-review Spec axis issue-ref detection + handoff Git Context
- **04-review Spec axis source chain** (`skills/04-review/SKILL.md`): the Spec axis previously only compared the diff against a plan artifact and skipped when none existed. In standalone-invocation scenarios (no brainstorm, no plan), this left the Spec axis inert. Added a four-level spec-source probe: (a) plan artifact → (b) brainstorm artifact (trace back to original wording) → (c) issue references in commit messages via `git log <base>..HEAD --oneline` (scan for `#123` / `Closes #45` / `!67`) — identify the ref and **ask the user** whether to treat it as spec source, do **not** auto-fetch → (d) skip if none.
- **Artifact-driven preserved**: the issue-ref probe deliberately uses only local `git log` (no `gh issue view`, no network, no tracker as source of truth) — consistent with the four-filter evaluation in solution `2026-07-22-absorbing-external-skill-repos`. The decision to adopt a ref as spec stays with the user.
- **Workflow wiring**: step 2 (diff scope) now prefers `branch`/`base` from the latest handoff before falling back to explicit target or asking; step 4 (read plan) falls through to the commit-issue-ref probe when no plan artifact is present.
- **Handoff schema extension** (`skills/references/pipeline-config.md`): the handoff-lite template gains a `## Git Context` section (`branch` + `base`) so diff scope can flow across stages without re-derivation. Optional field with `N/A` fallback — backward compatible.
- **Test coverage** (`tests/context-handoff.test.ts`): added contract assertions for `## Git Context` and `- branch:` in the handoff-lite template test, guarding the new field against silent removal.
- 204 tests passing, 0 regressions.

### 0.29.0 — Fowler smell baseline for review Standards axis
- **Review Standards axis baseline** (new `rules/common/code-smells.md`): the 04-review Standards axis previously had a severity ladder (P0/P1/P2) and a precision gate but **no check list** — agents reviewed by vibes. Added a fixed baseline of 12 diff-friendly Fowler code smells (_Refactoring_, ch.3): Mysterious Name, Duplicated Code, Feature Envy, Data Clumps, Primitive Obsession, Repeated Switches, Shotgun Surgery, Divergent Change, Speculative Generality, Message Chains, Middle Man, Refused Bequest. Each entry reads *what it is → how to fix*.
- **Two binding rules** keep the baseline safe: (1) a documented repo standard overrides the baseline; (2) every smell is a judgement call ("possible Feature Envy"), never a hard violation. Severity maps onto the existing P0/P1/P2 ladder — default P2, escalate when a repo doc endorses it or it harms data flow/testability.
- **Not a third axis**: deliberately folded into the existing Standards axis (Matt Pocock's design warns against axis sprawl). File-level smells (Long Method, Large Class, Long Parameter List, Dead Code) are excluded from the diff-based review baseline and routed to the architecture axis via `module-design.md` vocabulary (shallow module, missing seam).
- **04-review wiring**: `SKILL.md` Core rules step 3 now references the baseline; rule-loading step loads both `code-review.md` and `code-smells.md`; fixed a step-numbering collision.
- **tsc hygiene**: resolved a pre-existing `tsc --noEmit` error in `ce-core-extension.test.ts` (control-flow narrowing of a closure-assigned variable) — `bunx tsc --noEmit` is now clean.
- 204 tests passing, 0 regressions.

### 0.28.0 — absorb mattpocock insights into references (minimalism: no new skills)
- **Minimalism principle**: evaluated mattpocock/skills for grafting as standalone skills, then **reversed** — super-pi's existing 01-brainstorm (brainstorm_dialog + Premise Challenge + ask_user_question) already covers `grilling`; 04-review's architecture axis + module-design.md already covers `improve-codebase-architecture`'s diff-time use. Instead of adding 3 skills, absorbed the genuine deltas into existing `skills/references/` content.
- **`module-design.md` strengthened**: merged `codebase-design` vocabulary — added Relationships section, Rejected framings (Ousterhout depth-as-lines, TS `interface` keyword, "boundary"), internal seams concept, and testability code examples. No dangling refs (Going deeper refs to DEEPENING.md/DESIGN-IT-TWICE.md dropped — those files weren't self-contained).
- **`domain-language.md` strengthened**: ADR section gains a concrete template + "What qualifies" catalog (architectural shape, integration patterns, lock-in tech, boundary decisions, deliberate deviations, invisible constraints, rejected alternatives).
- **`premise-challenge.md` strengthened**: absorbed grilling's interview discipline — facts-vs-decisions (look up facts, ask decisions), one-question-at-a-time, walk the decision tree branch-by-branch with recommended answers, don't act until shared understanding.
- **Not grafted (avoided skill sprawl)**: `grilling` (subset of 01-brainstorm), `domain-modeling` (its active-discipline prose merged into domain-language.md; FORMAT files redundant with context-glossary.md), `improve-codebase-architecture` (project-level periodic task, not pipeline stage — better as a standalone install), `grill-with-docs` (7-line router shell), `codebase-design` (merged into module-design.md).
- 204 tests passing, 0 regressions. Evaluation trail preserved in `docs/reports/super-pi-vs-mattpocock-evaluation.md` + `docs/integrate-mattpocock-skills-plan.md` (both carry 2025-07-30 fact-revision notes).

### 0.27.0 — precision-over-recall review discipline + learn necessity gate
- **Review philosophy** (`rules/common/code-review.md`, `04-review/SKILL.md`): added **Precision Discipline** — favor precision over recall, with 5 gate-keeping rules (verify before asserting, do not duplicate deterministic tools, stay silent when context is unclear, distinguish blocking vs non-blocking, no cargo-cult patterns). Inspired by [alibaba/open-code-review](https://github.com/alibaba/open-code-review)'s battle-tested design.
- **Review checklists** (new file type): `rules/golang/review-checklist.md` and `rules/python/review-checklist.md` hold precise, language-specific defect patterns with explicit "do not report" boundaries. Distinct from `patterns.md` (reusable design patterns). `rules/README.md` updated to document the new file type.
- **Learn necessity gate** (`05-learn/SKILL.md`): added **Necessity gate** as the first decision — most solved problems are NOT worth a solution artifact. Worth-preserving criteria (non-trivial + reusable + not already documented) and disqualifying red lines (one-off, common knowledge, already captured, trivial refactor, no root-cause insight). "Silence is acceptable; noise is not."
- 204 tests passing, 0 regressions.

### 0.26.0 — absorb Matt Pocock skills methodology + external-resource verification gates
- **Skill methodology absorbed**: Evaluated [Matt Pocock skills](https://github.com/mattpocock/skills) against super-pi's self-contained + artifact-driven constraints via a four-filter test (self-contained / artifact-driven / SKILL.md line-budget / testability). Six concepts passed, three deferred (wayfinder, tracer-bullet tickets, triage — all depend on issue trackers).
- **New shared references** (all self-contained, no external path deps):
  - `skills/references/domain-language.md` — `CONTEXT.md` glossary + ADR three-condition threshold + single/multi-context consumption contract.
  - `skills/references/module-design.md` — deep-module vocabulary (module / interface / depth / seam / adapter / leverage / locality) + deletion test + interface-is-test-surface.
- **Debug discipline strengthened** (`03-work/references/debug-discipline.md`, 53→123 lines): full diagnosis loop with 10 feedback-loop construction strategies, Phase 1 completion criterion (red-capable / deterministic / fast / agent-runnable), non-deterministic bug reproduction-rate strategy, minimise step, Phase 6 post-mortem handoff to `05-learn`.
- **Review Spec axis**: `04-review` gains a sixth axis — spec-reviewer persona compares the diff against the originating plan (missing requirements / scope creep / wrong implementation) and traces back to the user's original brainstorm wording to catch directional misunderstandings the plan itself encoded.
- **Out-of-scope knowledge base**: `05-learn` can now record rejected or already-implemented requests to `docs/out-of-scope/`, consumed by `01-brainstorm` and `02-plan` to prevent re-proposing settled work. Template at `skills/05-learn/assets/out-of-scope-template.md`; convention README tracked (static), runtime instances gitignored.
- **External-resource verification gate** (`01-brainstorm/references/premise-challenge.md` rule 5): when the user references an existing resource, reverse-verify intent (incorporate vs already-handled) before scoping. Prevents the failure mode where a misunderstood signal propagates through all pipeline stages and surfaces only at merge.
- **Tests**: 196 → 204 (+8 content-contract tests including a self-contained path scan and SKILL.md line-count guard).
- **gitignore**: `docs/` exclusion refined to `docs/*` + explicit exceptions so static convention docs (out-of-scope/README) are tracked while runtime artifacts stay ignored.

### 0.25.3 — align with pi 0.79–0.80: CONFIG_DIR_NAME, accurate compaction hook docs, peerDep floor
- **pi adaptation**: `readSettings` now uses pi's exported `CONFIG_DIR_NAME` (default `.pi`, user-configurable since pi 0.79.7) instead of hardcoded `.pi` paths, so super-pi reads `settings.json` correctly when the project config directory is customized.
- **Fix (dead code + misleading comments)**: The `compaction-optimizer` previously claimed to hook `session_before_compact` but actually hooked `session_before_tree`. Comments now accurately describe which hook consumes `COMPACTION_FOCUS_INSTRUCTIONS` (`session_before_tree`, whose `customInstructions` return value pi consumes on `/tree` navigation) and why regular context compaction is NOT covered (pi's `SessionBeforeCompactResult` only accepts `cancel` or a full `compaction` replacement — no prompt-only injection field). Removed a no-op `session_before_compact` handler that added `emit()` overhead with zero benefit.
- **Peer dependencies**: Floor raised from `>=0.74.0` to `>=0.79.10` to match the APIs now in use (`CONFIG_DIR_NAME` + `session_before_compact` `reason`/`willRetry`). devDependencies bumped to `^0.80.0`.
- **Docs**: README / README_CN add a project-trust note (pi 0.79+) for first-run approval and `pi --approve` non-interactive runs.
- 196 tests passing, 0 regressions.

### 0.25.2 — ask_user_question option label length guideline
- Add `Tool Usage Constraints` to `rules/common/development-workflow.md`: keep `ask_user_question` option labels under 30 chars to avoid pi TUI `truncateToWidth` clipping.

### 0.25.1 — fix ask_user_question crash: bind fg to this.theme
- **Bug fix**: `AskUserQuestionSelector.render()` extracted `this.theme.fg` as a bare function, losing `this` binding. Calling `fg("accent", ...)` threw `TypeError: Cannot read properties of undefined (reading 'fgColors')`, crashing Pi on `ask_user_question` invoke. Fixed by adding `.bind(this.theme)`.
- 193 tests passing, 0 regressions.

### 0.25.0 — ask_user_question hardening: serialized prompts, option normalization, scrollable TUI, prompt metadata
- **Bug fix (parallel silent failure)**: `ask_user_question` now serializes interactive UI calls via a module-level promise queue (`runAskUserQuestionExclusive`), preventing the Pi singleton-selector race that caused parallel `ask_user_question` calls to silently return `No result provided`. See `docs/bug/ask-user-question-parallel-call-silent-failure.md`.
- **Bug fix (long option truncation)**: Options are normalized to single-line short display labels (`normalizeQuestionOptions`) while the full original option is still returned to the agent. Duplicate labels are disambiguated with `(#n)` suffixes; the `Other` custom sentinel never collides with a user option. See `docs/bug/ask-user-question-long-options-truncated.md`.
- **Feature (scrollable TUI)**: In `tui` mode with `ctx.ui.custom` available, `ask_user_question` now renders a scrollable custom selector (`AskUserQuestionSelector`) that wraps long questions and scrolls long option lists. Falls back to `ctx.ui.select()` otherwise. See `docs/bug/ask-user-question-long-text-not-scrollable.md`.
- **Prompt metadata**: Registered `ask_user_question` with `promptSnippet` and `promptGuidelines` that explicitly warn against parallel calls.
- **Docs**: Updated all four bug statuses; `ceo-review-mode.md` notes one-at-a-time `ask_user_question`.
- 191 tests passing (+12), 0 regressions.

### 0.24.0 — remove built-in subagent tools, adopt pi 0.78.x ctx.mode/streamingBehavior
- **Breaking**: Remove `ce_subagent` and `ce_parallel_subagent` tools and all subagent infrastructure (runner, events, renderer, depth guard, 6 tool modules, 5 test files). Net -3,660 lines.
- **Breaking**: Remove `08-help` skill (README covers the same information). Pipeline skills reduced from 8 to 7.
- **Pi 0.78.x adaptation**: `ctx.mode` replaces `ctx.hasUI` for notification guards; `streamingBehavior === "steer"` skips model/thinking switching during mid-stream interrupts.
- **Documentation**: `03-work` returns to inline-first; all `pi-subagents` references removed from README/README_CN (minimalism).
- **Exports removed**: `createSubagentTool`, `createParallelSubagentTool`, `createJsonRunner`, `checkSubagentDepth`, `getChildDepthEnv`, `DEFAULT_MAX_SUBAGENT_DEPTH`, `AsyncMutex`, `renderSubagentCall`, `renderSubagentResult`, `formatToolCall`, event parser types.

### 0.23.13 — fix parallel subagent inheritSkills default mismatch with ce_subagent
- **Bug fix**: `ce_parallel_subagent` now defaults `inheritSkills` to `true` (matching `ce_subagent` behavior). Previously, omitting `inheritSkills` caused `--no-skills` to be passed to child processes, silently disabling skill inheritance in all parallel subagent tasks.
- Updated tool schema description, interface JSDoc, and test expectations.

### 0.23.12 — adopt context glossary/ADR/debug discipline + tsc fixes + parallel progress
- **Skills (mattpocock/skills)**: `01-brainstorm` optional CONTEXT.md vocabulary, `02-plan` lightweight ADR template, `03-work` feedback-loop-first debug discipline. Zero new skills/tools.
- **Type fixes**: resolve 5 `bunx tsc --noEmit` errors (mode union, onUpdate bridge, pi.cwd, SingleResult import, unknown assertions).
- **Parallel TUI**: progress bar now shows total count (`1/3✓` instead of `1✓`).

### 0.23.11 — compact parallel subagent TUI with progress bar and summary cards
- **Call phase**: show all agents with numbered list instead of folding at 3.
- **Running phase**: live progress bar (█░) with done/running count.
- **Completed collapsed**: one-line summary per agent (icon + name + conclusion).
- **Completed expanded (Ctrl+O)**: full Markdown output per agent.
- **Content text**: compact summary instead of full output dump, reducing LLM context waste.
- 6 new renderer tests. 285 tests passing, 0 regressions.

### 0.23.10 — subagent TUI live status via spawn-based JSON runner
- **New architecture**: `ce_subagent` and `ce_parallel_subagent` now spawn `pi --mode json` child processes with per-process env, replacing `pi.exec()` + global `process.env` mutation.
- **Real-time TUI updates**: tool calls, status icons (⏳/✓/✗), usage stats, and Markdown output rendered live during subagent execution.
- **Collapsed/expanded views**: collapsed shows agent + status + recent tool calls; Ctrl+O expands to full output + usage.
- **Parallel vertical layout**: each `ce_parallel_subagent` task displayed in its own box with per-task status.
- **Concurrency control**: `mapWithConcurrencyLimit` (from pi official example) limits parallel spawns to 4.
- **Shared event model**: `subagent-events.ts` provides `parseJsonEvent`, `applyEventToResult`, `invokeRunner`, `isSingleResult` used by both tools.
- **Per-process env**: no more `AsyncMutex` or `process.env` mutation; env passed via `spawn({ env })` options.
- **Renderer**: `subagent-renderer.ts` with `formatToolCall` (adapted from pi official example) for bash/read/write/edit/ls/find/grep.
- 284 tests passing, 72 new, 0 regressions.

### 0.23.9 — context hygiene rules
- Added shared Phase 1 context hygiene guidance for compacting resolved errors, fetching obvious prerequisites, capping repeated failures, and pruning handoffs before save.
- Added `03-work` recovery guidance to replace resolved stop-the-line traces with `ERROR(resolved): <root cause>` and stop after 3 repeated failures on the same tool, command, or unit.
- Added `humanlayer/12-factor-agents` to Design Philosophy & Acknowledgements as the inspiration source for context hygiene.
- Bumped package version to `0.23.9` for npm publishing and local upgrade detection.
- 212 tests passing, 0 regressions.

### 0.23.8 — constrain CE subagent pipeline-stage delegation
- `ce_subagent` now rejects pipeline-stage skills (`01-brainstorm` through `05-learn`) and tells users to run those stages directly with `/skill:<stage>`.
- `ce_parallel_subagent` applies the same guard before spawning parallel tasks.
- `03-work` is now documented as inline-first, with CE subagents scoped to bounded, non-interactive, easily verifiable leaf tasks.
- README and README_CN clarify that Super Pi is a Pi-native engineering workflow layer, not a general-purpose multi-agent executor.
- 212 tests passing, 0 regressions.

### 0.23.7 — ask_user_question: default allowCustom to true
- `ask_user_question` now defaults `allowCustom` to `true` when `options` are provided, automatically appending an "Other" option that lets users enter custom text.
- Existing callers can opt out by explicitly setting `allowCustom: false`.
- Updated tests to cover the new default behavior and the explicit opt-out path.

### 0.23.5 — Agent-skills micro-patterns: embedded behavioral gates, skill routing, repo hygiene
- **Skill descriptions** — all 8 skills now include "Use when" trigger conditions for accurate automatic skill routing.
- **Source-driven gate** — embedded in 3 locations: `rules/common/development-workflow.md` (rule) + `02-plan` workflow step + `03-work` workflow step. When implementation depends on a framework/library API or version-specific behavior, verify against official docs before implementing.
- **Stop-the-line rule (Hard gate)** — embedded in `03-work` Hard gates section. On unexpected failure: STOP → PRESERVE evidence → DIAGNOSE root cause → FIX → GUARD with regression test → RESUME.
- **Anti-rationalization** — when a gate fails or evidence is missing: do not rationalize, downgrade, or explain away the failure. Stop and report with evidence.
- **Review five-axis baseline** — added to `04-review` reviewer-selection: all reviewers evaluate across correctness, readability, architecture, security, performance.
- **Typo fix** — `performan04-reviewer` → `performance-reviewer`.
- **Repo hygiene** — `docs/` no longer tracked; `bun.lock` untracked.
- Approach B: all changes are edits to existing files, no new skills/tools/commands. ~410 tokens added.
- 209 tests passing, 0 regressions.

### 0.23.4 — Memory Optimization Phase 2: activeRules, context-first skills, handoff lifecycle
- Added `activeRules?: string[]` field to `context_handoff` for preserving 1-5 continuation-critical rules across sessions.
- `activeRules` persisted in state, returned by load/latest/status, rendered in default handoff template.
- Backward compatible: old state files without `activeRules` normalize to `[]`.
- Soft constraint: >5 rules allowed without failure.
- Updated `pipeline-config.md` with "Start of skill: context loading" guidance (handoff-first before broad reads) and "End of skill: save handoff" lifecycle.
- Updated `02-plan`, `03-work`, `04-review` SKILL.md to load handoff as workflow step 1.
- Rewrote `06-next` recommendation logic with context-first priority chain: health → blocker → recommendNewSession → nextStage → mismatch → artifact-count fallback.
- 6 new tests for activeRules (round-trip, template, default, soft constraint, backward compat, custom markdown).
- 209 tests passing, 0 regressions.

### 0.23.3 — Context handoff deterministic validation probes (Route B-lite)
- Added `context_handoff` `operation: "validate"` for deterministic continuation-readiness validation.
- 4 probes: `recall`, `continuation`, `artifact`, `decision`.
- `ok` requires `recall` + `continuation` only; `artifact` / `decision` gaps are warnings.
- Explanatory `checks` array for each probe with name, passed, reason.
- Placeholder filtering: `N/A`, `- N/A`, `Not run` do not count as evidence in markdown or structured state.
- All public output paths normalized to repo-relative.
- Tightened continuation: `verification` / `blocker` alone cannot pass continuation.
- 203 tests passing, 0 regressions.

### 0.23.2 — Context handoff structured runtime-memory anchor
- Added 5 new optional structured fields to `context_handoff`: `currentTruth`, `invalidatedAssumptions`, `openDecisions`, `recentlyAccessedFiles`, `compressionRisk`.
- Persisted new fields in `.context/compound-engineering/context-state.json` for machine-readable runtime state.
- Extended default handoff-lite markdown template with matching sections.
- Added `workflow_state.context` that reads structured state from `context-state.json` with safe defaults.
- Added state normalization layer (`normalizeStateEntry`, `toStringArray`) for backward compatibility with legacy state files.
- Fixed `workflow_state` to filter non-string array entries from context state.
- Updated `pipeline-config.md` handoff-lite template with 5 new sections.
- 191 tests passing, 0 regressions.

### 0.23.1 — SKILL.md size minimization + thinkingStrategy support
- Minimized 8 SKILL.md files from 28KB to 18KB (-35% reduction) by moving detailed rules, templates, and examples to `references/` for on-demand loading.
- Created new reference files:
  - `ce-brainstorm-mode.md` (01-brainstorm): standard CE mode workflow
  - `solution-search.md` (02-plan, 04-review): grep-first strategy for solutions
  - `completion-report.md` (03-work): completion report template
- Expanded existing references:
  - `workflow-sequence.md` (08-help): detailed CE pipeline guide
  - `recommendation-logic.md` (06-next): merged skill-registry
- Added `thinkingStrategy` support for per-skill thinking level control.
- Extended settings loading to support global `~/.pi/agent/settings.json` as fallback when project-level `.pi/settings.json` lacks `modelStrategy`/`thinkingStrategy`.
- Simplified README.md and README_CN.md to essential content.
- Updated `.gitignore` to exclude all `docs/` content except `token-cost-evaluation.md`.

### 0.23.0 — CE extension tool namespace isolation for third-party compatibility
- Renamed `ce-core` subagent tools from `subagent`/`parallel_subagent` to `ce_subagent`/`ce_parallel_subagent` to avoid runtime tool-name conflicts with third-party extensions like `pi-subagents`.
- Updated `03-work` skill documentation and `README.md`/`README_CN.md` to reference the new `ce_`-prefixed tool names.
- Added TDD tests confirming tool names and runtime registration guard (no bare `subagent`/`parallel_subagent`).
- Added README compatibility section documenting coexistence of `ce_subagent`/`ce_parallel_subagent` with generic `pi-subagents`.
- Added `05-learn` solution artifact documenting the three approaches to extension tool overlap: delegation, source integration, and namespace isolation.
- Fixed user-facing error message in `ce_parallel_subagent` to use the correct tool name.

### 0.56.0 — 2026-12-31 — Workflow simplification and rule loading cleanup
- Merged `08-status` into `06-next`; `06-next` now supports both next-step recommendations and verbose full status reports.
- Removed standalone `10-rules`; `02-plan`, `03-work`, and `04-review` now load project rules directly and share `skills/references/language-detection.md`.
- Renamed `09-help` to `08-help` so skill numbering remains continuous after removing `08-status`.
- Added `rules/common/naming.md` for simple, everyday, low-ambiguity naming conventions.
- Registered `context_handoff` as an official ce-core tool and export.
- Clarified `07-worktree` as an optional isolation utility that requires user confirmation before create/merge/cleanup actions.
- Clarified `subagent` as a low-level utility for valuable dependent serial chains; small work should stay inline and independent work should use `parallel_subagent`.
- Split changelog history from README into `CHANGELOG.md` and `CHANGELOG_CN.md`.

### 0.19.5 — Plan/Work/Review skill rules loading alignment
- Fixed `02-plan` not loading language-specific rules (e.g. `rules/typescript/`) during the planning phase — only `common/` rules were loaded.
- Fixed `03-work` Core rules missing explicit `common/` loading and `web/` conditional loading (10-rules defined them but the skill's own instructions didn't).
- Fixed `04-review` Core rules missing explicit language detection method and `web/` conditional loading.
- Updated all three skills to use a consistent 4-step progressive loading strategy (common → language detect → language rules → web rules).
- Updated `10-rules` SKILL.md Pre-flight to include complete language detection mapping for all three phases.
- Synced `README.md` and `README_CN.md` skill tables to reflect the unified loading strategy.

### 0.19.4 — Read output filter markdown truncation fix
- Fixed `read-output-filter` over-truncating markdown files: raised markdown threshold from 2KB → 8KB.
- Improved `filterMarkdown()` to fully preserve list items (`-`, `*`, numbered) and keep first 3 lines of paragraphs (was 1).
- Filter notice now includes actual file path in actionable guidance (`bash cat <path>`).
- Added 5 new tests covering list preservation, markdown threshold gate, and path-in-notice.
- 175 tests passing.

### 0.19.3 — Terminate fix + runtime model routing + autoContinue removal
- Fixed 6 ce-core tools (`brainstorm_dialog`, `workflow_state`, `review_router`, `session_checkpoint`, `session_history`, `pattern_extractor`) incorrectly returning `terminate: true`, which caused agent turns to end prematurely (brainstorm questions not shown, "type continue to proceed" interruptions).
- Implemented runtime stage model routing via ce-core extension `input` hook: reads `.pi/settings.json` `modelStrategy`, auto-switches model before skill execution. Supports full reference (`anthropic/claude-opus-4-1`) and bare model id (`claude-opus-4-1`).
- Removed `pipeline.autoContinue` configuration (never had runtime implementation; Pi lacks `skill_end` event for auto-continue).
- Updated `skills/references/pipeline-config.md`, `README.md`, `README_CN.md` to reflect runtime model routing behavior.
- Added 4 new tests covering terminate regression, input hook model routing, and bare model id parsing.

### 0.19.2 — Evidence-first handoff-lite + docs tracking rule
- Added `context_handoff` with evidence-first default handoff-lite generation when markdown is omitted.
- Standardized the shared handoff-lite template across 01-05 workflow handoffs via `skills/references/pipeline-config.md`.
- Added tests protecting default handoff generation and the shared handoff docs contract.
- Updated docs tracking so Git only uploads `docs/token-cost-evaluation.md` while other `docs/` artifacts stay local.

### 0.19.1 — Pipeline config + typecheck baseline fix
- Added shared pipeline config (`skills/references/pipeline-config.md`) for stage model routing via `.pi/settings.json`.
- Added runtime stage model routing via ce-core extension `input` hook (reads `modelStrategy` from `.pi/settings.json`, auto-switches model before skill execution).
- Fixed TypeScript baseline issues so `bunx tsc --noEmit` passes.

### 0.19.0 — 0.69.0 alignment + learn rename
- TypeBox migration: `@sinclair/typebox` → `typebox` (zero old-path imports)
- Peer/dev dependency upgrade: pi-coding-agent `0.67.6` → `0.69.0`
- Tool termination: 6 pure-query tools now return `terminate: true` to reduce unnecessary LLM rounds
- Skill rename: `05-compound` → `05-learn` for clarity

### 0.18.0 — Progressive rules
- Built-in `rules/` directory with 13 language layers + common + web (78 Markdown files)
- New `10-rules` skill: progressive on-demand loading, zero waste
- `02-plan`, `03-work`, `04-review` auto-trigger rule loading at entry points
- Users can add/remove languages and edit rules freely — plain Markdown, no config
- 10 skills, 15 tools, 162 tests passing

### 0.17.0 — Subagent safety
- Recursion depth guard (`PI_SUBAGENT_DEPTH` / `PI_SUBAGENT_MAX_DEPTH`) prevents runaway nesting
- Async mutex for `process.env` concurrency safety during parallel subagent execution
- Context slimming: `inheritSkills` parameter, parallel workers default to slim context (`--no-skills`)
- Shared `createSubagentRunner` factory (deduped runner closures)
- 162 tests passing

### 0.16.0 — Context optimization
- Read output filter: structural compression for large code files, lock files, markdown
- Compaction optimizer: focused summary instructions for session compaction
- Bash output filter improvements

### 0.15.0 — Output filtering
- Bash output filter: smart truncation by command type (install, test, build)
- Read output filter: preserves structure while cutting verbosity

### 0.14.0 — Structured solution retrieval
- YAML frontmatter tagging + grep-first two-level search
- 95 tests passing

### 0.13.0 — Superpowers engineering discipline
- Strict TDD gates, design checklists, YAGNI checks

### 0.12.0 — Error recovery
- session_checkpoint fail/retry operations

### 0.11.0 — Pattern extraction
- New pattern_extractor tool

### 0.10.0 — Continuous learning
- New session_history tool

### 0.9.0 — Incremental planning
- New plan_diff tool

### 0.8.0 — Multi-round dialog
- New brainstorm_dialog tool

### 0.7.0 — Parallel grouping
- Union-Find based task_splitter

### 0.6.0 — Checkpoint resume
- New session_checkpoint tool

### 0.5.0 — Parallel execution
- New parallel_subagent tool

### 0.4.0 — Smart review
- New review_router tool

### 0.3.0 — Isolated development
- New worktree_manager + 07-worktree

### 0.2.0 — State awareness
- New workflow_state + 06-next

### 0.1.0 — Initial release
- 7 skills, 3 tools
