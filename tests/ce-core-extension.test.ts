import { describe, expect, test } from "bun:test"
import path from "node:path"
import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises"
import { tmpdir } from "node:os"
import { createIsolatedReviewTool } from "../extensions/ce-core/tools/isolated-review"
import { readFileSync } from "node:fs"
import { visibleWidth } from "@earendil-works/pi-tui"
import ceCoreExtension, { COMPACTION_FOCUS_INSTRUCTIONS } from "../extensions/ce-core/index"
import {
  getBrainstormArtifactPath,
  getPlanArtifactPath,
  getSolutionArtifactPath,
  getRunArtifactPath,
} from "../extensions/ce-core/utils/artifact-paths"
import { createArtifactHelperTool } from "../extensions/ce-core/tools/artifact-helper"
import {
  createAskUserQuestionTool,
  normalizeQuestionOptions,
  toOptionDisplayLabel,
} from "../extensions/ce-core/tools/ask-user-question"
import { AskUserQuestionSelector, createAskUserQuestionCustomFactory } from "../extensions/ce-core/tools/ask-user-question-ui"
import { createWorkflowStateTool } from "../extensions/ce-core/tools/workflow-state"
import { createWorktreeManagerTool } from "../extensions/ce-core/tools/worktree-manager"
import { createReviewRouterTool } from "../extensions/ce-core/tools/review-router"
import { createSessionCheckpointTool } from "../extensions/ce-core/tools/session-checkpoint"
import { createTaskSplitterTool } from "../extensions/ce-core/tools/task-splitter"
import { createBrainstormDialogTool } from "../extensions/ce-core/tools/brainstorm-dialog"
import { createPlanDiffTool } from "../extensions/ce-core/tools/plan-diff"
import { createSessionHistoryTool } from "../extensions/ce-core/tools/session-history"
import { normalizeSlug } from "../extensions/ce-core/utils/name-utils"

describe("artifact paths", () => {
  const repoRoot = "/tmp/pi-ce-repo"

  test("builds the brainstorm artifact path", () => {
    expect(getBrainstormArtifactPath(repoRoot, "2026-04-17", "Pi CE Package")).toBe(
      path.join(repoRoot, "docs", "brainstorms", "2026-04-17-pi-ce-package-requirements.md"),
    )
  })

  test("builds the plan artifact path", () => {
    expect(getPlanArtifactPath(repoRoot, "2026-04-17", "Pi CE Package")).toBe(
      path.join(repoRoot, "docs", "plans", "2026-04-17-pi-ce-package-plan.md"),
    )
  })

  test("builds the solution artifact path by category", () => {
    expect(getSolutionArtifactPath(repoRoot, "workflow", "package bootstrap", "2026-04-17")).toBe(
      path.join(repoRoot, "docs", "solutions", "workflow", "2026-04-17-package-bootstrap.md"),
    )
  })

  test("builds the run artifact path", () => {
    expect(getRunArtifactPath(repoRoot, "ce-review", "run-001")).toBe(
      path.join(repoRoot, ".context", "compound-engineering", "ce-review", "run-001"),
    )
  })
})

describe("slug normalization", () => {
  test("normalizes mixed-case and punctuation-heavy labels", () => {
    expect(normalizeSlug("Pi CE: Package! Design")).toBe("pi-ce-package-design")
  })

  test("collapses repeated separators and trims edges", () => {
    expect(normalizeSlug("---Brainstorm___Plan---")).toBe("brainstorm-plan")
  })
})

describe("artifact_helper", () => {
  test("suggests a brainstorm artifact path", async () => {
    const tool = createArtifactHelperTool()
    const result = await tool.execute({
      repoRoot: "/tmp/pi-ce-repo",
      artifactType: "brainstorm",
      date: "2026-04-17",
      topic: "Pi CE Package",
    })

    expect(result.path).toBe(
      "/tmp/pi-ce-repo/docs/brainstorms/2026-04-17-pi-ce-package-requirements.md",
    )
    expect(result.createdDirectories).toEqual([])
  })

  test("creates missing directories for a solution artifact", async () => {
    const repoRoot = "/tmp/pi-ce-artifact-helper"
    const tool = createArtifactHelperTool()

    const result = await tool.execute({
      repoRoot,
      artifactType: "solution",
      date: "2026-04-17",
      topic: "Package Bootstrap",
      category: "workflow",
      ensureDir: true,
    })

    expect(result.path).toBe(
      "/tmp/pi-ce-artifact-helper/docs/solutions/workflow/2026-04-17-package-bootstrap.md",
    )
    expect(result.createdDirectories).toContain(
      "/tmp/pi-ce-artifact-helper/docs/solutions/workflow",
    )
  })

  test("creates the run artifact directory when ensureDir is true", async () => {
    const repoRoot = "/tmp/pi-ce-run-artifact"
    const tool = createArtifactHelperTool()

    const result = await tool.execute({
      repoRoot,
      artifactType: "run",
      skillName: "ce-review",
      runId: "run-001",
      ensureDir: true,
    })

    expect(result.path).toBe(
      "/tmp/pi-ce-run-artifact/.context/compound-engineering/ce-review/run-001",
    )
    expect(result.createdDirectories).toContain(
      "/tmp/pi-ce-run-artifact/.context/compound-engineering/ce-review",
    )
  })

  test("does not create directories when ensureDir is false or absent", async () => {
    const tool = createArtifactHelperTool()

    const result = await tool.execute({
      repoRoot: "/tmp/pi-ce-no-dir",
      artifactType: "brainstorm",
      date: "2026-04-17",
      topic: "Test",
      ensureDir: false,
    })

    expect(result.path).toBe(
      "/tmp/pi-ce-no-dir/docs/brainstorms/2026-04-17-test-requirements.md",
    )
    expect(result.createdDirectories).toEqual([])
  })
})

describe("ask_user_question", () => {
  test("supports free input mode", async () => {
    const tool = createAskUserQuestionTool()
    const result = await tool.execute(
      { question: "What should we build?" },
      {
        input: async () => "Plan workflow",
        select: async () => null,
      },
    )

    expect(result.answer).toBe("Plan workflow")
    expect(result.mode).toBe("input")
  })

  test("supports fixed-options mode without custom", async () => {
    const tool = createAskUserQuestionTool()
    const result = await tool.execute(
      { question: "Choose next step", options: ["brainstorm", "plan"], allowCustom: false },
      {
        input: async () => null,
        select: async () => "plan",
      },
    )

    expect(result.answer).toBe("plan")
    expect(result.mode).toBe("select")
  })

  test("defaults to allowing custom answers when options are provided", async () => {
    const tool = createAskUserQuestionTool()
    const result = await tool.execute(
      { question: "Choose next step", options: ["brainstorm", "plan"] },
      {
        input: async () => "compound",
        select: async () => "Other",
      },
    )

    expect(result.answer).toBe("compound")
    expect(result.mode).toBe("custom")
  })

  test("normalizes long multi-line option to a single short display label", async () => {
    const tool = createAskUserQuestionTool()
    const longOption = "Option A: DashScope text-embedding-v3\nThis is a very long description that explains tradeoffs."
    const seenOptions: string[] = []

    const result = await tool.execute(
      { question: "Pick embedding model", options: [longOption, "plan"], allowCustom: false },
      {
        input: async () => null,
        select: async (_q, options) => {
          seenOptions.push(...options)
          return options[0]
        },
      },
    )

    expect(seenOptions[0]).toBe("Option A: DashScope text-embedding-v3")
    expect(seenOptions.every((o) => !o.includes("\n"))).toBe(true)
    expect(result.answer).toBe(longOption)
    expect(result.mode).toBe("select")
  })

  test("preserves original full option when display label is truncated (ui.maxLabelWidth set)", async () => {
    const tool = createAskUserQuestionTool()
    const longSingleLine = "A".repeat(200)

    const result = await tool.execute(
      { question: "Pick", options: [longSingleLine], allowCustom: false },
      {
        input: async () => null,
        select: async (_q, options) => options[0],
        maxLabelWidth: 60,
      },
    )

    expect(result.answer).toBe(longSingleLine)
  })

  test("ui adapter without maxLabelWidth (custom scrollable UI) receives the full untruncated label", async () => {
    const tool = createAskUserQuestionTool()
    const longOption = "B".repeat(200)
    let seen: string[] = []

    await tool.execute(
      { question: "Pick", options: [longOption], allowCustom: false },
      {
        input: async () => null,
        select: async (_q, options) => {
          seen = options
          return options[0]
        },
      },
    )

    expect(seen[0]).toBe(longOption)
  })

  test("ui adapter with maxLabelWidth (built-in select fallback) receives truncated labels", async () => {
    const tool = createAskUserQuestionTool()
    const longOption = "C".repeat(200)
    let seen: string[] = []

    const result = await tool.execute(
      { question: "Pick", options: [longOption], allowCustom: false },
      {
        input: async () => null,
        select: async (_q, options) => {
          seen = options
          return options[0]
        },
        maxLabelWidth: 60,
      },
    )

    expect(seen[0].length).toBeLessThanOrEqual(61) // 60 cols + ellipsis (ASCII)
    expect(result.answer).toBe(longOption) // full text still mapped back
  })

  test("disambiguates duplicate display labels without losing original answer", async () => {
    const tool = createAskUserQuestionTool()
    const options = [
      "Same prefix\nfirst detail",
      "Same prefix\nsecond detail",
      "Same prefix\nthird detail",
    ]
    let pickedLabel: string | null = null

    const result = await tool.execute(
      { question: "Pick", options, allowCustom: false },
      {
        input: async () => null,
        select: async (_q, displayOptions) => {
          pickedLabel = displayOptions[2]
          return displayOptions[2]
        },
      },
    )

    // The chosen display label maps back to the third original option.
    expect(result.answer).toBe(options[2])
    // Display labels must be unique so the selector is unambiguous.
    expect(pickedLabel).not.toBeNull()
  })

  test("does not collide when a user option textually equals the custom sentinel", async () => {
    const tool = createAskUserQuestionTool()

    const result = await tool.execute(
      { question: "Pick", options: ["Other"], allowCustom: true },
      {
        input: async () => "my custom text",
        select: async (_q, displayOptions) => {
          // The custom sentinel must remain distinguishable from the user's "Other" option.
          expect(displayOptions.filter((o) => o === "Other").length).toBe(1)
          // The appended custom option must not equal the bare sentinel.
          const customEntry = displayOptions[displayOptions.length - 1]
          expect(customEntry).not.toBe("Other")
          return customEntry
        },
      },
    )

    expect(result.answer).toBe("my custom text")
    expect(result.mode).toBe("custom")
  })

  test("normalizeQuestionOptions keeps iterating until labels are unique even when option text already ends in (#n)", () => {
    // Pathological input: the second option's own text already matches the
    // disambiguation suffix the first pass would generate. A single-retry
    // guard would let the fourth "X" reuse a label and hide an option.
    const options = ["X", "X (#2)", "X (#2) (#2)", "X"]
    const labelToOriginal = normalizeQuestionOptions(options)

    // Every label must be unique.
    const labels = [...labelToOriginal.keys()]
    expect(new Set(labels).size).toBe(labels.length)

    // Every original option must be reachable from exactly one label.
    const originals = [...labelToOriginal.values()]
    expect(originals.sort()).toEqual([...options].sort())

    // No display label may collide with an unrelated original's suffix form.
    expect(labels.filter((l) => l === "X (#2)").length).toBe(1)
  })

  test("toOptionDisplayLabel strips control characters that corrupt terminal rendering", () => {
    // Regression 2026-12-15: an LLM-generated label containing embedded \r
    // rewound the terminal cursor and overwrote the line start, so the option
    // displayed truncated/garbled (observed live in a real selector). \n was
    // already handled by the first-line split; other controls passed through.
    expect(toOptionDisplayLabel("发v0\r\r.51\r\r.1")).toBe("发v0.51.1")

    // ESC starts ANSI sequences; payload chars stay visible but inert.
    expect(toOptionDisplayLabel("\u001B[31mred\u001B[0m")).toBe("[31mred[0m")

    // Backspace, bell, DEL, C1 controls.
    expect(toOptionDisplayLabel("a\bb")).toBe("ab")
    expect(toOptionDisplayLabel("x\u0007y")).toBe("xy")
    expect(toOptionDisplayLabel("x\u007Fy")).toBe("xy")
    expect(toOptionDisplayLabel("x\u009By")).toBe("xy")

    // Tab collapses to one space instead of jumping columns.
    expect(toOptionDisplayLabel("a\tb")).toBe("a b")

    // \r\n line endings still take the first line without a dangling \r.
    expect(toOptionDisplayLabel("first\r\nsecond")).toBe("first")

    // Sanitized width feeds truncation: control bytes do not buy extra room.
    expect(toOptionDisplayLabel("汉汉汉\r\r\r汉汉汉汉汉汉汉", 20)).toBe("汉汉汉汉汉汉汉汉汉汉")
  })

  test("execute(): labels with embedded control chars render sanitized while answers round-trip intact", async () => {
    const tool = createAskUserQuestionTool()
    const original = "发v0\r\r.51\r\r.1"
    let seen: string[] = []

    const result = await tool.execute(
      { question: "Pick", options: [original], allowCustom: false },
      {
        input: async () => null,
        select: async (_q, options) => {
          seen = options
          return options[0]
        },
      },
    )

    // Selector rows must not contain cursor-moving controls...
    expect(seen[0]).not.toContain("\r")
    // ...but the resolved answer keeps the original option verbatim.
    expect(result.answer).toBe(original)
    expect(result.mode).toBe("select")
  })

  test("toOptionDisplayLabel formats { label, description } objects", () => {
    expect(toOptionDisplayLabel({ label: "Fast", description: "Minimal checks" })).toBe("Fast — Minimal checks")
    expect(toOptionDisplayLabel({ label: "Clean" })).toBe("Clean")
  })

  test("toOptionDisplayLabel keeps the full first line when no maxWidth is given (render layer truncates at draw time)", () => {
    // Regression: the old behavior hard-truncated at 60 columns in the tool
    // layer, so even the wide custom selector could never show more than 60.
    expect(toOptionDisplayLabel("汉".repeat(35))).toBe("汉".repeat(35))
    expect(toOptionDisplayLabel("a".repeat(200))).toBe("a".repeat(200))
    expect(toOptionDisplayLabel({ label: "T", description: "d".repeat(100) })).toBe(`T — ${"d".repeat(100)}`)
  })

  test("toOptionDisplayLabel truncates by terminal display width when maxWidth is passed (CJK counts as 2 columns)", () => {
    // 35 CJK chars = 70 display columns > 60 → must truncate (old .length-based check saw 35 ≤ 60 and kept it)
    const cjk35 = "汉".repeat(35)
    const truncated = toOptionDisplayLabel(cjk35, 60)
    expect(truncated).toBe("汉".repeat(29) + "…")
    expect([...truncated].length).toBe(30)

    // Exactly 60 columns → no truncation
    expect(toOptionDisplayLabel("汉".repeat(30), 60)).toBe("汉".repeat(30))

    // Regression: ASCII keeps the old 60-code-unit behavior
    expect(toOptionDisplayLabel("a".repeat(70), 60)).toBe("a".repeat(59) + "…")
    expect(toOptionDisplayLabel("a".repeat(60), 60)).toBe("a".repeat(60))
  })

  test("toOptionDisplayLabel counts emoji as wide characters when maxWidth is passed", () => {
    // 👍 is 2 columns wide: 40 emoji = 80 columns > 60 → 29 emoji + ellipsis
    const emoji40 = "👍".repeat(40)
    const truncated = toOptionDisplayLabel(emoji40, 60)
    expect(truncated).toBe("👍".repeat(29) + "…")
  })

  test("toOptionDisplayLabel never splits a grapheme cluster (ZWJ emoji sequence) at the cut point", () => {
    // 👨‍👩‍👧 is one grapheme (visible width 2) built from multiple code points;
    // the cut must keep or drop it as a whole, never emit a dangling ZWJ
    const family = "👨‍👩‍👧"
    const label = "汉".repeat(28) + family + "汉".repeat(10)
    expect(toOptionDisplayLabel(label, 60)).toBe("汉".repeat(28) + family + "…")
  })

  test("toOptionDisplayLabel handles mixed CJK + ASCII width at the cut boundary", () => {
    // 20 CJK (40 cols) + 19 ASCII (19 cols) = 59 → fits; next ASCII would exceed
    const mixed = "汉".repeat(20) + "a".repeat(39) + "尾"
    expect(toOptionDisplayLabel(mixed, 60)).toBe("汉".repeat(20) + "a".repeat(19) + "…")
  })

  test("supports structured { label, description } options returning the label", async () => {
    const tool = createAskUserQuestionTool()
    const options = [
      { label: "Option 1", description: "First choice" },
      { label: "Option 2", description: "Second choice" },
    ]

    const result = await tool.execute(
      { question: "Choose an option", options, allowCustom: false },
      {
        input: async () => null,
        select: async (_q, displayOptions) => {
          expect(displayOptions[0]).toBe("Option 1 — First choice")
          return displayOptions[0]
        },
      },
    )

    expect(result.answer).toBe("Option 1")
    expect(result.mode).toBe("select")
  })
})


