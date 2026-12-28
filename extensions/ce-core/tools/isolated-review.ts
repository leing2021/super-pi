import { spawn as nodeSpawn } from "node:child_process"
import { existsSync, readFileSync, statSync, writeFileSync } from "node:fs"
import path from "node:path"
import type { AgentToolUpdateCallback } from "@earendil-works/pi-coding-agent"

export type SpawnErrorCode = "cli_not_found" | "version" | "timeout" | "child_failed"

export interface ReviewChildProcess {
  stdout: { on(event: "data", cb: (chunk: string) => void): void }
  stderr: { on(event: "data", cb: (chunk: string) => void): void }
  on(event: "exit", cb: (code: number | null) => void): void
  kill(): void
  killed: boolean
}

export type SpawnFn = (
  command: string,
  args: string[],
  options: { cwd: string },
) => ReviewChildProcess

/** Mirrors pi's `UsageRecord` (`pi.appendUsage()`, pi >= 1.8.0); defined locally so the 0.85 peer floor stays compilable. */
export interface ReviewerUsageRecord {
  kind: string
  provider: string
  model: string
  usage: ReviewerUsage
  note?: string
}

/** Usage totals for one (provider, model) pair, mirroring pi's `Usage` shape. */
export interface ReviewerUsage {
  input: number
  output: number
  cacheRead: number
  cacheWrite: number
  totalTokens: number
  cost: { input: number; output: number; cacheRead: number; cacheWrite: number; total: number }
}

/** Aggregated usage for one (provider, model) group from the reviewer session's json stream. */
export interface ReviewerUsageGroup {
  provider: string
  model: string
  usage: ReviewerUsage
}

/** Progress text pushed to the host UI while the reviewer session runs. */
export type ProgressReporter = (text: string) => void

export type VersionProbe = (command: string) => Promise<string | null>

export interface IsolatedReviewInput {
  repoRoot: string
  diffBase: string
  findingsPath: string
  promptTemplate: string
  timeoutMs?: number
  incremental?: { previousFindingsPath: string }
}

export interface IsolatedReviewDeps {
  spawnFn: SpawnFn
  probeCliVersion: VersionProbe
  /** Optional sink for reviewer usage (pi >= 1.8.0 `pi.appendUsage()`); when absent, usage is only reported in the result. */
  appendUsage?: (record: ReviewerUsageRecord) => void
}

/** Usage aggregated from the reviewer session's json stream; empty when the reviewer never ran (cli_not_found/version). */
export type IsolatedReviewResult =
  | {
      status: "completed"
      isolation: "isolated"
      findingsPath: string
      findingsWritten: true
      reviewerOutput: string
      stderrTail: string
      reviewerUsage: ReviewerUsageGroup[]
    }
  | {
      status: "degraded"
      isolation: "degraded"
      findingsPath: string
      findingsWritten: true
      spawnError: SpawnErrorCode
      reviewerError?: string
      reviewerUsage: ReviewerUsageGroup[]
    }
  | {
      status: "aborted"
      isolation: "aborted"
      findingsPath: string
      findingsWritten: boolean
      elapsedMs: number
      reviewerUsage: ReviewerUsageGroup[]
    }

/** Minimum pi CLI version required by the spawned reviewer session. */
export const MIN_PI_VERSION = { major: 0, minor: 85 }
const DEFAULT_TIMEOUT_MS = 600_000
const TIMEOUT_RETRIES = 1

interface ParsedVersion {
  major: number
  minor: number
}

function parseVersion(raw: string): ParsedVersion | null {
  const match = /^(\d+)\.(\d+)\./.exec(raw.trim())
  if (!match) return null
  return { major: Number(match[1]), minor: Number(match[2]) }
}

function meetsMinimum(version: ParsedVersion): boolean {
  if (version.major !== MIN_PI_VERSION.major) return version.major > MIN_PI_VERSION.major
  return version.minor >= MIN_PI_VERSION.minor
}

