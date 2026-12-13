import { afterAll, beforeAll, beforeEach, describe, expect, spyOn, test } from "bun:test"
import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises"
import { tmpdir } from "node:os"
import path from "node:path"
import { CONFIG_DIR_NAME } from "@earendil-works/pi-coding-agent"
import ceCoreExtension from "../extensions/ce-core/index"
import { applyStageStrategies, beginInternalModelSwitch, buildFallbackBlockPayload, buildPruneBoundaryEntries, endInternalModelSwitch, estimateConservativeTokens, evaluateCapacity, evaluatePruneFit, getPendingStageRouting, isInternalModelSwitch, looksLikeFileCarrier, parseStageSkillName, resetStageRoutingState } from "../extensions/ce-core/utils/stage-routing"

const carrier = (body: string) => `<file name="/tmp/stage prompt.txt">\n${body}\n</file>\n`
let repoRoot: string

beforeAll(async () => {
  repoRoot = await mkdtemp(path.join(tmpdir(), "ce-stage-routing-"))
  await mkdir(path.join(repoRoot, CONFIG_DIR_NAME))
  await writeFile(path.join(repoRoot, CONFIG_DIR_NAME, "settings.json"), JSON.stringify({
    modelStrategy: { "03-work": "test-provider/target" },
    thinkingStrategy: { "03-work": "high" },
  }))
})

afterAll(async () => {
  await rm(repoRoot, { recursive: true, force: true })
})

beforeEach(() => {
  resetStageRoutingState()
})

function inputFixture(opts: { targetWindow?: number, usageTokens?: number | null, omitUsage?: boolean } = {}) {
  const models: string[] = []
  const thinking: string[] = []
  const notifications: Array<{ message: string, level?: string }> = []
  let input!: (event: { text: string, source: string, streamingBehavior?: string }, ctx: typeof context) => Promise<unknown>
  const context = {
    cwd: repoRoot,
    mode: "tui",
    model: { provider: "test-provider", id: "initial" },
    // Mirrors the real Model type (pi-ai types.d.ts: contextWindow is non-optional).
    modelRegistry: { find: (provider: string, id: string) => ({ provider, id, contextWindow: "targetWindow" in opts ? opts.targetWindow : 1_000_000 }) },
    // Mirrors pi ExtensionContext.getContextUsage() (extensions.md L1277).
    ...(opts.omitUsage ? {} : { getContextUsage: () => ({ tokens: "usageTokens" in opts ? opts.usageTokens : 1_000, contextWindow: 1_000_000, percent: 0.1 }) }),
    sessionManager: { getBranch: (): Array<{ type: string, message?: { role: string } }> => [] },
    ui: { notify(message: string, level?: string) { notifications.push({ message, level }) } },
  }
  ceCoreExtension({
    registerTool() {},
    registerCommand() {},
    on(event: string, handler: typeof input) {
      if (event === "input") input = handler
    },
    async setModel(model: { id: string }) { models.push(model.id); return true },
    getThinkingLevel: () => "medium",
    setThinkingLevel(level: string) { thinking.push(level) },
  } as never)
  return { input, context, models, thinking, notifications }
}

describe("stage command carrier parsing", () => {
  test("carrier parsing is opt-in (safe default rejects file carriers)", () => {
    expect(parseStageSkillName(carrier("/skill:03-work task"))).toBeNull()
  })

  test("accepts a complete single pi file carrier with a leading stage command", () => {
    expect(parseStageSkillName(carrier("/skill:03-work task"), true)).toBe("03-work")
    expect(parseStageSkillName(` \n${carrier(" \n/skill:02-plan task\n")} `, true)).toBe("02-plan")
    expect(parseStageSkillName('<file name="/tmp/p.txt">\r\n/skill:03-work task\r\n</file>', true)).toBe("03-work")
  })

  test("preserves direct commands and rejects unknown skills", () => {
    expect(parseStageSkillName(" \n/skill:03-work task")).toBe("03-work")
    expect(parseStageSkillName("/skill:unrelated task")).toBeNull()
    expect(parseStageSkillName(carrier("/skill:unrelated task"), true)).toBeNull()
  })

  test.each([
    carrier("Example:\n/skill:03-work task"),
    carrier("```text\n/skill:03-work task\n```"),
    `Read this:\n${carrier("/skill:03-work task")}`,
    `${carrier("/skill:03-work task")}extra text`,
    `${carrier("/skill:03-work task")}${carrier("reference")}`,
    carrier(carrier("/skill:03-work task")),
    carrier(`/skill:03-work task\n${carrier("reference")}`),
    '<file name="/tmp/p.txt">\n/skill:03-work task',
    '<file>\n/skill:03-work task\n</file>',
    '<file name="/tmp/p.txt">/skill:03-work task</file>',
  ])("rejects reference examples or ambiguous/malformed carriers: %s", (text) => {
    expect(parseStageSkillName(text, true)).toBeNull()
  })
})

