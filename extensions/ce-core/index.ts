import type { ExtensionAPI } from "@earendil-works/pi-coding-agent"
import { Type } from "typebox"
import { createArtifactHelperTool, type ArtifactType } from "./tools/artifact-helper"
import { createAskUserQuestionTool, CUSTOM_SENTINEL, MAX_OPTION_LABEL_WIDTH } from "./tools/ask-user-question"
import { createAskUserQuestionCustomFactory } from "./tools/ask-user-question-ui"
import { createWorkflowStateTool } from "./tools/workflow-state"
import { createWorktreeManagerTool } from "./tools/worktree-manager"
import { createReviewRouterTool } from "./tools/review-router"
import { createIsolatedReviewTool } from "./tools/isolated-review"
import { createSessionCheckpointTool, refreshContextStateAfterCheckpoint } from "./tools/session-checkpoint"
import { createTaskSplitterTool } from "./tools/task-splitter"
import { createBrainstormDialogTool } from "./tools/brainstorm-dialog"
import { createPlanDiffTool } from "./tools/plan-diff"
import { createSessionHistoryTool } from "./tools/session-history"
import { createContextHandoffTool } from "./tools/context-handoff"
import { filterBashOutput } from "./tools/bash-output-filter"
import { filterReadOutput } from "./tools/read-output-filter"
import { COMPACTION_FOCUS_INSTRUCTIONS } from "./tools/compaction-optimizer"
import {
  applyStageStrategies,
  armPendingPruneTransition,
  buildFallbackBlockPayload,
  clearPendingStageRouting,
  getLastRoutedStage,
  getPendingStageRouting,
  handleModelSelectEvent,
  looksLikeFileCarrier,
  notifyRouting,
  parseStageSkillName,
  parseStageSkillPath,
} from "./utils/stage-routing"
import { registerPruneHandlers } from "./utils/context-pruning"

/**
 * Module-level promise chain that serializes interactive `ask_user_question`
 * UI calls within a single Pi process.
 *
 * Why: `@earendil-works/pi-coding-agent` renders extension selectors via a
 * singleton field (`extensionSelector` / `extensionInput` in
 * `interactive-mode.js`). When two selector calls overlap, the second
 * overwrites the first, and the first promise never resolves — surfacing to
 * the agent as a silent `No result provided`. See
 * `docs/bug/ask-user-question-parallel-call-silent-failure.md`.
 *
 * This guard ensures at most one selector/input is on screen at a time.
 */
let askUserQuestionExclusiveChain: Promise<unknown> = Promise.resolve()

function runAskUserQuestionExclusive<T>(task: () => Promise<T>): Promise<T> {
  const run = askUserQuestionExclusiveChain.then(task, task)
  // Keep the chain robust: a rejected run must not poison subsequent calls.
  askUserQuestionExclusiveChain = run.then(
    () => undefined,
    () => undefined,
  )
  return run
}

/**
 * Build the UI adapter for `ask_user_question`.
 *
 * In interactive TUI mode with `ctx.ui.custom` available, route `select`
 * through the scrollable custom dialog so long questions/options stay readable
 * (see `docs/bug/ask-user-question-long-text-not-scrollable.md`). Otherwise
 * fall back to the built-in `ctx.ui.select()`.
 *
 * Label truncation policy:
 * - Custom selector: no tool-layer cap (`maxLabelWidth` omitted) — it receives
 *   the real terminal width in `render(width)` and truncates there, so wide
 *   terminals show the full option text.
 * - Built-in fallback: cap labels at {@link MAX_OPTION_LABEL_WIDTH} columns,
 *   because that renderer wraps long text into multiple rows and breaks the
 *   one-option-per-row layout (see `docs/bug/ask-user-question-long-options-truncated.md`).
 */
