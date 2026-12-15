import { readFile } from "node:fs/promises"
import path from "node:path"
import type { ExtensionAPI } from "@earendil-works/pi-coding-agent"
import { CONFIG_DIR_NAME } from "@earendil-works/pi-coding-agent"
import { PIPELINE_STAGE_ORDER, PIPELINE_STAGE_KEYS } from "./stage-ids"

export { PIPELINE_STAGE_ORDER, PIPELINE_STAGE_KEYS }

interface StrategySettings {
  modelStrategy?: Record<string, string>
  thinkingStrategy?: Record<string, string>
  compaction?: {
    reserveTokens?: number
    modelOverrides?: Record<string, { reserveTokens?: number }>
  }
}

/** Capacity verdict for a stage model switch: switch when ok, stay otherwise. */
export type CapacityVerdict = "ok" | "unsafe"

/**
 * Structural subset of pi's ContextUsage (extensions.md L1277). Only the
 * token count matters for capacity decisions; `null` means unknown.
 */
export interface CapacityUsage {
  tokens: number | null
}

/** Default headroom below the target window; mirrors pi's compaction reserveTokens default. */
export const DEFAULT_CAPACITY_RESERVE_TOKENS = 16_384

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
 * Decide whether a model switch is safe by actual context occupancy, not
 * theoretical window size. Unknown capacity or unknown usage is never
 * considered safe (stay on the current model instead of blindly switching).
 */
export function evaluateCapacity(
  targetWindow: number | undefined,
  usageTokens: number | null | undefined,
  reserveTokens: number = DEFAULT_CAPACITY_RESERVE_TOKENS,
): CapacityVerdict {
  if (targetWindow === undefined || targetWindow <= 0) {
    return "unsafe"
  }
  if (usageTokens === null || usageTokens === undefined) {
    return "unsafe"
  }
  return usageTokens + reserveTokens <= targetWindow ? "ok" : "unsafe"
}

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
 * user's explicit intent: lock it to the current stage and warn when the
 * chosen model cannot hold the current context (advisory only, never
 * blocked).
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
  const usage = ctx.getContextUsage?.()?.tokens
  const window = model.contextWindow
  if (window && window > 0 && usage !== null && usage !== undefined && usage + DEFAULT_CAPACITY_RESERVE_TOKENS > window) {
    notifyRouting(ctx, stageKey, `Selected model ${model.provider}/${model.id} may not hold the current context (${usage} tokens); compaction may trigger`, "warning")
  }
  notifyRouting(ctx, stageKey, `Model locked for ${stageKey}; the next stage restores automatic routing`, "info")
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
  const usageTokens = ctx.getContextUsage?.()?.tokens ?? null
  const verdict = evaluateCapacity(targetWindow, usageTokens, effectiveReserveTokens(settings, parsed))
  if (verdict !== "ok") {
    // R3 binary routing (ADR-0003): an unsafe target is a preference we
    // cannot honor — stay on the current model and keep the chain moving.
    // No pruning, no stop-and-switch-window, no pending state.
    const overWindow = typeof targetWindow === "number" && targetWindow > 0 && typeof usageTokens === "number"
    const reason = overWindow
      ? `Context usage exceeds the target window for ${stageKey}: ${parsed.provider}/${parsed.id} (usage ${usageTokens} tokens); staying on the current model, the chain continues`
      : `Target capacity unknown for ${stageKey}: ${parsed.provider}/${parsed.id}; staying on the current model, the chain continues`
    notify(reason, "warning")
    return
  }
  let switched: boolean
  beginInternalModelSwitch()
  try {
    switched = await pi.setModel(model as Parameters<ExtensionAPI["setModel"]>[0])
  }
  finally {
    endInternalModelSwitch()
  }
  if (switched) {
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

/** @internal Test-only: reset all module-level routing state. */
export function resetStageRoutingState(): void {
  manualModelOverride = null
  lastRoutedStage = undefined
  internalModelSwitchDepth = 0
}
