import { readFile } from "node:fs/promises"
import path from "node:path"
import type { ExtensionAPI } from "@earendil-works/pi-coding-agent"
import { CONFIG_DIR_NAME, estimateTokens } from "@earendil-works/pi-coding-agent"
import { readState as readHandoffState, validateHandoffForPruning } from "../tools/context-handoff"

export const PIPELINE_STAGE_ORDER = [
  "01-brainstorm",
  "02-plan",
  "03-work",
  "04-review",
  "05-learn",
  "06-next",
  "07-worktree",
] as const

export const PIPELINE_STAGE_KEYS = new Set<string>(PIPELINE_STAGE_ORDER)

interface StrategySettings {
  modelStrategy?: Record<string, string>
  thinkingStrategy?: Record<string, string>
  compaction?: {
    reserveTokens?: number
    modelOverrides?: Record<string, { reserveTokens?: number }>
  }
}

/** Capacity verdict for a deferred-to-stage model switch. */
export type CapacityVerdict = "ok" | "prune" | "fallback"

/**
 * Structural subset of pi's ContextUsage (extensions.md L1277). Only the
 * token count matters for capacity decisions; `null` means unknown.
 */
export interface CapacityUsage {
  tokens: number | null
}

/** Default headroom below the target window; mirrors pi's compaction reserveTokens default. */
export const DEFAULT_CAPACITY_RESERVE_TOKENS = 16_384

/** Safety ratio for the pre-prune fit check (Strict Review blocking fix: 15% headroom). */
export const PRUNE_CAPACITY_SAFETY_RATIO = 0.85

/**
 * Conservative token budget for the turn that is about to start (stage
 * SKILL.md expansion + tool results + response). The pre-read estimate runs
 * at input time, before that turn persists, so its size is budgeted rather
 * than measured.
 */
export const STAGE_TURN_BUDGET_TOKENS = 32_000

/**
 * M-1 fix: pi's compaction reserve is configurable (settings + per-model
 * overrides). Use the most conservative (largest) applicable value so the
 * ok verdict never assumes more headroom than pi's own threshold allows.
 */
function effectiveReserveTokens(
  settings: StrategySettings | null,
  target: { provider: string, id: string },
): number {
  const values = [
    DEFAULT_CAPACITY_RESERVE_TOKENS,
    settings?.compaction?.reserveTokens,
    settings?.compaction?.modelOverrides?.[`${target.provider}/${target.id}`]?.reserveTokens,
  ]
  return Math.max(...values.filter((value): value is number => typeof value === "number" && value >= 0))
}

/**
 * Conservative token estimate for one message. `estimateTokens` is a
 * chars/4 heuristic (source: pi compaction.js L199) that underestimates
 * CJK-heavy content, so the JSON-serialized length at 0.75 tokens/char
 * (overestimating for ASCII) is taken as a floor. The max of the two
 * keeps the estimate on the safe (over-)side.
 */
export function estimateConservativeTokens(message: unknown): number {
  let heuristic = 0
  try {
    heuristic = estimateTokens(message as Parameters<typeof estimateTokens>[0])
  }
  catch {
    heuristic = 0
  }
  let jsonChars = 0
  try {
    jsonChars = JSON.stringify(message)?.length ?? 0
  }
  catch {
    jsonChars = 0
  }
  return Math.max(heuristic, Math.ceil(jsonChars * 0.75))
}

/**
 * Pre-read fit check for the prune plan (plan blocking-fix step 1): the
 * kept messages plus the injected custom message must fit within
 * targetWindow x 0.85 before the stage read is allowed through. Unknown
 * windows never fit.
 */
export function evaluatePruneFit(
  keepMessages: readonly unknown[],
  customMessage: string,
  targetWindow: number | undefined,
): boolean {
  if (targetWindow === undefined || targetWindow <= 0) {
    return false
  }
  const kept = keepMessages.reduce<number>((sum, message) => sum + estimateConservativeTokens(message), 0)
  const injected = estimateConservativeTokens({ role: "user", content: customMessage })
  return kept + injected <= Math.floor(targetWindow * PRUNE_CAPACITY_SAFETY_RATIO)
}

/**
 * Decide whether a model switch is safe by actual context occupancy, not
 * theoretical window size. Unknown capacity or unknown usage is never
 * considered safe (falls back instead of blindly switching).
 */