export function extractAssistantText(lines: string[]): string | null {
  let last: string | null = null
  for (const line of lines) {
    let event: { type?: string; message?: { role?: string; content?: Array<{ type?: string; text?: string }> } }
    try {
      event = JSON.parse(line)
    } catch {
      continue
    }
    if (event?.type !== "message_end" || event.message?.role !== "assistant") continue
    const text = (event.message.content ?? [])
      .filter((block) => block?.type === "text" && typeof block.text === "string")
      .map((block) => block.text)
      .join("")
    if (text.length > 0) last = text
  }
  return last
}

/**
 * Aggregate the reviewer session's model usage from its `--mode json` stream:
 * every assistant `message_end` carries `message.provider`, `message.model` and
 * `message.usage` (per-request totals), so the session cost is the sum. Grouped
 * by (provider, model) because pi's usage records are per-model.
 */
export function aggregateAssistantUsage(lines: string[]): ReviewerUsageGroup[] {
  const groups = new Map<string, ReviewerUsageGroup>()
  for (const line of lines) {
    let event: {
      type?: string
      message?: {
        role?: string
        provider?: string
        model?: string
        usage?: {
          input?: number
          output?: number
          cacheRead?: number
          cacheWrite?: number
          totalTokens?: number
          cost?: { input?: number; output?: number; cacheRead?: number; cacheWrite?: number; total?: number }
        }
      }
    }
    try {
      event = JSON.parse(line)
    } catch {
      continue
    }
    if (event?.type !== "message_end" || event.message?.role !== "assistant") continue
    const { provider, model, usage } = event.message
    if (typeof provider !== "string" || typeof model !== "string" || !usage || typeof usage !== "object") continue

    const key = `${provider}\u0000${model}`
    const group = groups.get(key) ?? {
      provider,
      model,
      usage: {
        input: 0,
        output: 0,
        cacheRead: 0,
        cacheWrite: 0,
        totalTokens: 0,
        cost: { input: 0, output: 0, cacheRead: 0, cacheWrite: 0, total: 0 },
      },
    }
    const add = (value: number | undefined): number => (typeof value === "number" && Number.isFinite(value) ? value : 0)
    group.usage.input += add(usage.input)
    group.usage.output += add(usage.output)
    group.usage.cacheRead += add(usage.cacheRead)
    group.usage.cacheWrite += add(usage.cacheWrite)
    group.usage.totalTokens += add(usage.totalTokens)
    const cost = usage.cost
    if (cost && typeof cost === "object") {
      group.usage.cost.input += add(cost.input)
      group.usage.cost.output += add(cost.output)
      group.usage.cost.cacheRead += add(cost.cacheRead)
      group.usage.cost.cacheWrite += add(cost.cacheWrite)
      group.usage.cost.total += add(cost.total)
    }
    groups.set(key, group)
  }
  return [...groups.values()]
}

export function buildReviewPrompt(input: IsolatedReviewInput): string {
  const prompt = [input.promptTemplate, `Repo root: ${input.repoRoot}`, `Diff base: ${input.diffBase}`, `Write findings to: ${input.findingsPath}`]
  if (input.incremental) {
    prompt.push(
      "This is an incremental re-review:",
      `- Previous findings: ${input.incremental.previousFindingsPath} (read first)`,
      "- Review only the fix diff against these previous findings; do not re-review the full codebase",
    )
  }
  return prompt.join("\n")
}

function degradedFindingsContent(spawnError: SpawnErrorCode, input: IsolatedReviewInput, detail?: string): string {
  return [
    "---",
    "isolation: degraded",
    `spawn_error: ${spawnError}`,
    "---",
    "",
    "# Review findings (degraded)",
    "",
    `Isolated review could not run (spawn_error: ${spawnError}${detail ? `: ${detail}` : ""}).`,
    "The main session must execute the 04-review workflow in-session instead,",
    "and keep the degraded marking in its findings output.",
    "",
    `Repo root: ${input.repoRoot}`,
    `Diff base: ${input.diffBase}`,
  ].join("\n")
}

