import { describe, expect, test } from "bun:test"
import { readFileSync, existsSync, readdirSync } from "node:fs"
import path from "node:path"

const repoRoot = path.resolve(import.meta.dir, "..")

describe("upstream absorption contracts", () => {
  test("common rules absorb ECC refinements from the 2026-08-29→2026-12-10 window", () => {
    const codingStyle = readFileSync(
      path.join(repoRoot, "rules", "common", "coding-style.md"),
      "utf8",
    )

    // Speculative-abstraction bar made concrete (ECC 1cf547bf/676f3f3d)
    expect(codingStyle).toContain("No speculative abstraction before the second caller")
    expect(codingStyle).toContain("A deliberate boundary is not speculative")
    // 800 hard cap -> soft ceiling with role-based exemptions (ECC 676f3f3d)
    expect(codingStyle).toContain("soft maintainability ceiling")
    expect(codingStyle).toContain("Test, generated, and vendored files may exceed the ceiling")
    // Common-layer naming is language-neutral, JS casing moved out (ECC a0ecb793/013ed0a8/072e4684)
    expect(codingStyle).toContain("Language-independent")
    expect(codingStyle).not.toContain("UPPER_SNAKE_CASE")
    //承接侧：TS casing lives in the language rule, not vacated
    const tsStyle = readFileSync(
      path.join(repoRoot, "rules", "typescript", "coding-style.md"),
      "utf8",
    )
    expect(tsStyle).toContain("## Casing")
    expect(tsStyle).toContain("UPPER_SNAKE_CASE")
    expect(tsStyle).toContain("moved here from `rules/common/coding-style.md`")

    const claudeHostGone =
      !existsSync(path.join(repoRoot, "rules", "common", "agents.md"))
      && ["common", "typescript", "web", "golang", "python", "rust"].every(
        (d) => !existsSync(path.join(repoRoot, "rules", d, "hooks.md")),
      )
    // Host-agent-specific content does not belong in universal common rules (2026-12-12 de-Claude pass)
    expect(claudeHostGone).toBe(true)

    const performance = readFileSync(
      path.join(repoRoot, "rules", "common", "performance.md"),
      "utf8",
    )
    // Only the provider-neutral section survives the de-Claude pass
    // (HEAD 0.44.0 still has these tokens, so these negative anchors are falsifiable)
    expect(performance).toContain("Context Window Management")
    expect(performance).not.toContain("Haiku")
    expect(performance).not.toContain("Plan Mode")
    expect(performance).not.toContain("~/.claude")

    // No residual host-agent references in the remaining common layer / rules README
    const gitWorkflow = readFileSync(path.join(repoRoot, "rules", "common", "git-workflow.md"), "utf8")
    expect(gitWorkflow).not.toContain(".claude")
    const rulesReadme = readFileSync(path.join(repoRoot, "rules", "README.md"), "utf8")
    expect(rulesReadme).not.toContain(".claude")
    expect(rulesReadme).not.toContain("agents.md")

    const review = readFileSync(path.join(repoRoot, "rules", "common", "code-review.md"), "utf8")
    // Ceiling wording synced with coding-style
    expect(review).toContain("soft 800-line ceiling")
    // Root-cause fix guidance lives on the review side too (ECC 1cf547bf)
    expect(review).toContain("beats a guard repeated in each caller")
    // Local precision-over-recall discipline stays (super-pi #14, not upstream)
    expect(review).toContain("Precision Discipline")
  })

  test("php/cpp language rules and react/react-native framework overlays bundle with detection wiring", () => {
    // Four new directories synced from ECC (hooks.md excluded per de-Claude pass)
    const newDirs = ["php", "cpp", "react", "react-native", "vue"]
    for (const dir of newDirs) {
      const style = readFileSync(path.join(repoRoot, "rules", dir, "coding-style.md"), "utf8")
      expect(style.length).toBeGreaterThan(500)
      expect(style).not.toContain("~/.claude")
      expect(style).not.toContain("PostToolUse")
      expect(existsSync(path.join(repoRoot, "rules", dir, "hooks.md"))).toBe(false)
    }
    // No dangling "See skill" refs to ECC-only skills — case-insensitive, ALL rules dirs (the
    // legacy rust/python/golang files carried the same pattern from the first absorption wave).
    // Skill tokens are backticked hyphenated names (`quarkus-tdd`); prose mentions of the framework
    // itself ("Quarkus testing conventions") are legitimate. java/testing.md escaped once via
    // lowercase "see skill" — hence the case-insensitive sweep.
    const allRuleDirs = readdirSync(path.join(repoRoot, "rules"), { withFileTypes: true })
      .filter((e) => e.isDirectory())
      .map((e) => e.name)
    for (const dir of allRuleDirs) {
      const dirPath = path.join(repoRoot, "rules", dir)
      for (const f of readdirSync(dirPath)) {
        if (!f.endsWith(".md")) continue
        const content = readFileSync(path.join(dirPath, f), "utf8").toLowerCase()
        expect(content).not.toContain("see skill")
        expect(content).not.toContain("`quarkus-")
        expect(content).not.toContain("`springboot-")
        expect(content).not.toContain("`laravel-")
        expect(content).not.toContain("django-security")
        expect(content).not.toContain("rust-patterns")
        expect(content).not.toContain("golang-patterns")
        expect(content).not.toContain("python-patterns")
      }
    }
    // React Native carries its extra dimensions
    const rnAccessibility = readFileSync(
      path.join(repoRoot, "rules", "react-native", "accessibility.md"),
      "utf8",
    )
    expect(rnAccessibility.length).toBeGreaterThan(500)
    const rnProduction = readFileSync(
      path.join(repoRoot, "rules", "react-native", "production-readiness.md"),
      "utf8",
    )
    expect(rnProduction.length).toBeGreaterThan(500)
    // Java: no dangling "See skill" refs to ECC-only skills (2026-08-29 rejection stays binding)
    // — covered by the case-insensitive sweep above (java escaped once via lowercase "see skill")
    const javaCoding = readFileSync(path.join(repoRoot, "rules", "java", "coding-style.md"), "utf8")
    expect(javaCoding).toContain("../common/coding-style.md")

    // Detection table wires php, cpp, and java
    const detection = readFileSync(path.join(repoRoot, "skills", "references", "language-detection.md"), "utf8")
    expect(detection).toContain("`composer.json` | PHP | `rules/php/`")
    expect(detection).toContain("`CMakeLists.txt` (or `.cpp`/`.cc` sources) | C++ | `rules/cpp/`")
    expect(detection).toContain("`pom.xml` / `build.gradle` | Java | `rules/java/`")
    // Framework overlay protocol: deps-gated, additive to language rules, both overlays for RN
    expect(detection).toContain("## Framework overlay")
    expect(detection).toContain("| `react` | `rules/react/` |")
    expect(detection).toContain("| `react-native` | `rules/react-native/` |")
    expect(detection).toContain("| `vue` | `rules/vue/` |")
    expect(detection).toContain("load the framework rules **in addition to** the language rules")
    expect(detection).toContain("`react` is a `react-native` dependency")
    expect(detection).toContain("no overlay exists, no noise")
    // Manifest protocol carries the framework dimension
    const work = readFileSync(path.join(repoRoot, "skills", "03-work", "SKILL.md"), "utf8")
    const review = readFileSync(path.join(repoRoot, "skills", "04-review", "SKILL.md"), "utf8")
    expect(work).toContain("framework=<react|react-native|vue|N/A>")
    expect(review).toContain("framework=<react|react-native|vue|N/A>")
    expect(review).toContain("`.java`→java")
  })

  test("coding-style embeds the ladder decision chain and debt marker", () => {
    const codingStyle = readFileSync(
      path.join(repoRoot, "rules", "common", "coding-style.md"),
      "utf8",
    )

    // Ordered decision ladder (stop at the first rung that holds)
    expect(codingStyle).toContain("The Ladder")
    expect(codingStyle).toContain("stdlib")
    expect(codingStyle).toContain("Platform-native")
    // Two meta-rules: lazy about writing, not reading; root cause over symptom
    expect(codingStyle).toContain("understanding the problem, not instead of it")
    expect(codingStyle).toContain("root cause")
    // Deliberate-shortcut debt marker convention
    expect(codingStyle).toContain("debt:")
    expect(codingStyle).toContain("upgrade when")
    // Never-lazy list: trust-boundary guards survive the ladder
    expect(codingStyle).toContain("Never simplify away")
  })

  test("testing rules name tautological-test and mock-drift antipatterns with independent-truth-source bar", () => {
    const testing = readFileSync(path.join(repoRoot, "rules", "common", "testing.md"), "utf8")

    // Both antipatterns are named (sourced from mattpocock/skills tdd 2026-11-27+ window)
    expect(testing).toContain("Tautological")
    expect(testing).toContain("Mock drift")
    // The bar: expected values and mock behaviour need an independent source of truth
    expect(testing).toContain("independent source of truth")
    // Good/bad contrast is required, not a bare rule statement
    expect(testing).toContain("BAD:")
    expect(testing).toContain("GOOD:")
  })

  test("code-smells adds dependency-axis tags beyond the Fowler baseline", () => {
    const codeSmells = readFileSync(
      path.join(repoRoot, "rules", "common", "code-smells.md"),
      "utf8",
    )

    // Reinvented-wheel detection: three tags with replacement guidance
    expect(codeSmells).toContain("stdlib:")
    expect(codeSmells).toContain("native:")
    expect(codeSmells).toContain("dependency:")
    // Tags inherit the Fowler baseline's binding rules
    expect(codeSmells).toContain("judgement call")
  })
  test("ponytail 5.4.0 absorption: limit probing, triage verdicts, not-checked declaration", () => {
    // ① Limit probing lands in the shared code-review checklist (from ponytail #1634)
    const codeReview = readFileSync(
      path.join(repoRoot, "rules", "common", "code-review.md"),
      "utf8",
    )
    expect(codeReview).toContain("just below, at, and just above")
    expect(codeReview).toContain("rule the code declares")
    expect(codeReview).toContain("not only against the ticket's examples")

    // ② Triage three-verdict system in 04-review Handling findings (from ponytail #1633 §4c)
    const review = readFileSync(
      path.join(repoRoot, "skills", "04-review", "SKILL.md"),
      "utf8",
    )
    expect(review).toContain("false-positive")
    expect(review).toContain("`intended`")
    // Verdict axis is orthogonal to severity and verification status
    expect(review).toContain("orthogonal to severity")
    // Decided findings carry into incremental re-review without new evidence
    expect(review).toContain("re-report a decided finding")

    // ② verdict field in the findings schema
    const schema = readFileSync(
      path.join(repoRoot, "skills", "04-review", "references", "findings-schema.md"),
      "utf8",
    )
    expect(schema).toContain("verdict")
    expect(schema).toContain("false-positive")

    // ③ not-checked declaration in review summary + completion checklist
    expect(schema).toContain("not checked")
    expect(schema).toContain("PARTIAL")
    expect(schema).toContain("BLOCKED")
    const pipeline = readFileSync(
      path.join(repoRoot, "skills", "references", "pipeline-config.md"),
      "utf8",
    )
    expect(pipeline).toContain("declared as `not checked`")
  })

  test("compound #2137 + mattpocock #1574 absorption: guard-loosening routing, facts-completion criterion", () => {
    // ① Guard-loosening is not a fix — Fix loop step 1 (from compound 61e85090f / #2137:
    // a fix that would loosen a security or safety check the reviewed change itself
    // adds or tightens is a person's decision, never agent-applied)
    const review = readFileSync(
      path.join(repoRoot, "skills", "04-review", "SKILL.md"),
      "utf8",
    )
    expect(review).toContain("Guard-loosening is not a fix")
    expect(review).toContain(
      "loosen a security or safety check the reviewed change itself adds or tightens",
    )
    expect(review).toContain("a person's decision")

    // ② Reviewer-side marking: autofixable is never true for guard-loosening fixes
    const schema = readFileSync(
      path.join(repoRoot, "skills", "04-review", "references", "findings-schema.md"),
      "utf8",
    )
    expect(schema).toContain("never autofixable")
    expect(schema).toContain("a person decides that")

    // ③ Facts-completion criterion in brainstorm interview discipline (mattpocock
    // 1fffdf0c5 / #1574: discovery ends only when every fact is looked up — no
    // parking unchecked facts in a "not verified" list)
    const premise = readFileSync(
      path.join(repoRoot, "skills", "01-brainstorm", "references", "premise-challenge.md"),
      "utf8",
    )
    expect(premise).toContain("every fact has been looked up")
    expect(premise).toContain("park an unchecked fact")
  })

  test("2026-12-13 absorption: behavior-first test bar, reference-model escape hatch, live-check targeting", () => {
    // ① gstack 6293b11f (#5015 GST-4864): behavior-first rules replace the
    // 100%-coverage bootstrap — coverage % is a signal, post-hoc internal
    // white-box mock choreography is banned
    const testing = readFileSync(path.join(repoRoot, "rules", "common", "testing.md"), "utf8")
    expect(testing).toContain("Coverage is a signal, not the goal")
    expect(testing).not.toContain("Minimum Test Coverage: 80%")
    expect(testing).toContain("contract-backed local twins")
    expect(testing).toContain("assert private helper call counts")
    expect(testing).toContain("browser E2E")

    // ② gstack 890dfcdb (#5363): stateful reference-model escape hatch —
    // same invariant failing again after a fix stops spot-fixing
    expect(testing).toContain("reference model")
    expect(testing).toContain("stop spot-fixing")
    expect(testing).toContain("conflict + expiry")
    // ②b debug-discipline escalation: repeat failure class switches strategy
    const debug = readFileSync(
      path.join(repoRoot, "skills", "03-work", "references", "debug-discipline.md"),
      "utf8",
    )
    expect(debug).toContain("reference model")

    // ③ compound c8cd09c (#2106): live checks aim at what the automated
    // tests leave open — a mock marks where coverage stops
    expect(testing).toContain("a mock marks where coverage stops")
    expect(testing).toContain("recommended regression test")

    // ④ knock-out bite check (gstack #5235 class): a new test must be
    // verified to fail when the behavior breaks
    expect(testing).toContain("confirm the suite goes red")

    // ⑤ Ripple (user ruling Q2): repo review criteria sync to behavior-first
    const agents = readFileSync(path.join(repoRoot, "AGENTS.md"), "utf8")
    expect(agents).toContain("Verifiable behavior without corresponding tests")
    expect(agents).not.toContain("coverage below 80%")
    const codeReview = readFileSync(
      path.join(repoRoot, "rules", "common", "code-review.md"),
      "utf8",
    )
    expect(codeReview).toContain("coverage treated as signal")

    // ⑥ tdd-guide is an ECC-era agent reference: dangling in super-pi since
    // the de-Claude pass (full rules/ sweep, mirrors claudeHostGone pattern)
    const rulesDir = path.join(repoRoot, "rules")
    const tddGuideHits: string[] = []
    const walk = (dir: string) => {
      for (const entry of readdirSync(dir, { withFileTypes: true })) {
        const full = path.join(dir, entry.name)
        if (entry.isDirectory()) walk(full)
        else if (entry.name.endsWith(".md") && readFileSync(full, "utf8").includes("tdd-guide"))
          tddGuideHits.push(path.relative(repoRoot, full))
      }
    }
    walk(rulesDir)
    expect(tddGuideHits).toEqual([])
  })
})
