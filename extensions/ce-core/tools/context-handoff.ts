import { mkdir, readFile, writeFile } from "node:fs/promises"
import { existsSync } from "node:fs"
import path from "node:path"
import { normalizeSlug } from "../utils/name-utils"
import {
  handoffDir,
  latestHandoffPath,
  readState,
  resolveRepoPath,
  toRepoRelative,
  validateContextHandoff,
  writeState,
} from "../utils/handoff-validation"
import type {
  ContextHandoffRecommendedAction,
  ContextHandoffValidationCheck,
  ContextHandoffValidationProbes,
} from "../utils/handoff-validation"

export { readState, writeState } from "../utils/handoff-validation"
export type {
  ContextHandoffRecommendedAction,
  ContextHandoffValidationCheck,
  ContextHandoffValidationProbes,
} from "../utils/handoff-validation"

import { normalizeStageId } from "../utils/stage-ids"

export type ContextHealth = "good" | "watch" | "heavy" | "critical"

/** Where the effective contextHealth came from. */
export type ContextHealthSource = "measured" | "explicit" | "default"

/**
 * Measured context usage, shaped after pi's `ctx.getContextUsage()`.
 * `tokens`/`percent` are null when unknown (e.g. right after compaction).
 */
export interface ContextUsageMeasurement {
  tokens: number | null
  contextWindow: number
  percent: number | null
}

/**
 * Classify measured usage into a ContextHealth band.
 * Returns undefined when usage is unknown (tokens/percent null) — callers fall
 * back to their default instead of guessing a health level.
 * Bands: <50% good, 50–75% watch, 75–90% heavy, ≥90% critical.
 */
export function classifyContextHealth(usage: ContextUsageMeasurement): ContextHealth | undefined {
  if (usage.tokens === null || usage.percent === null) return undefined
  if (usage.percent < 50) return "good"
  if (usage.percent < 75) return "watch"
  if (usage.percent < 90) return "heavy"
  return "critical"
}

export interface ContextHandoffInput {
  operation: "save" | "load" | "latest" | "status" | "validate"
  repoRoot: string
  /** Owning pi session id; injected by the ce-core wrapper (not model-facing). */
  sessionId?: string
  currentStage?: string
  nextStage?: string
  contextHealth?: ContextHealth
  contextUsage?: ContextUsageMeasurement
  activeFiles?: string[]
  blocker?: string
  verification?: string
  artifacts?: Record<string, string | undefined>
  handoffMarkdown?: string
  handoffPath?: string
  currentTruth?: string[]
  invalidatedAssumptions?: string[]
  openDecisions?: string[]
  recentlyAccessedFiles?: string[]
  compressionRisk?: string[]
  activeRules?: string[]
}

export interface ContextStateEntry {
  sessionId?: string
  currentStage: string
  nextStage?: string
  contextHealth: ContextHealth
  contextHealthSource?: ContextHealthSource
  contextUsage?: ContextUsageMeasurement
  latestHandoffPath?: string
  latestDatedHandoffPath?: string
  activeFiles: string[]
  blocker?: string
  verification?: string
  artifacts: Record<string, string | undefined>
  currentTruth: string[]
  invalidatedAssumptions: string[]
  openDecisions: string[]
  recentlyAccessedFiles: string[]
  compressionRisk: string[]
  activeRules: string[]
  recommendNewSession: boolean
  updatedAt: string
}

export interface ContextHandoffResult {
  operation: string
  found?: boolean
  path?: string
  latestPath?: string
  currentStage?: string
  nextStage?: string
  contextHealth?: ContextHealth
  contextHealthSource?: ContextHealthSource
  contextUsage?: ContextUsageMeasurement
  activeFiles?: string[]
  blocker?: string
  verification?: string
  artifacts?: Record<string, string | undefined>
  recommendNewSession?: boolean
  handoffMarkdown?: string
  currentTruth?: string[]
  invalidatedAssumptions?: string[]
  openDecisions?: string[]
  recentlyAccessedFiles?: string[]
  compressionRisk?: string[]
  activeRules?: string[]
  updatedAt?: string
  // Validation fields
  ok?: boolean
  probes?: ContextHandoffValidationProbes
  checks?: ContextHandoffValidationCheck[]
  missing?: string[]
  warnings?: string[]
  recommendedAction?: ContextHandoffRecommendedAction
}