export function evaluateCapacity(
  targetWindow: number | undefined,
  usageTokens: number | null | undefined,
  reserveTokens: number = DEFAULT_CAPACITY_RESERVE_TOKENS,
): CapacityVerdict {
  if (targetWindow === undefined || targetWindow <= 0) {
    return "fallback"
  }
  if (usageTokens === null || usageTokens === undefined) {
    return "fallback"
  }
  return usageTokens + reserveTokens <= targetWindow ? "ok" : "prune"
}

/** Routing decision deferred by a capacity verdict, consumed by later pipeline boundaries. */
export interface PendingStageRouting {
  stageKey: string
  kind: Exclude<CapacityVerdict, "ok">
  targetRef: { provider: string, id: string }
  /** Why the routing decision was deferred or downgraded. */
  cause?: string
  /** Last persisted entry id at routing time: the pruning boundary. */
  boundaryEntryId?: string
  /** Repo-relative handoff path validated for this transition. */
  handoffPath?: string
  /** Key artifacts (plan/requirements paths) carried into prune/fallback prompts. */
  artifacts?: Record<string, string | undefined>
  /** Target model declared context window (from the registry). */
  targetWindow?: number
}

let pendingStageRouting: PendingStageRouting | null = null

export function getPendingStageRouting(): PendingStageRouting | null {
  return pendingStageRouting
}

export function clearPendingStageRouting(): void {
  pendingStageRouting = null
}

/**
 * Deterministic layer-3 stop payload for tool_call: the stage SKILL.md read
 * is blocked (its content never enters model context) and the agent loop
 * stops after the current tool batch. The reason text carries the cause and
 * the continuation location; the extension also renders the switch-window
 * prompt directly to the user, so nothing depends on the model obeying.
 */
export function buildFallbackBlockPayload(pending: PendingStageRouting): {
  block: true
  reason: string
  terminate: true
} {
  const reason = [
    `Stage routing stopped before entering ${pending.stageKey}.`,
    `Target model ${pending.targetRef.provider}/${pending.targetRef.id} is not safe to switch to: ${pending.cause ?? "capacity cannot be verified"}.`,
    `Stop the pipeline now.`,
    `To continue, open a new session seeded from the latest handoff at .context/compound-engineering/handoffs/latest.md, or declare a contextWindow for the target model in models.json.`,
    pending.artifacts
      ? `Key artifacts: ${Object.entries(pending.artifacts).slice(0, 5).map(([key, value]) => `${key}: ${value}`).join("; ")}.`
      : undefined,
  ].filter(Boolean).join(" ")
  return { block: true, reason, terminate: true }
}

const stageStartTimes = new Map<string, string>()

/** First routing time per stage in this session; freshness baseline for pruning. */
export function getStageStartTime(stageKey: string): string | undefined {
  return stageStartTimes.get(stageKey)
}

/** Last stage for which routing ran; scopes manual overrides. */
let lastRoutedStage: string | undefined

export function getLastRoutedStage(): string | undefined {
  return lastRoutedStage
}

/** User's explicit mid-stage model selection; beats modelStrategy until the stage changes. */
export interface ManualModelOverride {
  stageKey: string
  provider: string
  id: string
  timestamp: string
}

let manualModelOverride: ManualModelOverride | null = null

export function getManualModelOverride(): ManualModelOverride | null {
  return manualModelOverride
}

export function clearManualModelOverride(): void {
  manualModelOverride = null
}

/** Marker around ce-core's own setModel calls so model_select can tell them apart from user actions. */
let internalModelSwitchDepth = 0

export function beginInternalModelSwitch(): void {
  internalModelSwitchDepth += 1
}

export function endInternalModelSwitch(): void {
  internalModelSwitchDepth = Math.max(0, internalModelSwitchDepth - 1)
}

export function isInternalModelSwitch(): boolean {
  return internalModelSwitchDepth > 0
}

/**
 * model_select handler logic. ce-core's own switches carry the internal
 * marker; "restore" replays are not user actions. Everything else is the
 * user's explicit intent: lock it to the current stage, cancel any pending
 * automatic routing decision, and warn when the chosen model cannot hold
 * the current context (advisory only, never blocked).
 */