describe("stage carrier input hook", () => {
  test("routes both model and thinking for the first wrapped user input", async () => {
    const { input, context, models, thinking } = inputFixture()
    const result = await input({ text: carrier("/skill:03-work task"), source: "interactive" }, context)
    expect(result).toEqual({ action: "continue" })
    expect(models).toEqual(["target"])
    expect(thinking).toEqual(["high"])
  })

  test("does not route a wrapped command after an earlier user message", async () => {
    const { input, context, models, thinking } = inputFixture()
    context.sessionManager.getBranch = () => [{ type: "message", message: { role: "user" } }]
    await input({ text: carrier("/skill:03-work task"), source: "interactive" }, context)
    expect(models).toEqual([])
    expect(thinking).toEqual([])
    // Explicit commands retain their existing later-input behavior.
    await input({ text: "/skill:03-work task", source: "interactive" }, context)
    expect(models).toEqual(["target"])
  })

  test("ignores non-user entries when deciding whether this is the first user input", async () => {
    const { input, context, models } = inputFixture()
    context.sessionManager.getBranch = () => [{ type: "custom" }, { type: "message", message: { role: "assistant" } }]
    await input({ text: carrier("/skill:03-work task"), source: "rpc" }, context)
    expect(models).toEqual(["target"])
  })

  test("does not route extension input or streaming steers", async () => {
    const { input, context, models, thinking } = inputFixture()
    await input({ text: carrier("/skill:03-work task"), source: "extension" }, context)
    await input({ text: carrier("/skill:03-work task"), source: "interactive", streamingBehavior: "steer" }, context)
    expect(models).toEqual([])
    expect(thinking).toEqual([])
  })

  test("already-selected targets remain idempotent", async () => {
    const { input, context, models } = inputFixture()
    context.model.id = "target"
    await input({ text: carrier("/skill:03-work task"), source: "interactive" }, context)
    expect(models).toEqual([])
  })
})

async function diagnosticFixture(settings: object) {
  const cwd = await mkdtemp(path.join(repoRoot, "notice-"))
  await mkdir(path.join(cwd, CONFIG_DIR_NAME))
  await writeFile(path.join(cwd, CONFIG_DIR_NAME, "settings.json"), JSON.stringify(settings))
  return {
    context: {
      cwd,
      mode: "print",
      model: { provider: "test-provider", id: "initial" },
      modelRegistry: { find: (provider: string, id: string): object | undefined => ({ provider, id, contextWindow: 1_000_000 }) },
      getContextUsage: () => ({ tokens: 1_000, contextWindow: 1_000_000, percent: 0.1 }),
      ui: { notify: (_message: string, _level?: string) => {} },
    },
    pi: {
      setModel: async () => true,
      getThinkingLevel: () => "medium",
      setThinkingLevel: (_level: string) => {},
    },
  }
}

async function captureRouting(fixture: Awaited<ReturnType<typeof diagnosticFixture>>) {
  const stderr = spyOn(process.stderr, "write").mockImplementation(() => true)
  const stdout = spyOn(process.stdout, "write").mockImplementation(() => true)
  const ui = spyOn(fixture.context.ui, "notify")
  try {
    await applyStageStrategies(fixture.pi as never, fixture.context, "03-work")
    return {
      stderr: stderr.mock.calls.map(([chunk]) => String(chunk)).join(""),
      stdoutCalls: stdout.mock.calls.length,
      uiCalls: [...ui.mock.calls],
    }
  } finally {
    stderr.mockRestore()
    stdout.mockRestore()
    ui.mockRestore()
  }
}

