import { describe, expect, test } from "bun:test"
import { isNestedCall, patchBashResult, patchReadResult, patchToolResult, type ToolResultEventLike } from "../extensions/ce-core/tools/output-filter-hook"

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
  test("filters a direct install-shaped bash result but keeps the structured evidence", () => {
    const patch = patchBashResult(bashEvent())
    expect(patch).toBeDefined()
    const text = firstText(patch!)
    expect(text).toContain("added 800 packages in 12s")
    expect(text.length).toBeLessThan(installOutput.length / 10)
    expect((patch!.details as Record<string, unknown>).bashFilter).toMatchObject({ strategy: expect.stringContaining("install") })
    expect((patch!.details as Record<string, unknown>).fullOutputPath).toBe("/tmp/full.log")
    // 退出码与完整输出不得因替换 content 而消失
    expect(patch!.structuredContent).toEqual(structured)
  })

  test("does not filter nested calls, so codemode scripts keep exit_code and full output", () => {
    const nested = bashEvent({ parentToolCallId: "call_1/2" })
    expect(isNestedCall(nested)).toBe(true)
    expect(patchBashResult(nested)).toBeUndefined()
    expect(patchToolResult(nested)).toBeUndefined()
    expect(patchReadResult(readEvent({ parentToolCallId: "call_1/3" }))).toBeUndefined()
  })

  test("filters a direct long markdown read and keeps the structured payload", () => {
    const patch = patchReadResult(readEvent())
    expect(patch).toBeDefined()
    const text = firstText(patch!)
    expect(text.length).toBeLessThan(prose().length)
    expect(text).toContain("# Probe prose")
    expect((patch!.details as Record<string, unknown>).readFilter).toBeDefined()
    expect(patch!.structuredContent).toBe("structured-read-payload")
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
})
