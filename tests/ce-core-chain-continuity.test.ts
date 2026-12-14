import { beforeEach, describe, expect, test } from "bun:test"
import { mkdir, writeFile } from "node:fs/promises"
import path from "node:path"
import ceCoreExtension from "../extensions/ce-core/index"
import { armCompactionGuard, clearPruneCompactGuard, resetStageRoutingState } from "../extensions/ce-core/utils/stage-routing"
import { createContextHandoffTool } from "../extensions/ce-core/tools/context-handoff"
import { createSessionCheckpointTool } from "../extensions/ce-core/tools/session-checkpoint"

// Chain continuity (compact-and-continue): ce-core intercepts
// session_before_compact and provides a deterministic chain-state block as
// the compaction summary, so a mid-chain compaction never loses
// stage/unit/plan/activeRules/valve context.

type Handler = (event: any, ctx: any) => Promise<unknown>

function makeFixture() {
  const eventHandlers = new Map<string, Handler[]>()
  const notifications: Array<{ message: string, level?: string }> = []
  const repoRoot = `/tmp/pi-ce-chain-continuity-${Date.now()}-${Math.random().toString(36).slice(2)}`
  const pi = {
    registerTool() {},
    registerCommand() {},
    on(event: string, handler: Handler) {
      const handlers = eventHandlers.get(event) ?? []
      handlers.push(handler)
      eventHandlers.set(event, handlers)
    },
    async setModel() { return true },
    getThinkingLevel: () => "medium",
    setThinkingLevel() {},
  }
  const ctx = {
    cwd: repoRoot,
    mode: "tui",
    ui: { notify: (message: string, level?: string) => { notifications.push({ message, level }) } },
    modelRegistry: { find: () => undefined },
    sessionManager: { getSessionId: () => "live-session" },
  }
  return { eventHandlers, notifications, repoRoot, pi, ctx }
}

async function seedState(repoRoot: string, overrides: Record<string, unknown> = {}) {
  await mkdir(repoRoot, { recursive: true })
  const handoff = createContextHandoffTool()
  await handoff.execute({
    operation: "save",
    repoRoot,
    currentStage: "03-work",
    nextStage: "04-review",
    contextHealth: "heavy",
    activeFiles: ["docs/plans/demo-plan.md", "src/feature.ts"],
    verification: "bun test 393 pass",
    artifacts: { plan: "docs/plans/demo-plan.md", checkpoint: ".context/compound-engineering/checkpoints/demo.json" },
    currentTruth: ["U1-U3 delivered"],
    activeRules: ["TDD: RED before implementation", "stop-the-line on unexpected failure"],
    handoffMarkdown: "## Current Task\nFinish U4.\n",
    ...overrides,
  })
}

async function seedCheckpoint(repoRoot: string) {
  const checkpoint = createSessionCheckpointTool()
  await checkpoint.execute({
    operation: "save",
    repoRoot,
    planPath: "docs/plans/demo-plan.md",
    completedUnits: ["U1-crossphase-normalize", "U2-instruction-layer-purge"],
  })
}

function compactEvent(overrides: Record<string, unknown> = {}) {
  return {
    type: "session_before_compact",
    reason: "threshold",
    willRetry: false,
    preparation: {
      messagesToSummarize: [],
      firstKeptEntryId: "entry-7",
      tokensBefore: 234000,
    },
    ...overrides,
  }
}