describe("workflow_state", () => {
  test("reports empty state when no artifacts exist", async () => {
    const tool = createWorkflowStateTool()
    const result = await tool.execute({ repoRoot: "/tmp/pi-ce-empty-repo-" + Date.now() })

    expect(result.brainstorms.count).toBe(0)
    expect(result.plans.count).toBe(0)
    expect(result.solutions.count).toBe(0)
    expect(result.runs.count).toBe(0)
    expect(result.brainstorms.latest).toBeNull()
    expect(result.plans.latest).toBeNull()
    expect(result.solutions.latest).toBeNull()
    expect(result.runs.latest).toBeNull()
  })

  test("reports brainstorm count and latest when artifacts exist", async () => {
    const repoRoot = "/tmp/pi-ce-ws-brainstorm"
    const brainstormDir = path.join(repoRoot, "docs", "brainstorms")
    await mkdir(brainstormDir, { recursive: true })
    await writeFile(path.join(brainstormDir, "2026-04-17-test-requirements.md"), "content")

    const tool = createWorkflowStateTool()
    const result = await tool.execute({ repoRoot })

    expect(result.brainstorms.count).toBe(1)
    expect(result.brainstorms.latest).toBe("2026-04-17-test-requirements.md")
    expect(result.plans.count).toBe(0)
  })

  test("reports solutions recursively across subcategories", async () => {
    const repoRoot = "/tmp/pi-ce-ws-solutions"
    const solDir = path.join(repoRoot, "docs", "solutions", "integration")
    await mkdir(solDir, { recursive: true })
    await writeFile(path.join(solDir, "2026-04-17-npm-publish.md"), "content")

    const tool = createWorkflowStateTool()
    const result = await tool.execute({ repoRoot })

    expect(result.solutions.count).toBe(1)
    expect(result.solutions.latest).toContain("npm-publish")
  })

  test("plans.latest picks the most recent artifact as latest", async () => {
    const repoRoot = "/tmp/pi-ce-ws-multi"
    const planDir = path.join(repoRoot, "docs", "plans")
    await mkdir(planDir, { recursive: true })
    await writeFile(path.join(planDir, "2026-04-16-old-plan.md"), "old")
    await writeFile(path.join(planDir, "2026-04-17-new-plan.md"), "new")

    const tool = createWorkflowStateTool()
    const result = await tool.execute({ repoRoot })

    expect(result.plans.count).toBe(2)
    expect(result.plans.latest).toBe("2026-04-17-new-plan.md")
  })

  test("plans.latest ignores the archive subtree and noise files", async () => {
    const repoRoot = "/tmp/pi-ce-ws-archive-mixed-${Date.now()}"
    const planDir = path.join(repoRoot, "docs", "plans")
    const archiveDir = path.join(planDir, "archive")
    await mkdir(archiveDir, { recursive: true })
    await writeFile(path.join(archiveDir, "2026-04-01-old-plan.md"), "old")
    await writeFile(path.join(archiveDir, "README.md"), "index")
    await writeFile(path.join(planDir, "2026-12-10-new-plan.md"), "new")
    await writeFile(path.join(planDir, "notes.md"), "noise")

    const tool = createWorkflowStateTool()
    const result = await tool.execute({ repoRoot })

    expect(result.plans.count).toBe(1)
    expect(result.plans.latest).toBe("2026-12-10-new-plan.md")
  })

  test("plans.latest is null when only archived plans exist", async () => {
    const repoRoot = "/tmp/pi-ce-ws-archive-only-${Date.now()}"
    const archiveDir = path.join(repoRoot, "docs", "plans", "archive")
    await mkdir(archiveDir, { recursive: true })
    await writeFile(path.join(archiveDir, "2026-04-01-old-plan.md"), "old")

    const tool = createWorkflowStateTool()
    const result = await tool.execute({ repoRoot })

    expect(result.plans.count).toBe(0)
    expect(result.plans.latest).toBeNull()
  })

  test("plans.latest picks the newest active plan among several", async () => {
    const repoRoot = "/tmp/pi-ce-ws-active-multi-${Date.now()}"
    const planDir = path.join(repoRoot, "docs", "plans")
    await mkdir(planDir, { recursive: true })
    await writeFile(path.join(planDir, "2026-04-17-mid-plan.md"), "a")
    await writeFile(path.join(planDir, "2026-12-10-newest-plan.md"), "b")
    await writeFile(path.join(planDir, "2026-06-01-older-plan.md"), "c")

    const tool = createWorkflowStateTool()
    const result = await tool.execute({ repoRoot })

    expect(result.plans.count).toBe(3)
    expect(result.plans.latest).toBe("2026-12-10-newest-plan.md")
  })

  test("plans scan skips files without a date prefix", async () => {
    const repoRoot = "/tmp/pi-ce-ws-noise-${Date.now()}"
    const planDir = path.join(repoRoot, "docs", "plans")
    await mkdir(planDir, { recursive: true })
    await writeFile(path.join(planDir, "notes.md"), "noise")
    await writeFile(path.join(planDir, "2026-12-10-real-plan.md"), "plan")

    const tool = createWorkflowStateTool()
    const result = await tool.execute({ repoRoot })

    expect(result.plans.count).toBe(1)
    expect(result.plans.latest).toBe("2026-12-10-real-plan.md")
  })

  // --- Unit 3: workflow_state.context runtime-state discovery ---

  test("context returns safe empty state when no context-state.json exists", async () => {
    const tool = createWorkflowStateTool()
    const result = await tool.execute({ repoRoot: `/tmp/pi-ce-ws-no-context-${Date.now()}` })

    expect(result.context).toBeDefined()
    expect(result.context.found).toBe(false)
    expect(result.context.currentTruth).toEqual([])
    expect(result.context.invalidatedAssumptions).toEqual([])
    expect(result.context.openDecisions).toEqual([])
    expect(result.context.recentlyAccessedFiles).toEqual([])
    expect(result.context.compressionRisk).toEqual([])
  })

  test("context reads structured fields from context-state.json", async () => {
    const repoRoot = `/tmp/pi-ce-ws-ctx-${Date.now()}`
    const ctxDir = path.join(repoRoot, ".context", "compound-engineering")
    await mkdir(ctxDir, { recursive: true })
    await writeFile(
      path.join(ctxDir, "context-state.json"),
      JSON.stringify({
        currentStage: "03-work",
        nextStage: "04-review",
        contextHealth: "watch",
        latestHandoffPath: ".context/compound-engineering/handoffs/latest.md",
        latestDatedHandoffPath: ".context/compound-engineering/handoffs/2026-04-30.md",
        activeFiles: ["src/a.ts", "src/b.ts"],
        recentlyAccessedFiles: ["src/a.ts", "src/b.ts", "src/c.ts"],
        blocker: "N/A",
        verification: "bun test passed",
        currentTruth: ["Fact A"],
        invalidatedAssumptions: ["Old assumption"],
        openDecisions: ["Decision X"],
        compressionRisk: ["Risk Z"],
        recommendNewSession: false,
        updatedAt: "2026-04-30T00:00:00.000Z",
      }),
    )

    const tool = createWorkflowStateTool()
    const result = await tool.execute({ repoRoot })

    expect(result.context.found).toBe(true)
    expect(result.context.currentStage).toBe("03-work")
    expect(result.context.nextStage).toBe("04-review")
    expect(result.context.contextHealth).toBe("watch")
    expect(result.context.latestHandoffPath).toBe(".context/compound-engineering/handoffs/latest.md")
    expect(result.context.latestDatedHandoffPath).toBe(".context/compound-engineering/handoffs/2026-04-30.md")
    expect(result.context.activeFiles).toEqual(["src/a.ts", "src/b.ts"])
    expect(result.context.recentlyAccessedFiles).toEqual(["src/a.ts", "src/b.ts", "src/c.ts"])
    expect(result.context.blocker).toBe("N/A")
    expect(result.context.verification).toBe("bun test passed")
    expect(result.context.currentTruth).toEqual(["Fact A"])
    expect(result.context.invalidatedAssumptions).toEqual(["Old assumption"])
    expect(result.context.openDecisions).toEqual(["Decision X"])
    expect(result.context.compressionRisk).toEqual(["Risk Z"])
    expect(result.context.recommendNewSession).toBe(false)
    expect(result.context.updatedAt).toBe("2026-04-30T00:00:00.000Z")
  })

  test("context returns safe defaults for malformed context-state.json", async () => {
    const repoRoot = `/tmp/pi-ce-ws-ctx-malformed-${Date.now()}`
    const ctxDir = path.join(repoRoot, ".context", "compound-engineering")
    await mkdir(ctxDir, { recursive: true })
    await writeFile(path.join(ctxDir, "context-state.json"), "NOT VALID JSON{{{")

    const tool = createWorkflowStateTool()
    const result = await tool.execute({ repoRoot })

    expect(result.context.found).toBe(false)
    expect(result.context.currentTruth).toEqual([])
    expect(result.context.activeFiles).toEqual([])
  })

  test("context filters non-string array entries from context-state.json", async () => {
    const repoRoot = `/tmp/pi-ce-ws-ctx-array-filter-${Date.now()}`
    const ctxDir = path.join(repoRoot, ".context", "compound-engineering")
    await mkdir(ctxDir, { recursive: true })
    await writeFile(
      path.join(ctxDir, "context-state.json"),
      JSON.stringify({
        currentStage: "03-work",
        activeFiles: ["src/a.ts", 42, null],
        recentlyAccessedFiles: ["src/b.ts", false],
        currentTruth: ["Fact A", { nope: true }],
        invalidatedAssumptions: ["Old assumption", 123],
        openDecisions: ["Decision X", []],
        compressionRisk: ["Risk Z", null],
      }),
    )

    const tool = createWorkflowStateTool()
    const result = await tool.execute({ repoRoot })

    expect(result.context.found).toBe(true)
    expect(result.context.activeFiles).toEqual(["src/a.ts"])
    expect(result.context.recentlyAccessedFiles).toEqual(["src/b.ts"])
    expect(result.context.currentTruth).toEqual(["Fact A"])
    expect(result.context.invalidatedAssumptions).toEqual(["Old assumption"])
    expect(result.context.openDecisions).toEqual(["Decision X"])
    expect(result.context.compressionRisk).toEqual(["Risk Z"])
  })
})