function abortedFindingsContent(input: IsolatedReviewInput, elapsedMs: number, stderrTail: string): string {
  return [
    "---",
    "isolation: aborted",
    "---",
    "",
    "# Review findings (aborted)",
    "",
    `Isolated review was aborted after ${Math.round(elapsedMs / 1000)}s (abort signal; child killed).`,
    "The spawned reviewer was interrupted mid-run; no findings were produced.",
    "Surface this to the user — never silently re-run without a decision.",
    "",
    `Repo root: ${input.repoRoot}`,
    `Diff base: ${input.diffBase}`,
    "",
    "## Reviewer stderr tail",
    "",
    stderrTail || "(empty)",
  ].join("\n")
}

async function waitForExit(child: ReviewChildProcess, timeoutMs: number): Promise<{ timedOut: boolean; code: number | null }> {
  return new Promise((resolve) => {
    let settled = false
    const timer = setTimeout(() => {
      if (settled) return
      settled = true
      child.kill()
      resolve({ timedOut: true, code: null })
    }, timeoutMs)
    child.on("exit", (code) => {
      if (settled) return
      settled = true
      clearTimeout(timer)
      resolve({ timedOut: false, code })
    })
  })
}

const STDERR_TAIL_BYTES = 2048

function collectStderrTail(child: ReviewChildProcess): { tail: () => string } {
  let tail = ""
  child.stderr.on("data", (chunk) => {
    tail = (tail + chunk).slice(-STDERR_TAIL_BYTES)
  })
  return { tail: () => tail }
}

function collectOutput(child: ReviewChildProcess, onLine: (line: string) => void): void {
  let buffer = ""
  child.stdout.on("data", (chunk) => {
    buffer += chunk
    const lines = buffer.split("\n")
    buffer = lines.pop() ?? ""
    for (const line of lines) onLine(line)
  })
}

export const defaultSpawnFn: SpawnFn = (command, args, options) => {
  const child = nodeSpawn(command, args, { cwd: options.cwd, stdio: ["ignore", "pipe", "pipe"] })
  const wrapped: ReviewChildProcess = {
    stdout: { on: (event, cb) => child.stdout?.on(event, cb) },
    stderr: { on: (event, cb) => child.stderr?.on(event, cb) },
    // Node's exit event can precede the final JSONL/stderr chunks.
    on: (_event, cb) => child.on("close", cb),
    kill: () => child.kill(),
    killed: child.killed ?? false,
  }
  return wrapped
}

export const defaultVersionProbe: VersionProbe = async (command) => {
  const child = defaultSpawnFn(command, ["--version"], { cwd: process.cwd() })
  let output = ""
  child.stdout.on("data", (chunk) => {
    output += chunk
  })
  const { code } = await waitForExit(child, 5_000)
  if (code !== 0) return null
  return output.trim() || null
}

function wrapSpawnError(error: unknown): SpawnErrorCode | null {
  if (error && typeof error === "object" && (error as NodeJS.ErrnoException).code === "ENOENT") {
    return "cli_not_found"
  }
  return null
}

function promptArgs(prompt: string): string[] {
  return ["--mode", "json", "--no-session", "-p", prompt]
}

/** Single-line preview of an assistant message_end event, or null if the line is not one. */
export function assistantProgressPreview(line: string, maxChars = 120): string | null {
  let event: { type?: string; message?: { role?: string; content?: Array<{ type?: string; text?: string }> } }
  try {
    event = JSON.parse(line)
  } catch {
    return null
  }
  if (event?.type !== "message_end" || event.message?.role !== "assistant") return null
  const text = (event.message.content ?? [])
    .filter((block) => block?.type === "text" && typeof block.text === "string")
    .map((block) => block.text)
    .join("")
  if (text.length === 0) return null
  const flat = text.replace(/\s+/g, " ").trim()
  return flat.length <= maxChars ? flat : flat.slice(0, maxChars - 1) + "…"
}

/**
 * Single-line preview of a tool_execution event from the reviewer's JSON stream.
 * Without this, long tool-only stretches (reading diff, rg, reading rules) emit
 * zero progress and the host UI appears frozen.
 */
