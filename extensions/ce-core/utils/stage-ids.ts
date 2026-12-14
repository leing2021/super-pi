/**
 * Canonical pipeline stage ids shared by stage routing and the context
 * handoff tool. Kept dependency-free so both sides (and the compaction
 * chain-continuity handler) can import it without cycles.
 */
export const PIPELINE_STAGE_ORDER = [
  "01-brainstorm",
  "02-plan",
  "03-work",
  "04-review",
  "05-learn",
  "06-next",
  "07-worktree",
] as const

export const PIPELINE_STAGE_KEYS = new Set<string>(PIPELINE_STAGE_ORDER)

export type PipelineStageId = (typeof PIPELINE_STAGE_ORDER)[number]

/**
 * Normalize a free-form stage value (possibly carrying an annotation suffix,
 * e.g. "03-work（U5 起）" or "03-work (U5)") to its canonical stage id.
 * Returns undefined when the value is not a stage (e.g. "Completed",
 * "unknown") so callers can fall back to raw string comparison.
 */
export function normalizeStageId(value?: string): string | undefined {
  if (!value) return undefined
  const trimmed = value.trim()
  for (const stageId of PIPELINE_STAGE_ORDER) {
    if (trimmed === stageId) return stageId
    if (trimmed.startsWith(stageId)) {
      const next = trimmed.charAt(stageId.length)
      // Boundary guard: "03-work2" must not normalize to "03-work".
      if (!/[A-Za-z0-9-]/.test(next)) return stageId
    }
  }
  return undefined
}