function stageSlug(value?: string): string {
  if (!value || value.trim().length === 0) return "unknown"
  return normalizeSlug(value)
}

function buildDatedHandoffPath(repoRoot: string, currentStage?: string, nextStage?: string): string {
  const timestamp = new Date().toISOString().replace(/[:.]/g, "-")
  const fileName = `${timestamp}-${stageSlug(currentStage)}-to-${stageSlug(nextStage)}.md`
  return path.join(handoffDir(repoRoot), fileName)
}

function computeRecommendNewSession(currentStage?: string, nextStage?: string, contextHealth: ContextHealth = "watch"): boolean {
  // Cross-phase means a real stage transition. Mid-work unit boundaries
  // ("03-work" -> "03-work（U5 起）") must NOT count: normalize both sides to
  // canonical stage ids first (PU live-run 2026-12-14 regression). Values
  // that are not stages ("Completed") stay raw so terminal transitions
  // ("05-learn" -> "Completed") remain cross-phase.
  const isCrossPhase = Boolean(
    currentStage
    && nextStage
    && (normalizeStageId(currentStage) ?? currentStage.trim()) !== (normalizeStageId(nextStage) ?? nextStage.trim())
  )
  const isHeavy = contextHealth === "heavy" || contextHealth === "critical"
  return isCrossPhase && isHeavy
}

function formatBullets(items: string[]): string {
  if (items.length === 0) return "- N/A"
  return items.map(item => `- ${item}`).join("\n")
}

function formatArtifacts(artifacts: Record<string, string | undefined>): string {
  const lines = Object.entries(artifacts)
    .filter(([, value]) => Boolean(value && value.trim().length > 0))
    .map(([key, value]) => `- ${key}: ${value}`)

  if (lines.length === 0) return "- N/A"
  return lines.join("\n")
}

function buildDefaultHandoffMarkdown(input: {
  currentStage: string
  nextStage?: string
  activeFiles: string[]
  artifacts: Record<string, string | undefined>
  blocker?: string
  verification?: string
  currentTruth: string[]
  invalidatedAssumptions: string[]
  openDecisions: string[]
  recentlyAccessedFiles: string[]
  compressionRisk: string[]
  activeRules: string[]
}): string {
  const currentTask = input.nextStage
    ? `Continue from ${input.currentStage} to ${input.nextStage}.`
    : `Continue ${input.currentStage}.`

  const hotContext = formatBullets(input.activeFiles.slice(0, 5))

  const verifiedFacts = formatBullets([
    `Current stage: ${input.currentStage}`,
    `Next stage: ${input.nextStage ?? "N/A"}`,
  ])

  const activeFiles = formatBullets(input.activeFiles.slice(0, 5))
  const artifacts = formatArtifacts(input.artifacts)
  const blocker = input.blocker ?? "N/A"
  const verification = input.verification ?? "Not run"
  const nextMinimalStep = input.nextStage ? `/skill:${input.nextStage}` : "N/A"

  return [
    "## Current Task",
    currentTask,
    "",
    "## Hot Context",
    hotContext,
    "",
    "## Current Truth",
    formatBullets(input.currentTruth),
    "",
    "## Verified Facts",
    verifiedFacts,
    "",
    "## Invalidated Assumptions",
    formatBullets(input.invalidatedAssumptions),
    "",
    "## Open Decisions",
    formatBullets(input.openDecisions),
    "",
    "## Active Files",
    activeFiles,
    "",
    "## Active Rules",
    formatBullets(input.activeRules),
    "",
    "## Recently Accessed Files",
    formatBullets(input.recentlyAccessedFiles),
    "",
    "## Artifacts",
    artifacts,
    "",
    "## Current Blocker",
    `- ${blocker}`,
    "",
    "## Verification",
    `- ${verification}`,
    "",
    "## Compression Risk",
    formatBullets(input.compressionRisk),
    "",
    "## Do Not Repeat",
    "- Do not reload full history unless the handoff lacks required evidence.",
    "",
    "## Next Minimal Step",
    `- ${nextMinimalStep}`,
    "",
  ].join("\n")
}