for (const mode of ["print", "json"]) {
  describe(`${mode} routing diagnostics`, () => {
    test("writes model/thinking success notices as JSON lines only to stderr", async () => {
      const fixture = await diagnosticFixture({
        modelStrategy: { "03-work": "test-provider/target" },
        thinkingStrategy: { "03-work": "high" },
      })
      fixture.context.mode = mode
      const captured = await captureRouting(fixture)
      expect(captured.stdoutCalls).toBe(0)
      expect(captured.uiCalls).toEqual([])
      expect(captured.stderr.trim().split("\n").map(line => JSON.parse(line))).toEqual([
        { source: "ce-core", event: "stage-routing", stage: "03-work", level: "info", message: "Switched model for 03-work: test-provider/target" },
        { source: "ce-core", event: "stage-routing", stage: "03-work", level: "info", message: "Switched thinking level for 03-work: high" },
      ])
    })

    test.each([
      ["invalid reference", " ", "Invalid modelStrategy for 03-work:  "],
      ["missing model", "test-provider/absent", "Model not found for 03-work: test-provider/absent"],
      ["missing API key", "test-provider/target", "No API key for 03-work: test-provider/target"],
    ])("makes %s warning observable", async (kind, reference, message) => {
      const fixture = await diagnosticFixture({ modelStrategy: { "03-work": reference } })
      fixture.context.mode = mode
      if (kind === "missing model") fixture.context.modelRegistry.find = () => undefined
      if (kind === "missing API key") fixture.pi.setModel = async () => false
      const captured = await captureRouting(fixture)
      expect(captured.stdoutCalls).toBe(0)
      expect(captured.uiCalls).toEqual([])
      expect(JSON.parse(captured.stderr)).toEqual({ source: "ce-core", event: "stage-routing", stage: "03-work", level: "warning", message })
    })

    test("escapes unknown thinking values and reports the medium fallback", async () => {
      const fixture = await diagnosticFixture({ thinkingStrategy: { "03-work": "bad\nvalue" } })
      fixture.context.mode = mode
      const captured = await captureRouting(fixture)
      expect(captured.stderr.trim().split("\n")).toHaveLength(1)
      expect(JSON.parse(captured.stderr)).toEqual({
        source: "ce-core", event: "stage-routing", stage: "03-work", level: "warning",
        message: "Unknown thinking level for 03-work: bad\nvalue, falling back to medium",
      })
      expect(captured.stdoutCalls).toBe(0)
      expect(captured.uiCalls).toEqual([])
    })

    test("no strategy or an already-selected model produces no notices", async () => {
      for (const modelStrategy of [{}, { "03-work": "test-provider/initial" }]) {
        const fixture = await diagnosticFixture({ modelStrategy })
        fixture.context.mode = mode
        const captured = await captureRouting(fixture)
        expect(captured.stderr).toBe("")
        expect(captured.stdoutCalls).toBe(0)
        expect(captured.uiCalls).toEqual([])
      }
    })
  })
}

for (const mode of ["tui", "rpc"]) {
  test(`${mode} keeps existing UI notifications without stderr output`, async () => {
    const fixture = await diagnosticFixture({ modelStrategy: { "03-work": "test-provider/target" } })
    fixture.context.mode = mode
    const captured = await captureRouting(fixture)
    expect(captured.stderr).toBe("")
    expect(captured.stdoutCalls).toBe(0)
    expect(captured.uiCalls).toEqual([["Switched model for 03-work: test-provider/target", "info"]])
  })
}


test("looksLikeFileCarrier shares the wrapper prefix check", () => {
  expect(looksLikeFileCarrier("  <file name=\"/tmp/p.txt\">")).toBe(true)
  expect(looksLikeFileCarrier("/skill:03-work")).toBe(false)
})

describe("evaluateCapacity", () => {
  test("returns ok when usage plus reserve fits the window", () => {
    expect(evaluateCapacity(275_000, 50_000, 16_384)).toBe("ok")
  })

  test("returns prune when usage plus reserve exceeds the window", () => {
    expect(evaluateCapacity(275_000, 300_000, 16_384)).toBe("prune")
  })

  test("returns fallback when the target window is unknown", () => {
    expect(evaluateCapacity(undefined, 50_000, 16_384)).toBe("fallback")
  })

  test("returns fallback when the target window is not positive", () => {
    expect(evaluateCapacity(0, 50_000, 16_384)).toBe("fallback")
  })

  test("returns fallback when usage is unknown", () => {
    expect(evaluateCapacity(275_000, null, 16_384)).toBe("fallback")
  })

  test("boundary: usage plus reserve equal to window is ok", () => {
    expect(evaluateCapacity(66_384, 50_000, 16_384)).toBe("ok")
  })

  test("boundary: one token over the window is prune", () => {
    expect(evaluateCapacity(66_383, 50_000, 16_384)).toBe("prune")
  })
})

