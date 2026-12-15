import { beforeEach, describe, expect, test } from "bun:test"
import { mkdir, writeFile } from "node:fs/promises"
import path from "node:path"
import ceCoreExtension from "../extensions/ce-core/index"
import { getManualModelOverride, resetStageRoutingState } from "../extensions/ce-core/utils/stage-routing"
import { createContextHandoffTool } from "../extensions/ce-core/tools/context-handoff"

// Unit 3 (stage routing prune pipeline): turn_end boundary pruning +
// session_before_compact post-hoc guard. RED state: handlers are not
// registered yet.

async function pruneFixture(opts: { usageTokens?: number } = {}) {
  const eventHandlers = new Map<string, Array<(event: any, ctx: any) => Promise<unknown>>>()
  const setModelCalls: string[] = []
  const notifications: Array<{ message: string, level?: string }> = []
  const repoRoot = `/tmp/pi-ce-prune-${Date.now()}-${Math.random().toString(36).slice(2)}`
  await mkdir(path.join(repoRoot, ".pi"), { recursive: true })
  await writeFile(
    path.join(repoRoot, ".pi", "settings.json"),
    JSON.stringify({ modelStrategy: { "03-work": "anthropic/claude-sonnet-4-20250514", "04-review": "anthropic/claude-haiku-4-20250414" } }),
    "utf8",
  )
  const handoff = createContextHandoffTool()
  const seedHandoff = () => handoff.execute({
    operation: "save",
    repoRoot,
    sessionId: "test-session-1",
    currentStage: "02-plan",
    nextStage: "03-work",
    contextHealth: "watch",
    activeFiles: ["docs/plans/demo-plan.md"],
    blocker: "N/A",
    verification: "bun test passed",
    artifacts: { plan: "docs/plans/demo-plan.md" },
    currentTruth: ["plan approved"],
    handoffMarkdown: "## Current Task\nExecute the plan.\n\n## Next Minimal Step\nRun unit 1.\n",
  })

  const branch = [
    { id: "u1", type: "message", message: { role: "user" } },
    { id: "a1", type: "message", message: { role: "assistant" } },
    { id: "t1", type: "message", message: { role: "toolResult" } },
    { id: "u2", type: "message", message: { role: "user" } },
  ]

  const pi = {
    registerTool() {},
    registerCommand() {},
    on(event: string, handler: (event: any, ctx: any) => Promise<unknown>) {
      const handlers = eventHandlers.get(event) ?? []
      handlers.push(handler)
      eventHandlers.set(event, handlers)
    },
    async setModel(model: { provider: string, id: string }) {
      setModelCalls.push(`${model.provider}/${model.id}`)
      return true
    },
    getThinkingLevel: () => "medium",
    setThinkingLevel() {},
  }
  ceCoreExtension(pi as never)

  const ctx = {
    cwd: repoRoot,
    hasUI: true,
    mode: "tui",
    model: { provider: "anthropic", id: "claude-haiku-4-20250414" },
    modelRegistry: {
      find(provider: string, id: string) {
        return { provider, id, contextWindow: 275_000 }
      },
    },
    getContextUsage: () => ({ tokens: opts.usageTokens ?? 300_000, contextWindow: 1_000_000, percent: 30 }),
    sessionManager: {
      getBranch: () => branch,
      getLeafId: () => "u2",
      getSessionId: () => "test-session-1",
    },
    ui: {
      notify(message: string, level?: string) {
        notifications.push({ message, level })
      },
    },
  }
  return { eventHandlers, setModelCalls, notifications, repoRoot, ctx, branch, seedHandoff }
}

describe("stage routing stay path via hooks (R3)", () => {
  beforeEach(() => {
    resetStageRoutingState()
  })

  test("input hook stays on the current model without blocking (no tool_call boundary)", async () => {
    const { eventHandlers, setModelCalls, ctx, notifications } = await pruneFixture({ usageTokens: 300_000 })
    const { rmSync } = await import("node:fs")
    rmSync(path.join(ctx.cwd, ".context"), { recursive: true, force: true })
    const inputHandlers = eventHandlers.get("input") ?? []
    const result = await inputHandlers[0]({ text: "/skill:03-work task", source: "interactive" }, ctx)
    expect(result).toEqual({ action: "continue" })
    expect(setModelCalls).toEqual([])
    expect(notifications.some(notification => notification.level === "warning")).toBe(true)
  })
})