export function createContextHandoffTool() {
  return {
    name: "context_handoff",
    async execute(input: ContextHandoffInput): Promise<ContextHandoffResult> {
      switch (input.operation) {
        case "save":
          return save(input)
        case "load":
          return load(input)
        case "latest":
          return latest(input)
        case "status":
          return status(input)
        case "validate":
          return validateContextHandoff(input)
        default:
          throw new Error(`Unknown operation: ${input.operation}`)
      }
    },
  }
}

async function save(input: ContextHandoffInput): Promise<ContextHandoffResult> {
  const currentStage = input.currentStage ?? "unknown"
  const nextStage = input.nextStage
  const measured = input.contextUsage ? classifyContextHealth(input.contextUsage) : undefined
  const contextHealth = input.contextHealth ?? measured ?? "watch"
  const contextHealthSource: ContextHealthSource = input.contextHealth ? "explicit" : measured ? "measured" : "default"
  const contextUsage = input.contextUsage
  const activeFiles = input.activeFiles ?? []
  const blocker = input.blocker
  const verification = input.verification
  const artifacts = input.artifacts ?? {}
  const currentTruth = input.currentTruth ?? []
  const invalidatedAssumptions = input.invalidatedAssumptions ?? []
  const openDecisions = input.openDecisions ?? []
  const recentlyAccessedFiles = input.recentlyAccessedFiles?.length
    ? input.recentlyAccessedFiles
    : activeFiles.slice(0, 5)
  const compressionRisk = input.compressionRisk ?? []
  const activeRules = input.activeRules ?? []

  const handoffMarkdown = input.handoffMarkdown?.trim().length
    ? input.handoffMarkdown
    : buildDefaultHandoffMarkdown({
      currentStage,
      nextStage,
      activeFiles,
      artifacts,
      blocker,
      verification,
      currentTruth,
      invalidatedAssumptions,
      openDecisions,
      recentlyAccessedFiles,
      compressionRisk,
      activeRules,
    })

  const recommendNewSession = computeRecommendNewSession(currentStage, nextStage, contextHealth)
  const latestPath = latestHandoffPath(input.repoRoot)
  const datedPath = buildDatedHandoffPath(input.repoRoot, currentStage, nextStage)
  const relativeLatestPath = toRepoRelative(input.repoRoot, latestPath)
  const relativeDatedPath = toRepoRelative(input.repoRoot, datedPath)

  await mkdir(path.dirname(latestPath), { recursive: true })
  await writeFile(latestPath, handoffMarkdown, "utf8")
  await writeFile(datedPath, handoffMarkdown, "utf8")

  const state: ContextStateEntry = {
    sessionId: input.sessionId,
    currentStage,
    nextStage,
    contextHealth,
    contextHealthSource,
    contextUsage,
    latestHandoffPath: relativeLatestPath,
    latestDatedHandoffPath: relativeDatedPath,
    activeFiles,
    blocker,
    verification,
    artifacts,
    currentTruth,
    invalidatedAssumptions,
    openDecisions,
    recentlyAccessedFiles,
    compressionRisk,
    activeRules,
    recommendNewSession,
    updatedAt: new Date().toISOString(),
  }

  await writeState(input.repoRoot, state)

  return {
    operation: "save",
    found: true,
    path: relativeDatedPath,
    latestPath: relativeLatestPath,
    currentStage,
    nextStage,
    contextHealth,
    contextHealthSource,
    contextUsage,
    activeFiles,
    blocker,
    verification,
    artifacts,
    currentTruth,
    invalidatedAssumptions,
    openDecisions,
    recentlyAccessedFiles,
    compressionRisk,
    activeRules,
    recommendNewSession,
    updatedAt: state.updatedAt,
  }
}