describe("worktree_manager", () => {
  test("create operation generates correct git commands", async () => {
    const calls: string[][] = []
    const tool = createWorktreeManagerTool()

    const result = await tool.execute(
      {
        operation: "create",
        repoRoot: "/tmp/my-repo",
        branchName: "feat-add-ci",
      },
      async (args: string[]) => {
        calls.push(args)
        return ""
      },
    )

    expect(calls.length).toBe(2)
    // Branch creation
    expect(calls[0]).toContain("branch")
    expect(calls[0]).toContain("feat-add-ci")
    // Worktree add
    expect(calls[1]).toContain("worktree")
    expect(calls[1]).toContain("add")
    expect(result.worktreePath).toContain("feat-add-ci")
  })

  test("detect operation returns false when not in a worktree", async () => {
    const tool = createWorktreeManagerTool()

    const result = await tool.execute(
      {
        operation: "detect",
        repoRoot: "/tmp/my-repo",
      },
      async () => "",
    )

    expect(result.isWorktree).toBe(false)
  })

  test("detect operation returns true when in a worktree", async () => {
    const tool = createWorktreeManagerTool()

    const result = await tool.execute(
      {
        operation: "detect",
        repoRoot: "/tmp/my-repo",
      },
      async (args: string[]) => {
        if (args.includes("worktree") && args.includes("list")) {
          return "/tmp/my-repo  abc123 [main]\n/tmp/my-repo-feat  def456 [feat-add-ci]"
        }
        return ""
      },
    )

    expect(result.isWorktree).toBe(true)
    expect(result.worktreePath).toBe("/tmp/my-repo-feat")
  })

  test("merge operation generates correct git commands", async () => {
    const calls: string[][] = []
    const tool = createWorktreeManagerTool()

    const result = await tool.execute(
      {
        operation: "merge",
        repoRoot: "/tmp/my-repo",
        branchName: "feat-add-ci",
      },
      async (args: string[]) => {
        calls.push(args)
        return ""
      },
    )

    // Checkout main, merge branch
    expect(calls[0]).toContain("checkout")
    expect(calls[0]).toContain("main")
    expect(calls[1]).toContain("merge")
    expect(calls[1]).toContain("feat-add-ci")
    expect(result.merged).toBe(true)
  })

  test("cleanup operation removes the worktree", async () => {
    const calls: string[][] = []
    const tool = createWorktreeManagerTool()

    const result = await tool.execute(
      {
        operation: "cleanup",
        repoRoot: "/tmp/my-repo",
        branchName: "feat-add-ci",
        worktreePath: "/tmp/my-repo-feat-add-ci",
      },
      async (args: string[]) => {
        calls.push(args)
        return ""
      },
    )

    // Status guard runs first, then worktree remove, then branch delete
    expect(calls[0]).toContain("status")
    expect(calls[0]).toContain("--porcelain")
    expect(calls[1]).toContain("worktree")
    expect(calls[1]).toContain("remove")
    expect(calls[1]).toContain("/tmp/my-repo-feat-add-ci")
    expect(calls[2]).toContain("branch")
    expect(calls[2]).toContain("-d")
    expect(calls[2]).toContain("feat-add-ci")
    expect(result.cleanedUp).toBe(true)
  })

  test("cleanup refuses to delete uncommitted files and reports them", async () => {
    const calls: string[][] = []
    const tool = createWorktreeManagerTool()

    const result = await tool.execute(
      {
        operation: "cleanup",
        repoRoot: "/tmp/my-repo",
        branchName: "feat-add-ci",
        worktreePath: "/tmp/my-repo-feat-add-ci",
      },
      async (args: string[]) => {
        calls.push(args)
        if (args.includes("status")) {
          return "?? notes/draft.md\n M src/partial.ts"
        }
        return ""
      },
    )

    // Never-committed files exist nowhere else: removal must not run
    expect(result.blocked).toBe(true)
    expect(result.cleanedUp).toBeUndefined()
    expect(result.uncommittedFiles).toEqual(["?? notes/draft.md", "M src/partial.ts"])
    expect(calls.some((args) => args.includes("remove"))).toBe(false)
    expect(calls.some((args) => args.includes("-d"))).toBe(false)
  })

  test("rejects unknown operations", async () => {
    const tool = createWorktreeManagerTool()

    await expect(
      tool.execute(
        { operation: "unknown" as any, repoRoot: "/tmp/my-repo" },
        async () => "",
      ),
    ).rejects.toThrow("Unknown operation")
  })
})

describe("review_router", () => {
  test("returns base reviewers for any non-empty diff", async () => {
    const tool = createReviewRouterTool()
    const result = await tool.execute({
      filesChanged: ["src/index.ts"],
      insertions: 10,
      deletions: 2,
    })

    const names = result.reviewers.map(r => r.name)
    expect(names).toContain("correctness-reviewer")
    expect(names).toContain("testing-reviewer")
    expect(names).toContain("maintainability-reviewer")
    expect(result.reviewers.length).toBeGreaterThanOrEqual(3)
  })

  test("adds security reviewer when auth-related paths are changed", async () => {
    const tool = createReviewRouterTool()
    const result = await tool.execute({
      filesChanged: ["src/auth/login.ts", "src/middleware/permissions.ts"],
      insertions: 50,
      deletions: 10,
    })

    const names = result.reviewers.map(r => r.name)
    expect(names).toContain("security-reviewer")
  })

  test("adds performance reviewer when data/query paths are changed", async () => {
    const tool = createReviewRouterTool()
    const result = await tool.execute({
      filesChanged: ["src/db/queries.ts", "src/cache/manager.ts"],
      insertions: 30,
      deletions: 5,
    })

    const names = result.reviewers.map(r => r.name)
    expect(names).toContain("performance-reviewer")
  })

  test("adds integration reviewer when config or CI files change", async () => {
    const tool = createReviewRouterTool()
    const result = await tool.execute({
      filesChanged: [".github/workflows/test.yml", "package.json"],
      insertions: 15,
      deletions: 3,
    })

    const names = result.reviewers.map(r => r.name)
    expect(names).toContain("integration-reviewer")
  })

  test("large diffs add thoroughness reviewer", async () => {
    const tool = createReviewRouterTool()
    const result = await tool.execute({
      filesChanged: ["src/core.ts", "src/utils.ts", "src/main.ts", "src/config.ts", "src/types.ts", "src/helpers.ts"],
      insertions: 500,
      deletions: 200,
    })

    const names = result.reviewers.map(r => r.name)
    expect(names).toContain("thoroughness-reviewer")
  })

  test("each reviewer includes a reason", async () => {
    const tool = createReviewRouterTool()
    const result = await tool.execute({
      filesChanged: ["src/auth/token.ts"],
      insertions: 20,
      deletions: 5,
    })

    for (const reviewer of result.reviewers) {
      expect(reviewer.reason).toBeTruthy()
      expect(typeof reviewer.reason).toBe("string")
    }
  })
})



describe("session_checkpoint", () => {
  test("save creates a checkpoint file", async () => {
    const repoRoot = `/tmp/pi-ce-cp-save-${Date.now()}`
    const tool = createSessionCheckpointTool()

    await tool.execute({
      operation: "save",
      repoRoot,
      planPath: "docs/plans/2026-04-18-ci-cd-plan.md",
      completedUnits: ["Unit 1: test.yml", "Unit 2: publish.yml"],
    })

    const result = await tool.execute({
      operation: "load",
      repoRoot,
      planPath: "docs/plans/2026-04-18-ci-cd-plan.md",
    })

    expect(result.planPath).toBe("docs/plans/2026-04-18-ci-cd-plan.md")
    expect(result.completedUnits).toEqual(["Unit 1: test.yml", "Unit 2: publish.yml"])
    expect(result.updatedAt).toBeTruthy()
  })

  test("load returns empty array when no checkpoint exists", async () => {
    const tool = createSessionCheckpointTool()

    const result = await tool.execute({
      operation: "load",
      repoRoot: `/tmp/pi-ce-cp-empty-${Date.now()}`,
      planPath: "docs/plans/nonexistent.md",
    })

    expect(result.completedUnits).toEqual([])
  })

  test("save appends additional completed units", async () => {
    const repoRoot = `/tmp/pi-ce-cp-append-${Date.now()}`
    const tool = createSessionCheckpointTool()

    await tool.execute({
      operation: "save",
      repoRoot,
      planPath: "docs/plans/2026-04-18-ci-cd-plan.md",
      completedUnits: ["Unit 1"],
    })

    await tool.execute({
      operation: "save",
      repoRoot,
      planPath: "docs/plans/2026-04-18-ci-cd-plan.md",
      completedUnits: ["Unit 1", "Unit 2", "Unit 3"],
    })

    const result = await tool.execute({
      operation: "load",
      repoRoot,
      planPath: "docs/plans/2026-04-18-ci-cd-plan.md",
    })

    expect(result.completedUnits).toEqual(["Unit 1", "Unit 2", "Unit 3"])
  })

  test("list returns all checkpoints", async () => {
    const repoRoot = `/tmp/pi-ce-cp-list-${Date.now()}`
    const tool = createSessionCheckpointTool()

    await tool.execute({
      operation: "save",
      repoRoot,
      planPath: "docs/plans/plan-a.md",
      completedUnits: ["Unit 1"],
    })

    await tool.execute({
      operation: "save",
      repoRoot,
      planPath: "docs/plans/plan-b.md",
      completedUnits: ["Unit 1", "Unit 2"],
    })

    const result = await tool.execute({
      operation: "list",
      repoRoot,
    })

    expect(result.checkpoints?.length).toBe(2)
    const paths = (result.checkpoints ?? []).map((c: { planPath: string }) => c.planPath)
    expect(paths).toContain("docs/plans/plan-a.md")
    expect(paths).toContain("docs/plans/plan-b.md")
  })

  test("rejects unknown operations", async () => {
    const tool = createSessionCheckpointTool()

    await expect(
      tool.execute({
        operation: "unknown" as any,
        repoRoot: "/tmp/test",
        planPath: "docs/plans/test.md",
      }),
    ).rejects.toThrow("Unknown operation")
  })

  test("fail records error context on a checkpoint", async () => {
    const repoRoot = `/tmp/pi-ce-cp-fail-${Date.now()}`
    const tool = createSessionCheckpointTool()

    await tool.execute({
      operation: "save",
      repoRoot,
      planPath: "docs/plans/plan-a.md",
      completedUnits: ["Unit 1"],
    })

    const result = await tool.execute({
      operation: "fail",
      repoRoot,
      planPath: "docs/plans/plan-a.md",
      failedUnit: "Unit 2: auth module",
      error: "TypeError: Cannot read property 'token' of undefined",
    })

    expect(result.status).toBe("failed")
    expect(result.failedUnit).toBe("Unit 2: auth module")
    expect(result.error).toContain("TypeError")
    expect(result.completedUnits).toEqual(["Unit 1"])
  })

  test("retry returns retry strategy for a failed checkpoint", async () => {
    const repoRoot = `/tmp/pi-ce-cp-retry-${Date.now()}`
    const tool = createSessionCheckpointTool()

    await tool.execute({
      operation: "save",
      repoRoot,
      planPath: "docs/plans/plan-b.md",
      completedUnits: ["Unit 1", "Unit 2"],
    })

    await tool.execute({
      operation: "fail",
      repoRoot,
      planPath: "docs/plans/plan-b.md",
      failedUnit: "Unit 3",
      error: "Test timeout",
    })

    const result = await tool.execute({
      operation: "retry",
      repoRoot,
      planPath: "docs/plans/plan-b.md",
    })

    expect(result.status).toBe("retry")
    expect(result.retryFrom).toBe("Unit 3")
    expect(result.completedUnits).toEqual(["Unit 1", "Unit 2"])
    expect(result.strategy).toBeTruthy()
  })
})

