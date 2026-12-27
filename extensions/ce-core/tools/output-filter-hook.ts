import { filterBashOutput } from "./bash-output-filter"
import { filterReadOutput } from "./read-output-filter"

/**
 * `tool_result` 过滤接线（唯一责任点）。
 *
 * Pi 契约（docs/extensions.md · tool_result）：
 * - handler 返回的是**局部补丁**；未返回的字段保持原值。
 * - 但「替换 content 而不返回 structuredContent」会**丢掉 structuredContent**，因为它可能已不匹配。
 * - 嵌套调用（codemode 脚本里的 `tools.*`）带 `parentToolCallId`，其结果**不进 transcript**，
 *   只有脚本自身的输出会进入模型上下文。
 *
 * 由此得到两条纪律：
 * 1. 嵌套结果不过滤——过滤对模型上下文零收益，却会毁掉脚本实收的结构化值
 *    （`exit_code` / `truncated` / `full_output_path` / 完整 output）。
 * 2. 直接调用要过滤时，原样带回 `structuredContent`：模型仍只看过滤后的 content，
 *    而会话记录与程序化消费方保留完整证据（退出码、截断标记、原文路径）。
 */

/** 只读用到的事件字段（结构化窄面；SDK 事件可直接传入，测试可用合成事件） */
export interface ToolResultEventLike {
  toolName: string
  input?: unknown
  content?: unknown
  details?: unknown
  structuredContent?: unknown
  isError?: boolean
  parentToolCallId?: string
}

/** 本地镜像 JSON 值类型：避免依赖高于 peerDependencies 下限（>=0.85.0）的 SDK structuredContent 类型字段。 */
export type JsonValue =
  | null
  | boolean
  | number
  | string
  | readonly JsonValue[]
  | { [key: string]: JsonValue }

/** `tool_result` 局部补丁（结构兼容 Pi 0.85+ 与 0.99+ `ToolResultEventResult`）。 */
export interface ToolResultPatch {
  content: Array<{ type: "text"; text: string }>
  details: Record<string, unknown>
  structuredContent?: JsonValue
}

const record = (value: unknown): Record<string, unknown> | undefined =>
  value !== null && typeof value === "object" ? (value as Record<string, unknown>) : undefined

const textOf = (content: unknown): { texts: string[]; hasImage: boolean } => {
  if (!Array.isArray(content)) return { texts: [], hasImage: false }
  const blocks = content.map(record)
  return {
    texts: blocks.filter((block) => block?.type === "text").map((block) => (typeof block?.text === "string" ? block.text : "")),
    hasImage: blocks.some((block) => block?.type === "image"),
  }
}

/** 嵌套调用判据：`parentToolCallId` 在场（官方事件契约；不靠回调顺序推断） */
function isNestedCall(event: ToolResultEventLike): boolean {
  return typeof event.parentToolCallId === "string" && event.parentToolCallId !== ""
}

function patch(event: ToolResultEventLike, output: string, key: "bashFilter" | "readFilter", meta: Record<string, unknown>): ToolResultPatch {
  return {
    content: [{ type: "text", text: output }],
    details: { ...(record(event.details) ?? {}), [key]: meta },
    // 保留结构化面：模型看 content，程序化消费方（脚本/会话记录）看 structuredContent
    ...(event.structuredContent !== undefined ? { structuredContent: event.structuredContent as JsonValue } : {}),
  }
}

function patchBashResult(event: ToolResultEventLike): ToolResultPatch | undefined {
  if (event.toolName !== "bash" || isNestedCall(event)) return undefined
  const command = record(event.input)?.command
  if (typeof command !== "string" || command === "") return undefined
  const { texts } = textOf(event.content)
  if (texts.length === 0) return undefined
  const details = record(event.details)
  const fullOutputPath = details?.fullOutputPath
  const fullOutputError = details?.fullOutputError
  const result = filterBashOutput({
    command,
    output: texts.join(""),
    isError: event.isError ?? false,
    ...(typeof fullOutputPath === "string" ? { fullOutputPath } : {}),
    ...(typeof fullOutputError === "string" ? { fullOutputError } : {}),
  })
  if (!result.filtered) return undefined
  return patch(event, result.output, "bashFilter", { strategy: result.strategy, originalBytes: result.originalBytes, filteredBytes: result.filteredBytes })
}

function patchReadResult(event: ToolResultEventLike): ToolResultPatch | undefined {
  if (event.toolName !== "read" || isNestedCall(event)) return undefined
  const path = record(event.input)?.path
  if (typeof path !== "string" || path === "") return undefined
  const { texts, hasImage } = textOf(event.content)
  if (texts.length === 0) return undefined
  const result = filterReadOutput({ path, output: texts.join(""), isError: event.isError ?? false, isImage: hasImage })
  if (!result.filtered) return undefined
  return patch(event, result.output, "readFilter", { strategy: result.strategy, originalBytes: result.originalBytes, filteredBytes: result.filteredBytes })
}

/** `tool_result` 过滤单一入口：返回 `undefined` 表示不改动结果。 */
export function patchToolResult(event: ToolResultEventLike): ToolResultPatch | undefined {
  return patchBashResult(event) ?? patchReadResult(event)
}