describe("stage routing manual override (Unit 5)", () => {
  beforeEach(() => {
    resetStageRoutingState()
  })

  async function overrideFixture() {
    const fixture = await pruneFixture({ usageTokens: 1_000 })
    // Route 03-work (ok verdict -> switches to sonnet) and seed a prune
    // scenario afterwards by raising usage.
    const { eventHandlers, ctx, setModelCalls, notifications } = fixture
    const inputHandlers = eventHandlers.get("input") ?? []
    await inputHandlers[0]({ text: "/skill:02-plan task", source: "interactive" }, ctx)
    await fixture.seedHandoff()
    await inputHandlers[0]({ text: "/skill:03-work task", source: "interactive" }, ctx)
    return { ...fixture, inputHandlers }
  }

  test("manual model_select locks the current stage and clears on stage change", async () => {
    const { eventHandlers, setModelCalls, ctx } = await overrideFixture()
    const modelSelectHandlers = eventHandlers.get("model_select") ?? []
    expect(modelSelectHandlers.length).toBeGreaterThan(0)

    // User manually switches to a different model mid-stage. Real pi also
    // updates ctx.model on selection; the stub mirrors that.
    await modelSelectHandlers[0](
      { type: "model_select", source: "set", model: { provider: "anthropic", id: "claude-opus-4-1", contextWindow: 200_000 } },
      ctx,
    )
    ctx.model = { provider: "anthropic", id: "claude-opus-4-1" }

    // Same-stage re-entry (retry / hook re-entry) must not override it.
    const inputHandlers = eventHandlers.get("input") ?? []
    await inputHandlers[0]({ text: "/skill:03-work task", source: "interactive" }, ctx)
    const callsAfterManual = setModelCalls.length

    // Entering the next stage clears the override and restores strategy.
    await inputHandlers[0]({ text: "/skill:04-review task", source: "interactive" }, ctx)
    expect(setModelCalls.length).toBeGreaterThan(callsAfterManual)
  })

  test("restore events never record an override", async () => {
    const { eventHandlers, ctx, setModelCalls } = await overrideFixture()
    const modelSelectHandlers = eventHandlers.get("model_select") ?? []
    await modelSelectHandlers[0](
      { type: "model_select", source: "restore", model: { provider: "anthropic", id: "claude-opus-4-1", contextWindow: 200_000 } },
      ctx,
    )
    // Next same-stage routing proceeds with the strategy (no lock).
    const inputHandlers = eventHandlers.get("input") ?? []
    await inputHandlers[0]({ text: "/skill:03-work task", source: "interactive" }, ctx)
    expect(setModelCalls[setModelCalls.length - 1]).toBe("anthropic/claude-sonnet-4-20250514")
  })

  test("manual switch to a smaller model with over-limit usage warns without blocking", async () => {
    const { eventHandlers, ctx, notifications } = await pruneFixture({ usageTokens: 300_000 })
    const inputHandlers = eventHandlers.get("input") ?? []
    await inputHandlers[0]({ text: "/skill:02-plan task", source: "interactive" }, ctx)
    const modelSelectHandlers = eventHandlers.get("model_select") ?? []
    await modelSelectHandlers[0](
      { type: "model_select", source: "set", model: { provider: "anthropic", id: "claude-haiku-4-20250414", contextWindow: 200_000 } },
      ctx,
    )
    expect(notifications.some(notification => notification.level === "warning")).toBe(true)
    // No rollback: the user's explicit selection stands.
    expect(notifications.some(notification => notification.message.includes("锁定") || notification.message.includes("locked"))).toBe(true)
  })
})

describe("override vs pending prune race (live acceptance fix)", () => {
  test("a manual lock during a stage blocks re-routing for that stage", async () => {
    const fixture = await pruneFixture({ usageTokens: 1_000 })
    const { eventHandlers, ctx, setModelCalls } = fixture
    const inputHandlers = eventHandlers.get("input") ?? []
    // Already on the target model: routing is idempotent, nothing pending.
    ctx.model = { provider: "anthropic", id: "claude-sonnet-4-20250514" }
    await inputHandlers[0]({ text: "/skill:03-work task", source: "interactive" }, ctx)

    // User manually switches mid-stage (last routed stage is 03-work).
    const modelSelectHandlers = eventHandlers.get("model_select") ?? []
    await modelSelectHandlers[0](
      { type: "model_select", source: "set", model: { provider: "anthropic", id: "claude-opus-4-1", contextWindow: 200_000 } },
      ctx,
    )
    ctx.model = { provider: "anthropic", id: "claude-opus-4-1" }

    // Retry/hook re-entry: strategy routing must not override the lock.
    await inputHandlers[0]({ text: "/skill:03-work task", source: "interactive" }, ctx)
    expect(setModelCalls).toEqual([])
  })
})

describe("interference replay (R3 retirement anchor)", () => {
  beforeEach(() => {
    resetStageRoutingState()
  })

  // 2026-12-15 失效复现：路由 ok 切换武装 guard → 用户手动锁模型 →
  // 自动压缩触发 guard 回退 → 实际模型被改回，内部锁仍是手动选择。
  // R3 退役 guard 后本测试必须永久绿——任何重引入回退阀的改动都会证伪它。
  test("compaction after a manual lock keeps the user's model", async () => {
    const { eventHandlers, setModelCalls, ctx } = await pruneFixture({ usageTokens: 1_000 })
    const inputHandlers = eventHandlers.get("input") ?? []
    await inputHandlers[0]({ text: "/skill:03-work task", source: "interactive" }, ctx)
    expect(setModelCalls).toEqual(["anthropic/claude-sonnet-4-20250514"])

    // 用户手动切换：本 stage 内任何机制不得覆盖。
    const modelSelectHandlers = eventHandlers.get("model_select") ?? []
    await modelSelectHandlers[0](
      { type: "model_select", source: "set", model: { provider: "anthropic", id: "claude-opus-4-1", contextWindow: 200_000 } },
      ctx,
    )
    ctx.model = { provider: "anthropic", id: "claude-opus-4-1" }

    // 自动压缩到来：R3 后无回退阀，链在用户模型上继续（压缩归 chain-continuity）。
    const compactHandlers = eventHandlers.get("session_before_compact") ?? []
    const result = await compactHandlers[0]({ type: "session_before_compact", reason: "threshold" }, ctx)
    expect(setModelCalls).toEqual(["anthropic/claude-sonnet-4-20250514"])
    expect(ctx.model.id).toBe("claude-opus-4-1")
    expect(getManualModelOverride()?.id).toBe("claude-opus-4-1")
    // fixture 无有效 context-state：chain-continuity 诚实降级，默认摘要照跑。
    expect(result).toBeUndefined()
  })
})