describe("task_splitter", () => {
  test("all independent units are parallel-safe", () => {
    const tool = createTaskSplitterTool()

    const result = tool.execute({
      units: [
        { name: "Unit 1: auth", files: ["src/auth.ts"] },
        { name: "Unit 2: docs", files: ["README.md"] },
        { name: "Unit 3: CI", files: [".github/workflows/test.yml"] },
      ],
    })

    expect(result.groups.length).toBe(3)
    for (const group of result.groups) {
      expect(group.parallelSafe).toBe(true)
    }
    expect(result.independentUnits.length).toBe(3)
    expect(result.dependentUnits.length).toBe(0)
  })

  test("two units sharing a file are grouped as dependent", () => {
    const tool = createTaskSplitterTool()

    const result = tool.execute({
      units: [
        { name: "Unit 1: types", files: ["src/types.ts", "src/auth.ts"] },
        { name: "Unit 2: user", files: ["src/types.ts", "src/user.ts"] },
        { name: "Unit 3: docs", files: ["README.md"] },
      ],
    })

    expect(result.groups.length).toBe(2)

    const depGroup = result.groups.find(g => !g.parallelSafe)
    expect(depGroup).toBeTruthy()
    expect(depGroup!.units.sort()).toEqual(["Unit 1: types", "Unit 2: user"])
    expect(depGroup!.sharedFiles).toContain("src/types.ts")

    const indGroup = result.groups.find(g => g.parallelSafe)
    expect(indGroup!.units).toEqual(["Unit 3: docs"])

    expect(result.independentUnits).toEqual(["Unit 3: docs"])
    expect(result.dependentUnits.sort()).toEqual(["Unit 1: types", "Unit 2: user"])
  })

  test("three units all sharing files merge into one group", () => {
    const tool = createTaskSplitterTool()

    const result = tool.execute({
      units: [
        { name: "Unit 1", files: ["a.ts", "b.ts"] },
        { name: "Unit 2", files: ["b.ts", "c.ts"] },
        { name: "Unit 3", files: ["c.ts", "d.ts"] },
      ],
    })

    expect(result.groups.length).toBe(1)
    expect(result.groups[0].parallelSafe).toBe(false)
    expect(result.groups[0].units.sort()).toEqual(["Unit 1", "Unit 2", "Unit 3"])
    expect(result.independentUnits.length).toBe(0)
    expect(result.dependentUnits.length).toBe(3)
  })

  test("single unit is one parallel-safe group", () => {
    const tool = createTaskSplitterTool()

    const result = tool.execute({
      units: [
        { name: "Unit 1: solo", files: ["src/solo.ts"] },
      ],
    })

    expect(result.groups.length).toBe(1)
    expect(result.groups[0].parallelSafe).toBe(true)
    expect(result.groups[0].units).toEqual(["Unit 1: solo"])
    expect(result.independentUnits).toEqual(["Unit 1: solo"])
  })

  test("empty input returns empty output", () => {
    const tool = createTaskSplitterTool()

    const result = tool.execute({ units: [] })

    expect(result.groups).toEqual([])
    expect(result.independentUnits).toEqual([])
    expect(result.dependentUnits).toEqual([])
  })

  test("unit with no files is treated as independent", () => {
    const tool = createTaskSplitterTool()

    const result = tool.execute({
      units: [
        { name: "Unit 1: no files", files: [] },
        { name: "Unit 2: has files", files: ["src/main.ts"] },
      ],
    })

    expect(result.groups.length).toBe(2)
    expect(result.independentUnits.length).toBe(2)
    expect(result.dependentUnits.length).toBe(0)
  })
})

describe("brainstorm_dialog", () => {
  test("start creates a dialog with round 1", async () => {
    const repoRoot = `/tmp/pi-ce-bd-start-${Date.now()}`
    const tool = createBrainstormDialogTool()

    const result = await tool.execute({
      operation: "start",
      repoRoot,
      artifactPath: "docs/brainstorms/2026-04-18-auth-requirements.md",
      analysis: "Initial analysis: user authentication needed",
      questions: ["What auth provider?", "MFA required?"],
    })

    expect(result.round).toBe(1)
    expect(result.status).toBe("in_progress")
    expect(result.analysis).toBe("Initial analysis: user authentication needed")
    expect(result.openQuestions).toEqual(["What auth provider?", "MFA required?"])
  })

  test("refine increments round and incorporates responses", async () => {
    const repoRoot = `/tmp/pi-ce-bd-refine-${Date.now()}`
    const tool = createBrainstormDialogTool()

    await tool.execute({
      operation: "start",
      repoRoot,
      artifactPath: "docs/brainstorms/2026-04-18-auth-requirements.md",
      analysis: "Initial analysis",
      questions: ["What auth provider?"],
    })

    const result = await tool.execute({
      operation: "refine",
      repoRoot,
      artifactPath: "docs/brainstorms/2026-04-18-auth-requirements.md",
      analysis: "Refined analysis: OAuth2 with Google",
      questions: ["Session timeout preference?"],
      userResponses: ["Google OAuth2"],
    })

    expect(result.round).toBe(2)
    expect(result.status).toBe("in_progress")
    expect(result.analysis).toBe("Refined analysis: OAuth2 with Google")
    expect(result.openQuestions).toEqual(["Session timeout preference?"])
  })

  test("summarize marks dialog as complete", async () => {
    const repoRoot = `/tmp/pi-ce-bd-summarize-${Date.now()}`
    const tool = createBrainstormDialogTool()

    await tool.execute({
      operation: "start",
      repoRoot,
      artifactPath: "docs/brainstorms/2026-04-18-auth-requirements.md",
      analysis: "Initial",
      questions: ["Q1?"],
    })

    const result = await tool.execute({
      operation: "summarize",
      repoRoot,
      artifactPath: "docs/brainstorms/2026-04-18-auth-requirements.md",
      analysis: "Final: OAuth2 with Google, 30min timeout",
    })

    expect(result.round).toBe(1)
    expect(result.status).toBe("complete")
    expect(result.analysis).toBe("Final: OAuth2 with Google, 30min timeout")
    expect(result.openQuestions).toEqual([])
  })

  test("start on existing dialog returns current state", async () => {
    const repoRoot = `/tmp/pi-ce-bd-restart-${Date.now()}`
    const tool = createBrainstormDialogTool()

    await tool.execute({
      operation: "start",
      repoRoot,
      artifactPath: "docs/brainstorms/2026-04-18-auth-requirements.md",
      analysis: "Initial",
      questions: ["Q1?"],
    })

    await tool.execute({
      operation: "refine",
      repoRoot,
      artifactPath: "docs/brainstorms/2026-04-18-auth-requirements.md",
      analysis: "Refined",
      questions: ["Q2?"],
      userResponses: ["A1"],
    })

    const result = await tool.execute({
      operation: "start",
      repoRoot,
      artifactPath: "docs/brainstorms/2026-04-18-auth-requirements.md",
    })

    expect(result.round).toBe(2)
    expect(result.status).toBe("in_progress")
    expect(result.analysis).toBe("Refined")
  })

  test("rejects unknown operations", async () => {
    const tool = createBrainstormDialogTool()

    await expect(
      tool.execute({
        operation: "unknown" as any,
        repoRoot: "/tmp/test",
        artifactPath: "docs/test.md",
      }),
    ).rejects.toThrow("Unknown operation")
  })
})

describe("plan_diff", () => {
  const existingUnits = [
    { name: "Unit 1: auth", description: "Add auth module", files: ["src/auth.ts"] },
    { name: "Unit 2: user API", description: "Add user endpoints", files: ["src/user.ts"] },
    { name: "Unit 3: tests", description: "Write tests", files: ["tests/auth.test.ts"] },
  ]

  test("compare detects added, removed, modified, unchanged units", () => {
    const tool = createPlanDiffTool()

    const result = tool.execute({
      operation: "compare",
      existingUnits,
      newRequirements: [
        { name: "Unit 1: auth", description: "Add auth module with OAuth2", files: ["src/auth.ts", "src/oauth.ts"] },
        { name: "Unit 2: user API", description: "Add user endpoints", files: ["src/user.ts"] },
        { name: "Unit 4: docs", description: "Add API docs", files: ["docs/api.md"] },
      ],
    })

    if (result.operation !== "compare") throw new Error("Expected compare result")
    expect(result.added.length).toBe(1)
    expect(result.added[0].name).toBe("Unit 4: docs")
    expect(result.removed.length).toBe(1)
    expect(result.removed[0].name).toBe("Unit 3: tests")
    expect(result.modified.length).toBe(1)
    expect(result.modified[0].name).toBe("Unit 1: auth")
    expect(result.unchanged.length).toBe(1)
    expect(result.unchanged[0].name).toBe("Unit 2: user API")
  })

  test("compare with identical inputs returns all unchanged", () => {
    const tool = createPlanDiffTool()

    const result = tool.execute({
      operation: "compare",
      existingUnits,
      newRequirements: existingUnits,
    })

    if (result.operation !== "compare") throw new Error("Expected compare result")
    expect(result.added).toEqual([])
    expect(result.removed).toEqual([])
    expect(result.modified).toEqual([])
    expect(result.unchanged.length).toBe(3)
  })

  test("patch applies changes and returns merged result", () => {
    const tool = createPlanDiffTool()

    const result = tool.execute({
      operation: "patch",
      existingUnits,
      changes: [
        { action: "modify", name: "Unit 1: auth", description: "Add OAuth2", files: ["src/auth.ts", "src/oauth.ts"] },
        { action: "remove", name: "Unit 3: tests" },
        { action: "add", name: "Unit 4: docs", description: "API docs", files: ["docs/api.md"] },
      ],
    })

    if (result.operation !== "patch") throw new Error("Expected patch result")
    expect(result.units.length).toBe(3)
    const names = result.units.map((u: { name: string }) => u.name)
    expect(names).toContain("Unit 1: auth")
    expect(names).toContain("Unit 2: user API")
    expect(names).toContain("Unit 4: docs")
    expect(names).not.toContain("Unit 3: tests")
    expect(result.appliedChanges).toBe(3)
  })

  test("rejects unknown operations", () => {
    const tool = createPlanDiffTool()

    expect(() =>
      tool.execute({
        operation: "unknown" as any,
        existingUnits: [],
        newRequirements: [],
      }),
    ).toThrow("Unknown operation")
  })
})

describe("session_history", () => {
  const { _resetCounter } = require("../extensions/ce-core/tools/session-history")
  _resetCounter()

  test("record logs an execution and query returns it", async () => {
    const repoRoot = `/tmp/pi-ce-sh-record-${Date.now()}`
    const tool = createSessionHistoryTool()

    await tool.execute({
      operation: "record",
      repoRoot,
      skill: "ce-brainstorm",
      artifactPath: "docs/brainstorms/auth-requirements.md",
      summary: "Discovered auth requirements",
    })

    await tool.execute({
      operation: "record",
      repoRoot,
      skill: "ce-plan",
      artifactPath: "docs/plans/auth-plan.md",
      summary: "Created auth implementation plan",
    })

    await tool.execute({
      operation: "record",
      repoRoot,
      skill: "ce-brainstorm",
      artifactPath: "docs/brainstorms/payment-requirements.md",
      summary: "Discovered payment requirements",
    })

    const result = await tool.execute({
      operation: "query",
      repoRoot,
      skill: "ce-brainstorm",
    })

    expect(result.entries.length).toBe(2)
    expect(result.entries.every((e: { skill: string }) => e.skill === "ce-brainstorm")).toBe(true)
  })

  test("latest returns most recent per skill", async () => {
    const repoRoot = `/tmp/pi-ce-sh-latest-${Date.now()}`
    const tool = createSessionHistoryTool()

    await tool.execute({
      operation: "record",
      repoRoot,
      skill: "ce-work",
      artifactPath: "docs/plans/auth-plan.md",
      summary: "Executed unit 1",
    })

    await tool.execute({
      operation: "record",
      repoRoot,
      skill: "ce-work",
      artifactPath: "docs/plans/auth-plan.md",
      summary: "Executed unit 2",
    })

    const result = await tool.execute({
      operation: "latest",
      repoRoot,
    })

    expect(result.entries.length).toBe(1)
    expect(result.entries[0].skill).toBe("ce-work")
    expect(result.entries[0].summary).toBe("Executed unit 2")
  })

  test("query with no skill returns all entries", async () => {
    const repoRoot = `/tmp/pi-ce-sh-all-${Date.now()}`
    const tool = createSessionHistoryTool()

    await tool.execute({
      operation: "record",
      repoRoot,
      skill: "ce-brainstorm",
      artifactPath: "docs/brainstorms/a.md",
      summary: "Brainstorm A",
    })

    await tool.execute({
      operation: "record",
      repoRoot,
      skill: "ce-plan",
      artifactPath: "docs/plans/b.md",
      summary: "Plan B",
    })

    const result = await tool.execute({
      operation: "query",
      repoRoot,
    })

    expect(result.entries.length).toBe(2)
  })

  test("rejects unknown operations", async () => {
    const tool = createSessionHistoryTool()

    await expect(
      tool.execute({
        operation: "unknown" as any,
        repoRoot: "/tmp/test",
        skill: "ce-work",
      }),
    ).rejects.toThrow("Unknown operation")
  })
})