function buildAskUserQuestionUi(ctx: any): import("./tools/ask-user-question").AskUserQuestionUi {
  const useCustom = ctx?.mode === "tui" && typeof ctx?.ui?.custom === "function"
  const input = async (question: string) => (await ctx.ui.input(question)) ?? null
  const selectFallback = async (question: string, options: string[]) =>
    (await ctx.ui.select(question, options)) ?? null

  if (!useCustom) {
    return { input, select: selectFallback, maxLabelWidth: MAX_OPTION_LABEL_WIDTH }
  }

  const select = async (question: string, options: string[]): Promise<string | null> => {
    // The custom sentinel is appended last (if present) and matches
    // `CUSTOM_SENTINEL` or a `CUSTOM_SENTINEL (#n)` disambiguation suffix.
    const last = options.length > 0 ? options[options.length - 1] : null
    const customLabel = last !== null
      && (last === CUSTOM_SENTINEL || last.startsWith(`${CUSTOM_SENTINEL} (#`))
      ? last
      : null
    const factory = createAskUserQuestionCustomFactory({
      question,
      displayOptions: options,
      customLabel,
    })
    const selection = (await ctx.ui.custom(factory)) as
      { selectedLabel: string | null } | null | undefined
    return selection?.selectedLabel ?? null
  }

  return { input, select }
}

const artifactHelperParams = Type.Object({
  repoRoot: Type.String({ description: "Repository root where workflow artifacts should be created" }),
  artifactType: Type.Union([
    Type.Literal("brainstorm"),
    Type.Literal("plan"),
    Type.Literal("solution"),
    Type.Literal("run"),
  ], { description: "Artifact type to resolve" }),
  date: Type.Optional(Type.String({ description: "Date prefix for dated artifacts" })),
  topic: Type.Optional(Type.String({ description: "Topic or slug source for the artifact" })),
  category: Type.Optional(Type.String({ description: "Solution category for docs/solutions" })),
  skillName: Type.Optional(Type.String({ description: "Skill name for run artifacts" })),
  runId: Type.Optional(Type.String({ description: "Run identifier for runtime artifacts" })),
  ensureDir: Type.Optional(Type.Boolean({ description: "Create the parent directory when true" })),
})

const askUserQuestionParams = Type.Object({
  question: Type.String({ description: "Question shown to the user" }),
  options: Type.Optional(Type.Array(Type.Any(), { description: "Selectable options (strings or {label, description} objects)" })),
  allowCustom: Type.Optional(Type.Boolean({ description: "Allow a custom answer when options are present" })),
})

const workflowStateParams = Type.Object({
  repoRoot: Type.String({ description: "Repository root to scan for workflow artifacts" }),
})

const worktreeManagerParams = Type.Object({
  operation: Type.Union([
    Type.Literal("create"),
    Type.Literal("detect"),
    Type.Literal("merge"),
    Type.Literal("cleanup"),
  ], { description: "Worktree operation to perform" }),
  repoRoot: Type.String({ description: "Repository root" }),
  branchName: Type.Optional(Type.String({ description: "Feature branch name for create/merge/cleanup" })),
  worktreePath: Type.Optional(Type.String({ description: "Worktree directory path for cleanup" })),
})

const reviewRouterParams = Type.Object({
  filesChanged: Type.Array(Type.String(), { description: "List of file paths changed in the diff" }),
  insertions: Type.Number({ description: "Number of lines added" }),
  deletions: Type.Number({ description: "Number of lines removed" }),
})

const isolatedReviewParams = Type.Object({
  repoRoot: Type.String({ description: "Repository root" }),
  diffBase: Type.String({ description: "Diff base ref, e.g. main" }),
  findingsPath: Type.String({ description: "Absolute path where the reviewer session writes its findings artifact" }),
  promptPath: Type.Optional(Type.String({ description: "Optional prompt template path override" })),
  incrementalPreviousFindingsPath: Type.Optional(
    Type.String({ description: "Previous findings path for incremental re-review mode" }),
  ),
  timeoutMs: Type.Optional(Type.Number({ description: "Spawn timeout in ms (default 600000)" })),
})