export function handleModelSelectEvent(
  ctx: StageRoutingContext,
  event: { source?: string, model?: { provider?: string, id?: string, contextWindow?: number } },
): void {
  if (isInternalModelSwitch() || event.source === "restore") {
    return
  }
  const stageKey = getLastRoutedStage()
  const model = event.model
  if (!stageKey || !model?.provider || !model.id) {
    return
  }
  manualModelOverride = { stageKey, provider: model.provider, id: model.id, timestamp: new Date().toISOString() }
  if (getPendingStageRouting()) {
    clearPendingStageRouting()
    notifyRouting(ctx, stageKey, "Manual model selection cancels the pending automatic stage-routing decision", "warning")
  }
  const usage = ctx.getContextUsage?.()?.tokens
  const window = model.contextWindow
  if (window && window > 0 && usage !== null && usage !== undefined && usage + DEFAULT_CAPACITY_RESERVE_TOKENS > window) {
    notifyRouting(ctx, stageKey, `Selected model ${model.provider}/${model.id} may not hold the current context (${usage} tokens); compaction may trigger`, "warning")
  }
  notifyRouting(ctx, stageKey, `Model locked for ${stageKey}; the next stage restores automatic routing`, "info")
}

export interface PruneBranchEntry {
  id: string
  timestamp?: string
  message?: { role?: string, content?: unknown }
}

export interface PruneBoundaryPlan {
  omitIds: string[]
  customMessage: string
}

/** Continuation pointer injected after pruning: handoff + artifacts + instruction. */
export function buildPruneCustomMessage(
  handoffPath: string,
  stageKey: string,
  artifacts?: Record<string, string | undefined>,
): string {
  const artifactList = artifacts
    ? Object.entries(artifacts).slice(0, 5).map(([key, value]) => `${key}: ${value}`).join("; ")
    : undefined
  return [
    `[ce-core] Context from earlier pipeline stages was omitted to fit the target model.`,
    `The stage handoff is at ${handoffPath}.`,
    artifactList ? `Key artifacts: ${artifactList}.` : undefined,
    `Continue ${stageKey} from its Next Minimal Step; do not re-explore omitted history.`,
  ].filter(Boolean).join(" ")
}

/**
 * Deterministic prune plan by complete turns (Strict Review P1-4):
 * - the preamble before the first user message and the first user turn are
 *   never omitted (original user constraints);
 * - only turns that END strictly before the boundary turn are omitted, so
 *   assistant/toolResult pairs of the same turn stay together;
 * - the boundary turn and everything after it stay visible.
 */
export function buildPruneBoundaryEntries(
  branch: readonly PruneBranchEntry[],
  boundaryEntryId: string | null,
  opts: { handoffPath: string, stageKey: string, artifacts?: Record<string, string | undefined> },
): PruneBoundaryPlan {
  const boundaryIndex = boundaryEntryId
    ? branch.findIndex(entry => entry.id === boundaryEntryId)
    : -1

  const omitIds: string[] = []
  const turnEnds: Array<{ start: number, end: number, turn: number }> = []
  let turnNumber = -1
  let turnStart = -1
  for (let index = 0; index < branch.length; index += 1) {
    const role = branch[index]?.message?.role
    if (role === "user") {
      if (turnNumber >= 0) {
        turnEnds.push({ start: turnStart, end: index - 1, turn: turnNumber })
      }
      turnNumber += 1
      turnStart = index
    }
  }
  if (turnNumber >= 0) {
    turnEnds.push({ start: turnStart, end: branch.length - 1, turn: turnNumber })
  }

  const boundaryTurn = boundaryIndex >= 0
    ? turnEnds.find(span => span.start <= boundaryIndex && boundaryIndex <= span.end)?.turn
    : undefined

  for (const span of turnEnds) {
    if (boundaryTurn === undefined || span.turn >= boundaryTurn) {
      break
    }
    // Turn 0 keeps its first user entry (original user constraints); the
    // rest of that turn, and every earlier complete turn before the
    // boundary turn, is omitted whole so pairs stay together.
    const first = span.turn === 0 ? span.start + 1 : span.start
    for (let index = first; index <= span.end; index += 1) {
      const id = branch[index]?.id
      if (id) {
        omitIds.push(id)
      }
    }
  }

  const customMessage = buildPruneCustomMessage(opts.handoffPath, opts.stageKey, opts.artifacts)

  return { omitIds, customMessage }
}