describe("ce-core extension runtime registration", () => {
  test("registers 12 workflow control tools (single-purpose isolated_review, no subagent framework)", () => {
    const registeredNames: string[] = []
    const eventHandlers = new Map<string, any[]>()
    const pi = {
      registerTool(definition: { name: string }) {
        registeredNames.push(definition.name)
      },
      on(event: string, handler: any) {
        const handlers = eventHandlers.get(event) ?? []
        handlers.push(handler)
        eventHandlers.set(event, handlers)
      },
      registerCommand(_name: string, _def: any) {
        // no-op for tests
      },
    }

    ceCoreExtension(pi as never)

    expect(registeredNames).toEqual([
      "artifact_helper",
      "ask_user_question",
      "workflow_state",
      "worktree_manager",
      "review_router",
      "isolated_review",
      "session_checkpoint",
      "task_splitter",
      "brainstorm_dialog",
      "plan_diff",
      "session_history",
      "context_handoff",
    ])
  })

  test("registers no bare subagent or parallel_subagent", () => {
    const registeredNames: string[] = []
    const pi = {
      registerTool(definition: { name: string }) {
        registeredNames.push(definition.name)
      },
      on(_event: string, _handler: any) {},
      registerCommand(_name: string, _def: any) {},
    }

    ceCoreExtension(pi as never)

    // Subagent tools removed (Unit 1 guard)
    expect(registeredNames).not.toContain("subagent")
    expect(registeredNames).not.toContain("parallel_subagent")
    expect(registeredNames).not.toContain("ce_subagent")
    expect(registeredNames).not.toContain("ce_parallel_subagent")
  })

  test("ask_user_question carries prompt metadata warning against parallel calls", () => {
    const definitions = new Map<string, any>()
    const pi = {
      registerTool(definition: { name: string }) {
        definitions.set(definition.name, definition)
      },
      on() {},
      registerCommand() {},
    }

    ceCoreExtension(pi as never)

    const def = definitions.get("ask_user_question")
    expect(typeof def.promptSnippet).toBe("string")
    expect(def.promptSnippet.length).toBeGreaterThan(0)
    expect(Array.isArray(def.promptGuidelines)).toBe(true)
    expect(def.promptGuidelines.length).toBeGreaterThan(0)
    const joined = def.promptGuidelines.join("\n")
    expect(joined).toContain("ask_user_question")
    expect(joined.toLowerCase()).toContain("parallel")
  })

  test("brainstorm_dialog does not terminate the agent turn", async () => {
    const definitions = new Map<string, any>()
    const pi = {
      registerTool(definition: { name: string }) {
        definitions.set(definition.name, definition)
      },
      on(_event: string, _handler: any) {
        // no-op for tests
      },
      registerCommand(_name: string, _def: any) {
        // no-op for tests
      },
    }

    ceCoreExtension(pi as never)

    const brainstormDialog = definitions.get("brainstorm_dialog")
    const result = await brainstormDialog.execute("tool-call-id", {
      operation: "start",
      repoRoot: `/tmp/pi-ce-bd-runtime-${Date.now()}`,
      artifactPath: "docs/brainstorms/2026-04-24-runtime-requirements.md",
      analysis: "Initial analysis",
      questions: ["What exactly is broken?"],
    })

    expect(result.terminate).not.toBe(true)
    expect(result.details.openQuestions).toEqual(["What exactly is broken?"])
  })

  test("conversation-state tools do not terminate the agent turn", async () => {
    const definitions = new Map<string, any>()
    const pi = {
      registerTool(definition: { name: string }) {
        definitions.set(definition.name, definition)
      },
      on(_event: string, _handler: any) {
        // no-op for tests
      },
      registerCommand(_name: string, _def: any) {
        // no-op for tests
      },
    }

    ceCoreExtension(pi as never)

    const workflowState = definitions.get("workflow_state")
    const reviewRouter = definitions.get("review_router")
    const sessionCheckpoint = definitions.get("session_checkpoint")
    const sessionHistory = definitions.get("session_history")

    const workflowStateResult = await workflowState.execute("tool-call-id", {
      repoRoot: `/tmp/pi-ce-ws-runtime-${Date.now()}`,
    })
    expect(workflowStateResult.terminate).not.toBe(true)

    const reviewRouterResult = await reviewRouter.execute("tool-call-id", {
      filesChanged: ["src/auth.ts"],
      insertions: 10,
      deletions: 2,
    })
    expect(reviewRouterResult.terminate).not.toBe(true)

    const checkpointRepoRoot = `/tmp/pi-ce-checkpoint-runtime-${Date.now()}`
    const checkpointResult = await sessionCheckpoint.execute("tool-call-id", {
      operation: "load",
      repoRoot: checkpointRepoRoot,
      planPath: "docs/plans/demo-plan.md",
    })
    expect(checkpointResult.terminate).not.toBe(true)

    const historyRepoRoot = `/tmp/pi-ce-history-runtime-${Date.now()}`
    const historyResult = await sessionHistory.execute("tool-call-id", {
      operation: "query",
      repoRoot: historyRepoRoot,
    })
    expect(historyResult.terminate).not.toBe(true)
  })

  test("input hook switches model for stage skill commands using .pi/settings.json", async () => {
    const eventHandlers = new Map<string, any[]>()
    const setModelCalls: string[] = []
    const notifications: Array<{ message: string, level?: string }> = []
    const repoRoot = `/tmp/pi-ce-model-routing-${Date.now()}`
    await mkdir(path.join(repoRoot, ".pi"), { recursive: true })
    await writeFile(
      path.join(repoRoot, ".pi", "settings.json"),
      JSON.stringify({
        modelStrategy: {
          "02-plan": "anthropic/claude-opus-4-1",
          "03-work": "anthropic/claude-sonnet-4-20250514",
          default: "anthropic/claude-haiku-4-20250414",
        },
      }),
      "utf8",
    )

    const pi = {
      registerTool(_definition: { name: string }) {
        // no-op
      },
      on(event: string, handler: any) {
        const handlers = eventHandlers.get(event) ?? []
        handlers.push(handler)
        eventHandlers.set(event, handlers)
      },
      registerCommand(_name: string, _def: any) {
        // no-op
      },
      async setModel(model: { provider: string, id: string }) {
        setModelCalls.push(`${model.provider}/${model.id}`)
        return true
      },
    }

    ceCoreExtension(pi as never)

    const inputHandlers = eventHandlers.get("input") ?? []
    expect(inputHandlers.length).toBeGreaterThan(0)

    const result = await inputHandlers[0](
      { text: "/skill:02-plan docs/plans/demo-plan.md", source: "interactive" },
      {
        cwd: repoRoot,
        hasUI: true,
        mode: "tui",
        model: { provider: "anthropic", id: "claude-sonnet-4-20250514" },
        modelRegistry: {
          find(provider: string, id: string) {
            return { provider, id, contextWindow: 200_000 }
          },
        },
        getContextUsage: () => ({ tokens: 1_000, contextWindow: 200_000, percent: 0.5 }),
        ui: {
          notify(message: string, level?: string) {
            notifications.push({ message, level })
          },
        },
      },
    )

    expect(result).toEqual({ action: "continue" })
    expect(setModelCalls).toEqual(["anthropic/claude-opus-4-1"])
    expect(notifications).toEqual([
      {
        message: "Switched model for 02-plan: anthropic/claude-opus-4-1",
        level: "info",
      },
    ])
  })

  test("input hook supports bare model ids by reusing the current provider", async () => {
    const eventHandlers = new Map<string, any[]>()
    const setModelCalls: string[] = []
    const repoRoot = `/tmp/pi-ce-model-routing-bare-${Date.now()}`
    await mkdir(path.join(repoRoot, ".pi"), { recursive: true })
    await writeFile(
      path.join(repoRoot, ".pi", "settings.json"),
      JSON.stringify({
        modelStrategy: {
          "03-work": "claude-opus-4-1",
        },
      }),
      "utf8",
    )

    const pi = {
      registerTool(_definition: { name: string }) {
        // no-op
      },
      on(event: string, handler: any) {
        const handlers = eventHandlers.get(event) ?? []
        handlers.push(handler)
        eventHandlers.set(event, handlers)
      },
      registerCommand(_name: string, _def: any) {
        // no-op
      },
      async setModel(model: { provider: string, id: string }) {
        setModelCalls.push(`${model.provider}/${model.id}`)
        return true
      },
    }

    ceCoreExtension(pi as never)

    const inputHandlers = eventHandlers.get("input") ?? []
    const result = await inputHandlers[0](
      { text: "/skill:03-work docs/plans/demo-plan.md", source: "interactive" },
      {
        cwd: repoRoot,
        hasUI: false,
        model: { provider: "anthropic", id: "claude-sonnet-4-20250514" },
        modelRegistry: {
          find(provider: string, id: string) {
            return { provider, id, contextWindow: 200_000 }
          },
        },
        getContextUsage: () => ({ tokens: 1_000, contextWindow: 200_000, percent: 0.5 }),
        ui: {
          notify() {
            // no-op
          },
        },
      },
    )

    expect(result).toEqual({ action: "continue" })
    expect(setModelCalls).toEqual(["anthropic/claude-opus-4-1"])
  })

  test("input hook switches model for 06-next and 07-worktree stage commands", async () => {
    // Arrange
    const eventHandlers = new Map<string, any[]>()
    const setModelCalls: string[] = []
    const repoRoot = `/tmp/pi-ce-model-routing-aux-stages-${Date.now()}`
    await mkdir(path.join(repoRoot, ".pi"), { recursive: true })
    await writeFile(
      path.join(repoRoot, ".pi", "settings.json"),
      JSON.stringify({
        modelStrategy: {
          "06-next": "anthropic/claude-haiku-4-20250414",
          "07-worktree": "anthropic/claude-sonnet-4-20250514",
        },
      }),
      "utf8",
    )

    const pi = {
      registerTool(_definition: { name: string }) {
        // no-op
      },
      on(event: string, handler: any) {
        const handlers = eventHandlers.get(event) ?? []
        handlers.push(handler)
        eventHandlers.set(event, handlers)
      },
      registerCommand(_name: string, _def: any) {
        // no-op
      },
      async setModel(model: { provider: string, id: string }) {
        setModelCalls.push(`${model.provider}/${model.id}`)
        return true
      },
    }

    ceCoreExtension(pi as never)

    const inputHandlers = eventHandlers.get("input") ?? []
    expect(inputHandlers.length).toBeGreaterThan(0)

    // Act
    await inputHandlers[0](
      { text: "/skill:06-next", source: "interactive" },
      {
        cwd: repoRoot,
        hasUI: true,
        mode: "tui",
        model: { provider: "anthropic", id: "claude-sonnet-4-20250514" },
        modelRegistry: {
          find(provider: string, id: string) {
            return { provider, id, contextWindow: 200_000 }
          },
        },
        getContextUsage: () => ({ tokens: 1_000, contextWindow: 200_000, percent: 0.5 }),
        ui: {
          notify() {
            // no-op
          },
        },
      },
    )
    await inputHandlers[0](
      { text: "/skill:07-worktree feature-x", source: "interactive" },
      {
        cwd: repoRoot,
        hasUI: true,
        mode: "tui",
        // Reflects the model the first switch landed on.
        model: { provider: "anthropic", id: "claude-haiku-4-20250414" },
        modelRegistry: {
          find(provider: string, id: string) {
            return { provider, id, contextWindow: 200_000 }
          },
        },
        getContextUsage: () => ({ tokens: 1_000, contextWindow: 200_000, percent: 0.5 }),
        ui: {
          notify() {
            // no-op
          },
        },
      },
    )

    // Assert
    expect(setModelCalls).toEqual([
      "anthropic/claude-haiku-4-20250414",
      "anthropic/claude-sonnet-4-20250514",
    ])
  })

  test("tool_call hook switches model when the agent reads a stage SKILL.md", async () => {
    // Arrange
    const eventHandlers = new Map<string, any[]>()
    const setModelCalls: string[] = []
    const repoRoot = `/tmp/pi-ce-model-routing-skill-read-${Date.now()}`
    await mkdir(path.join(repoRoot, ".pi"), { recursive: true })
    await writeFile(
      path.join(repoRoot, ".pi", "settings.json"),
      JSON.stringify({
        modelStrategy: {
          "03-work": "anthropic/claude-sonnet-4-20250514",
        },
      }),
      "utf8",
    )

    const pi = {
      registerTool(_definition: { name: string }) {
        // no-op
      },
      on(event: string, handler: any) {
        const handlers = eventHandlers.get(event) ?? []
        handlers.push(handler)
        eventHandlers.set(event, handlers)
      },
      registerCommand(_name: string, _def: any) {
        // no-op
      },
      async setModel(model: { provider: string, id: string }) {
        setModelCalls.push(`${model.provider}/${model.id}`)
        return true
      },
    }

    ceCoreExtension(pi as never)

    const toolCallHandlers = eventHandlers.get("tool_call") ?? []
    expect(toolCallHandlers.length).toBeGreaterThan(0)

    const ctx = {
      cwd: repoRoot,
      hasUI: true,
      mode: "tui",
      model: { provider: "anthropic", id: "claude-haiku-4-20250414" },
      modelRegistry: {
        find(provider: string, id: string) {
          return { provider, id, contextWindow: 200_000 }
        },
      },
      getContextUsage: () => ({ tokens: 1_000, contextWindow: 200_000, percent: 0.5 }),
      ui: {
        notify() {
          // no-op
        },
      },
    }

    // Act
    const result = await toolCallHandlers[0](
      {
        toolName: "read",
        toolCallId: "call-1",
        input: {
          path: `/Users/test/.pi/agent/npm/node_modules/@leing2021/super-pi/skills/03-work/SKILL.md`,
        },
      },
      ctx,
    )
    // Bare relative path (read tool allows relative paths) also routes.
    await toolCallHandlers[0](
      {
        toolName: "read",
        toolCallId: "call-2",
        input: { path: "skills/03-work/SKILL.md" },
      },
      ctx,
    )

    // Assert
    expect(result).toBeUndefined()
    expect(setModelCalls).toEqual([
      "anthropic/claude-sonnet-4-20250514",
      "anthropic/claude-sonnet-4-20250514",
    ])
  })

  test("tool_call hook ignores reads outside stage skill paths", async () => {
    // Arrange
    const eventHandlers = new Map<string, any[]>()
    const setModelCalls: string[] = []
    const repoRoot = `/tmp/pi-ce-model-routing-non-skill-read-${Date.now()}`
    await mkdir(path.join(repoRoot, ".pi"), { recursive: true })
    await writeFile(
      path.join(repoRoot, ".pi", "settings.json"),
      JSON.stringify({
        modelStrategy: {
          "03-work": "anthropic/claude-sonnet-4-20250514",
        },
      }),
      "utf8",
    )

    const pi = {
      registerTool(_definition: { name: string }) {
        // no-op
      },
      on(event: string, handler: any) {
        const handlers = eventHandlers.get(event) ?? []
        handlers.push(handler)
        eventHandlers.set(event, handlers)
      },
      registerCommand(_name: string, _def: any) {
        // no-op
      },
      async setModel(model: { provider: string, id: string }) {
        setModelCalls.push(`${model.provider}/${model.id}`)
        return true
      },
    }

    ceCoreExtension(pi as never)

    const toolCallHandlers = eventHandlers.get("tool_call") ?? []
    expect(toolCallHandlers.length).toBeGreaterThan(0)

    const ctx = {
      cwd: repoRoot,
      hasUI: false,
      model: { provider: "anthropic", id: "claude-haiku-4-20250414" },
      modelRegistry: {
        find(provider: string, id: string) {
          return { provider, id, contextWindow: 200_000 }
        },
      },
      getContextUsage: () => ({ tokens: 1_000, contextWindow: 200_000, percent: 0.5 }),
      ui: {
        notify() {
          // no-op
        },
      },
    }

    // Act
    await toolCallHandlers[0](
      {
        toolName: "read",
        toolCallId: "call-1",
        input: { path: `${repoRoot}/extensions/ce-core/index.ts` },
      },
      ctx,
    )
    await toolCallHandlers[0](
      {
        toolName: "read",
        toolCallId: "call-2",
        input: {
          path: `/Users/test/super-pi/skills/99-unknown/SKILL.md`,
        },
      },
      ctx,
    )

    // Assert
    expect(setModelCalls).toEqual([])
  })

  test("input hook switches thinking level through ExtensionAPI", async () => {
    const eventHandlers = new Map<string, any[]>()
    const thinkingCalls: string[] = []
    const notifications: Array<{ message: string, level?: string }> = []
    const repoRoot = `/tmp/pi-ce-thinking-routing-${Date.now()}`
    await mkdir(path.join(repoRoot, ".pi"), { recursive: true })
    await writeFile(
      path.join(repoRoot, ".pi", "settings.json"),
      JSON.stringify({
        thinkingStrategy: {
          "02-plan": "high",
        },
      }),
      "utf8",
    )

    const pi = {
      registerTool(_definition: { name: string }) {
        // no-op
      },
      on(event: string, handler: any) {
        const handlers = eventHandlers.get(event) ?? []
        handlers.push(handler)
        eventHandlers.set(event, handlers)
      },
      registerCommand(_name: string, _def: any) {
        // no-op
      },
      getThinkingLevel() {
        return "medium"
      },
      setThinkingLevel(level: string) {
        thinkingCalls.push(level)
      },
    }

    ceCoreExtension(pi as never)

    const inputHandlers = eventHandlers.get("input") ?? []
    const result = await inputHandlers[0](
      { text: "/skill:02-plan docs/plans/demo-plan.md", source: "interactive" },
      {
        cwd: repoRoot,
        hasUI: true,
        mode: "tui",
        model: { provider: "anthropic", id: "claude-sonnet-4-20250514" },
        modelRegistry: {
          find(provider: string, id: string) {
            return { provider, id, contextWindow: 200_000 }
          },
        },
        getContextUsage: () => ({ tokens: 1_000, contextWindow: 200_000, percent: 0.5 }),
        ui: {
          notify(message: string, level?: string) {
            notifications.push({ message, level })
          },
        },
      },
    )

    expect(result).toEqual({ action: "continue" })
    expect(thinkingCalls).toEqual(["high"])
    expect(notifications).toEqual([
      {
        message: "Switched thinking level for 02-plan: high",
        level: "info",
      },
    ])
  })

  test("input hook maps thinkingStrategy max level without silent downgrade", async () => {
    const eventHandlers = new Map<string, any[]>()
    const thinkingCalls: string[] = []
    const notifications: Array<{ message: string, level?: string }> = []
    const repoRoot = `/tmp/pi-ce-thinking-max-${Date.now()}`
    await mkdir(path.join(repoRoot, ".pi"), { recursive: true })
    await writeFile(
      path.join(repoRoot, ".pi", "settings.json"),
      JSON.stringify({ thinkingStrategy: { "02-plan": "max" } }),
      "utf8",
    )

    const pi = {
      registerTool() {},
      on(event: string, handler: any) {
        const handlers = eventHandlers.get(event) ?? []
        handlers.push(handler)
        eventHandlers.set(event, handlers)
      },
      registerCommand() {},
      getThinkingLevel() { return "medium" },
      setThinkingLevel(level: string) { thinkingCalls.push(level) },
    }

    ceCoreExtension(pi as never)
    const inputHandlers = eventHandlers.get("input") ?? []

    const result = await inputHandlers[0](
      { text: "/skill:02-plan docs/plans/demo-plan.md", source: "interactive" },
      {
        cwd: repoRoot,
        hasUI: true,
        mode: "tui",
        model: { provider: "anthropic", id: "claude-sonnet-4-20250514" },
        modelRegistry: { find(provider: string, id: string) { return { provider, id, contextWindow: 200_000 } } }, getContextUsage: () => ({ tokens: 1_000, contextWindow: 200_000, percent: 0.5 }),
        ui: { notify(message: string, level?: string) { notifications.push({ message, level }) } },
      },
    )

    expect(result).toEqual({ action: "continue" })
    expect(thinkingCalls).toEqual(["max"])
    expect(notifications).toEqual([
      {
        message: "Switched thinking level for 02-plan: max",
        level: "info",
      },
    ])
  })

  test("input hook warns on unknown thinking level instead of silent medium", async () => {
    const eventHandlers = new Map<string, any[]>()
    const thinkingCalls: string[] = []
    const notifications: Array<{ message: string, level?: string }> = []
    const repoRoot = `/tmp/pi-ce-thinking-unknown-${Date.now()}`
    await mkdir(path.join(repoRoot, ".pi"), { recursive: true })
    await writeFile(
      path.join(repoRoot, ".pi", "settings.json"),
      JSON.stringify({ thinkingStrategy: { "02-plan": "ultra" } }),
      "utf8",
    )

    const pi = {
      registerTool() {},
      on(event: string, handler: any) {
        const handlers = eventHandlers.get(event) ?? []
        handlers.push(handler)
        eventHandlers.set(event, handlers)
      },
      registerCommand() {},
      getThinkingLevel() { return "high" },
      setThinkingLevel(level: string) { thinkingCalls.push(level) },
    }

    ceCoreExtension(pi as never)
    const inputHandlers = eventHandlers.get("input") ?? []

    const result = await inputHandlers[0](
      { text: "/skill:02-plan docs/plans/demo-plan.md", source: "interactive" },
      {
        cwd: repoRoot,
        hasUI: true,
        mode: "tui",
        model: { provider: "anthropic", id: "claude-sonnet-4-20250514" },
        modelRegistry: { find(provider: string, id: string) { return { provider, id, contextWindow: 200_000 } } }, getContextUsage: () => ({ tokens: 1_000, contextWindow: 200_000, percent: 0.5 }),
        ui: { notify(message: string, level?: string) { notifications.push({ message, level }) } },
      },
    )

    expect(result).toEqual({ action: "continue" })
    expect(thinkingCalls).toEqual(["medium"])
    expect(notifications).toEqual([
      {
        message: "Unknown thinking level for 02-plan: ultra, falling back to medium",
        level: "warning",
      },
      {
        message: "Switched thinking level for 02-plan: medium",
        level: "info",
      },
    ])
  })

  test("input hook normalizes all documented thinking levels", async () => {
    const cases: Array<[string, string]> = [
      ["off", "off"],
      ["minimal", "minimal"],
      ["low", "low"],
      ["medium", "medium"],
      ["high", "high"],
      ["xhigh", "xhigh"],
      ["max", "max"],
      ["MAX", "max"],
      ["0", "low"],
      ["1", "medium"],
      ["2", "high"],
    ]

    for (const [configured, expected] of cases) {
      const eventHandlers = new Map<string, any[]>()
      const thinkingCalls: string[] = []
      const repoRoot = `/tmp/pi-ce-thinking-levels-${Date.now()}-${expected}`
      await mkdir(path.join(repoRoot, ".pi"), { recursive: true })
      await writeFile(
        path.join(repoRoot, ".pi", "settings.json"),
        JSON.stringify({ thinkingStrategy: { "02-plan": configured } }),
        "utf8",
      )

      const pi = {
        registerTool() {},
        on(event: string, handler: any) {
          const handlers = eventHandlers.get(event) ?? []
          handlers.push(handler)
          eventHandlers.set(event, handlers)
        },
        registerCommand() {},
        getThinkingLevel() { return "__unset__" },
        setThinkingLevel(level: string) { thinkingCalls.push(level) },
      }

      ceCoreExtension(pi as never)
      const inputHandlers = eventHandlers.get("input") ?? []

      await inputHandlers[0](
        { text: "/skill:02-plan docs/plans/demo-plan.md", source: "interactive" },
        {
          cwd: repoRoot,
          hasUI: true,
          mode: "tui",
          model: { provider: "anthropic", id: "claude-sonnet-4-20250514" },
          modelRegistry: { find(provider: string, id: string) { return { provider, id, contextWindow: 200_000 } } }, getContextUsage: () => ({ tokens: 1_000, contextWindow: 200_000, percent: 0.5 }),
          ui: { notify() {} },
        },
      )

      expect(thinkingCalls).toEqual([expected])
    }
  })

  test("input hook skips model switch during streaming steer", async () => {
    const eventHandlers = new Map<string, any[]>()
    const setModelCalls: string[] = []
    const repoRoot = `/tmp/pi-ce-steer-guard-${Date.now()}`
    await mkdir(path.join(repoRoot, ".pi"), { recursive: true })
    await writeFile(
      path.join(repoRoot, ".pi", "settings.json"),
      JSON.stringify({ modelStrategy: { "02-plan": "anthropic/claude-opus-4-1" } }),
      "utf8",
    )

    const pi = {
      registerTool() {},
      on(event: string, handler: any) {
        const handlers = eventHandlers.get(event) ?? []
        handlers.push(handler)
        eventHandlers.set(event, handlers)
      },
      registerCommand() {},
      async setModel() { setModelCalls.push("called") ; return true },
    }

    ceCoreExtension(pi as never)
    const inputHandlers = eventHandlers.get("input") ?? []

    const result = await inputHandlers[0](
      { text: "/skill:02-plan docs/plans/demo.md", source: "interactive", streamingBehavior: "steer" },
      { cwd: repoRoot, hasUI: true, model: { provider: "anthropic", id: "sonnet" }, modelRegistry: { find: (p: string, i: string) => ({ provider: p, id: i }) }, ui: { notify() {} } },
    )

    expect(result).toEqual({ action: "continue" })
    expect(setModelCalls).toEqual([])
  })

  test("input hook proceeds with model switch during followUp", async () => {
    const eventHandlers = new Map<string, any[]>()
    const setModelCalls: string[] = []
    const repoRoot = `/tmp/pi-ce-followup-guard-${Date.now()}`
    await mkdir(path.join(repoRoot, ".pi"), { recursive: true })
    await writeFile(
      path.join(repoRoot, ".pi", "settings.json"),
      JSON.stringify({ modelStrategy: { "02-plan": "anthropic/claude-opus-4-1" } }),
      "utf8",
    )

    const pi = {
      registerTool() {},
      on(event: string, handler: any) {
        const handlers = eventHandlers.get(event) ?? []
        handlers.push(handler)
        eventHandlers.set(event, handlers)
      },
      registerCommand() {},
      async setModel() { setModelCalls.push("called") ; return true },
    }

    ceCoreExtension(pi as never)
    const inputHandlers = eventHandlers.get("input") ?? []

    const result = await inputHandlers[0](
      { text: "/skill:02-plan docs/plans/demo.md", source: "interactive", streamingBehavior: "followUp" },
      { cwd: repoRoot, hasUI: true, mode: "tui", model: { provider: "anthropic", id: "sonnet" }, modelRegistry: { find: (p: string, i: string) => ({ provider: p, id: i, contextWindow: 200_000 }) }, getContextUsage: () => ({ tokens: 1_000, contextWindow: 200_000, percent: 0.5 }), ui: { notify() {} } },
    )

    expect(result).toEqual({ action: "continue" })
    expect(setModelCalls).toEqual(["called"])
  })

  test("input hook skips UI notifications in non-interactive modes", async () => {
    const eventHandlers = new Map<string, any[]>()
    const notifications: string[] = []
    const repoRoot = `/tmp/pi-ce-mode-guard-${Date.now()}`
    await mkdir(path.join(repoRoot, ".pi"), { recursive: true })
    await writeFile(
      path.join(repoRoot, ".pi", "settings.json"),
      JSON.stringify({ thinkingStrategy: { "02-plan": "high" } }),
      "utf8",
    )

    const pi = {
      registerTool() {},
      on(event: string, handler: any) {
        const handlers = eventHandlers.get(event) ?? []
        handlers.push(handler)
        eventHandlers.set(event, handlers)
      },
      registerCommand() {},
      getThinkingLevel() { return "medium" },
      setThinkingLevel() {},
    }

    ceCoreExtension(pi as never)
    const inputHandlers = eventHandlers.get("input") ?? []

    // JSON mode — should not notify
    await inputHandlers[0](
      { text: "/skill:02-plan docs/plans/demo.md", source: "rpc" },
      { cwd: repoRoot, mode: "json", hasUI: false, model: { provider: "anthropic", id: "sonnet" }, modelRegistry: { find: () => ({ provider: "anthropic", id: "opus" }) }, ui: { notify(msg: string) { notifications.push(msg) } } },
    )

    expect(notifications).toEqual([])
  })

  test("context_handoff wrapper passes structured runtime-memory fields through", async () => {
    const definitions = new Map<string, any>()
    const pi = {
      registerTool(definition: { name: string }) {
        definitions.set(definition.name, definition)
      },
      on(_event: string, _handler: any) {
        // no-op for tests
      },
      registerCommand(_name: string, _def: any) {
        // no-op for tests
      },
    }

    ceCoreExtension(pi as never)

    const contextHandoff = definitions.get("context_handoff")
    const repoRoot = `/tmp/pi-ce-handoff-wrapper-${Date.now()}`

    const result = await contextHandoff.execute("tool-call-id", {
      operation: "save",
      repoRoot,
      currentStage: "03-work",
      nextStage: "04-review",
      activeFiles: ["src/a.ts"],
      currentTruth: ["Fact A", "Fact B"],
      invalidatedAssumptions: ["Old assumption"],
      openDecisions: ["Decision X"],
      recentlyAccessedFiles: ["file1.ts"],
      compressionRisk: ["Risk Z"],
    })

    expect(result.details.currentTruth).toEqual(["Fact A", "Fact B"])
    expect(result.details.invalidatedAssumptions).toEqual(["Old assumption"])
    expect(result.details.openDecisions).toEqual(["Decision X"])
    expect(result.details.recentlyAccessedFiles).toEqual(["file1.ts"])
    expect(result.details.compressionRisk).toEqual(["Risk Z"])
  })

  test("context_handoff wrapper injects measured context usage from ctx", async () => {
    const definitions = new Map<string, any>()
    const pi = {
      registerTool(definition: { name: string }) {
        definitions.set(definition.name, definition)
      },
      on(_event: string, _handler: any) {},
      registerCommand(_name: string, _def: any) {},
    }

    ceCoreExtension(pi as never)

    const contextHandoff = definitions.get("context_handoff")
    const repoRoot = `/tmp/pi-ce-handoff-usage-ctx-${Date.now()}`
    const ctx = {
      getContextUsage: () => ({ tokens: 160_000, contextWindow: 200_000, percent: 80 }),
    }

    const result = await contextHandoff.execute(
      "tool-call-id",
      { operation: "save", repoRoot, currentStage: "03-work" },
      undefined,
      undefined,
      ctx,
    )

    expect(result.details.contextHealth).toBe("heavy")
    expect(result.details.contextHealthSource).toBe("measured")
    expect(result.details.contextUsage?.percent).toBe(80)
  })

  test("context_handoff wrapper: explicit contextUsage param wins over ctx measurement", async () => {
    const definitions = new Map<string, any>()
    const pi = {
      registerTool(definition: { name: string }) {
        definitions.set(definition.name, definition)
      },
      on(_event: string, _handler: any) {},
      registerCommand(_name: string, _def: any) {},
    }

    ceCoreExtension(pi as never)

    const contextHandoff = definitions.get("context_handoff")
    const repoRoot = `/tmp/pi-ce-handoff-usage-param-${Date.now()}`
    let ctxCalls = 0
    const ctx = {
      getContextUsage: () => {
        ctxCalls += 1
        return { tokens: 160_000, contextWindow: 200_000, percent: 80 }
      },
    }

    const result = await contextHandoff.execute(
      "tool-call-id",
      {
        operation: "save",
        repoRoot,
        currentStage: "03-work",
        contextUsage: { tokens: 40_000, contextWindow: 200_000, percent: 20 },
      },
      undefined,
      undefined,
      ctx,
    )

    expect(ctxCalls).toBe(0)
    expect(result.details.contextHealth).toBe("good")
    expect(result.details.contextUsage?.percent).toBe(20)
  })

  test("context_handoff wrapper: ctx without getContextUsage keeps default behavior", async () => {
    const definitions = new Map<string, any>()
    const pi = {
      registerTool(definition: { name: string }) {
        definitions.set(definition.name, definition)
      },
      on(_event: string, _handler: any) {},
      registerCommand(_name: string, _def: any) {},
    }

    ceCoreExtension(pi as never)

    const contextHandoff = definitions.get("context_handoff")
    const repoRoot = `/tmp/pi-ce-handoff-usage-noctx-${Date.now()}`

    const result = await contextHandoff.execute(
      "tool-call-id",
      { operation: "save", repoRoot, currentStage: "03-work" },
      undefined,
      undefined,
      {},
    )

    expect(result.details.contextHealth).toBe("watch")
    expect(result.details.contextHealthSource).toBe("default")
    expect(result.details.contextUsage).toBeUndefined()
  })

  test("context_handoff wrapper supports validate operation with probes and checks", async () => {
    const definitions = new Map<string, any>()
    const pi = {
      registerTool(definition: { name: string }) {
        definitions.set(definition.name, definition)
      },
      on(_event: string, _handler: any) {
        // no-op for tests
      },
      registerCommand(_name: string, _def: any) {
        // no-op for tests
      },
    }

    ceCoreExtension(pi as never)

    const contextHandoff = definitions.get("context_handoff")
    const repoRoot = `/tmp/pi-ce-handoff-validate-wrapper-${Date.now()}`

    // First save a handoff with recall + continuation evidence
    await contextHandoff.execute("tool-call-id", {
      operation: "save",
      repoRoot,
      currentStage: "02-plan",
      nextStage: "03-work",
      currentTruth: ["Fact A"],
      handoffMarkdown: "## Current Task\nTask.\n\n## Next Minimal Step\nDo it.\n",
    })

    // Now validate
    const result = await contextHandoff.execute("tool-call-id", {
      operation: "validate",
      repoRoot,
    })

    expect(result.details.operation).toBe("validate")
    expect(result.details.ok).toBe(true)
    expect(result.details.probes).toBeDefined()
    expect(result.details.probes.recall).toBe(true)
    expect(result.details.probes.continuation).toBe(true)
    expect(result.details.checks).toBeDefined()
    expect(result.details.checks.length).toBeGreaterThan(0)
    expect(result.details.recommendedAction).toBe("continue")
  })
})

