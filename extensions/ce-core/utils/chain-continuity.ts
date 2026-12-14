import { readState, type ContextStateEntry } from "../tools/context-handoff"
import { loadCheckpointEntry, type CheckpointEntry } from "../tools/session-checkpoint"
import { notifyRouting, type StageRoutingContext } from "./stage-routing"

/**
 * Compaction payload shape accepted by pi's `session_before_compact` result
 * (pi 1.10.0 `CompactionResult`). Locally mirrored — do not import newer
 * pi dist types (peer-floor compatibility).
 */
interface ChainCompaction {
  summary: string
  firstKeptEntryId: string
  tokensBefore: number
  details?: Record<string, unknown>
}

interface SessionBeforeCompactEvent {
  reason?: "manual" | "threshold" | "overflow"
  preparation?: {
    firstKeptEntryId?: string
    tokensBefore: number
    messagesToSummarize?: unknown[]
  }
}

const FOUR_VALVES
  = "Four valves are the only legal stops: (1) stop-the-line failure, (2) 3-failure cap, (3) destructive operations, (4) spec ambiguity. Context pressure is NOT a valve."

/**
 * Deterministic chain-state block: survives compaction without an LLM
 * summarizer, so stage/unit/plan/activeRules/valve discipline is never
 * folded away by a summary (pi-compaction-proposal problems 1-3).
 */
export function buildChainStateBlock(state: ContextStateEntry, checkpoint?: CheckpointEntry | null): string {
  const currentTask = state.nextStage
    ? `Continue from ${state.currentStage} to ${state.nextStage}.`
    : `Continue ${state.currentStage}.`

  const bullets = (items: string[]): string =>
    items.length > 0 ? items.map(item => `- ${item}`).join("\n") : "- N/A"

  const artifactLines = Object.entries(state.artifacts)
    .filter(([, value]) => Boolean(value && value.trim().length > 0))
    .map(([key, value]) => `- ${key}: ${value}`)
  if (state.latestHandoffPath) artifactLines.push(`- handoff: ${state.latestHandoffPath}`)
  const artifacts = artifactLines.length > 0 ? artifactLines.join("\n") : "- N/A"

  const unitSection: string[] = []
  if (checkpoint) {
    unitSection.push(`Completed units (${checkpoint.completedUnits.length}):`)
    for (const unit of checkpoint.completedUnits) unitSection.push(`- ${unit}`)
    if (checkpoint.failedUnit) unitSection.push(`Failed unit: ${checkpoint.failedUnit}`)
  }

  return [
    "## Chain State (injected by ce-core — compact-and-continue)",
    currentTask,
    "",
    "## Unit Progress",
    ...(unitSection.length > 0 ? unitSection : ["- checkpoint not readable; derive unit state from artifacts"]),
    "",
    "## Active Files",
    bullets(state.activeFiles.slice(0, 5)),
    "",
    "## Current Truth",
    bullets(state.currentTruth),
    "",
    "## Active Rules",
    bullets(state.activeRules),
    "",
    "## Artifacts (read on demand, do not re-derive)",
    artifacts,
    "",
    `## Verification\n- ${state.verification ?? "Not run"}`,
    "",
    "## Chain Discipline",
    `- ${FOUR_VALVES}`,
    "- Keep executing after this compaction. Never stop or suggest opening a new window mid-chain (Chain continuity rule, skills/references/pipeline-config.md).",
    "",
  ].join("\n")
}

/**
 * Ownership guard input: the session id of the live session, when the
 * event context exposes a session manager. Absent on some test contexts.
 */
function liveSessionId(ctx: StageRoutingContext): string | undefined {
  const manager = (ctx as { sessionManager?: { getSessionId?: () => string | undefined } }).sessionManager
  const id = manager?.getSessionId?.()
  return typeof id === "string" && id.length > 0 ? id : undefined
}

/**
 * Compaction interception (compact-and-continue, plan Unit 3 / ADR-0002):
 * called from the prune handlers' `session_before_compact` hook — one
 * handler, serial semantics. When the one-shot compaction guard is active
 * that compaction is being cancelled and rolled back (nothing to inject);
 * otherwise replace the default LLM summary with the deterministic
 * chain-state block. Degrades honestly: invalid chain state means
 * `undefined`, pi's default summary runs. Ownership: a state that provably
 * belongs to a different live session (both ids present and different)
 * also degrades — injecting another chain's state into an unrelated
 * session would be scope creep; a state without a session id (legacy
 * files) stays eligible.
 */
export async function handleChainContinuity(
  event: unknown,
  ctx: StageRoutingContext,
): Promise<{ compaction: ChainCompaction } | undefined> {
  const { preparation } = (event ?? {}) as SessionBeforeCompactEvent
  // Cannot preserve pi's kept-boundary semantics without the cut point —
  // do not replace a compaction we cannot shape correctly.
  if (!preparation?.firstKeptEntryId) return undefined

  let state: ContextStateEntry | null = null
  try {
    state = await readState(ctx.cwd)
  } catch {
    return undefined
  }
  if (!state || !state.currentStage || state.currentStage === "unknown") return undefined

  const live = liveSessionId(ctx)
  if (live && state.sessionId && live !== state.sessionId) return undefined

  const planPath = state.artifacts.plan
  const checkpoint = typeof planPath === "string" && planPath.trim().length > 0
    ? await loadCheckpointEntry(ctx.cwd, planPath).catch(() => null)
    : null

  const details: Record<string, unknown> = {
    chainState: {
      currentStage: state.currentStage,
      nextStage: state.nextStage,
      contextHealth: state.contextHealth,
      activeFiles: state.activeFiles,
      artifacts: state.artifacts,
      activeRules: state.activeRules,
      ...(checkpoint ? { completedUnits: checkpoint.completedUnits, failedUnit: checkpoint.failedUnit } : {}),
    },
  }

  notifyRouting(ctx, "chain-continuity", `Compaction at ${state.currentStage} replaced with deterministic chain-state block`, "info")

  return {
    compaction: {
      summary: buildChainStateBlock(state, checkpoint),
      firstKeptEntryId: preparation.firstKeptEntryId,
      tokensBefore: preparation.tokensBefore,
      details,
    },
  }
}