/** Post-switch compaction guard: cancel the first automatic compaction after a capacity-based switch. */
let pruneCompactGuard = false
let pruneGuardRollbackModel: { provider?: string, id?: string } | undefined

export function isPruneCompactGuardActive(): boolean {
  return pruneCompactGuard
}

/**
 * Arm the one-shot compaction guard after a capacity-based model switch
 * (prune AND ok verdicts): if pi starts an automatic compaction, cancel it
 * and roll back to the larger-context model instead of silently summarizing.
 */
export function armCompactionGuard(
  previousModel: { provider?: string, id?: string } | undefined,
): void {
  pruneCompactGuard = true
  pruneGuardRollbackModel = previousModel
}

export function getPruneGuardRollbackModel(): { provider?: string, id?: string } | undefined {
  return pruneGuardRollbackModel
}

export function clearPruneCompactGuard(): void {
  pruneCompactGuard = false
  pruneGuardRollbackModel = undefined
}

/**
 * Structural subset of the extension context used by stage routing.
 * Keeps the routing helpers testable without full ExtensionContext mocks.
 */
export interface StageRoutingContext {
  cwd: string
  mode?: string
  hasUI?: boolean
  model?: { provider?: string, id?: string }
  modelRegistry?: { find(provider: string, id: string): unknown }
  getContextUsage?: () => CapacityUsage | undefined
  sessionManager?: SessionManagerSubset
  ui?: { notify(message: string, level?: string): void }
}


/** Preserve UI notices while keeping headless diagnostics off the response stream. */
export function notifyRouting(
  ctx: StageRoutingContext,
  stageKey: string,
  message: string,
  level: "info" | "warning" | "error",
): void {
  if (ctx.mode === "tui" || ctx.mode === "rpc") {
    ctx.ui?.notify(message, level)
  } else if (ctx.mode === "print" || ctx.mode === "json") {
    process.stderr.write(`${JSON.stringify({ source: "ce-core", event: "stage-routing", stage: stageKey, level, message })}\n`)
  }
}

async function applyModelStrategy(
  pi: ExtensionAPI,
  ctx: StageRoutingContext,
  stageKey: string,
  strategy: Record<string, string> | undefined,
  settings: StrategySettings | null = null,
): Promise<void> {
  if (!strategy) {
    return
  }
  const notify = (message: string, level: "info" | "warning") => {
    notifyRouting(ctx, stageKey, message, level)
  }

  // Each new routing invocation supersedes any previous pending decision.
  clearPendingStageRouting()
  // A manual override locks this stage's model; thinking strategy still applies.
  const activeOverride = getManualModelOverride()
  if (activeOverride && activeOverride.stageKey === stageKey) {
    return
  }
  const targetModelRef = strategy[stageKey] ?? strategy.default
  if (!targetModelRef) {
    return
  }
  const parsed = parseModelRef(targetModelRef, ctx.model?.provider)
  if (!parsed) {
    notify(`Invalid modelStrategy for ${stageKey}: ${targetModelRef}`, "warning")
    return
  }
  // Skip if already using the same model (idempotent re-reads).
  if (ctx.model?.provider === parsed.provider && ctx.model?.id === parsed.id) {
    return
  }
  const model = ctx.modelRegistry?.find(parsed.provider, parsed.id)
  if (!model) {
    notify(`Model not found for ${stageKey}: ${targetModelRef}`, "warning")
    return
  }
  const targetWindow = (model as { contextWindow?: number }).contextWindow
  const verdict = evaluateCapacity(targetWindow, ctx.getContextUsage?.()?.tokens, effectiveReserveTokens(settings, parsed))
  if (verdict !== "ok") {
    pendingStageRouting = { stageKey, kind: verdict, targetRef: parsed }
    const reason = verdict === "prune"
      ? `Context usage exceeds target capacity for ${stageKey}: ${parsed.provider}/${parsed.id}`
      : `Target capacity unknown for ${stageKey}: ${parsed.provider}/${parsed.id}`
    notify(`${reason}; deferring switch`, "warning")
    return
  }
  const previousModel = ctx.model
    ? { provider: ctx.model.provider, id: ctx.model.id }
    : undefined
  let switched: boolean
  beginInternalModelSwitch()
  try {
    switched = await pi.setModel(model as Parameters<ExtensionAPI["setModel"]>[0])
  }
  finally {
    endInternalModelSwitch()
  }
  if (switched) {
    // H-1 fix: the registry may report a synthesized default window (pi
    // composer uses 128000 for undeclared models.json entries), so an "ok"
    // verdict can still be wrong. Arm the one-shot guard: the first
    // automatic compaction after the switch is cancelled and the switch
    // rolled back instead of silently summarizing.
    armCompactionGuard(previousModel)
    notify(`Switched model for ${stageKey}: ${parsed.provider}/${parsed.id}`, "info")
  } else {
    notify(`No API key for ${stageKey}: ${parsed.provider}/${parsed.id}`, "warning")
  }
}

