import { existsSync } from "node:fs"
import { mkdir, readFile, writeFile } from "node:fs/promises"
import path from "node:path"
import type {
  ContextHandoffInput,
  ContextHandoffResult,
  ContextHealth,
  ContextHealthSource,
  ContextStateEntry,
  ContextUsageMeasurement,
} from "../tools/context-handoff"

/**
 * Context-state persistence + handoff validation for the context_handoff
 * tool. Extracted from tools/context-handoff.ts (800-line budget): state
 * read/write + the validation probes live here; the tool surface
 * (save/load/latest/status) stays in the tool file. Type imports are
 * compile-time only -- no runtime cycle.
 */

export type ContextHandoffRecommendedAction = "continue" | "save_handoff" | "fill_required_context"

export interface ContextHandoffValidationCheck {
  name: string
  passed: boolean
  reason: string
}

export interface ContextHandoffValidationProbes {
  recall: boolean
  continuation: boolean
  artifact: boolean
  decision: boolean
}

export function ceDir(repoRoot: string): string {
  return path.join(repoRoot, ".context", "compound-engineering")
}

export function handoffDir(repoRoot: string): string {
  return path.join(ceDir(repoRoot), "handoffs")
}

export function stateFilePath(repoRoot: string): string {
  return path.join(ceDir(repoRoot), "context-state.json")
}

export function latestHandoffPath(repoRoot: string): string {
  return path.join(handoffDir(repoRoot), "latest.md")
}

export function resolveRepoPath(repoRoot: string, filePath: string): string {
  return path.isAbsolute(filePath) ? filePath : path.join(repoRoot, filePath)
}

function toStringArray(value: unknown): string[] {
  return Array.isArray(value) ? value.filter((item): item is string => typeof item === "string") : []
}

export function normalizeStateEntry(raw: unknown): ContextStateEntry | null {
  if (!raw || typeof raw !== "object") return null

  const state = raw as Record<string, unknown>
  const activeFiles = toStringArray(state.activeFiles)

  return {
    sessionId: typeof state.sessionId === "string" ? state.sessionId : undefined,
    currentStage: typeof state.currentStage === "string" ? state.currentStage : "unknown",
    nextStage: typeof state.nextStage === "string" ? state.nextStage : undefined,
    contextHealth: isContextHealth(state.contextHealth) ? state.contextHealth : "watch",
    contextHealthSource: isContextHealthSource(state.contextHealthSource) ? state.contextHealthSource : undefined,
    contextUsage: isContextUsageMeasurement(state.contextUsage) ? state.contextUsage : undefined,
    latestHandoffPath: typeof state.latestHandoffPath === "string" ? state.latestHandoffPath : undefined,
    latestDatedHandoffPath: typeof state.latestDatedHandoffPath === "string" ? state.latestDatedHandoffPath : undefined,
    activeFiles,
    blocker: typeof state.blocker === "string" ? state.blocker : undefined,
    verification: typeof state.verification === "string" ? state.verification : undefined,
    artifacts: isStringRecord(state.artifacts) ? state.artifacts : {},
    currentTruth: toStringArray(state.currentTruth),
    invalidatedAssumptions: toStringArray(state.invalidatedAssumptions),
    openDecisions: toStringArray(state.openDecisions),
    recentlyAccessedFiles: toStringArray(state.recentlyAccessedFiles).length > 0
      ? toStringArray(state.recentlyAccessedFiles)
      : activeFiles.slice(0, 5),
    compressionRisk: toStringArray(state.compressionRisk),
    activeRules: toStringArray(state.activeRules),
    recommendNewSession: typeof state.recommendNewSession === "boolean" ? state.recommendNewSession : false,
    updatedAt: typeof state.updatedAt === "string" ? state.updatedAt : new Date(0).toISOString(),
  }
}

function isContextHealth(value: unknown): value is ContextHealth {
  return value === "good" || value === "watch" || value === "heavy" || value === "critical"
}

function isContextHealthSource(value: unknown): value is ContextHealthSource {
  return value === "measured" || value === "explicit" || value === "default"
}

function isContextUsageMeasurement(value: unknown): value is ContextUsageMeasurement {
  if (!value || typeof value !== "object") return false
  const usage = value as Record<string, unknown>
  return typeof usage.contextWindow === "number"
    && (usage.tokens === null || typeof usage.tokens === "number")
    && (usage.percent === null || typeof usage.percent === "number")
}

function isStringRecord(value: unknown): value is Record<string, string | undefined> {
  if (!value || typeof value !== "object") return false
  return Object.values(value).every(item => item === undefined || typeof item === "string")
}

export async function readState(repoRoot: string): Promise<ContextStateEntry | null> {
  const filePath = stateFilePath(repoRoot)
  if (!existsSync(filePath)) return null

  try {
    const content = await readFile(filePath, "utf8")
    return normalizeStateEntry(JSON.parse(content))
  } catch {
    return null
  }
}

export async function writeState(repoRoot: string, state: ContextStateEntry): Promise<void> {
  const filePath = stateFilePath(repoRoot)
  await mkdir(path.dirname(filePath), { recursive: true })
  await writeFile(filePath, JSON.stringify(state, null, 2), "utf8")
}

