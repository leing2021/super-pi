import { describe, expect, test } from "bun:test"
import { existsSync, readFileSync, readdirSync } from "node:fs"
import path from "node:path"

const repoRoot = path.resolve(import.meta.dir, "..")

const skillNames = [
  "01-brainstorm",
  "02-plan",
  "03-work",
  "04-review",
  "05-learn",
  "06-next",
  "07-worktree",
]

describe("skill package contracts", () => {
  test("exposes all Phase 1 skill directories and entry files", () => {
    for (const skillName of skillNames) {
      const skillDir = path.join(repoRoot, "skills", skillName)
      const skillFile = path.join(skillDir, "SKILL.md")

      expect(existsSync(skillDir)).toBe(true)
      expect(existsSync(skillFile)).toBe(true)
    }
  })

  test("every skill has a references or assets directory", () => {
    for (const skillName of skillNames) {
      const skillDir = path.join(repoRoot, "skills", skillName)
      const hasReferences = existsSync(path.join(skillDir, "references"))
      const hasAssets = existsSync(path.join(skillDir, "assets"))
      expect(hasReferences || hasAssets).toBe(true)
    }
  })

  test("uses valid frontmatter names and descriptions", () => {
    for (const skillName of skillNames) {
      const skillFile = path.join(repoRoot, "skills", skillName, "SKILL.md")
      const content = readFileSync(skillFile, "utf8")

      expect(content).toContain(`name: ${skillName}`)
      expect(content).toContain("description:")
    }
  })

  // ADR-0004: pipeline skills never enter pi's automatic model-selection
  // candidates. Chain handoff and /skill: commands are unaffected.
  test("every pipeline skill hides from automatic model invocation", () => {
    for (const skillName of skillNames) {
      const content = readFileSync(path.join(repoRoot, "skills", skillName, "SKILL.md"), "utf8")

      expect(content).toContain("disable-model-invocation: true")
    }
  })

  test("exposes the ce-core extension entrypoint", () => {
    expect(existsSync(path.join(repoRoot, "extensions", "ce-core", "index.ts"))).toBe(true)
  })

  test("ce-core registers the isolated_review tool backed by the spawn runner", () => {
    const indexContent = readFileSync(path.join(repoRoot, "extensions", "ce-core", "index.ts"), "utf8")
    const runnerContent = readFileSync(
      path.join(repoRoot, "extensions", "ce-core", "tools", "isolated-review.ts"),
      "utf8",
    )

    expect(indexContent).toContain("createIsolatedReviewTool")
    expect(indexContent).toContain("isolatedReview.name")
    expect(runnerContent).toContain('name: "isolated_review"')
    expect(runnerContent).toContain("isolation: degraded")
    expect(runnerContent).toContain("spawn_error")
  })


  test("06-next provides both next-step recommendation and full status report", () => {
    const content = readFileSync(path.join(repoRoot, "skills", "06-next", "SKILL.md"), "utf8")

    expect(content).toContain("workflow_state")
    expect(content).toContain("session_history")
    expect(content).toContain("docs/brainstorms")
    expect(content).toContain("docs/plans")
    expect(content).toContain("docs/solutions")
    expect(content).toContain(".context/compound-engineering")
    expect(content).toContain("next")
    expect(content).toContain("status")
  })

  test("01-brainstorm writes requirements artifacts and hands off to 02-plan", () => {
    const content = readFileSync(path.join(repoRoot, "skills", "01-brainstorm", "SKILL.md"), "utf8")
    const template = readFileSync(
      path.join(repoRoot, "skills", "01-brainstorm", "references", "requirements-template.md"),
      "utf8",
    )
    const handoff = readFileSync(
      path.join(repoRoot, "skills", "01-brainstorm", "references", "handoff.md"),
      "utf8",
    )

    expect(content).toContain("one question at a time")
    expect(content).toContain("2-3")
    expect(content).toContain("approach")
    expect(content).toContain("brainstorm_dialog")
    expect(content).toContain("refine")
    expect(content).toContain("summarize")
    expect(content).toContain("design checklist")
    expect(content).toContain("approval")
    expect(content.toLowerCase()).toContain("stop conditions")
    expect(content).toContain("docs/brainstorms/")
    expect(content).toContain("implementation details")
    expect(content).toContain("✓ 推荐")
    expect(content.toLowerCase()).toContain("recommended answer")
    // R1-F1 anchors: guard the subtraction-round wording itself. Falsified
    // against bb3970a (pre-R1): positive anchors 0 hits, negative ≥1.
    expect(content).toContain("infer the mode")
    expect(content).toContain("no mode-selection menu")
    expect(content).not.toContain("determine mode via")
    expect(content).not.toContain("Skip question if mode")
    expect(content).toContain("Prefer a recommended answer")
    expect(content).not.toContain("blocking violation")
    expect(template).toContain("Requirements")
    expect(template).toContain("Success criteria")
    expect(handoff).toContain("02-plan")
  })

  test("02-plan searches brainstorms and solutions, then writes implementation units", () => {
    const content = readFileSync(path.join(repoRoot, "skills", "02-plan", "SKILL.md"), "utf8")
    const template = readFileSync(
      path.join(repoRoot, "skills", "02-plan", "references", "plan-template.md"),
      "utf8",
    )
    const unitTemplate = readFileSync(
      path.join(repoRoot, "skills", "02-plan", "references", "implementation-unit-template.md"),
      "utf8",
    )
    const handoff = readFileSync(
      path.join(repoRoot, "skills", "02-plan", "references", "handoff.md"),
      "utf8",
    )

    expect(content).toContain("plan_diff")
    expect(content).toContain("RED")
    expect(content).toContain("GREEN")
    expect(content).toContain("REFACTOR")
    expect(content).toContain("TDD violation")
    // Scope discipline: no unrequested machinery (compound #1800)
    expect(content).toContain("Scope discipline")
    expect(content).toContain("unrequested guards")
    expect(content).toContain("docs/brainstorms/")
    expect(content).toContain("docs/plans/")
    expect(content).toContain("Status: draft")
    // Must include grep-first solution search strategy
    expect(content).toContain("grep -rl")
    expect(content).toContain("~/.pi/agent/docs/solutions")
    expect(content).toContain("frontmatter")
    expect(template).toContain("Implementation units")
    // Plan status header: closed vocabulary, machine-greppable
    expect(template).toContain("> Status: draft")
    expect(template).toContain("executing")
    expect(template).toContain("deprecated")
    expect(unitTemplate).toContain("Goal")
    expect(unitTemplate).toContain("Files")
    expect(unitTemplate).toContain("Patterns to follow")
    expect(unitTemplate).toContain("Test scenarios")
    expect(unitTemplate).toContain("Verification")
    expect(unitTemplate).toContain("Dependencies")
    expect(handoff).toContain("03-work")
    expect(content).toContain("✓ 推荐")
    expect(content.toLowerCase()).toContain("recommended answer")
    // R1-F1 anchor: recommendation is advisory now, never a blocking gate.
    expect(content).toContain("Prefer a recommended answer")
    expect(content).not.toContain("blocking violation")
    expect(content).toContain("CEO Review")
    expect(content.toLowerCase()).toContain("change scale")
  })

  test("05-learn writes structured solution artifacts and checks overlap", () => {
    const content = readFileSync(path.join(repoRoot, "skills", "05-learn", "SKILL.md"), "utf8")
    const schema = readFileSync(
      path.join(repoRoot, "skills", "05-learn", "references", "solution-schema.yaml"),
      "utf8",
    )
    const categoryMap = readFileSync(
      path.join(repoRoot, "skills", "05-learn", "references", "category-map.md"),
      "utf8",
    )
    const overlapRules = readFileSync(
      path.join(repoRoot, "skills", "05-learn", "references", "overlap-rules.md"),
      "utf8",
    )
    const template = readFileSync(
      path.join(repoRoot, "skills", "05-learn", "assets", "solution-template.md"),
      "utf8",
    )

    expect(content).toContain("docs/solutions/")
    // Safety net: flip + archive plans whose phase skipped 04-review
    expect(content).toContain("docs/plans/archive/")
    expect(content).toContain("skipped 04-review")
    expect(content).toContain("schema")
    expect(content).toContain("overlap")
    expect(content).toContain("02-plan")
    expect(content).toContain("04-review")
    // Schema: 5-field frontmatter (title, category, severity, tags, applies_when)
    expect(schema).toContain("title")
    expect(schema).toContain("category")
    expect(schema).toContain("severity")
    expect(schema).toContain("tags")
    expect(schema).toContain("applies_when")
    expect(categoryMap).toContain("workflow")
    expect(overlapRules).toContain("High")
    expect(overlapRules).toContain("Moderate")
    // Citation discipline: symbol names, not file:line (compound #2086/#2088)
    expect(content).toContain("symbol name")
    expect(content).toContain("file:line")
    expect(overlapRules).toContain("never drift evidence")
    // Template must include YAML frontmatter block
    expect(template).toContain("---")
    expect(template).toContain("title:")
    expect(template).toContain("category:")
    expect(template).toContain("Problem")
    expect(template).toContain("Solution")
  })

  test("03-work distinguishes plan-path execution from bare prompts and hands off to 04-review", () => {
    const content = readFileSync(path.join(repoRoot, "skills", "03-work", "SKILL.md"), "utf8")
    const progress = readFileSync(
      path.join(repoRoot, "skills", "03-work", "references", "progress-update-format.md"),
      "utf8",
    )
    const handoff = readFileSync(
      path.join(repoRoot, "skills", "03-work", "references", "handoff.md"),
      "utf8",
    )

    expect(content).toContain("plan path")
    expect(content).toContain("bare prompt")
    expect(content).toContain("implementation units")
    expect(content).toContain("inline")
    expect(content).toContain("inline mode")
    expect(content).not.toContain("ce_parallel_subagent")
    expect(content).not.toContain("ce_subagent")
    expect(content).toContain("session_checkpoint")
    expect(content).toContain("executing")
    expect(content).toContain("task_splitter")
    expect(content).toContain("retry")
    expect(content).toContain("RED")
    expect(content).toContain("GREEN")
    expect(content).toContain("completion report")
    expect(content).toContain("verification")
    expect(content).toContain("Continuous execution")
    expect(content).toContain("3-failure")
    expect(content).toContain("force-push")
    expect(content.toLowerCase()).toContain("spec ambiguity")
    expect(progress).toContain("Completed")
    expect(progress).toContain("Verification")
    expect(handoff).toContain("04-review")
  })

  test("04-review detects scope, reads plans and solutions, uses review_router and autofix", () => {
    const content = readFileSync(path.join(repoRoot, "skills", "04-review", "SKILL.md"), "utf8")
    const findingsSchema = readFileSync(
      path.join(repoRoot, "skills", "04-review", "references", "findings-schema.md"),
      "utf8",
    )
    const reviewerSelection = readFileSync(
      path.join(repoRoot, "skills", "04-review", "references", "reviewer-selection.md"),
      "utf8",
    )
    const handoff = readFileSync(
      path.join(repoRoot, "skills", "04-review", "references", "handoff.md"),
      "utf8",
    )

    expect(content).toContain("diff scope")
    expect(content).toContain("plan")
    expect(content).toContain("structured findings")
    expect(content).toContain("review_router")
    expect(content).toContain("autofix")
    expect(content).toContain("docs/plans/archive/")
    expect(content).toContain("YAGNI")
    expect(content).toContain("technical evaluation")
    // Must include grep-first solution search strategy
    expect(content).toContain("grep -rl")
    expect(content).toContain("~/.pi/agent/docs/solutions")
    expect(content).toContain("frontmatter")
    expect(findingsSchema).toContain("severity")
    expect(findingsSchema).toContain("summary")
    expect(findingsSchema).toContain("evidence")
    expect(findingsSchema).toContain("recommended action")
    expect(findingsSchema).toContain("autofixable")
    // Isolated review integration (spawn-first, author fixes, loop semantics)
    expect(content).toContain("isolated_review")
    expect(content).toContain("degraded")
    expect(content).toContain("incremental")
    expect(content).toContain("ceiling, not a quota")
    expect(content).toContain("all-green")
    expect(content).toContain("never re-enter the loop")
    expect(content).toContain("full findings chain")
    // Dispatch-failure escape hatch: 2 failed direct calls must route to codemode channel
    expect(content).toContain("fails to dispatch twice in a row")
    expect(content).toContain("tools.isolated_review")
    expect(reviewerSelection).toContain("review_router")
    expect(reviewerSelection).toContain("correctness-reviewer")
    expect(reviewerSelection).toContain("security-reviewer")
    expect(handoff).toContain("05-learn")
    expect(handoff).toContain("autofix")
  })

  test("pipeline-config routes 03→04 through isolated_review with degraded fallback", () => {
    const pipelineConfig = readFileSync(
      path.join(repoRoot, "skills", "references", "pipeline-config.md"),
      "utf8",
    )

    expect(pipelineConfig).toContain("isolated_review")
    expect(pipelineConfig).toContain("degraded")
    expect(pipelineConfig).toContain("fresh session")
  })

  test("04-review isolated reviewer prompt enforces review-only identity constraints", () => {
    const prompt = readFileSync(
      path.join(repoRoot, "skills", "04-review", "assets", "isolated-reviewer-prompt.md"),
      "utf8",
    )
    const findingsSchema = readFileSync(
      path.join(repoRoot, "skills", "04-review", "references", "findings-schema.md"),
      "utf8",
    )

    expect(prompt).toContain("do NOT fix code")
    expect(prompt).toContain("05-learn")
    expect(prompt).toContain("Rules loaded:")
    expect(prompt).toContain("isolation: isolated")
    // Schema must define machine-readable isolation fields
    expect(findingsSchema).toContain("isolation")
    expect(findingsSchema).toContain("spawn_error")
    expect(findingsSchema).toContain("degraded")
  })

  test("06-next uses workflow_state to recommend the next skill", () => {
    const content = readFileSync(path.join(repoRoot, "skills", "06-next", "SKILL.md"), "utf8")
    const recommendationLogic = readFileSync(
      path.join(repoRoot, "skills", "06-next", "references", "recommendation-logic.md"),
      "utf8",
    )

    expect(content).toContain("workflow_state")
    expect(content).toContain("session_history")
    expect(content).toContain("01-brainstorm")
    expect(content).toContain("02-plan")
    expect(content).toContain("03-work")
    expect(content).toContain("04-review")
    expect(content).toContain("05-learn")
    expect(recommendationLogic).toContain("brainstorm")
    expect(recommendationLogic).toContain("plan")
    expect(recommendationLogic).toContain("work")
    expect(recommendationLogic).toContain("review")
    expect(recommendationLogic).toContain("learn")
  })

  test("worktree is purged from the pipeline — 07-worktree stays standalone", () => {
    for (const [skill, file] of [
      ["02-plan", "SKILL.md"],
      ["03-work", "SKILL.md"],
      ["06-next", "SKILL.md"],
    ] as const) {
      const content = readFileSync(path.join(repoRoot, "skills", skill, file), "utf8")
      expect(content).not.toContain("worktree")
    }
    const logic = readFileSync(
      path.join(repoRoot, "skills", "06-next", "references", "recommendation-logic.md"),
      "utf8",
    )
    expect(logic).not.toContain("07-worktree")
  })

  test("pipeline auto-chains 01→02→03→04→05 with approval + work gates", () => {
    const plan = readFileSync(path.join(repoRoot, "skills", "02-plan", "SKILL.md"), "utf8")
    const work = readFileSync(path.join(repoRoot, "skills", "03-work", "SKILL.md"), "utf8")
    const review = readFileSync(path.join(repoRoot, "skills", "04-review", "SKILL.md"), "utf8")
    const learn = readFileSync(path.join(repoRoot, "skills", "05-learn", "SKILL.md"), "utf8")

    // 02-plan: requirements gate — never draft a plan from verbal intent alone
    expect(plan).toContain("✓ 转 01-brainstorm")
    // 01-brainstorm: after explicit approval, chains into plan in-session
    const brain = readFileSync(path.join(repoRoot, "skills", "01-brainstorm", "SKILL.md"), "utf8")
    expect(brain).toContain("../02-plan/SKILL.md")
    // 02-plan: work gate (default path's only human confirmation), then in-session chaining
    expect(plan).toContain("Work gate")
    expect(plan).toContain("../03-work/SKILL.md")
    // 03-work: chains into review in-session
    expect(work).toContain("../04-review/SKILL.md")
    // 04-review: isolated spawn first, author-side fix loop capped at 3 rounds (ceiling, valve), then chains into learn
    expect(review).toContain("P0/P1")
    expect(review).toContain("ceiling, not a quota")
    expect(review).toContain("cap of 3 rounds")
    // No stale round-cap residue anywhere in the review skill (degraded-mode paragraph once kept "ceiling of 2")
    expect(review).not.toContain("ceiling of 2")
    expect(review).not.toContain("cap of 2 rounds")
    expect(review).toContain("isolated_review")
    expect(review).toContain("../05-learn/SKILL.md")
    // 05-learn: chain terminus — no further stage loading
    expect(learn).toContain("Pipeline terminus")
    expect(learn).not.toContain("../06")
  })

  test("pipeline-config defines cross-stage chaining and checklist item", () => {
    const config = readFileSync(
      path.join(repoRoot, "skills", "references", "pipeline-config.md"),
      "utf8",
    )
    expect(config).toContain("Stage chaining")
    expect(config).toContain("chain-wide")
    expect(config).toContain("terminates at 05-learn")
  })

  test("07-worktree manages git worktree lifecycle using worktree_manager", () => {
    const content = readFileSync(path.join(repoRoot, "skills", "07-worktree", "SKILL.md"), "utf8")

    expect(content).toContain("worktree_manager")
    expect(content).toContain("create")
    expect(content).toContain("merge")
    expect(content).toContain("cleanup")
    expect(content).toContain("03-work")
    expect(content.toLowerCase()).toContain("git rev-parse")
    // Cleanup guard (superpowers v7.1.0): never-committed files exist nowhere else
    expect(content).toContain("exist nowhere else")
  })

  test("05-learn solution-search-strategy defines grep-first retrieval steps", () => {
    const strategy = readFileSync(
      path.join(repoRoot, "skills", "05-learn", "references", "solution-search-strategy.md"),
      "utf8",
    )

    expect(strategy).toContain("grep")
    expect(strategy).toContain("frontmatter")
    expect(strategy).toContain("severity")
    expect(strategy).toContain("tags")
    // Must define two-level search: project-level + global-level
    expect(strategy).toContain("~/.pi/agent/docs/solutions")
  })

  test("03-work debug-discipline covers the full diagnosis loop", () => {
    const debug = readFileSync(
      path.join(repoRoot, "skills", "03-work", "references", "debug-discipline.md"),
      "utf8",
    )

    // Phase 1: tight loop construction + completion criterion
    expect(debug).toContain("tight loop")
    expect(debug).toContain("red-capable")
    expect(debug).toContain("non-deterministic")
    // Phase 2: minimise
    expect(debug).toContain("minimise")
    // Phase 5: mutation-landed proof before trusting a forced red
    expect(debug).toContain("diff")
    expect(debug).toContain("mutation actually landed")
    // Phase 5: multi-guard proof — break each guard alone (compound #2078)
    expect(debug).toContain("each guard")
    expect(debug).toContain("restore it before breaking the next")
    // Phase 6: post-mortem handoff to 05-learn
    expect(debug).toContain("post-mortem")
    expect(debug).toContain("05-learn")
  })

  test("03-work debug-discipline requires redacting secrets from shown commands and outputs", () => {
    const debug = readFileSync(
      path.join(repoRoot, "skills", "03-work", "references", "debug-discipline.md"),
      "utf8",
    )

    // Redact section (sourced from mattpocock diagnosing-bugs 2026-11-27+ window)
    expect(debug).toContain("Redact")
    expect(debug).toContain("<REDACTED>")
    // Build loops against env vars so credentials stay out of what is shown
    expect(debug).toContain("Build loops against env vars")
  })

  test("adr template defines what happens when a decision changes", () => {
    const adr = readFileSync(
      path.join(repoRoot, "skills", "02-plan", "references", "adr-template.md"),
      "utf8",
    )

    // Decision-change flow (sourced from mattpocock adr-when-a-decision-changes 2026-11-27+ window):
    // new ADR supersedes, old approach lands in Considered Options, old file is deleted (git keeps it)
    expect(adr).toContain("When a decision changes")
    expect(adr).toContain("list the old approach in its Considered Options")
    expect(adr).toContain("Git keeps it")
  })

  test("references files are self-contained — no external skill paths", () => {
    // Scans every .md under skills/references/ for external path leaks.
    // super-pi must not depend on ~/.pi or absolute user paths.
    const refsDir = path.join(repoRoot, "skills", "references")
    const files = readdirSync(refsDir).filter((f) => f.endsWith(".md"))
    expect(files.length).toBeGreaterThan(0)

    const bannedPatterns = ["~/.pi", "/Users/jasonle"]
    for (const file of files) {
      const content = readFileSync(path.join(refsDir, file), "utf8")
      for (const pattern of bannedPatterns) {
        expect(content).not.toContain(pattern)
      }
    }
  })

  test("skill-level references are self-contained — only the solutions whitelist is allowed", () => {
    // Scans every .md under skills/*/references/ and skills/*/assets/ for
    // external path leaks. Unlike the top-level references test above, skill
    // references MAY legitimately reference ~/.pi/agent/docs/solutions/ (the
    // global solution library convention). Any other ~/.pi path or absolute
    // /Users/ path is a self-containment violation.
    const allowedPath = "~/.pi/agent/docs/solutions/"
    const violations: string[] = []

    for (const skill of skillNames) {
      const skillDir = path.join(repoRoot, "skills", skill)
      const subDirs = ["references", "assets"]
      for (const sub of subDirs) {
        const dir = path.join(skillDir, sub)
        if (!existsSync(dir)) continue
        const files = readdirSync(dir).filter((f) => f.endsWith(".md"))
        for (const file of files) {
          const content = readFileSync(path.join(dir, file), "utf8")
          // Reject any /Users/ absolute path outright.
          if (content.includes("/Users/")) {
            violations.push(`${skill}/${sub}/${file}: /Users/ path`)
          }
          // For ~/.pi: only the solutions whitelist is permitted.
          let searchIdx = 0
          while (true) {
            const hit = content.indexOf("~/.pi", searchIdx)
            if (hit === -1) break
            const window = content.slice(hit, hit + allowedPath.length)
            if (window !== allowedPath) {
              violations.push(`${skill}/${sub}/${file}: non-whitelisted ~/.pi path`)
            }
            searchIdx = hit + 1
          }
        }
      }
    }

    expect(violations).toEqual([])
  })

  test("domain-language reference makes GLOSSARY.md canonical with CONTEXT.md as compat read", () => {
    const domain = readFileSync(
      path.join(repoRoot, "skills", "references", "domain-language.md"),
      "utf8",
    )

    // Canonical name (mattpocock rename; "CONTEXT" collides with pi's context_handoff/pointer vocabulary)
    expect(domain).toContain("GLOSSARY.md")
    expect(domain).toContain("ADR")
    // ADR three-condition threshold
    expect(domain).toContain("hard to reverse")
    // Multi-context index uses the GLOSSARY-MAP.md name (as the canonical layout, not a renamed-equivalent note)
    expect(domain).toContain("a root `GLOSSARY-MAP.md` points to per-context `GLOSSARY.md` files")
    // CONTEXT.md is a legacy compat read, not the default; new glossaries use GLOSSARY.md
    expect(domain).toContain("CONTEXT.md")
    expect(domain).toContain("New glossaries use `GLOSSARY.md`")
    expect(domain).toContain("prefer `GLOSSARY.md`")
    // Compat must cover every consuming stage, not just the entry skills
    const work = readFileSync(path.join(repoRoot, "skills", "03-work", "SKILL.md"), "utf8")
    const review = readFileSync(path.join(repoRoot, "skills", "04-review", "SKILL.md"), "utf8")
    expect(work).toContain("GLOSSARY.md")
    expect(review).toContain("GLOSSARY.md")
    const brain = readFileSync(path.join(repoRoot, "skills", "01-brainstorm", "SKILL.md"), "utf8")
    expect(brain).toContain("GLOSSARY.md")
    // 02-plan also consumes the glossary
    const plan = readFileSync(path.join(repoRoot, "skills", "02-plan", "SKILL.md"), "utf8")
    expect(plan).toContain("GLOSSARY.md")
  })

  test("01-brainstorm context-glossary defines in-definition term relationships", () => {
    const glossary = readFileSync(
      path.join(repoRoot, "skills", "01-brainstorm", "references", "context-glossary.md"),
      "utf8",
    )

    // In-definition relationships: bold the other term, sentence says how they relate (mattpocock #1485)
    expect(glossary).toContain("Bold other glossary terms")
    expect(glossary).toContain("how the two relate")
    expect(glossary).toContain("cross-referencing **Term2** when related")
    // The existing Relationships section and multi-context map stay intact
    expect(glossary).toContain("## Relationships")
    expect(glossary).toContain("CONTEXT-MAP.md")
  })

  test("every SKILL.md stays under 100 lines", () => {
    for (const skillName of skillNames) {
      const skillFile = path.join(repoRoot, "skills", skillName, "SKILL.md")
      const content = readFileSync(skillFile, "utf8")
      const lineCount = content.split("\n").length
      expect(lineCount).toBeLessThanOrEqual(100)
    }
  })

  test("module-design reference inlines the deep-module vocabulary", () => {
    const moduleDesign = readFileSync(
      path.join(repoRoot, "skills", "references", "module-design.md"),
      "utf8",
    )

    // Seven core terms
    expect(moduleDesign).toContain("module")
    expect(moduleDesign).toContain("interface")
    expect(moduleDesign).toContain("depth")
    expect(moduleDesign).toContain("seam")
    expect(moduleDesign).toContain("adapter")
    expect(moduleDesign).toContain("Leverage")
    expect(moduleDesign).toContain("Locality")
    // Key principles
    expect(moduleDesign).toContain("deletion test")
    expect(moduleDesign).toContain("test surface")
  })

  test("04-review runs a Spec axis against the originating plan when present", () => {
    const content = readFileSync(path.join(repoRoot, "skills", "04-review", "SKILL.md"), "utf8")
    const reviewerSelection = readFileSync(
      path.join(repoRoot, "skills", "04-review", "references", "reviewer-selection.md"),
      "utf8",
    )

    // Spec axis declares missing / scope creep / wrong implementation
    expect(content).toContain("missing")
    expect(content).toContain("scope creep")
    // Spec axis delegates probe detail to spec-source-detection.md, which traces
    // back to original wording (not just plan-vs-diff)
    expect(content).toContain("spec-source-detection.md")
    const specRef = readFileSync(
      path.join(repoRoot, "skills", "04-review", "references", "spec-source-detection.md"),
      "utf8",
    )
    expect(specRef).toContain("trace back")
    // reviewer-selection.md documents the spec-reviewer persona
    expect(reviewerSelection).toContain("spec-reviewer")
    expect(reviewerSelection).toContain("plan artifact")
    expect(reviewerSelection).toContain("directional misunderstanding")
  })

  test("04-review spec-source-detection reference documents the four-level probe", () => {
    const refPath = path.join(repoRoot, "skills", "04-review", "references", "spec-source-detection.md")
    const ref = readFileSync(refPath, "utf8")

    // Four probe levels in priority order (match the heading case in the reference)
    expect(ref).toContain("Plan artifact")
    expect(ref).toContain("Brainstorm artifact")
    expect(ref).toContain("Issue references")
    expect(ref).toContain("git log")
    // Artifact-driven guard: no auto-fetch
    expect(ref).toContain("auto-fetch")
    // SKILL.md points to this reference
    const skill = readFileSync(path.join(repoRoot, "skills", "04-review", "SKILL.md"), "utf8")
    expect(skill).toContain("spec-source-detection.md")
  })

  test("01-brainstorm premise-challenge verifies external-resource intent", () => {
    const premise = readFileSync(
      path.join(repoRoot, "skills", "01-brainstorm", "references", "premise-challenge.md"),
      "utf8",
    )

    // External resource signal must be reverse-verified before scoping
    expect(premise).toContain("External resource signal")
    expect(premise).toContain("incorporated")
  })


  test("overlap-rules defines retirement exits for stale solutions", () => {
    const overlapRules = readFileSync(
      path.join(repoRoot, "skills", "05-learn", "references", "overlap-rules.md"),
      "utf8",
    )

    // Three exits: superseded folds, dead reference deletes, scope narrowed updates
    expect(overlapRules).toContain("## Retirement")
    expect(overlapRules).toContain("Superseded")
    expect(overlapRules).toContain("Git is the archive")
    expect(overlapRules).toContain("applies_when")
    // SKILL.md routes the decision through the reference
    const learn = readFileSync(path.join(repoRoot, "skills", "05-learn", "SKILL.md"), "utf8")
    expect(learn).toContain("or retire")
  })

  test("03-work backs anti-rationalization with an excuse-to-reality table", () => {
    const work = readFileSync(path.join(repoRoot, "skills", "03-work", "SKILL.md"), "utf8")

    // Table anchors the one-line rule with concrete refutations
    expect(work).toContain("Common rationalizations and their reality")
    expect(work).toContain("One more retry will converge")
    expect(work).toContain("skip re-verification")
    // Table stays tied to the 3-failure cap, not a free-floating list
    expect(work).toContain("3-failure cap")
  })

  test("out-of-scope knowledge base records rejected/already-built requests", () => {
    const outOfScopeReadme = readFileSync(
      path.join(repoRoot, "skills", "05-learn", "assets", "out-of-scope-convention.md"),
      "utf8",
    )
    const learnContent = readFileSync(path.join(repoRoot, "skills", "05-learn", "SKILL.md"), "utf8")

    // README defines the KB convention
    expect(outOfScopeReadme).toContain("rejected")
    expect(outOfScopeReadme).toContain("already")
    // 05-learn writes to out-of-scope when appropriate
    expect(learnContent).toContain("out-of-scope")
  })

  test("rules-loading steps emit a manifest and the completion checklist exists", () => {
    // pipeline-config must actually contain the checklist both skills reference (guard against dangling references)
    const pipelineConfig = readFileSync(
      path.join(repoRoot, "skills", "references", "pipeline-config.md"),
      "utf8",
    )
    expect(pipelineConfig).toContain("## End of skill: completion checklist")
    expect(pipelineConfig).toContain("Rules loaded and listed")

    for (const skillName of ["03-work", "04-review"]) {
      const content = readFileSync(
        path.join(repoRoot, "skills", skillName, "SKILL.md"),
        "utf8",
      )
      // Blocking rules-loading workflow step with a visible manifest
      expect(content).toContain("**Load project rules** (blocking")
      expect(content).toContain("Rules loaded: language=")
      // Completion report / findings surface the rules that were applied
      expect(content).toMatch(/Rules applied|rules applied/)
    }

    // Single-source execution protocol: Core rule is a pointer to the Workflow step (dedup 2026-12-16)
    const workSkill = readFileSync(path.join(repoRoot, "skills", "03-work", "SKILL.md"), "utf8")
    const reviewSkill = readFileSync(path.join(repoRoot, "skills", "04-review", "SKILL.md"), "utf8")
    expect(reviewSkill).toContain("Load project rules per Workflow step 3 — **no manifest, no findings**")
    expect(workSkill).toContain("Load project rules per Workflow step 2 — **no manifest, no implementation**")
    // Old duplicated execution detail in Core rules must stay gone
    expect(reviewSkill).not.toContain("detailed in Workflow step 3)")
    expect(workSkill).not.toContain("(map in Workflow step 2)")
    // Stale overlay drift (React/React Native without vue) must not reappear in Core rules
    expect(reviewSkill).not.toContain("React/React Native projects")
    expect(workSkill).not.toContain("React/React Native projects")
    // Fallback semantic survived the move into Workflow step 3
    expect(reviewSkill).toContain("missing (fell back to common)")

    // 04-review consumes a per-language review checklist; typescript must ship one
    const tsChecklist = readFileSync(
      path.join(repoRoot, "rules", "typescript", "review-checklist.md"),
      "utf8",
    )
    expect(tsChecklist).toContain("paths:")
    expect(tsChecklist).toContain("Precision over recall")
  })

  test("language detection supports project-level extension rows", () => {
    const detection = readFileSync(
      path.join(repoRoot, "skills", "references", "language-detection.md"),
      "utf8",
    )
    // The extension section must exist and define the merge semantics
    expect(detection).toContain("## Project-level extensions")
    expect(detection).toContain("Same marker")
    expect(detection).toContain("project-level")
    // Malformed/unmatched rows fall back visibly, never silently
    expect(detection).toContain("fall back")
    expect(detection).toContain("missing")

    // End-user docs point to the project-level path
    const rulesReadme = readFileSync(path.join(repoRoot, "rules", "README.md"), "utf8")
    expect(rulesReadme).toContain("project-level")
    expect(rulesReadme).toContain("language-detection.md")
  })

  test("03-work and 04-review merge project-level language maps before detection", () => {
    for (const skillName of ["03-work", "04-review"]) {
      const content = readFileSync(
        path.join(repoRoot, "skills", skillName, "SKILL.md"),
        "utf8",
      )
      // Detection step must consult the project-level marker table first
      expect(content).toContain("language-detection.md")
      expect(content).toContain("project-level")
      // Manifest must reveal the mapping source
      expect(content).toContain("project-level map")
    }
  })

})