describe("ask_user_question custom selector component", () => {
  const noopTheme = { fg: (_c: string, t: string) => t }

  test("renders question and all options without throwing", () => {
    const selector = new AskUserQuestionSelector(
      { question: "Pick\nwith detail", displayOptions: ["A", "B", "Other (#2)"], customLabel: "Other (#2)" },
      noopTheme,
      () => {},
    )
    const lines = selector.render(60)
    expect(lines.length).toBeGreaterThan(0)
    expect(lines.join("\n")).toContain("Pick")
    expect(lines.join("\n")).toContain("A")
  })

  test("shows long option text in full on wide terminals (render-width truncation, not pre-truncated labels)", () => {
    // Regression: labels used to be truncated to 60 cols in the tool layer, so
    // wide terminals still showed `…` even though render() had the real width.
    const longLabel = `推荐方案 —A2 窗内先做: 批量/自动发车 watcher + ${"x".repeat(60)}`
    const selector = new AskUserQuestionSelector(
      { question: "q", displayOptions: [longLabel], customLabel: null },
      noopTheme,
      () => {},
    )
    const wide = selector.render(220).join("\n")
    expect(wide).toContain(longLabel)
    const narrow = selector.render(60)
    for (const line of narrow) {
      expect(visibleWidth(line)).toBeLessThanOrEqual(60)
    }
  })

  test("scrolls down and selects the correct index on Enter", () => {
    const displayOptions = Array.from({ length: 15 }, (_, i) => `opt-${i}`)
    let captured: { selectedLabel: string | null } | null = null
    const selector = new AskUserQuestionSelector(
      { question: "q", displayOptions, customLabel: null },
      noopTheme,
      (result) => { captured = result },
    )
    // Move down past the visible window to trigger scrolling.
    for (let i = 0; i < 12; i++) selector.handleInput("\u001b[B") // down
    selector.handleInput("\r") // enter

    expect(captured).not.toBeNull()
    expect(captured!.selectedLabel).toBe("opt-12")
  })

  test("cancel returns null selection", () => {
    let captured: { selectedLabel: string | null } | null = null
    const selector = new AskUserQuestionSelector(
      { question: "q", displayOptions: ["A"], customLabel: null },
      noopTheme,
      (result) => { captured = result },
    )
    selector.handleInput("\u001b") // escape
    expect(captured).not.toBeNull()
    expect(captured!.selectedLabel).toBeNull()
  })

  test("Enter via newline (\\n) also commits and is idempotent", () => {
    let captured: { selectedLabel: string | null } | null = null
    const selector = new AskUserQuestionSelector(
      { question: "q", displayOptions: ["A", "B"], customLabel: null },
      noopTheme,
      (result) => { captured = result },
    )
    selector.handleInput("\n") // newline commit
    const first = captured!
    // A second input must not re-resolve (double-done guard).
    selector.handleInput("\u001b")
    expect(first.selectedLabel).toBe("A")
    expect(captured as { selectedLabel: string | null } | null).toStrictEqual(first)
  })

  test("number keys 1-9 immediately select matching option", () => {
    let captured: { selectedLabel: string | null } | null = null
    const selector = new AskUserQuestionSelector(
      { question: "Pick", displayOptions: ["Alpha", "Beta", "Gamma"], customLabel: null },
      noopTheme,
      (result) => { captured = result },
    )
    selector.handleInput("2")
    expect(captured).not.toBeNull()
    expect(captured!.selectedLabel).toBe("Beta")
  })

  test("renders 1. and 2. prefixes for the first options", () => {
    const selector = new AskUserQuestionSelector(
      { question: "Pick", displayOptions: ["Alpha", "Beta"], customLabel: null },
      noopTheme,
      () => {},
    )
    const lines = selector.render(60)
    const joined = lines.join("\n")
    expect(joined).toContain("1. Alpha")
    expect(joined).toContain("2. Beta")
  })

  test("Ctrl+] toggles collapsed mode for transcript peeking", () => {
    const selector = new AskUserQuestionSelector(
      { question: "Check history", displayOptions: ["A", "B"], customLabel: null },
      noopTheme,
      () => {},
    )
    let lines = selector.render(60)
    expect(lines.join("\n")).toContain("1. A")

    // Press Ctrl+] (\u001d)
    selector.handleInput("\u001d")
    lines = selector.render(60)
    expect(lines.join("\n")).toContain("Ctrl+] to expand")
    expect(lines.join("\n")).not.toContain("1. A")

    // Pressing option numbers while collapsed should not select
    let captured: any = null
    const collapsedSelector = new AskUserQuestionSelector(
      { question: "Check history", displayOptions: ["A", "B"], customLabel: null },
      noopTheme,
      (res) => { captured = res },
    )
    collapsedSelector.handleInput("\u001d")
    collapsedSelector.handleInput("1")
    expect(captured).toBeNull()

    // Press Ctrl+] again to expand and select
    collapsedSelector.handleInput("\u001d")
    collapsedSelector.handleInput("1")
    expect(captured).not.toBeNull()
    expect(captured.selectedLabel).toBe("A")
  })

  test("Esc while collapsed uncollapses without cancelling the prompt", () => {
    let captured: any = null
    const selector = new AskUserQuestionSelector(
      { question: "Check history", displayOptions: ["A", "B"], customLabel: null },
      noopTheme,
      (res) => { captured = res },
    )
    // Collapse via Ctrl+]
    selector.handleInput("\u001d")
    let lines = selector.render(60)
    expect(lines.join("\n")).toContain("Ctrl+] to expand")

    // Press Esc while collapsed -> uncollapses, does NOT cancel
    selector.handleInput("\u001b")
    expect(captured).toBeNull()
    lines = selector.render(60)
    expect(lines.join("\n")).toContain("1. A")

    // Now press Esc while expanded -> cancels
    selector.handleInput("\u001b")
    expect(captured).not.toBeNull()
    expect(captured.selectedLabel).toBeNull()
  })

  test("non-digit or invalid digit strings are ignored by number picker", () => {
    let captured: any = null
    const selector = new AskUserQuestionSelector(
      { question: "Pick", displayOptions: ["Alpha", "Beta", "Gamma"], customLabel: null },
      noopTheme,
      (res) => { captured = res },
    )
    selector.handleInput("3x")
    expect(captured).toBeNull()
    selector.handleInput("0")
    expect(captured).toBeNull()
    selector.handleInput("4")
    expect(captured).toBeNull()
    selector.handleInput("3")
    expect(captured).not.toBeNull()
    expect(captured.selectedLabel).toBe("Gamma")
  })
})