async function load(input: ContextHandoffInput): Promise<ContextHandoffResult> {
  const state = await readState(input.repoRoot)
  if (!state) {
    return {
      operation: "load",
      found: false,
      contextHealth: "watch",
      recommendNewSession: false,
    }
  }

  const targetPath = input.handoffPath ?? state.latestHandoffPath ?? latestHandoffPath(input.repoRoot)
  const absoluteTargetPath = resolveRepoPath(input.repoRoot, targetPath)
  let markdown = ""
  if (existsSync(absoluteTargetPath)) {
    markdown = await readFile(absoluteTargetPath, "utf8")
  }

  return {
    operation: "load",
    found: true,
    path: targetPath,
    latestPath: state.latestHandoffPath,
    currentStage: state.currentStage,
    nextStage: state.nextStage,
    contextHealth: state.contextHealth,
    contextHealthSource: state.contextHealthSource,
    contextUsage: state.contextUsage,
    activeFiles: state.activeFiles,
    blocker: state.blocker,
    verification: state.verification,
    artifacts: state.artifacts,
    currentTruth: state.currentTruth,
    invalidatedAssumptions: state.invalidatedAssumptions,
    openDecisions: state.openDecisions,
    recentlyAccessedFiles: state.recentlyAccessedFiles,
    compressionRisk: state.compressionRisk,
    activeRules: state.activeRules,
    recommendNewSession: state.recommendNewSession,
    handoffMarkdown: markdown,
    updatedAt: state.updatedAt,
  }
}

async function latest(input: ContextHandoffInput): Promise<ContextHandoffResult> {
  const state = await readState(input.repoRoot)
  if (!state || !state.latestHandoffPath) {
    return {
      operation: "latest",
      found: false,
      contextHealth: "watch",
      recommendNewSession: false,
    }
  }

  return {
    operation: "latest",
    found: true,
    path: state.latestDatedHandoffPath,
    latestPath: state.latestHandoffPath,
    currentStage: state.currentStage,
    nextStage: state.nextStage,
    contextHealth: state.contextHealth,
    contextHealthSource: state.contextHealthSource,
    contextUsage: state.contextUsage,
    activeFiles: state.activeFiles,
    blocker: state.blocker,
    verification: state.verification,
    artifacts: state.artifacts,
    currentTruth: state.currentTruth,
    invalidatedAssumptions: state.invalidatedAssumptions,
    openDecisions: state.openDecisions,
    recentlyAccessedFiles: state.recentlyAccessedFiles,
    compressionRisk: state.compressionRisk,
    activeRules: state.activeRules,
    recommendNewSession: state.recommendNewSession,
    updatedAt: state.updatedAt,
  }
}

async function status(input: ContextHandoffInput): Promise<ContextHandoffResult> {
  const state = await readState(input.repoRoot)

  if (!state) {
    return {
      operation: "status",
      found: false,
      contextHealth: "watch",
      recommendNewSession: false,
      activeFiles: [],
      artifacts: {},
    }
  }

  return {
    operation: "status",
    found: true,
    path: state.latestDatedHandoffPath,
    latestPath: state.latestHandoffPath,
    currentStage: state.currentStage,
    nextStage: state.nextStage,
    contextHealth: state.contextHealth,
    contextHealthSource: state.contextHealthSource,
    contextUsage: state.contextUsage,
    activeFiles: state.activeFiles,
    blocker: state.blocker,
    verification: state.verification,
    artifacts: state.artifacts,
    currentTruth: state.currentTruth,
    invalidatedAssumptions: state.invalidatedAssumptions,
    openDecisions: state.openDecisions,
    recentlyAccessedFiles: state.recentlyAccessedFiles,
    compressionRisk: state.compressionRisk,
    activeRules: state.activeRules,
    recommendNewSession: state.recommendNewSession,
    updatedAt: state.updatedAt,
  }
}