describe("capacity-aware stage routing", () => {
  test("ok verdict switches the model as before", async () => {
    const { input, context, models } = inputFixture({ targetWindow: 275_000, usageTokens: 50_000 })
    await input({ text: "/skill:03-work task", source: "interactive" }, context)
    expect(models).toEqual(["target"])
    expect(getPendingStageRouting()).toBeNull()
  })

  test("prune verdict defers the switch; without a validated handoff it downgrades to fallback", async () => {
    // Hook-level contract: applyModelStrategy records `prune`, then
    // armPendingPruneTransition requires boundary + validated handoff.
    // This fixture has no seeded handoff, so the safe downgrade applies.
    // Prune survival with a valid handoff is covered in
    // ce-core-extension.unit3.test.ts.
    const { input, context, models, notifications } = inputFixture({ targetWindow: 275_000, usageTokens: 300_000 })
    await input({ text: "/skill:03-work task", source: "interactive" }, context)
    expect(models).toEqual([])
    // The input-hook fallback exit consumes the decision and surfaces the
    // stop guidance as a warning (no trusted handoff in this fixture).
    expect(getPendingStageRouting()).toBeNull()
    expect(notifications.some(notification => notification.level === "warning"
      && notification.message.includes("03-work"))).toBe(true)
  })

  test("fallback verdict with unknown window defers the switch", async () => {
    const { input, context, models, notifications } = inputFixture({ targetWindow: undefined, usageTokens: 50_000 })
    await input({ text: "/skill:03-work task", source: "interactive" }, context)
    expect(models).toEqual([])
    expect(getPendingStageRouting()).toBeNull()
    expect(notifications.some(notification => notification.level === "warning")).toBe(true)
  })

  test("fallback verdict with unknown usage defers the switch", async () => {
    const { input, context, models } = inputFixture({ targetWindow: 275_000, usageTokens: null })
    await input({ text: "/skill:03-work task", source: "interactive" }, context)
    expect(models).toEqual([])
    // The input-hook fallback exit consumes the decision (notify + stop
    // guidance); nothing remains pending.
    expect(getPendingStageRouting()).toBeNull()
  })

  test("missing getContextUsage counts as unknown usage", async () => {
    const { input, context, models } = inputFixture({ omitUsage: true })
    await input({ text: "/skill:03-work task", source: "interactive" }, context)
    expect(models).toEqual([])
    expect(getPendingStageRouting()).toBeNull()
  })

  test("idempotent same-model path skips evaluation and records nothing", async () => {
    const { input, context, models } = inputFixture({ targetWindow: 275_000, usageTokens: 300_000 })
    context.model.id = "target"
    await input({ text: "/skill:03-work task", source: "interactive" }, context)
    expect(models).toEqual([])
    expect(getPendingStageRouting()).toBeNull()
  })

  test("a later ok stage replaces stale pending routing from an earlier stage", async () => {
    const { input, context, notifications } = inputFixture({ targetWindow: 275_000, usageTokens: 300_000 })
    await input({ text: "/skill:03-work task", source: "interactive" }, context)
    // No seeded handoff in this fixture: the decision downgrades to the safe
    // fallback and is consumed by the input-hook exit (see test above).
    expect(notifications.some(notification => notification.level === "warning")).toBe(true)
    context.modelRegistry.find = (provider: string, id: string) => ({ provider, id, contextWindow: 1_000_000 })
    await input({ text: "/skill:04-review task", source: "interactive" }, context)
    expect(getPendingStageRouting()).toBeNull()
  })
})

type PruneBranchEntry = { id: string, message?: { role?: string } }

