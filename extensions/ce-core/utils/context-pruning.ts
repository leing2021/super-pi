import type { ExtensionAPI } from "@earendil-works/pi-coding-agent"
import { handleChainContinuity } from "./chain-continuity"
import {
  armCompactionGuard,
  clearManualModelOverride,
  getManualModelOverride,
  buildPruneBoundaryEntries,
  buildPruneCustomMessage,
  beginInternalModelSwitch,
  clearPendingStageRouting,
  clearPruneCompactGuard,
  endInternalModelSwitch,
  getPendingStageRouting,
  getPruneGuardRollbackModel,
  isPruneCompactGuardActive,
  notifyRouting,
  type StageRoutingContext,
} from "./stage-routing"

/**
 * Layer 2 + post-switch guard wiring for ce-core: the turn_end prune
 * submission and the session_before_compact one-shot rollback. Extracted
 * from index.ts to keep both files under the 800-line budget.
 */
export function registerPruneHandlers(pi: ExtensionAPI): void {
  // Layer 2 (prune): submit the deferred deterministic context_edit plan at
  // the turn boundary, then switch to the target model and continue the
  // chain in the same session.
  pi.on("turn_end", async (event, ctx) => {
    const pending = getPendingStageRouting()
    if (!pending || pending.kind !== "prune" || !pending.boundaryEntryId) {
      return undefined
    }
    // Defensive re-check: a manual override may have been recorded between
    // arming and this turn boundary -- it wins over the pending plan.
    const override = getManualModelOverride()
    if (override && override.stageKey === pending.stageKey) {
      clearPendingStageRouting()
      notifyRouting(ctx, pending.stageKey, "Manual model lock dropped the pending stage prune; staying on the selected model", "warning")
      return undefined
    }
    try {
      // The omit set is computed here, at the turn boundary, where the leaf
      // is the tail of the CURRENT turn: everything before it in whole
      // turns (minus the first user entry) is omitted.
      const branch = ctx.sessionManager.getBranch()
      const boundaryEntryId = (ctx.sessionManager as { getLeafId?: () => string | null | undefined })?.getLeafId?.()
        ?? pending.boundaryEntryId
        ?? null
      const plan = buildPruneBoundaryEntries(branch, boundaryEntryId, {
        handoffPath: pending.handoffPath ?? "",
        stageKey: pending.stageKey,
        artifacts: pending.artifacts,
      })
      const target = ctx.modelRegistry?.find(pending.targetRef.provider, pending.targetRef.id)
      const previousModel = ctx.model
        ? { provider: ctx.model.provider, id: ctx.model.id }
        : undefined
      const entries = [
        ...event.entries,
        ...plan.omitIds.map(targetId => ({ type: "context_edit" as const, targetId, replacement: null })),
        {
          type: "custom_message" as const,
          customType: "ce-core-stage-prune-handoff",
          content: plan.customMessage,
          display: false,
        },
      ]
      clearPendingStageRouting()
      let switched = false
      if (target) {
        beginInternalModelSwitch()
        try {
          switched = await pi.setModel(target as Parameters<ExtensionAPI["setModel"]>[0])
        }
        finally {
          endInternalModelSwitch()
        }
        notifyRouting(ctx, pending.stageKey, switched
          ? `Pruned earlier-stage context and switched model for ${pending.stageKey}: ${pending.targetRef.provider}/${pending.targetRef.id}`
          : `Pruned earlier-stage context; model switch failed for ${pending.stageKey}: ${pending.targetRef.provider}/${pending.targetRef.id}`, switched ? "info" : "warning")
      }
      else {
        notifyRouting(ctx, pending.stageKey, `Pruned earlier-stage context; target model not found: ${pending.targetRef.provider}/${pending.targetRef.id}`, "warning")
      }
      // R-4 fix: arm the rollback guard only when a switch actually
      // happened; a failed switch left the old model in place, so a guard
      // would veto one legitimate compaction for nothing.
      if (switched) {
        armCompactionGuard(previousModel)
      }
      return { entries, continue: true }
    }
    catch (error) {
      clearPendingStageRouting()
      notifyRouting(ctx, pending.stageKey, `Prune submission failed, staying on current model: ${error instanceof Error ? error.message : String(error)}`, "error")
      return undefined
    }
  })

  // Post-prune guard: the first automatic compaction after a prune switch
  // would silently lose the very context we kept -- cancel it, roll back to
  // the larger-context model, and surface the situation. The guard clears
  // after one trigger so normal compaction resumes.
  pi.on("session_before_compact", async (event, ctx) => {
    if (!isPruneCompactGuardActive()) {
      // Chain continuity (compact-and-continue, ADR-0002): no rollback
      // pending — hand the compaction to the chain-state interceptor.
      // Same handler, serial semantics: cancel and inject never double-fire.
      return await handleChainContinuity(event, ctx)
    }
    // M-2 fix: manual /compact is the user's explicit intent -- pass it
    // through and clear the guard (the user takes over from here).
    if ((event as { reason?: string }).reason === "manual") {
      clearPruneCompactGuard()
      return undefined
    }
    // Rollback with honest reporting: a failed rollback must never be
    // reported as a success, and the cancel decision must hold on every
    // path (including a throwing setModel).
    const previous = getPruneGuardRollbackModel()
    clearPruneCompactGuard()
    let restored = false
    let rollbackFailure: string | undefined
    if (!previous?.provider || !previous.id) {
      rollbackFailure = "no rollback model was recorded for this switch"
    }
    else {
      const model = ctx.modelRegistry?.find(previous.provider, previous.id)
      if (!model) {
        rollbackFailure = `rollback model ${previous.provider}/${previous.id} is not in the catalog`
      }
      else {
        beginInternalModelSwitch()
        let switched: boolean | undefined
        try {
          switched = await pi.setModel(model as Parameters<ExtensionAPI["setModel"]>[0])
        }
        catch (error) {
          rollbackFailure = `rollback switch threw: ${error instanceof Error ? error.message : String(error)}`
        }
        finally {
          endInternalModelSwitch()
        }
        if (switched === false) {
          rollbackFailure = `rollback switch to ${previous.provider}/${previous.id} was rejected (credentials or availability)`
        }
        else if (switched === true) {
          restored = true
        }
      }
    }
    notifyRouting(ctx, "compaction-guard", restored
      ? "Automatic compaction after a capacity-based model switch was cancelled and the larger-context model restored"
      : `Automatic compaction after a capacity-based model switch was cancelled, but ROLLBACK FAILED (${rollbackFailure ?? "unknown reason"}). The session stays on the current model; review context health before continuing`, "warning")
    return { cancel: true }
  })

}