describe("ask_user_question registration serialization", () => {
  function registerOnlyAskUserQuestion() {
    const definitions = new Map<string, any>()
    const pi = {
      registerTool(definition: { name: string }) {
        definitions.set(definition.name, definition)
      },
      on(_event: string, _handler: any) {},
      registerCommand(_name: string, _def: any) {},
    }
    ceCoreExtension(pi as never)
    return definitions.get("ask_user_question")
  }

  test("serializes concurrent ask_user_question UI calls (no parallel selectors)", async () => {
    const askUserQuestion = registerOnlyAskUserQuestion()
    let inFlight = 0
    let maxInFlight = 0
    const order: string[] = []

    const ctx: any = {
      hasUI: true,
      ui: {
        async input() { return null },
        async select(_question: string, options: string[]) {
          inFlight += 1
          maxInFlight = Math.max(maxInFlight, inFlight)
          order.push(`start-${options[0]}`)
          await new Promise((r) => setTimeout(r, 20))
          order.push(`end-${options[0]}`)
          inFlight -= 1
          return options[0]
        },
      },
    }

    await Promise.all([
      askUserQuestion.execute("id1", { question: "q1", options: ["A"], allowCustom: false }, undefined, undefined, ctx),
      askUserQuestion.execute("id2", { question: "q2", options: ["B"], allowCustom: false }, undefined, undefined, ctx),
    ])

    // Only one selector should run at a time.
    expect(maxInFlight).toBe(1)
    // Calls must be fully ordered (no interleaving).
    expect(order.join(" -> ")).toMatch(/start-.* -> end-.* -> start-.* -> end-.*/)
  })

  test("releases the queue after an error so the next question still runs", async () => {
    const askUserQuestion = registerOnlyAskUserQuestion()
    const order: string[] = []

    const ctx: any = {
      hasUI: true,
      ui: {
        async input() { return null },
        async select(_question: string, options: string[]) {
          order.push(`select-${options[0]}`)
          if (options[0] === "A") {
            throw new Error("boom")
          }
          return options[0]
        },
      },
    }

    const results = await Promise.allSettled([
      askUserQuestion.execute("id1", { question: "q1", options: ["A"], allowCustom: false }, undefined, undefined, ctx),
      askUserQuestion.execute("id2", { question: "q2", options: ["B"], allowCustom: false }, undefined, undefined, ctx),
    ])

    // First rejects, second resolves despite the earlier failure.
    expect(results[0].status).toBe("rejected")
    expect(results[1].status).toBe("fulfilled")
    expect(order).toEqual(["select-A", "select-B"])
  })

  test("uses ctx.ui.custom scrollable UI in tui mode when available", async () => {
    const askUserQuestion = registerOnlyAskUserQuestion()
    const longOption = "Option A: DashScope\nlong description body"
    const selectCalls: string[] = []
    let customFactory: any = null

    const ctx: any = {
      hasUI: true,
      mode: "tui",
      ui: {
        async input() { return null },
        async select() { selectCalls.push("called"); return null },
        async custom<T>(factory: any): Promise<T> {
          customFactory = factory
          const result: { value: T | null } = { value: null }
          const component = await factory(
            {},
            { fg: (_c: string, t: string) => t },
            {},
            (selection: T) => { result.value = selection },
          )
          // Drive the component to select the first option (Enter).
          component.handleInput("\r")
          return result.value as T
        },
      },
    }

    const result = await askUserQuestion.execute(
      "id1",
      { question: "Pick embedding model", options: [longOption, "plan"], allowCustom: false },
      undefined, undefined, ctx,
    )

    // custom was attempted and select fallback was NOT used.
    expect(selectCalls).toEqual([])
    expect(customFactory).not.toBeNull()
    // The full original option is returned to the agent.
    expect(result.details.answer).toBe(longOption)
    expect(result.details.mode).toBe("select")
  })

  test("falls back to ctx.ui.select when custom is unavailable even in tui mode", async () => {
    const askUserQuestion = registerOnlyAskUserQuestion()
    // >60 display columns: locks the fallback wiring (maxLabelWidth = 60), so
    // removing it (labels wrap, layout breaks) or adding it to the custom
    // branch (60-col pre-truncation regression) both fail this test.
    const longOption = `L${"x".repeat(79)}`
    let selectCalled = false
    let seen: string[] = []

    const ctx: any = {
      hasUI: true,
      mode: "tui",
      ui: {
        async input() { return null },
        async select(_q: string, options: string[]) {
          selectCalled = true
          seen = options
          return options[0]
        },
        // No custom method.
      },
    }

    const result = await askUserQuestion.execute(
      "id1",
      { question: "Pick", options: [longOption, "B"], allowCustom: false },
      undefined, undefined, ctx,
    )

    expect(selectCalled).toBe(true)
    // The fallback adapter's maxLabelWidth cap is applied to what it renders,
    // while the agent still receives the full original option text.
    expect(seen[0].length).toBeLessThanOrEqual(61) // 60 cols + ellipsis
    expect(result.details.answer).toBe(longOption)
  })
})