const PLACEHOLDER_VALUES = new Set(["n/a", "na", "not run", "none", "", "-"])
const PLACEHOLDER_PREFIXES = ["- n/a", "- na", "- not run", "- none", "- "]

export function isPlaceholder(text: string): boolean {
  const trimmed = text.trim().toLowerCase()
  if (PLACEHOLDER_VALUES.has(trimmed)) return true
  for (const prefix of PLACEHOLDER_PREFIXES) {
    if (trimmed === prefix) return true
  }
  return false
}

export function toRepoRelative(repoRoot: string, filePath: string): string {
  return path.relative(repoRoot, filePath)
}

function isMeaningfulText(value?: string): boolean {
  return Boolean(value && !isPlaceholder(value))
}

export function toPublicHandoffPath(repoRoot: string, filePath: string): string {
  return path.isAbsolute(filePath) ? toRepoRelative(repoRoot, filePath) : filePath
}

export function extractSection(markdown: string, heading: string): string {
  const lines = markdown.split("\n")
  const sectionLines: string[] = []
  let inSection = false

  for (const line of lines) {
    if (line.startsWith("## ")) {
      if (inSection) break
      if (line.slice(3).trim() === heading) {
        inSection = true
      }
      continue
    }
    if (inSection) {
      sectionLines.push(line)
    }
  }

  return sectionLines.join("\n").trim()
}

export function sectionHasMeaningfulContent(markdown: string, heading: string): boolean {
  const section = extractSection(markdown, heading)
  if (!section) return false

  const lines = section.split("\n")
  for (const line of lines) {
    const trimmed = line.trim()
    if (!trimmed) continue
    if (!isPlaceholder(trimmed)) return true
  }
  return false
}

export function hasMeaningfulArray(arr: string[]): boolean {
  return arr.some(item => isMeaningfulText(item))
}

export function hasMeaningfulRecord(rec: Record<string, string | undefined>): boolean {
  return Object.values(rec).some(isMeaningfulText)
}

export function isMeaningfulStage(value?: string): boolean {
  return Boolean(value && value.trim().length > 0 && value !== "unknown" && !isPlaceholder(value))
}

