import { describe, expect, test } from "bun:test"
import { existsSync, readFileSync } from "node:fs"
import path from "node:path"

const repoRoot = path.resolve(import.meta.dir, "..")

describe("05-learn engineering friction contracts", () => {
  test("evaluates engineering friction even when no solution qualifies", () => {
    const learn = readFileSync(path.join(repoRoot, "skills", "05-learn", "SKILL.md"), "utf8")

    expect(learn).toContain("Evaluate both tracks independently")
    expect(learn).toContain("Skip only the track that does not qualify")
    expect(learn).toContain("even when neither track writes an artifact")
    expect(learn).toContain("references/friction-capture.md")
  })

  test("friction records require evidence, avoid duplicates, and do not apply fixes", () => {
    const capturePath = path.join(repoRoot, "skills", "05-learn", "references", "friction-capture.md")
    expect(existsSync(capturePath)).toBe(true)
    const capture = readFileSync(capturePath, "utf8")

    expect(capture).toContain("docs/frictions/<slug>.md")
    expect(capture).toContain("Update the existing record")
    expect(capture).toContain("same occurrence")
    expect(capture).toContain("**Evidence:**")
    expect(capture).toContain("**Impact:**")
    expect(capture).toContain("**Candidate improvement:**")
    expect(capture).toContain("Record the candidate; do not apply it")
  })
})