function applyThinkingStrategy(
  pi: ExtensionAPI,
  ctx: StageRoutingContext,
  stageKey: string,
  strategy: Record<string, string> | undefined,
): void {
  if (!strategy) {
    return
  }
  const targetThinking = strategy[stageKey] ?? strategy.default
  if (!targetThinking) {
    return
  }
  const levelMap: Record<string, ReturnType<ExtensionAPI["getThinkingLevel"]>> = {
    off: "off",
    minimal: "minimal",
    low: "low",
    medium: "medium",
    high: "high",
    xhigh: "xhigh",
    max: "max",
    "0": "low",
    "1": "medium",
    "2": "high",
  }
  const rawThinking = targetThinking.toLowerCase()
  const knownLevel = levelMap[rawThinking]
  const normalized = knownLevel ?? "medium"
  if (!knownLevel) {
    notifyRouting(ctx, stageKey, `Unknown thinking level for ${stageKey}: ${targetThinking}, falling back to medium`, "warning")
  }
  if (pi.getThinkingLevel() !== normalized) {
    pi.setThinkingLevel(normalized)
    notifyRouting(ctx, stageKey, `Switched thinking level for ${stageKey}: ${normalized}`, "info")
  }
}

/**
 * Apply model + thinking strategies for a pipeline stage. Shared by the
 * `input` hook (explicit `/skill:` commands) and the `tool_call` hook
 * (model-initiated SKILL.md reads).
 */
export async function applyStageStrategies(
  pi: ExtensionAPI,
  ctx: StageRoutingContext,
  stageKey: string,
): Promise<void> {
  if (!stageStartTimes.has(stageKey)) {
    stageStartTimes.set(stageKey, new Date().toISOString())
  }
  lastRoutedStage = stageKey
  const override = getManualModelOverride()
  if (override && override.stageKey !== stageKey) {
    clearManualModelOverride()
  }
  const settings = await readSettings(ctx.cwd)
  await applyModelStrategy(pi, ctx, stageKey, settings?.modelStrategy, settings)
  applyThinkingStrategy(pi, ctx, stageKey, settings?.thinkingStrategy)
}

/**
 * Read settings from two locations (config dir honors pi's `CONFIG_DIR_NAME`,
 * which defaults to `.pi` but is user-configurable since pi 0.79.7):
 * 1. Project-level: {cwd}/{CONFIG_DIR_NAME}/settings.json (highest priority)
 * 2. Global-level: ~/{CONFIG_DIR_NAME}/agent/settings.json (fallback)
 *
 * Project-level takes precedence; global-level is used as fallback.
 */
async function readSettings(cwd: string): Promise<StrategySettings | null> {
  const agentHome = process.env.HOME || "~"
  // Try project-level first
  const projectPath = path.join(cwd, CONFIG_DIR_NAME, "settings.json")
  try {
    const content = await readFile(projectPath, "utf8")
    const projectSettings = JSON.parse(content) as StrategySettings
    // If project has modelStrategy or thinkingStrategy, use it
    if (projectSettings.modelStrategy || projectSettings.thinkingStrategy) {
      return projectSettings
    }
  } catch {
    // Project settings not found, continue to global
  }

  // Fallback to global-level
  const globalPath = path.join(agentHome, CONFIG_DIR_NAME, "agent", "settings.json")
  try {
    const content = await readFile(globalPath, "utf8")
    return JSON.parse(content) as StrategySettings
  } catch {
    // Global settings not found either
  }

  // Try ~/{CONFIG_DIR_NAME}/settings.json as another fallback
  const altGlobalPath = path.join(agentHome, CONFIG_DIR_NAME, "settings.json")
  try {
    const content = await readFile(altGlobalPath, "utf8")
    return JSON.parse(content) as StrategySettings
  } catch {
    return null
  }
}