describe("chain continuity (session_before_compact)", () => {
  beforeEach(() => {
    resetStageRoutingState()
    clearPruneCompactGuard()
  })

  test("registers the compaction handler (guard + chain-continuity serial branches)", () => {
    const { eventHandlers, pi } = makeFixture()
    ceCoreExtension(pi as never)
    const handlers = eventHandlers.get("session_before_compact") ?? []
    expect(handlers.length).toBeGreaterThanOrEqual(1)
  })

  test("valid state yields a deterministic compaction with chain state block", async () => {
    const { eventHandlers, notifications, repoRoot, pi, ctx } = makeFixture()
    ceCoreExtension(pi as never)
    await seedState(repoRoot)
    await seedCheckpoint(repoRoot)

    const handlers = eventHandlers.get("session_before_compact") ?? []
    const results = []
    for (const h of handlers) results.push(await h(compactEvent(), ctx))
    const injected = results.find(r => r && typeof r === "object" && "compaction" in (r as object)) as
      | { compaction: { summary: string, firstKeptEntryId: string, tokensBefore: number, details: { chainState: Record<string, unknown> } } }
      | undefined

    expect(injected).toBeDefined()
    expect(injected!.compaction.firstKeptEntryId).toBe("entry-7")
    expect(injected!.compaction.tokensBefore).toBe(234000)
    // Deterministic chain state content
    expect(injected!.compaction.summary).toContain("03-work")
    expect(injected!.compaction.summary).toContain("04-review")
    expect(injected!.compaction.summary).toContain("docs/plans/demo-plan.md")
    expect(injected!.compaction.summary).toContain("stop-the-line")
    expect(injected!.compaction.summary).toContain("TDD")
    // F1: unit progress from checkpoint read-back + handoff path
    expect(injected!.compaction.summary).toContain("U1-crossphase-normalize")
    expect(injected!.compaction.summary).toContain("U2-instruction-layer-purge")
    expect(injected!.compaction.summary).toContain(".context/compound-engineering/handoffs/latest.md")
    // NF-R3-1: layout anchoring — completed units render as separate bullet
    // lines under the Unit Progress heading, never glued into one line.
    const summary = injected!.compaction.summary
    const unitSection = summary.split("## Unit Progress")[1]?.split("## ")[0] ?? ""
    const unitLines = unitSection.split("\n").map(l => l.trim()).filter(Boolean)
    expect(unitLines.some(l => l === "- U1-crossphase-normalize")).toBe(true)
    expect(unitLines.some(l => l === "- U2-instruction-layer-purge")).toBe(true)
    expect(unitLines.some(l => l.includes("Completed units (2):"))).toBe(true)
    expect(unitLines.some(l => l.startsWith("- ") && l.includes("Failed unit:"))).toBe(false)
    expect(injected!.compaction.details.chainState).toMatchObject({ currentStage: "03-work", nextStage: "04-review" })
    // F1: structured unit evidence
    expect(injected!.compaction.details.chainState).toMatchObject({ completedUnits: ["U1-crossphase-normalize", "U2-instruction-layer-purge"] })
    // Visibility: replacement is reported, not silent
    expect(notifications.length).toBeGreaterThanOrEqual(1)
    expect(notifications.some(n => n.level === "info")).toBe(true)
  })

  test("mid-work unit boundary (same stage with suffix) is reflected as continuation, not a stop", async () => {
    const { eventHandlers, repoRoot, pi, ctx } = makeFixture()
    ceCoreExtension(pi as never)
    await seedState(repoRoot, { nextStage: "03-work（U5 起）" })

    const handlers = eventHandlers.get("session_before_compact") ?? []
    const results = []
    for (const h of handlers) results.push(await h(compactEvent(), ctx))
    const injected = results.find(r => r && typeof r === "object" && "compaction" in (r as object)) as
      | { compaction: { summary: string, details: { chainState: Record<string, unknown> } } }
      | undefined

    expect(injected).toBeDefined()
    expect(injected!.compaction.summary).toContain("03-work（U5 起）")
    expect(injected!.compaction.details.chainState).toMatchObject({ currentStage: "03-work", nextStage: "03-work（U5 起）" })
  })

  test("no state on disk degrades honestly (undefined → pi default summary)", async () => {
    const { eventHandlers, repoRoot, pi, ctx } = makeFixture()
    ceCoreExtension(pi as never)
    await mkdir(repoRoot, { recursive: true })

    const handlers = eventHandlers.get("session_before_compact") ?? []
    const results = await Promise.all(handlers.map(h => h(compactEvent(), ctx)))
    expect(results.every(r => r === undefined || !("compaction" in (r as object)))).toBe(true)
  })

  test("unknown currentStage degrades honestly", async () => {
    const { eventHandlers, repoRoot, pi, ctx } = makeFixture()
    ceCoreExtension(pi as never)
    await seedState(repoRoot, { currentStage: "unknown" })

    const handlers = eventHandlers.get("session_before_compact") ?? []
    const results = await Promise.all(handlers.map(h => h(compactEvent(), ctx)))
    expect(results.every(r => r === undefined || !("compaction" in (r as object)))).toBe(true)
  })

  test("active compaction guard defers (cancel wins, no injection)", async () => {
    const { eventHandlers, repoRoot, pi, ctx } = makeFixture()
    ceCoreExtension(pi as never)
    await seedState(repoRoot)
    armCompactionGuard({ provider: "anthropic", id: "claude-opus-4-1" })

    const handlers = eventHandlers.get("session_before_compact") ?? []
    // Serial call in registration order: guard branch runs first.
    const results = []
    for (const h of handlers) results.push(await h(compactEvent(), ctx))
    const guardResult = results[0]
    expect(guardResult && typeof guardResult === "object" && "cancel" in (guardResult as object)).toBe(true)
    expect(results.every(r => r === undefined || !("compaction" in (r as object)))).toBe(true)
  })

  test("F2: non-owning live session (state sessionId differs) degrades honestly", async () => {
    const { eventHandlers, repoRoot, pi, ctx } = makeFixture()
    ceCoreExtension(pi as never)
    await seedState(repoRoot, { sessionId: "other-session-9" })

    const handlers = eventHandlers.get("session_before_compact") ?? []
    const results = []
    for (const h of handlers) results.push(await h(compactEvent(), ctx))
    expect(results.every(r => r === undefined || !("compaction" in (r as object)))).toBe(true)
  })

  test("F2: state without sessionId still injects (legacy state files stay supported)", async () => {
    const { eventHandlers, repoRoot, pi, ctx } = makeFixture()
    ceCoreExtension(pi as never)
    await seedState(repoRoot, { sessionId: undefined })

    const handlers = eventHandlers.get("session_before_compact") ?? []
    const results = []
    for (const h of handlers) results.push(await h(compactEvent(), ctx))
    const injected = results.find(r => r && typeof r === "object" && "compaction" in (r as object))
    expect(injected).toBeDefined()
  })

  test("manual, threshold and overflow reasons all inject", async () => {
    const { eventHandlers, repoRoot, pi, ctx } = makeFixture()
    ceCoreExtension(pi as never)
    await seedState(repoRoot)

    const handlers = eventHandlers.get("session_before_compact") ?? []
    for (const reason of ["manual", "threshold", "overflow"]) {
      const results = []
      for (const h of handlers) results.push(await h(compactEvent({ reason }), ctx))
      const injected = results.find(r => r && typeof r === "object" && "compaction" in (r as object))
      expect(injected).toBeDefined()
    }
  })

  test("missing preparation.firstKeptEntryId degrades honestly", async () => {
    const { eventHandlers, repoRoot, pi, ctx } = makeFixture()
    ceCoreExtension(pi as never)
    await seedState(repoRoot)

    const handlers = eventHandlers.get("session_before_compact") ?? []
    const results = await Promise.all(handlers.map(h => h(compactEvent({ preparation: { messagesToSummarize: [], tokensBefore: 1000 } }), ctx)))
    expect(results.every(r => r === undefined || !("compaction" in (r as object)))).toBe(true)
  })
})