const sessionCheckpointParams = Type.Object({
  operation: Type.Union([
    Type.Literal("save"),
    Type.Literal("load"),
    Type.Literal("list"),
    Type.Literal("fail"),
    Type.Literal("retry"),
  ], { description: "Checkpoint operation" }),
  repoRoot: Type.String({ description: "Repository root" }),
  planPath: Type.Optional(Type.String({ description: "Plan artifact path" })),
  completedUnits: Type.Optional(Type.Array(Type.String(), { description: "List of completed implementation unit names" })),
  failedUnit: Type.Optional(Type.String({ description: "Name of the unit that failed" })),
  error: Type.Optional(Type.String({ description: "Error message from the failure" })),
})

const splitterUnitSchema = Type.Object({
  name: Type.String({ description: "Implementation unit name" }),
  files: Type.Array(Type.String(), { description: "Files this unit touches" }),
})

const taskSplitterParams = Type.Object({
  units: Type.Array(splitterUnitSchema, { description: "Implementation units to analyze for dependencies" }),
})

const brainstormDialogParams = Type.Object({
  operation: Type.Union([
    Type.Literal("start"),
    Type.Literal("refine"),
    Type.Literal("summarize"),
  ], { description: "Dialog operation" }),
  repoRoot: Type.String({ description: "Repository root" }),
  artifactPath: Type.String({ description: "Brainstorm artifact path" }),
  analysis: Type.Optional(Type.String({ description: "Agent's current analysis" })),
  questions: Type.Optional(Type.Array(Type.String(), { description: "Open questions for the user" })),
  userResponses: Type.Optional(Type.Array(Type.String(), { description: "User's answers from previous round" })),
})

const planUnitSchema = Type.Object({
  name: Type.String({ description: "Unit name" }),
  description: Type.String({ description: "Unit description" }),
  files: Type.Array(Type.String(), { description: "Files this unit touches" }),
})

const planChangeSchema = Type.Object({
  action: Type.Union([Type.Literal("add"), Type.Literal("remove"), Type.Literal("modify")], { description: "Change action" }),
  name: Type.String({ description: "Unit name" }),
  description: Type.Optional(Type.String({ description: "Updated description" })),
  files: Type.Optional(Type.Array(Type.String(), { description: "Updated file list" })),
})

const planDiffParams = Type.Object({
  operation: Type.Union([Type.Literal("compare"), Type.Literal("patch")], { description: "Diff operation" }),
  existingUnits: Type.Array(planUnitSchema, { description: "Current plan units" }),
  newRequirements: Type.Optional(Type.Array(planUnitSchema, { description: "Updated requirements for compare" })),
  changes: Type.Optional(Type.Array(planChangeSchema, { description: "Changes to apply for patch" })),
})

const sessionHistoryParams = Type.Object({
  operation: Type.Union([
    Type.Literal("record"),
    Type.Literal("query"),
    Type.Literal("latest"),
  ], { description: "History operation" }),
  repoRoot: Type.String({ description: "Repository root" }),
  skill: Type.Optional(Type.String({ description: "Skill name to filter or record" })),
  artifactPath: Type.Optional(Type.String({ description: "Artifact path" })),
  summary: Type.Optional(Type.String({ description: "Execution summary" })),
})