describe("compaction hooks", () => {
  function registerAndGetHandlers() {
    const eventHandlers = new Map<string, any[]>()
    const pi = {
      registerTool() {},
      on(event: string, handler: any) {
        const handlers = eventHandlers.get(event) ?? []
        handlers.push(handler)
        eventHandlers.set(event, handlers)
      },
      registerCommand() {},
    }
    ceCoreExtension(pi as never)
    return eventHandlers
  }

  test("session_before_tree appends focus instructions to branch summaries prompt", async () => {
    const handlers = registerAndGetHandlers()
    const treeHandlers = handlers.get("session_before_tree") ?? []
    expect(treeHandlers.length).toBe(1)

    const result = await treeHandlers[0]({
      type: "session_before_tree",
      preparation: {
        targetId: "entry-2",
        oldLeafId: "entry-1",
        commonAncestorId: null,
        entriesToSummarize: [],
        userWantsSummary: true,
      },
      signal: new AbortController().signal,
    })

    expect(result.customInstructions).toBe(COMPACTION_FOCUS_INSTRUCTIONS)
    // Append, not replace — keep pi's default branch-summary prompt
    expect(result.replaceInstructions).toBe(false)
  })

  test("focus instructions preserve abandoned-branch request and reason (pi 1.8.0 ships the message to the summarizer)", () => {
    expect(COMPACTION_FOCUS_INSTRUCTIONS).toContain("abandoned")
    expect(COMPACTION_FOCUS_INSTRUCTIONS).toContain("original request")
    expect(COMPACTION_FOCUS_INSTRUCTIONS).toContain("reason")
  })
})

describe("public exports", () => {
  test("only exports the extension default and public utility functions", async () => {
    const mod = await import("../extensions/ce-core/index")
    const exportNames = Object.keys(mod).filter(k => k !== "default")

    const expectedExports = [
      "createArtifactHelperTool",
      "createAskUserQuestionTool",
      "createWorkflowStateTool",
      "createWorktreeManagerTool",
      "createReviewRouterTool",
      "createSessionCheckpointTool",
      "createTaskSplitterTool",
      "createBrainstormDialogTool",
      "createPlanDiffTool",
      "createSessionHistoryTool",
      "createContextHandoffTool",
      "getBrainstormArtifactPath",
      "getPlanArtifactPath",
      "getSolutionArtifactPath",
      "getRunArtifactPath",
      "normalizeSlug",
      "filterBashOutput",
      "filterReadOutput",
      "COMPACTION_FOCUS_INSTRUCTIONS",
    ]

    expect(exportNames.sort()).toEqual(expectedExports.sort())
  })
})

describe("isolated_review registration wiring", () => {
  const failure = JSON.stringify({
    type: "message_end",
    message: {
      role: "assistant", provider: "example", model: "test-model", content: [],
      stopReason: "error", errorMessage: "Server requested 90s retry delay (max: 30s). 429 private detail",
      usage: { input: 0, output: 0, totalTokens: 0 },
    },
  })

  test.each([
    ["silent exit", "", "reviewer-silent-exit"],
    ["zero usage error", `${failure}\n`, "error (429)"],
    ["retry recovered but no artifact", `${failure}\n{"type":"message_end","message":{"role":"assistant","stopReason":"stop","content":[{"type":"text","text":"done"}]}}\n`, "missing-findings"],
  ])("%s without findings never completes", async (_, stdout, diagnostic) => {
    const repoRoot = await mkdtemp(path.join(tmpdir(), "review-exit-"))
    const findingsPath = path.join(repoRoot, "findings.md")
    const tool = createIsolatedReviewTool({
      probeCliVersion: async () => "1.12.0",
      spawnFn: () => ({
        stdout: { on: (_, emit) => emit(stdout) }, stderr: { on: () => {} },
        on: (_, exit) => queueMicrotask(() => exit(0)), kill: () => {}, killed: false,
      }),
    })
    try {
      const result = await tool.execute({ repoRoot, diffBase: "HEAD", findingsPath })
      expect(result.status).toBe("degraded")
      expect(result).toMatchObject({ spawnError: "child_failed", isolation: "degraded" })
      expect(result.summary).toContain(diagnostic)
      expect(result.summary).not.toContain("private detail")
      expect(readFileSync(findingsPath, "utf8")).toContain("spawn_error: child_failed")
    } finally {
      await rm(repoRoot, { recursive: true, force: true })
    }
  })

  test("forwards the AbortSignal from pi execute into the tool", () => {
    const indexContent = readFileSync(
      path.join(repoRootForWiring(), "extensions", "ce-core", "index.ts"),
      "utf8",
    )
    const registerBlock = indexContent.slice(
      indexContent.indexOf("name: isolatedReview.name"),
      indexContent.indexOf("name: sessionCheckpoint.name"),
    )
    expect(registerBlock).toContain("async execute(_toolCallId, params, signal, onUpdate)")
    expect(registerBlock).toContain("signal,")
    expect(registerBlock).toContain("onUpdate,")
  })
})

function repoRootForWiring(): string {
  return path.resolve(import.meta.dirname, "..")
}
