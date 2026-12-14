import { beforeEach, describe, expect, test } from "bun:test"
import { existsSync, readFileSync, mkdirSync } from "node:fs"
import { rmSync } from "node:fs"
import path from "node:path"
import { createSessionCheckpointTool, refreshContextStateAfterCheckpoint } from "../extensions/ce-core/tools/session-checkpoint"
import { createContextHandoffTool } from "../extensions/ce-core/tools/context-handoff"

// Followup (live acceptance observation 1): mid-work compaction found no
// valid context-state while 03-work ran between handoff saves. Refresh the
// persisted chain state at each checkpoint save so the chain-state block
// stays available mid-stage.

const STATE = path.join(".context", "compound-engineering", "context-state.json")

function readStateFile(repoRoot: string): Record<string, unknown> | null {
  const p = path.join(repoRoot, STATE)
  if (!existsSync(p)) return null
  return JSON.parse(readFileSync(p, "utf8"))
}

describe("refreshContextStateAfterCheckpoint", () => {
  const repoRoot = `/tmp/pi-ce-checkpoint-refresh-${Date.now()}`

  beforeEach(() => {
    rmSync(repoRoot, { recursive: true, force: true })
    mkdirSync(repoRoot, { recursive: true })
  })

  test("creates a minimal chain state when none exists (stage available)", async () => {
    const checkpoint = createSessionCheckpointTool()
    await checkpoint.execute({
      operation: "save",
      repoRoot,
      planPath: "docs/plans/demo-plan.md",
      completedUnits: ["U1"],
    })

    await refreshContextStateAfterCheckpoint(repoRoot, {
      stage: "03-work",
      sessionId: "session-a",
      planPath: "docs/plans/demo-plan.md",
    })

    const state = readStateFile(repoRoot)
    expect(state).not.toBeNull()
    expect(state!.currentStage).toBe("03-work")
    expect(state!.sessionId).toBe("session-a")
    expect((state!.artifacts as Record<string, string>).plan).toBe("docs/plans/demo-plan.md")
    expect(state!.recommendNewSession).toBe(false)
  })

  test("refreshes currentStage and checkpoint pointer on an existing same-session state", async () => {
    const handoff = createContextHandoffTool()
    await handoff.execute({
      operation: "save",
      repoRoot,
      sessionId: "session-a",
      currentStage: "02-plan",
      nextStage: "03-work",
      contextHealth: "good",
      activeFiles: ["docs/plans/demo-plan.md"],
      artifacts: { plan: "docs/plans/demo-plan.md" },
    })

    const checkpoint = createSessionCheckpointTool()
    await checkpoint.execute({
      operation: "save",
      repoRoot,
      planPath: "docs/plans/demo-plan.md",
      completedUnits: ["U1", "U2"],
    })

    await refreshContextStateAfterCheckpoint(repoRoot, {
      stage: "03-work",
      sessionId: "session-a",
      planPath: "docs/plans/demo-plan.md",
    })

    const state = readStateFile(repoRoot)!
    expect(state.currentStage).toBe("03-work")
    expect(state.nextStage).toBe("03-work") // unchanged field stays
    expect(state.contextHealth).toBe("good") // unchanged field stays
    expect((state.artifacts as Record<string, string>).checkpoint).toContain("checkpoints/")
    expect(state.recentlyAccessedFiles).toContain("docs/plans/demo-plan.md")
  })

  test("does not touch a state owned by a different session", async () => {
    const handoff = createContextHandoffTool()
    await handoff.execute({
      operation: "save",
      repoRoot,
      sessionId: "other-session",
      currentStage: "04-review",
      nextStage: "05-learn",
      contextHealth: "watch",
      activeFiles: ["x.ts"],
      artifacts: {},
    })
    const before = readStateFile(repoRoot)

    await refreshContextStateAfterCheckpoint(repoRoot, {
      stage: "03-work",
      sessionId: "session-a",
    })

    const after = readStateFile(repoRoot)
    expect(after).toEqual(before)
  })

  test("no stage available → no refresh, no file created", async () => {
    const checkpoint = createSessionCheckpointTool()
    await checkpoint.execute({ operation: "save", repoRoot, planPath: "p.md", completedUnits: [] })

    await refreshContextStateAfterCheckpoint(repoRoot, { stage: undefined, sessionId: "session-a" })

    expect(readStateFile(repoRoot)).toBeNull()
  })

  test("state without sessionId (legacy) is refreshable by any live session", async () => {
    const handoff = createContextHandoffTool()
    await handoff.execute({
      operation: "save",
      repoRoot,
      currentStage: "03-work",
      nextStage: "04-review",
      contextHealth: "heavy",
      activeFiles: ["a.ts"],
      artifacts: {},
    })

    await refreshContextStateAfterCheckpoint(repoRoot, { stage: "03-work", sessionId: "session-b", planPath: "p.md" })

    const state = readStateFile(repoRoot)!
    expect(state.currentStage).toBe("03-work")
    expect((state.artifacts as Record<string, string>).checkpoint).toContain("checkpoints/")
  })

  test("end-to-end: checkpoint save then compaction handler sees a valid state with stage", async () => {
    const checkpoint = createSessionCheckpointTool()
    await checkpoint.execute({
      operation: "save",
      repoRoot,
      planPath: "docs/plans/demo-plan.md",
      completedUnits: ["U1-crossphase-normalize"],
    })
    await refreshContextStateAfterCheckpoint(repoRoot, { stage: "03-work", sessionId: "live", planPath: "docs/plans/demo-plan.md" })

    // handler-side precondition: readState returns a usable entry
    const { readState } = await import("../extensions/ce-core/tools/context-handoff")
    const state = await readState(repoRoot)
    expect(state?.currentStage).toBe("03-work")
    expect(state?.artifacts.plan).toBe("docs/plans/demo-plan.md")
  })
})