const contextHandoffParams = Type.Object({
  operation: Type.Union([
    Type.Literal("save"),
    Type.Literal("load"),
    Type.Literal("latest"),
    Type.Literal("status"),
    Type.Literal("validate"),
  ], { description: "Handoff operation" }),
  repoRoot: Type.String({ description: "Repository root" }),
  currentStage: Type.Optional(Type.String({ description: "Current pipeline stage (e.g. 02-plan)" })),
  nextStage: Type.Optional(Type.String({ description: "Next pipeline stage" })),
  contextHealth: Type.Optional(Type.Union([
    Type.Literal("good"),
    Type.Literal("watch"),
    Type.Literal("heavy"),
    Type.Literal("critical"),
  ], { description: "Context health assessment" })),
  activeFiles: Type.Optional(Type.Array(Type.String(), { description: "1-5 must-know active file paths" })),
  blocker: Type.Optional(Type.String({ description: "Current blocker description" })),
  verification: Type.Optional(Type.String({ description: "Latest verification command + result" })),
  artifacts: Type.Optional(Type.Record(Type.String(), Type.Optional(Type.String()), { description: "Artifact paths (requirements, plan, checkpoint, proof)" })),
  handoffMarkdown: Type.Optional(Type.String({ description: "Custom handoff markdown content" })),
  handoffPath: Type.Optional(Type.String({ description: "Specific handoff file path to load" })),
  contextUsage: Type.Optional(Type.Object({
    tokens: Type.Union([Type.Number(), Type.Null()], { description: "Estimated context tokens, or null if unknown (e.g. right after compaction)" }),
    contextWindow: Type.Number({ description: "Model context window size in tokens" }),
    percent: Type.Union([Type.Number(), Type.Null()], { description: "Usage as percentage of context window, or null if unknown" }),
  }, { description: "Measured context usage. Omit — injected automatically from ctx.getContextUsage() when the caller does not supply it" })),
  currentTruth: Type.Optional(Type.Array(Type.String(), { description: "Known true statements validated during session" })),
  invalidatedAssumptions: Type.Optional(Type.Array(Type.String(), { description: "Assumptions proven wrong during session" })),
  openDecisions: Type.Optional(Type.Array(Type.String(), { description: "Pending decisions that affect next steps" })),
  recentlyAccessedFiles: Type.Optional(Type.Array(Type.String(), { description: "Files recently read or edited (defaults to activeFiles)" })),
  compressionRisk: Type.Optional(Type.Array(Type.String(), { description: "Context compression risks to watch for" })),
  activeRules: Type.Optional(Type.Array(Type.String(), { description: "1-5 must-know rules for continuation (TDD gates, constraints, do-not-repeat)" })),
})

