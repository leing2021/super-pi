import { describe, expect, test } from "bun:test"
import ceCoreExtension from "../extensions/ce-core/index"
import { patchToolResult, type ToolResultEventLike } from "../extensions/ce-core/tools/output-filter-hook"

// 公开安全的合成材料：install 形态命令输出（触发 bash 过滤器）与长段落 markdown（触发 read 过滤器）。
const installOutput = `${Array.from({ length: 800 }, (_, i) => `added package-${i} registry fetch progress ${i}%`).join("\n")}\nadded 800 packages in 12s\n`
const structured = { output: installOutput, truncated: false, exit_code: 0, wall_time_seconds: 0.4 }

const prose = (): string => {
  const lines: string[] = ["# Probe prose", ""]
  for (let p = 0; p < 40; p++) {
    lines.push(`## Section ${p}`)
    for (let j = 0; j < 7; j++) {
      lines.push(p === 20 && j === 4
        ? "KEYFACT_MID sits on the fifth line of a long paragraph and must stay retrievable."
        : `Body line ${j + 1} of section ${p}, long enough to push the file past the markdown threshold and past the three retained lines per paragraph.`)
    }
    lines.push("")
  }
  return lines.join("\n")
}

const bashEvent = (extra: Partial<ToolResultEventLike> = {}): ToolResultEventLike => ({
  toolName: "bash",
  input: { command: "cat install.log # npm install" },
  content: [{ type: "text", text: installOutput }],
  details: { truncation: { truncated: false }, fullOutputPath: "/tmp/full.log" },
  structuredContent: structured,
  isError: false,
  ...extra,
})

const readEvent = (extra: Partial<ToolResultEventLike> = {}): ToolResultEventLike => ({
  toolName: "read",
  input: { path: "docs/prose.md" },
  content: [{ type: "text", text: prose() }],
  details: {},
  structuredContent: "structured-read-payload",
  isError: false,
  ...extra,
})

const firstText = (patch: { content?: unknown }): string => {
  const block = Array.isArray(patch.content) ? (patch.content[0] as { text?: string } | undefined) : undefined
  return typeof block?.text === "string" ? block.text : ""
}

describe("tool_result output filter wiring", () => {
  test("filters a direct install-shaped bash result, preserves structured evidence, and includes fullOutputPath notice", () => {
    const patch = patchToolResult(bashEvent())
    expect(patch).toBeDefined()
    const text = firstText(patch!)
    expect(text).toContain("added 800 packages in 12s")
    expect(text).toContain("/tmp/full.log")
    expect(text.length).toBeLessThan(installOutput.length / 10)
    expect(patch!.details.bashFilter).toMatchObject({ strategy: expect.stringContaining("install") })
    expect(patch!.details.fullOutputPath).toBe("/tmp/full.log")
    // 退出码与完整输出不得因替换 content 而消失
    expect(patch!.structuredContent).toEqual(structured)
  })

  test("propagates fullOutputError into the filtered bash notice when temp log write failed", () => {
    const patch = patchToolResult(bashEvent({ details: { fullOutputError: "ENOSPC: no space left on device" } }))
    expect(patch).toBeDefined()
    expect(firstText(patch!)).toContain("ENOSPC: no space left on device")
  })

  test("does not filter nested calls, so codemode scripts keep exit_code and full output", () => {
    expect(patchToolResult(bashEvent({ parentToolCallId: "call_1/2" }))).toBeUndefined()
    expect(patchToolResult(readEvent({ parentToolCallId: "call_1/3" }))).toBeUndefined()
  })

  test("filters a direct long markdown read and keeps the structured payload", () => {
    const patch = patchToolResult(readEvent())
    expect(patch).toBeDefined()
    const text = firstText(patch!)
    expect(text.length).toBeLessThan(prose().length)
    expect(text).toContain("# Probe prose")
    expect(patch!.details.readFilter).toBeDefined()
    expect(patch!.structuredContent).toBe("structured-read-payload")
  })

  test("skips read filtering when content contains an image block alongside long text", () => {
    const mixed = readEvent({
      content: [
        { type: "image", data: "base64==", mimeType: "image/png" },
        { type: "text", text: prose() },
      ],
    })
    expect(patchToolResult(mixed)).toBeUndefined()
  })

  test("omits structuredContent key when undefined and preserves explicit null", () => {
    const withoutStructured = patchToolResult(bashEvent({ structuredContent: undefined }))
    expect(withoutStructured).toBeDefined()
    expect("structuredContent" in withoutStructured!).toBe(false)

    const nullStructured = patchToolResult(bashEvent({ structuredContent: null }))
    expect(nullStructured).toBeDefined()
    expect("structuredContent" in nullStructured!).toBe(true)
    expect(nullStructured!.structuredContent).toBeNull()
  })

  test("leaves error results, other tools, empty content and missing input alone", () => {
    expect(patchToolResult(bashEvent({ isError: true }))).toBeUndefined()
    expect(patchToolResult(readEvent({ isError: true }))).toBeUndefined()
    expect(patchToolResult({ ...bashEvent(), toolName: "grep" })).toBeUndefined()
    expect(patchToolResult(bashEvent({ content: [] }))).toBeUndefined()
    expect(patchToolResult(bashEvent({ input: {} }))).toBeUndefined()
    // 过滤收益不足（小输出）→ 不改动
    expect(patchToolResult(bashEvent({ content: [{ type: "text", text: "added 1 package in 1s" }] }))).toBeUndefined()
  })

  test("ceCoreExtension registers the tool_result hook and wires direct vs nested filtering", async () => {
    const handlers = new Map<string, Array<(event: unknown, ctx: unknown) => Promise<unknown> | unknown>>()
    const pi = {
      registerTool() {},
      registerCommand() {},
      on(event: string, handler: (event: unknown, ctx: unknown) => Promise<unknown> | unknown) {
        const list = handlers.get(event) ?? []
        list.push(handler)
        handlers.set(event, list)
      },
    }
    ceCoreExtension(pi as never)

    const toolResultHandlers = handlers.get("tool_result") ?? []
    expect(toolResultHandlers.length).toBe(1)
    const hook = toolResultHandlers[0]!

    const direct = await hook(bashEvent(), {}) as { content?: unknown; structuredContent?: unknown } | undefined
    expect(direct).toBeDefined()
    expect(direct!.structuredContent).toEqual(structured)
    expect(firstText(direct!)).toContain("added 800 packages in 12s")

    const nested = await hook(bashEvent({ parentToolCallId: "call_nested_1" }), {})
    expect(nested).toBeUndefined()
  })
})