describe("buildPruneBoundaryEntries", () => {
  const branch: PruneBranchEntry[] = [
    { id: "u1", message: { role: "user" } },
    { id: "a1", message: { role: "assistant" } },
    { id: "t1", message: { role: "toolResult" } },
    { id: "u2", message: { role: "user" } },
    { id: "a2", message: { role: "assistant" } },
    { id: "t2", message: { role: "toolResult" } },
  ]

  test("omits complete turns before the boundary turn, keeping the first user turn", () => {
    const result = buildPruneBoundaryEntries(
      branch,
      "u2",
      { handoffPath: ".context/compound-engineering/handoffs/latest.md", stageKey: "03-work" },
    )
    expect(result.omitIds).toEqual(["a1", "t1"])
    expect(result.omitIds).not.toContain("u1")
    expect(result.omitIds).not.toContain("u2")
  })

  test("keeps the boundary turn and everything after it", () => {
    const result = buildPruneBoundaryEntries(
      branch,
      "a2",
      { handoffPath: ".context/compound-engineering/handoffs/latest.md", stageKey: "03-work" },
    )
    expect(result.omitIds).toEqual(["a1", "t1"])
  })

  test("omits nothing when the boundary is inside the first user turn", () => {
    const result = buildPruneBoundaryEntries(
      branch,
      "a1",
      { handoffPath: ".context/compound-engineering/handoffs/latest.md", stageKey: "03-work" },
    )
    expect(result.omitIds).toEqual([])
  })

  test("omits nothing when boundary is unknown or absent", () => {
    const missing = buildPruneBoundaryEntries(
      branch,
      "does-not-exist",
      { handoffPath: "h", stageKey: "03-work" },
    )
    const absent = buildPruneBoundaryEntries(
      branch,
      null,
      { handoffPath: "h", stageKey: "03-work" },
    )
    expect(missing.omitIds).toEqual([])
    expect(absent.omitIds).toEqual([])
  })

  test("entries before the first user message are never omitted", () => {
    const withPreamble: PruneBranchEntry[] = [
      { id: "meta0" },
      ...branch,
    ]
    const result = buildPruneBoundaryEntries(
      withPreamble,
      "u2",
      { handoffPath: "h", stageKey: "03-work" },
    )
    expect(result.omitIds).toEqual(["a1", "t1"])
  })

  test("custom message carries the handoff path and stage key", () => {
    const result = buildPruneBoundaryEntries(
      branch,
      "u2",
      { handoffPath: ".context/compound-engineering/handoffs/latest.md", stageKey: "03-work" },
    )
    expect(result.customMessage).toContain(".context/compound-engineering/handoffs/latest.md")
    expect(result.customMessage).toContain("03-work")
    expect(result.customMessage).toContain("Next Minimal Step")
  })

  test("omitted sets keep assistant and toolResult of the same turn together", () => {
    const result = buildPruneBoundaryEntries(
      branch,
      "u2",
      { handoffPath: "h", stageKey: "03-work" },
    )
    expect(result.omitIds).toContain("a1")
    expect(result.omitIds).toContain("t1")
    expect(result.omitIds.length % 2).toBe(0)
  })
})

describe("buildFallbackBlockPayload", () => {
  test("returns a deterministic block+terminate payload with cause and model ref", () => {
    const payload = buildFallbackBlockPayload({
      stageKey: "03-work",
      kind: "fallback",
      targetRef: { provider: "example", id: "target-model" },
      cause: "target window unknown",
    })
    expect(payload.block).toBe(true)
    expect(payload.terminate).toBe(true)
    expect(payload.reason).toContain("03-work")
    expect(payload.reason).toContain("example/target-model")
    expect(payload.reason).toContain("target window unknown")
    expect(payload.reason).toContain("stop")
  })

  test("reason points to the handoff location for continuation", () => {
    const payload = buildFallbackBlockPayload({
      stageKey: "03-work",
      kind: "fallback",
      targetRef: { provider: "example", id: "target-model" },
      cause: "handoff validation failed",
    })
    expect(payload.reason).toContain(".context/compound-engineering/handoffs/latest.md")
  })
})

describe("internal model switch marker", () => {
  test("marker survives exceptions via try/finally pairing", () => {
    expect(isInternalModelSwitch()).toBe(false)
    beginInternalModelSwitch()
    expect(isInternalModelSwitch()).toBe(true)
    try {
      throw new Error("setModel blew up")
    }
    catch {
      // swallow: the finally pairing is what matters
    }
    finally {
      endInternalModelSwitch()
    }
    expect(isInternalModelSwitch()).toBe(false)
  })

  test("nested switches require balanced end calls", () => {
    beginInternalModelSwitch()
    beginInternalModelSwitch()
    endInternalModelSwitch()
    expect(isInternalModelSwitch()).toBe(true)
    endInternalModelSwitch()
    expect(isInternalModelSwitch()).toBe(false)
  })
})

describe("evaluatePruneFit (pre-read conservative estimate)", () => {
  const bigUser = { role: "user", content: "x".repeat(400_000) } as any
  const smallUser = { role: "user", content: "short" } as any

  test("fits when kept messages stay far below the window", () => {
    expect(evaluatePruneFit([smallUser], "handoff pointer", 275_000)).toBe(true)
  })

  test("does not fit when kept messages exceed 85% of the window", () => {
    expect(evaluatePruneFit([bigUser], "handoff pointer", 275_000)).toBe(false)
  })

  test("unknown window never fits", () => {
    expect(evaluatePruneFit([smallUser], "handoff pointer", 0)).toBe(false)
  })

  test("estimateConservativeTokens takes the max of pi heuristic and JSON-length fallback", () => {
    const message = { role: "user", content: "y".repeat(1_000) } as any
    // JSON length ~1024 chars -> 0.75 ratio >= 768 tokens floor; the exact
    // heuristic value is pi-internal, so assert the conservative lower bound.
    expect(estimateConservativeTokens(message)).toBeGreaterThanOrEqual(768)
  })
})