export default function ceCoreExtension(pi: ExtensionAPI) {
  pi.on("input", async (event, ctx) => {
    if (event.source === "extension") {
      return { action: "continue" as const }
    }

    // A sole @file may carry the initial command; later attachments remain data.
    const allowFileCarrier = looksLikeFileCarrier(event.text)
      && (ctx.sessionManager?.getBranch().every(
        entry => entry.type !== "message" || entry.message.role !== "user",
      ) ?? false)
    const stageKey = parseStageSkillName(event.text, allowFileCarrier)
    if (!stageKey) {
      return { action: "continue" as const }
    }

    // Skip model/thinking switching during streaming steers — these are
    // mid-stream interrupts, not new pipeline invocations.
    if (event.streamingBehavior === "steer") {
      return { action: "continue" as const }
    }

    await applyStageStrategies(pi, ctx, stageKey)
    await armPendingPruneTransition(ctx)
    const inputPending = getPendingStageRouting()
    if (inputPending?.kind === "fallback") {
      clearPendingStageRouting()
      notifyRouting(ctx, inputPending.stageKey, buildFallbackBlockPayload(inputPending).reason, "warning")
    }

    return { action: "continue" as const }
  })

  // Model-initiated skill invocation: when the agent reads a pipeline
  // stage's SKILL.md (instead of the user typing /skill:), route the
  // stage's model/thinking strategies the same way. Reads of other paths
  // are untouched.
  pi.on("tool_call", async (event, ctx) => {
    if (event.toolName !== "read") {
      return undefined
    }
    const filePath = (event.input as { path?: unknown } | undefined)?.path
    if (typeof filePath !== "string") {
      return undefined
    }
    const stageKey = parseStageSkillPath(filePath)
    if (!stageKey) {
      return undefined
    }
    await applyStageStrategies(pi, ctx, stageKey)
    await armPendingPruneTransition(ctx)
    const pending = getPendingStageRouting()
    if (pending?.kind === "fallback") {
      clearPendingStageRouting()
      const payload = buildFallbackBlockPayload(pending)
      notifyRouting(ctx, pending.stageKey, payload.reason, "warning")
      return payload
    }
    return undefined
  })

  // Manual model selection protocol: user intent beats modelStrategy for
  // the current stage; the next stage restores automatic routing.
  pi.on("model_select", async (event, ctx) => {
    handleModelSelectEvent(ctx, event)
    return undefined
  })

  registerPruneHandlers(pi)
  // Chain continuity (compact-and-continue) rides the same
  // session_before_compact handler inside registerPruneHandlers: the
  // one-shot compaction guard and the chain-state injection are mutually
  // exclusive branches of one serial handler (ADR-0002).

  const artifactHelper = createArtifactHelperTool()
  const askUserQuestion = createAskUserQuestionTool()
  const workflowState = createWorkflowStateTool()
  const worktreeManager = createWorktreeManagerTool()
  const reviewRouter = createReviewRouterTool()
  const isolatedReview = createIsolatedReviewTool({
    // pi >= 1.8.0 records the spawned reviewer's usage into the host
    // session's footer/session stats (`pi.appendUsage()`); the guard keeps
    // the 0.85 peer floor loadable on older pi.
    appendUsage: (record) => {
      if (typeof pi.appendUsage === "function") pi.appendUsage(record)
    },
  })
  const sessionCheckpoint = createSessionCheckpointTool()
  const taskSplitter = createTaskSplitterTool()
  const brainstormDialog = createBrainstormDialogTool()
  const planDiff = createPlanDiffTool()
  const sessionHistory = createSessionHistoryTool()
  const contextHandoff = createContextHandoffTool()

  pi.registerTool({
    name: artifactHelper.name,
    label: "Artifact Helper",
    description: "Resolve and optionally create standard Compound Engineering artifact paths.",
    parameters: artifactHelperParams,
    async execute(_toolCallId, params) {
      const result = await artifactHelper.execute({
        repoRoot: params.repoRoot,
        artifactType: params.artifactType as ArtifactType,
        date: params.date,
        topic: params.topic,
        category: params.category,
        skillName: params.skillName,
        runId: params.runId,
        ensureDir: params.ensureDir,
      })

      return {
        content: [{ type: "text", text: result.path }],
        details: result,
      }
    },
  })

  pi.registerTool({
    name: askUserQuestion.name,
    label: "Ask User Question",
    description: "Ask the user a structured question with optional choices and custom answers.",
    promptSnippet: "Ask the user a structured question with optional choices and custom answers",
    promptGuidelines: [
      "Call ask_user_question one at a time, never two or more in the same assistant message: Pi renders selectors on a shared singleton, so parallel ask_user_question calls silently fail with 'No result provided'.",
      "For ask_user_question, keep the question concise and put long analysis in prior text or a file first; ask_user_question normalizes long options to short labels but the full answer is still returned to you.",
    ],
    parameters: askUserQuestionParams,
    async execute(_toolCallId, params, _signal, _onUpdate, ctx) {
      if (!ctx.hasUI) {
        return {
          isError: true,
          content: [{ type: "text", text: "UI is unavailable in this mode." }],
          details: { answer: null, mode: "cancelled" },
        }
      }

      const result = await runAskUserQuestionExclusive(() => askUserQuestion.execute(
        {
          question: params.question,
          options: params.options,
          allowCustom: params.allowCustom,
        },
        buildAskUserQuestionUi(ctx),
      ))

      const contentText = result.answer === null
        ? "User cancelled."
        : result.mode === "custom"
          ? `User answered: ${result.answer}`
          : `User selected: ${result.answer}`

      return {
        content: [{ type: "text", text: contentText }],
        details: result,
      }
    },
  })

  pi.registerTool({
    name: workflowState.name,
    label: "Workflow State",
    description: "Scan repo-local Compound Engineering artifacts and return structured workflow state.",
    parameters: workflowStateParams,
    async execute(_toolCallId, params) {
      const result = await workflowState.execute({
        repoRoot: params.repoRoot,
      })

      return {
        content: [{ type: "text", text: JSON.stringify(result, null, 2) }],
        details: result,
      }
    },
  })

  pi.registerTool({
    name: worktreeManager.name,
    label: "Worktree Manager",
    description: "Manage git worktree lifecycle: create, detect, merge, and cleanup worktrees for isolated feature development.",
    parameters: worktreeManagerParams,
    async execute(_toolCallId, params, signal) {
      const result = await worktreeManager.execute(
        {
          operation: params.operation,
          repoRoot: params.repoRoot,
          branchName: params.branchName,
          worktreePath: params.worktreePath,
        },
        async (args: string[]) => {
          const execResult = await pi.exec("git", args.slice(1), {
            signal,
            timeout: 60 * 1000,
            cwd: params.repoRoot,
          })

          if (execResult.code !== 0) {
            throw new Error(execResult.stderr || `git ${args.slice(1).join(" ")} failed`)
          }

          return (execResult.stdout || "").trim()
        },
      )

      return {
        content: [{ type: "text", text: JSON.stringify(result, null, 2) }],
        details: result,
      }
    },
  })

  pi.registerTool({
    name: reviewRouter.name,
    label: "Review Router",
    description: "Analyze diff metadata and recommend reviewer personas for structured code review.",
    parameters: reviewRouterParams,
    async execute(_toolCallId, params) {
      const result = await reviewRouter.execute({
        filesChanged: params.filesChanged,
        insertions: params.insertions,
        deletions: params.deletions,
      })

      return {
        content: [{ type: "text", text: JSON.stringify(result, null, 2) }],
        details: result,
      }
    },
  })

  pi.registerTool({
    name: isolatedReview.name,
    label: "Isolated Review",
    description:
      "Spawn a fresh pi session to run 04-review in isolation (no author bias). Blocks until the reviewer finishes, then returns the findings artifact path. Degrades with a machine-readable isolation: degraded marker when spawn fails.",
    parameters: isolatedReviewParams,
    async execute(_toolCallId, params, signal, onUpdate) {
      const result = await isolatedReview.execute(
        {
          repoRoot: params.repoRoot,
          diffBase: params.diffBase,
          findingsPath: params.findingsPath,
          promptPath: params.promptPath,
          incrementalPreviousFindingsPath: params.incrementalPreviousFindingsPath,
          timeoutMs: params.timeoutMs,
        },
        signal,
        onUpdate,
      )
      return { content: [{ type: "text", text: JSON.stringify(result, null, 2) }], details: result }
    },
  })

  pi.registerTool({
    name: sessionCheckpoint.name,
    label: "Session Checkpoint",
    description: "Save and load plan execution checkpoints for resume-from-checkpoint behavior.",
    parameters: sessionCheckpointParams,
    async execute(_toolCallId, params, _signal, _onUpdate, ctx) {
      const result = await sessionCheckpoint.execute({
        operation: params.operation,
        repoRoot: params.repoRoot,
        planPath: params.planPath,
        completedUnits: params.completedUnits,
        failedUnit: params.failedUnit,
        error: params.error,
      })

      // Chain continuity (live-acceptance followup): a mid-stage checkpoint
      // save refreshes the persisted chain state, so a compaction between
      // handoff saves still sees a valid currentStage for the chain-state
      // block. Ownership-guarded inside; best effort, never blocks save.
      if (params.operation === "save") {
        try {
          await refreshContextStateAfterCheckpoint(params.repoRoot, {
            stage: getLastRoutedStage(),
            sessionId: ctx?.sessionManager && typeof ctx.sessionManager.getSessionId === "function"
              ? ctx.sessionManager.getSessionId()
              : undefined,
            planPath: params.planPath,
          })
        } catch {
          // refresh failure must not fail the checkpoint save
        }
      }

      return {
        content: [{ type: "text", text: JSON.stringify(result, null, 2) }],
        details: result,
      }
    },
  })

  pi.registerTool({
    name: taskSplitter.name,
    label: "Task Splitter",
    description: "Analyze implementation units for file-level dependencies and output parallel-safe execution groups.",
    parameters: taskSplitterParams,
    async execute(_toolCallId, params) {
      const result = taskSplitter.execute({
        units: params.units,
      })

      return {
        content: [{ type: "text", text: JSON.stringify(result, null, 2) }],
        details: result,
      }
    },
  })

  pi.registerTool({
    name: brainstormDialog.name,
    label: "Brainstorm Dialog",
    description: "Manage multi-round brainstorm conversations with iterative refinement.",
    parameters: brainstormDialogParams,
    async execute(_toolCallId, params) {
      const result = await brainstormDialog.execute({
        operation: params.operation,
        repoRoot: params.repoRoot,
        artifactPath: params.artifactPath,
        analysis: params.analysis,
        questions: params.questions,
        userResponses: params.userResponses,
      })

      return {
        content: [{ type: "text", text: JSON.stringify(result, null, 2) }],
        details: result,
      }
    },
  })

  pi.registerTool({
    name: planDiff.name,
    label: "Plan Diff",
    description: "Compare plan units with new requirements or apply incremental changes to an existing plan.",
    parameters: planDiffParams,
    async execute(_toolCallId, params) {
      const result = planDiff.execute({
        operation: params.operation,
        existingUnits: params.existingUnits,
        newRequirements: params.newRequirements,
        changes: params.changes,
      })

      return {
        content: [{ type: "text", text: JSON.stringify(result, null, 2) }],
        details: result,
      }
    },
  })

  pi.registerTool({
    name: sessionHistory.name,
    label: "Session History",
    description: "Record and query CE skill execution history.",
    parameters: sessionHistoryParams,
    async execute(_toolCallId, params) {
      const result = await sessionHistory.execute({
        operation: params.operation,
        repoRoot: params.repoRoot,
        skill: params.skill,
        artifactPath: params.artifactPath,
        summary: params.summary,
      })

      return {
        content: [{ type: "text", text: JSON.stringify(result, null, 2) }],
        details: result,
      }
    },
  })

  pi.registerTool({
    name: contextHandoff.name,
    label: "Context Handoff",
    description: "Manage cross-stage context handoffs with evidence-first templates. Supports save (write handoff + state), load (read handoff + state), latest (read latest dated handoff), status (read current state), and validate (check continuation readiness with deterministic probes).",
    parameters: contextHandoffParams,
    async execute(_toolCallId, params, _signal, _onUpdate, ctx) {
      const injectedUsage = params.contextUsage
        ?? (typeof ctx?.getContextUsage === "function" ? ctx.getContextUsage() : undefined)
      const injectedSessionId = ctx?.sessionManager
        && typeof ctx.sessionManager.getSessionId === "function"
        ? ctx.sessionManager.getSessionId()
        : undefined
      const result = await contextHandoff.execute({
        operation: params.operation,
        sessionId: injectedSessionId,
        repoRoot: params.repoRoot,
        currentStage: params.currentStage,
        nextStage: params.nextStage,
        contextHealth: params.contextHealth,
        contextUsage: injectedUsage,
        activeFiles: params.activeFiles,
        blocker: params.blocker,
        verification: params.verification,
        artifacts: params.artifacts as Record<string, string | undefined> | undefined,
        handoffMarkdown: params.handoffMarkdown,
        handoffPath: params.handoffPath,
        currentTruth: params.currentTruth,
        invalidatedAssumptions: params.invalidatedAssumptions,
        openDecisions: params.openDecisions,
        recentlyAccessedFiles: params.recentlyAccessedFiles,
        compressionRisk: params.compressionRisk,
        activeRules: params.activeRules,
      })

      return {
        content: [{ type: "text", text: JSON.stringify(result, null, 2) }],
        details: result,
      }
    },
  })

  // Bash output smart filter — reduces context waste from verbose command output
  pi.on("tool_result", async (event, _ctx) => {
    if (event.toolName !== "bash") return undefined

    // Extract command from input
    const command = (event.input as any)?.command ?? ""
    if (!command) return undefined

    // Extract text content from tool result
    const textBlocks = (event.content as Array<any>)?.filter((b: any) => b.type === "text") ?? []
    if (textBlocks.length === 0) return undefined

    const output = textBlocks.map((b: any) => b.text).join("")
    const fullOutputPath = (event.details as any)?.fullOutputPath
    const fullOutputError = (event.details as any)?.fullOutputError

    const result = filterBashOutput({
      command,
      output,
      isError: event.isError ?? false,
      fullOutputPath,
      fullOutputError,
    })

    if (!result.filtered) return undefined

    // Replace content with filtered version
    return {
      content: [{ type: "text", text: result.output }],
      details: {
        ...(event.details && typeof event.details === "object" ? event.details : {}),
        bashFilter: {
          strategy: result.strategy,
          originalBytes: result.originalBytes,
          filteredBytes: result.filteredBytes,
        },
      },
    }
  })

  // Read output smart filter — reduces context waste from large file reads
  pi.on("tool_result", async (event, _ctx) => {
    if (event.toolName !== "read") return undefined

    // Extract path from input
    const path = (event.input as any)?.path ?? ""
    if (!path) return undefined

    // Extract text content from tool result
    const textBlocks = (event.content as Array<any>)?.filter((b: any) => b.type === "text") ?? []
    if (textBlocks.length === 0) return undefined

    const output = textBlocks.map((b: any) => b.text).join("")
    const isImage = (event.content as Array<any>)?.some((b: any) => b.type === "image") ?? false

    const result = filterReadOutput({
      path,
      output,
      isError: event.isError ?? false,
      isImage,
    })

    if (!result.filtered) return undefined

    return {
      content: [{ type: "text", text: result.output }],
      details: {
        ...(event.details && typeof event.details === "object" ? event.details : {}),
        readFilter: {
          strategy: result.strategy,
          originalBytes: result.originalBytes,
          filteredBytes: result.filteredBytes,
        },
      },
    }
  })

  // Branch summary prompt optimizer — appends focus instructions to `/tree`
  // navigation summaries. `SessionBeforeTreeResult.customInstructions` is
  // consumed by pi (agent-session.js navigateTree), so this return shape is
  // effective for branch summaries.
  //
  // NOTE on regular context compaction (manual `/compact`, threshold,
  // overflow): pi's `session_before_compact` result only accepts `cancel` or
  // a full `compaction` replacement — there is NO prompt-only injection
  // field (`customInstructions` is an event *input*, not a return value).
  // The earlier decision to not hook this event (prompt-only focus
  // instructions being impossible) was superseded on 2026-12-14 by the
  // chain continuity requirement: a FULL compaction replacement with a
  // deterministic chain-state block is exactly what compact-and-continue
  // needs — the `session_before_compact` handler inside
  // `registerPruneHandlers` above hooks it now (via `handleChainContinuity`,
  // ADR-0002, docs/adr/0002-session-before-compact-chain-state-block.md).
  pi.on("session_before_tree", async (_event, _ctx) => {
    return {
      customInstructions: COMPACTION_FOCUS_INSTRUCTIONS,
      replaceInstructions: false,
    }
  })
}


export { createArtifactHelperTool } from "./tools/artifact-helper"
export { createAskUserQuestionTool } from "./tools/ask-user-question"
export { createWorkflowStateTool } from "./tools/workflow-state"
export { createWorktreeManagerTool } from "./tools/worktree-manager"
export { createReviewRouterTool } from "./tools/review-router"
export { createSessionCheckpointTool } from "./tools/session-checkpoint"
export { createTaskSplitterTool } from "./tools/task-splitter"
export { createBrainstormDialogTool } from "./tools/brainstorm-dialog"
export { createPlanDiffTool } from "./tools/plan-diff"
export { createSessionHistoryTool } from "./tools/session-history"
export { createContextHandoffTool } from "./tools/context-handoff"
export {
  getBrainstormArtifactPath,
  getPlanArtifactPath,
  getSolutionArtifactPath,
  getRunArtifactPath,
} from "./utils/artifact-paths"
export { normalizeSlug } from "./utils/name-utils"
export { filterBashOutput } from "./tools/bash-output-filter"
export { filterReadOutput } from "./tools/read-output-filter"
export { COMPACTION_FOCUS_INSTRUCTIONS } from "./tools/compaction-optimizer"