export async function validateContextHandoff(input: ContextHandoffInput): Promise<ContextHandoffResult> {
  const checks: ContextHandoffValidationCheck[] = []
  const missing: string[] = []
  const warnings: string[] = []

  // Read state
  const state = await readState(input.repoRoot)
  const hasState = state !== null

  // Read markdown
  let markdown = ""
  let hasMarkdown = false
  let handoffFile = ""

  if (input.handoffPath) {
    const absolutePath = resolveRepoPath(input.repoRoot, input.handoffPath)
    if (existsSync(absolutePath)) {
      markdown = await readFile(absolutePath, "utf8")
      hasMarkdown = markdown.trim().length > 0
      handoffFile = toPublicHandoffPath(input.repoRoot, input.handoffPath)
    }
  }

  if (!hasMarkdown && state?.latestHandoffPath) {
    const absolutePath = resolveRepoPath(input.repoRoot, state.latestHandoffPath)
    if (existsSync(absolutePath)) {
      markdown = await readFile(absolutePath, "utf8")
      hasMarkdown = markdown.trim().length > 0
      handoffFile = toPublicHandoffPath(input.repoRoot, state.latestHandoffPath)
    }
  }

  if (!hasMarkdown) {
    const latestPath = latestHandoffPath(input.repoRoot)
    if (existsSync(latestPath)) {
      markdown = await readFile(latestPath, "utf8")
      hasMarkdown = markdown.trim().length > 0
      handoffFile = toRepoRelative(input.repoRoot, latestPath)
    }
  }

  const found = hasState || hasMarkdown

  checks.push({
    name: "state_exists",
    passed: hasState,
    reason: hasState ? "Found context-state.json" : "No context-state.json found",
  })

  checks.push({
    name: "handoff_exists",
    passed: hasMarkdown,
    reason: hasMarkdown ? "Found handoff markdown" : "No handoff markdown found",
  })

  // --- Recall probe ---
  const hasCurrentTruth = state ? hasMeaningfulArray(state.currentTruth) : false
  const hasCurrentStage = state ? isMeaningfulStage(state.currentStage) : false
  const hasCurrentTaskSection = hasMarkdown && sectionHasMeaningfulContent(markdown, "Current Task")

  const recallPass = hasCurrentTruth || (hasCurrentStage && (hasMarkdown || (state?.nextStage !== undefined))) || hasCurrentTaskSection

  checks.push({
    name: "recall_current_truth",
    passed: hasCurrentTruth,
    reason: hasCurrentTruth ? `Found ${state!.currentTruth.length} current truth entries` : "No current truth entries",
  })

  checks.push({
    name: "recall_current_task",
    passed: hasCurrentTaskSection,
    reason: hasCurrentTaskSection ? "Current Task section has meaningful content" : "Current Task section is missing or placeholder",
  })

  checks.push({
    name: "recall_current_stage",
    passed: hasCurrentStage,
    reason: hasCurrentStage ? `Current stage: ${state!.currentStage}` : "No meaningful current stage",
  })

  if (!recallPass) {
    missing.push("recall: current task or goal evidence")
  }

  // --- Continuation probe ---
  // Tightened: only actionable next-step evidence passes
  const hasNextStage = state ? isMeaningfulStage(state.nextStage) : false
  const hasNextMinimalStep = hasMarkdown && sectionHasMeaningfulContent(markdown, "Next Minimal Step")

  const continuationPass = hasNextMinimalStep || hasNextStage

  checks.push({
    name: "continuation_next_stage",
    passed: hasNextStage,
    reason: hasNextStage ? `Next stage: ${state!.nextStage}` : "No meaningful next stage",
  })

  checks.push({
    name: "continuation_next_minimal_step",
    passed: hasNextMinimalStep,
    reason: hasNextMinimalStep ? "Next Minimal Step has meaningful content" : "Next Minimal Step is missing or placeholder",
  })

  // Diagnostic checks (do not affect continuation pass)
  const hasBlocker = state ? Boolean(state.blocker && !isPlaceholder(state.blocker)) : false
  const hasVerification = state ? Boolean(state.verification && !isPlaceholder(state.verification)) : false
  const hasVerificationSection = hasMarkdown && sectionHasMeaningfulContent(markdown, "Verification")

  checks.push({
    name: "continuation_blocker",
    passed: hasBlocker,
    reason: hasBlocker ? `Blocker: ${state!.blocker}` : "No blocker information",
  })

  checks.push({
    name: "continuation_verification",
    passed: hasVerification || hasVerificationSection,
    reason: (hasVerification || hasVerificationSection) ? "Verification evidence present" : "No verification information",
  })

  if (!continuationPass) {
    missing.push("continuation: next minimal step or next stage evidence")
  }

  // --- Artifact probe ---
  const hasActiveFiles = state ? hasMeaningfulArray(state.activeFiles) : false
  const hasRecentlyAccessed = state ? hasMeaningfulArray(state.recentlyAccessedFiles) : false
  const hasArtifacts = state ? hasMeaningfulRecord(state.artifacts) : false
  const hasActiveFilesSection = hasMarkdown && sectionHasMeaningfulContent(markdown, "Active Files")
  const hasRecentlyAccessedSection = hasMarkdown && sectionHasMeaningfulContent(markdown, "Recently Accessed Files")
  const hasArtifactsSection = hasMarkdown && sectionHasMeaningfulContent(markdown, "Artifacts")

  const artifactPass = hasActiveFiles || hasRecentlyAccessed || hasArtifacts
    || hasActiveFilesSection || hasRecentlyAccessedSection || hasArtifactsSection

  checks.push({
    name: "artifact_active_files",
    passed: hasActiveFiles || hasActiveFilesSection,
    reason: (hasActiveFiles || hasActiveFilesSection) ? "Active files present" : "No active files",
  })

  if (!artifactPass) {
    warnings.push("artifact: active files or artifacts are missing")
  }

  // --- Decision probe ---
  const hasOpenDecisions = state ? hasMeaningfulArray(state.openDecisions) : false
  const hasInvalidatedAssumptions = state ? hasMeaningfulArray(state.invalidatedAssumptions) : false
  const hasOpenDecisionsSection = hasMarkdown && sectionHasMeaningfulContent(markdown, "Open Decisions")
  const hasInvalidatedSection = hasMarkdown && sectionHasMeaningfulContent(markdown, "Invalidated Assumptions")
  const hasCurrentTruthSection = hasMarkdown && sectionHasMeaningfulContent(markdown, "Current Truth")

  const decisionPass = hasOpenDecisions || hasInvalidatedAssumptions || hasCurrentTruth
    || hasOpenDecisionsSection || hasInvalidatedSection || hasCurrentTruthSection

  checks.push({
    name: "decision_open_decisions",
    passed: hasOpenDecisions || hasOpenDecisionsSection,
    reason: (hasOpenDecisions || hasOpenDecisionsSection) ? "Open decisions present" : "No open decisions",
  })

  if (!decisionPass) {
    warnings.push("decision: decisions or invalidated assumptions are missing")
  }

  // --- ok derivation ---
  const ok = recallPass && continuationPass

  // --- recommended action ---
  let recommendedAction: ContextHandoffRecommendedAction
  if (!found) {
    recommendedAction = "save_handoff"
  } else if (!ok) {
    recommendedAction = "fill_required_context"
  } else {
    recommendedAction = "continue"
  }

  return {
    operation: "validate",
    found,
    ok,
    path: handoffFile || undefined,
    probes: {
      recall: recallPass,
      continuation: continuationPass,
      artifact: artifactPass,
      decision: decisionPass,
    },
    checks,
    missing,
    warnings,
    recommendedAction,
    currentStage: state?.currentStage,
    nextStage: state?.nextStage,
    contextHealth: state?.contextHealth,
    updatedAt: state?.updatedAt,
  }
}