export function toolExecutionPreview(line: string, maxChars = 120): string | null {
  let event: { type?: string; toolName?: string; args?: unknown; isError?: boolean }
  try {
    event = JSON.parse(line)
  } catch {
    return null
  }
  if (!event || typeof event.toolName !== "string") return null
  if (event.type === "tool_execution_start") {
    return `tool ${event.toolName}: ${summarizeToolArgs(event.args, maxChars)}`
  }
  if (event.type === "tool_execution_end" && event.isError === true) {
    return `tool ${event.toolName} failed`
  }
  return null
}

const TOOL_ARG_KEYS = ["file_path", "path", "command", "query", "pattern", "url", "skill"] as const

function summarizeToolArgs(args: unknown, maxChars: number): string {
  if (args && typeof args === "object") {
    const record = args as Record<string, unknown>
    const key = TOOL_ARG_KEYS.find((k) => typeof record[k] === "string" && (record[k] as string).length > 0)
    if (key) return truncateProgressText(record[key] as string, maxChars)
  }
  return truncateProgressText(JSON.stringify(args ?? {}), maxChars)
}

function truncateProgressText(text: string, maxChars: number): string {
  const flat = text.replace(/\s+/g, " ").trim()
  return flat.length <= maxChars ? flat : flat.slice(0, maxChars - 1) + "…"
}

// JSON mode can exit 0 on provider errors. Only the last assistant turn
// counts after automatic retries. Never copy raw provider payloads into findings.
function missingFindingsReason(lines: string[]): string {
  for (let i = lines.length - 1; i >= 0; i--) {
    let event: { type?: string; message?: { role?: string; stopReason?: string; errorMessage?: unknown } }
    try {
      event = JSON.parse(lines[i])
    } catch {
      continue // Ignore non-JSON CLI noise, as in aggregateAssistantUsage.
    }
    if (event?.type !== "message_end" || event.message?.role !== "assistant") continue
    const { stopReason, errorMessage } = event.message
    if (stopReason === "aborted") return "reviewer-aborted"
    if (stopReason !== "error") return "missing-findings"
    const status = typeof errorMessage === "string" && /(?:^|\.\s+|\bHTTP\s+)([45]\d{2})(?=[:\s]|$)/i.exec(errorMessage)
    return status ? `reviewer-error (${status[1]})` : "reviewer-error"
  }
  return "reviewer-silent-exit"
}

async function runOnce(
  input: IsolatedReviewInput,
  deps: IsolatedReviewDeps,
  signal: AbortSignal | undefined,
  timeoutMs: number,
  onProgress?: ProgressReporter,
): Promise<{ outcome: "completed" | "timeout" | "enoent" | "child_failed" | "aborted"; output: string | null; stderrTail: string; reviewerError?: string; usage: ReviewerUsageGroup[] }> {
  const prompt = buildReviewPrompt(input)
  let child: ReviewChildProcess
  try {
    child = deps.spawnFn("pi", promptArgs(prompt), { cwd: input.repoRoot })
  } catch (error) {
    if (wrapSpawnError(error)) return { outcome: "enoent", output: null, stderrTail: "", usage: [] }
    throw error
  }
  onProgress?.("[isolated_review] reviewer spawned (fresh pi session); typical run 2-5 min")
  const lines: string[] = []
  const stderr = collectStderrTail(child)
  collectOutput(child, (line) => {
    lines.push(line)
    const preview = assistantProgressPreview(line) ?? toolExecutionPreview(line)
    if (preview) onProgress?.(`[isolated_review] ${preview}`)
  })
  const onAbort = () => child.kill()
  signal?.addEventListener("abort", onAbort)
  try {
    const { timedOut, code } = await waitForExit(child, timeoutMs)
    const usage = aggregateAssistantUsage(lines)
    if (signal?.aborted) return { outcome: "aborted", output: null, stderrTail: stderr.tail(), usage }
    if (timedOut) return { outcome: "timeout", output: null, stderrTail: stderr.tail(), usage }
    if (code !== 0) return { outcome: "child_failed", output: null, stderrTail: `exited with code ${code}\n${stderr.tail()}`, usage }
    const findings = statSync(input.findingsPath, { throwIfNoEntry: false })
    if (!findings?.isFile() || findings.size === 0) {
      return { outcome: "child_failed", output: null, stderrTail: stderr.tail(), reviewerError: missingFindingsReason(lines), usage }
    }
    return { outcome: "completed", output: extractAssistantText(lines), stderrTail: stderr.tail(), usage }
  } finally {
    signal?.removeEventListener("abort", onAbort)
  }
}