/**
 * Detect a pipeline stage SKILL.md path, e.g.
 * `.../skills/03-work/SKILL.md`. Returns the stage key or null.
 */
export function parseStageSkillPath(filePath: string): string | null {
  // Accept absolute paths, `./`-prefixed, and bare relative paths like
  // `skills/03-work/SKILL.md` (the read tool allows relative paths).
  const match = filePath.match(/(?:^|[\\/])skills[\\/]([^\\/]+)[\\/]SKILL\.md$/)
  if (!match) {
    return null
  }
  const stageKey = match[1]
  return PIPELINE_STAGE_KEYS.has(stageKey) ? stageKey : null
}

/** Cheap prefix check for the pi `<file name="…">` attachment wrapper. */
export function looksLikeFileCarrier(text: string): boolean {
  return text.trimStart().startsWith("<file ")
}

/**
 * Parse an explicit stage command, optionally carried by one complete pi file
 * wrapper (opt-in: only the initial user input may travel as a sole @file).
 * Never scan reference text or unwrap nested/multiple attachments.
 */
export function parseStageSkillName(text: string, allowFileCarrier = false): string | null {
  let trimmed = text.trim()
  if (allowFileCarrier && looksLikeFileCarrier(trimmed)) {
    const carrier = trimmed.match(/^<file name="[^"\r\n]+">\r?\n([\s\S]*)\r?\n<\/file>$/)
    if (!carrier || /<\/?file(?:\s|>)/.test(carrier[1])) {
      return null
    }
    trimmed = carrier[1].trim()
  }
  const match = trimmed.match(/^\/skill:([^\s]+)/)
  if (!match) {
    return null
  }

  const skillName = match[1]
  return PIPELINE_STAGE_KEYS.has(skillName) ? skillName : null
}

function parseModelRef(
  modelRef: string,
  currentProvider?: string,
): { provider: string, id: string } | null {
  const trimmed = modelRef.trim()
  if (!trimmed) {
    return null
  }

  const slashIndex = trimmed.indexOf("/")
  if (slashIndex > 0 && slashIndex < trimmed.length - 1) {
    return {
      provider: trimmed.slice(0, slashIndex),
      id: trimmed.slice(slashIndex + 1),
    }
  }

  if (!currentProvider) {
    return null
  }

  return {
    provider: currentProvider,
    id: trimmed,
  }
}

/**
 * Enrich a pending prune decision with the deterministic transition facts
 * (boundary entry, validated handoff path). Any missing fact downgrades the
 * pending decision to `fallback` (stop-and-switch-window) -- never prune on
 * unverified ground.
 */