export async function runIsolatedReview(
  input: IsolatedReviewInput,
  deps?: Partial<IsolatedReviewDeps>,
  signal?: AbortSignal,
  onProgress?: ProgressReporter,
): Promise<IsolatedReviewResult> {
  const resolvedDeps: IsolatedReviewDeps = {
    spawnFn: deps?.spawnFn ?? defaultSpawnFn,
    probeCliVersion: deps?.probeCliVersion ?? defaultVersionProbe,
  }
  const timeoutMs = input.timeoutMs ?? DEFAULT_TIMEOUT_MS
  const startedAt = Date.now()

  const version = await resolvedDeps.probeCliVersion("pi")
  if (version === null) {
    writeFileSync(input.findingsPath, degradedFindingsContent("cli_not_found", input))
    return { status: "degraded", isolation: "degraded", findingsPath: input.findingsPath, findingsWritten: true, spawnError: "cli_not_found", reviewerUsage: [] }
  }
  const parsed = parseVersion(version)
  if (!parsed || !meetsMinimum(parsed)) {
    writeFileSync(input.findingsPath, degradedFindingsContent("version", input))
    return { status: "degraded", isolation: "degraded", findingsPath: input.findingsPath, findingsWritten: true, spawnError: "version", reviewerUsage: [] }
  }

  let lastStderrTail = ""
  // Usage accumulates across timeout retries: every attempt's tokens were really spent.
  const totalUsage: ReviewerUsageGroup[] = []
  for (let attempt = 0; attempt <= TIMEOUT_RETRIES; attempt++) {
    const { outcome, output, stderrTail, reviewerError, usage } = await runOnce(input, resolvedDeps, signal, timeoutMs, onProgress)
    for (const group of usage) totalUsage.push(group)
    if (outcome !== "timeout") lastStderrTail = stderrTail
    if (outcome === "aborted") {
      const elapsedMs = Date.now() - startedAt
      writeFileSync(input.findingsPath, abortedFindingsContent(input, elapsedMs, stderrTail))
      return { status: "aborted", isolation: "aborted", findingsPath: input.findingsPath, findingsWritten: true, elapsedMs, reviewerUsage: totalUsage }
    }
    if (outcome === "enoent") {
      writeFileSync(input.findingsPath, degradedFindingsContent("cli_not_found", input))
      return { status: "degraded", isolation: "degraded", findingsPath: input.findingsPath, findingsWritten: true, spawnError: "cli_not_found", reviewerUsage: totalUsage }
    }
    if (outcome === "child_failed") {
      writeFileSync(input.findingsPath, degradedFindingsContent("child_failed", input, reviewerError ?? stderrTail))
      return { status: "degraded", isolation: "degraded", findingsPath: input.findingsPath, findingsWritten: true, spawnError: "child_failed", reviewerError, reviewerUsage: totalUsage }
    }
    if (outcome === "timeout") {
      lastStderrTail = stderrTail
      continue
    }
    return {
      status: "completed",
      isolation: "isolated",
      findingsPath: input.findingsPath,
      findingsWritten: true,
      reviewerOutput: output ?? "",
      stderrTail,
      reviewerUsage: totalUsage,
    }
  }

  writeFileSync(input.findingsPath, degradedFindingsContent("timeout", input, lastStderrTail || undefined))
  return { status: "degraded", isolation: "degraded", findingsPath: input.findingsPath, findingsWritten: true, spawnError: "timeout", reviewerUsage: totalUsage }
}