export async function armPendingPruneTransition(ctx: StageRoutingContext): Promise<void> {
  const pending = getPendingStageRouting()
  if (!pending || pending.kind !== "prune") {
    return
  }
  // A manual override locks this stage's model: no automatic switch may be
  // armed or submitted for it (the turn_end submission would otherwise
  // bypass the override).
  const override = getManualModelOverride()
  if (override && override.stageKey === pending.stageKey) {
    clearPendingStageRouting()
    return
  }
  const order: string[] = [...PIPELINE_STAGE_ORDER]
  const targetIndex = order.indexOf(pending.stageKey)
  const fromStage = targetIndex > 0 ? order[targetIndex - 1] : undefined
  const boundaryEntryId = ctx.sessionManager?.getLeafId?.()
  const startIso = fromStage
    ? (getStageStartTime(fromStage) ?? findStageStartFromBranch(ctx, fromStage))
    : undefined
  if (!fromStage || !boundaryEntryId || !startIso) {
    pending.kind = "fallback"
    pending.cause = !fromStage
      ? "no source stage precedes it in the pipeline order"
      : !boundaryEntryId
        ? "session boundary entry is unavailable"
        : "source stage start time is not recorded in this session"
    return
  }
  const validation = await validateHandoffForPruning(ctx.cwd, {
    fromStage,
    toStage: pending.stageKey,
    boundaryTimestamp: startIso,
    expectedSessionId: (ctx.sessionManager as { getSessionId?: () => string | undefined } | undefined)?.getSessionId?.(),
  })
  if (!validation.pass) {
    pending.kind = "fallback"
    pending.cause = `handoff validation failed: ${validation.reason}`
    return
  }
  const state = await readHandoffState(ctx.cwd)
  // R-2 fix: copy artifacts before any downgrade branch so fallback
  // payloads carry them too.
  pending.artifacts = state?.artifacts
  const handoffPath = state?.latestHandoffPath
  if (!handoffPath) {
    pending.kind = "fallback"
    pending.cause = "validated handoff state carries no markdown path"
    return
  }
  // Pre-compute the deterministic prune plan (plan blocking-fix: omit plan
  // before the read is released, never after).
  const branch = readBranchEntries(ctx)
  const plan = buildPruneBoundaryEntries(branch, boundaryEntryId, { handoffPath, stageKey: pending.stageKey, artifacts: pending.artifacts })
  const targetModel = ctx.modelRegistry?.find(pending.targetRef.provider, pending.targetRef.id)
  const targetWindow = (targetModel as { contextWindow?: number } | undefined)?.contextWindow
  if (targetWindow === undefined || targetWindow <= 0) {
    pending.kind = "fallback"
    pending.cause = "target model context window is not available"
    return
  }
  // Pre-read conservative fit check (plan blocking-fix step 1): the read is
  // only released when the projected post-prune context fits.
  const keepMessages = branch
    .filter(entry => !plan.omitIds.includes(entry.id))
    .map(entry => entry.message)
    .filter(message => message !== undefined)
  if (!evaluatePruneFit(keepMessages, plan.customMessage, targetWindow)) {
    pending.kind = "fallback"
    pending.cause = "conservative post-prune estimate exceeds the target window"
    return
  }
  pending.boundaryEntryId = boundaryEntryId
  pending.handoffPath = handoffPath
  pending.targetWindow = targetWindow
}

/** Structural read of the session branch (ids + messages) for prune planning. */
function readBranchEntries(ctx: StageRoutingContext): PruneBranchEntry[] {
  const branch = (ctx.sessionManager as { getBranch?: () => unknown } | undefined)?.getBranch?.()
  if (!Array.isArray(branch)) {
    return []
  }
  return branch.map((entry: { id?: unknown, message?: unknown, timestamp?: unknown }) => ({
    id: typeof entry.id === "string" ? entry.id : "",
    timestamp: typeof entry.timestamp === "string" ? entry.timestamp : undefined,
    message: entry.message as PruneBranchEntry["message"],
  })).filter(entry => entry.id !== "")
}

/**
 * Cross-process inference (live acceptance fix): a resumed session (`pi -c`)
 * starts a fresh process, so in-memory stage times are gone. The branch still
 * carries the source stage's explicit `/skill:` command as a user entry; its
 * timestamp is the stage-start baseline. Returns undefined when no trace
 * exists -- callers fall back to the safe tier.
 */
function findStageStartFromBranch(ctx: StageRoutingContext, stageKey: string): string | undefined {
  const branch = readBranchEntries(ctx)
  for (const entry of branch) {
    if (entry.message?.role !== "user" || typeof entry.timestamp !== "string") {
      continue
    }
    const text = messageText(entry.message)
    if (parseStageSkillName(text, looksLikeFileCarrier(text)) === stageKey) {
      return entry.timestamp
    }
    // pi expands `/skill:<stage>` user commands into `<skill name="..." ...>`
    // before persisting; match that persisted form too.
    if (text.trimStart().startsWith(`<skill name="${stageKey}"`) || text.trimStart().startsWith(`<skill name='${stageKey}'`)) {
      return entry.timestamp
    }
  }
  return undefined
}

function messageText(message: { content?: unknown }): string {
  const content = message.content
  if (typeof content === "string") {
    return content
  }
  if (Array.isArray(content)) {
    return content
      .map((block: { type?: unknown, text?: unknown }) => (block?.type === "text" && typeof block.text === "string" ? block.text : ""))
      .join("\n")
  }
  return ""
}

interface SessionManagerSubset {
  getLeafId?: () => string | null | undefined
  getBranch?: () => unknown
  getSessionId?: () => string | undefined
}


/** @internal Test-only: reset all module-level routing state. */
export function resetStageRoutingState(): void {
  pendingStageRouting = null
  manualModelOverride = null
  stageStartTimes.clear()
  lastRoutedStage = undefined
  clearPruneCompactGuard()
  internalModelSwitchDepth = 0
}