export function degradedSummary(result: IsolatedReviewResult): string {
  if (result.status !== "degraded") return ""
  const detail = result.reviewerError ? `: ${result.reviewerError}` : ""
  return `isolated_review degraded (${result.spawnError}${detail}); findings at ${path.resolve(result.findingsPath)}; run 04-review in-session`
}

const FALLBACK_PROMPT = [
  "You are an isolated code reviewer spawned in a fresh session.",
  "Constraints: review only — do NOT fix code; write findings to the path given below; do NOT chain into 05-learn or any other skill.",
].join("\n")

export const DEFAULT_PROMPT_ASSET_RELATIVE_PATH = "skills/04-review/assets/isolated-reviewer-prompt.md"

/** Packaged asset location resolved relative to THIS module, not repoRoot:
 * super-pi ships as an npm package, so `skills/` only exists inside the package
 * install dir. Resolving against the consumer's repoRoot would always miss and
 * silently collapse the reviewer to the 2-line fallback (review round-1 HIGH-1). */
const PACKAGED_PROMPT_ASSET = path.resolve(
  import.meta.dirname,
  "../../../",
  DEFAULT_PROMPT_ASSET_RELATIVE_PATH,
)

export interface PromptTemplate {
  template: string
  source: "asset" | "override" | "fallback"
}

export function loadPromptTemplate(repoRoot: string, promptPath?: string): PromptTemplate {
  if (promptPath) {
    // Relative prompt paths resolve against repoRoot (the review target), not cwd
    const resolved = path.isAbsolute(promptPath) ? promptPath : path.resolve(repoRoot, promptPath)
    if (existsSync(resolved)) return { template: readFileSync(resolved, "utf8"), source: "override" }
    return { template: FALLBACK_PROMPT, source: "fallback" }
  }
  if (existsSync(PACKAGED_PROMPT_ASSET)) {
    return { template: readFileSync(PACKAGED_PROMPT_ASSET, "utf8"), source: "asset" }
  }
  return { template: FALLBACK_PROMPT, source: "fallback" }
}

export interface IsolatedReviewToolInput {
  repoRoot: string
  diffBase: string
  findingsPath: string
  promptPath?: string
  incrementalPreviousFindingsPath?: string
  timeoutMs?: number
}

export function createIsolatedReviewTool(deps?: Partial<IsolatedReviewDeps>) {
  return {
    name: "isolated_review" as const,
    async execute(
      input: IsolatedReviewToolInput,
      signal?: AbortSignal,
      onUpdate?: AgentToolUpdateCallback<unknown>,
    ): Promise<IsolatedReviewResult & { summary: string; promptSource: string }> {
      const prompt = loadPromptTemplate(input.repoRoot, input.promptPath)
      const onProgress: ProgressReporter | undefined = onUpdate
        ? (text) => onUpdate({ content: [{ type: "text", text }], details: {} })
        : undefined
      const result = await runIsolatedReview(
        {
          repoRoot: input.repoRoot,
          diffBase: input.diffBase,
          findingsPath: input.findingsPath,
          promptTemplate: prompt.template,
          timeoutMs: input.timeoutMs,
          incremental: input.incrementalPreviousFindingsPath
            ? { previousFindingsPath: input.incrementalPreviousFindingsPath }
            : undefined,
        },
        deps,
        signal,
        onProgress,
      )
      // Record the reviewer's usage into the host session's footer/session
      // stats (pi >= 1.8.0 `pi.appendUsage()`); when the sink is absent
      // (older pi, or tests), usage is still reported in the result.
      for (const group of result.reviewerUsage) {
        deps?.appendUsage?.({ kind: "isolated_review", provider: group.provider, model: group.model, usage: group.usage, note: "04-review" })
      }
      const summary =
        result.status === "completed"
          ? `isolated review completed (prompt: ${prompt.source}); findings at ${result.findingsPath} (written: ${result.findingsWritten})`
          : result.status === "aborted"
            ? `isolated review aborted after ${Math.round(result.elapsedMs / 1000)}s (abort signal); evidence at ${result.findingsPath}`
            : degradedSummary(result)
      return { ...result, summary, promptSource: prompt.source }
    },
  }
}
