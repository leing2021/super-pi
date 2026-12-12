# Domain Language — GLOSSARY.md + ADR consumption contract

A shared vocabulary layer that runs beneath every skill. Two artifacts hold it: `GLOSSARY.md` (the glossary) and `docs/adr/` (architectural decisions). This file defines what they are and how every skill consumes them.

> `CONTEXT.md` is the same convention under the name this repo used before (and the name [mattpocock/skills](https://github.com/mattpocock/skills) renamed away from, because "CONTEXT" collides with agent context files like `AGENTS.md`/`CLAUDE.md` — and with pi's own `context_handoff`/context-pointer vocabulary). Read whichever exists; when both exist, prefer `GLOSSARY.md` and flag the duplicate. New glossaries use `GLOSSARY.md`. Existing `CONTEXT.md` files keep working — no forced rename.

## GLOSSARY.md — the glossary

A project-level glossary of domain terms. Lives at the repo root. Persists domain language across sessions so every skill speaks the project's vocabulary, not generic substitutes.

### What it is

- **Pure glossary** — definitions of domain terms only. One definition per term, 1–2 sentences.
- **No implementation details** — not a spec, not a scratchpad, not a repository for decisions. Define what a term *is*, not what it *does*.
- **Canonical term + _Avoid_ list** — pick one name, list aliases to discourage.

### When to create

Create `GLOSSARY.md` when the user uses project-specific terms that have ambiguous or overloaded meanings, and no glossary exists yet. Skip for trivial features with no domain jargon. If a `CONTEXT.md` already exists, update it in place — do not create a second glossary file.

### Single vs multiple contexts

- **Single context (default)** — one `GLOSSARY.md` at repo root. Fits almost every repo.
- **Multiple contexts (monorepo)** — a root `GLOSSARY-MAP.md` points to per-context `GLOSSARY.md` files (e.g. `src/ordering/GLOSSARY.md`, `src/billing/GLOSSARY.md`). Use only when the repo has genuinely separated domains. `CONTEXT-MAP.md` (+ per-context `CONTEXT.md`) is the legacy equivalent; read whichever exists.

### Format

See `skills/01-brainstorm/references/context-glossary.md` for the creation template.

## ADR — architectural decision records

Records of decisions that are hard to reverse. Live at `docs/adr/` (or per-context `docs/adr/` in a multi-context repo). Numbered: `0001-slug.md`.

### When to create an ADR

Only when **all three** are true:

1. **Hard to reverse** — the cost of changing the decision later is meaningful.
2. **Surprising without context** — a future reader will wonder "why did they do it this way?"
3. **Real trade-off** — there were genuine alternatives and you picked one for specific reasons.

If any is missing, skip the ADR. Most decisions don't qualify.

### Template

```md
# {Short title of the decision}

{1-3 sentences: what's the context, what did we decide, and why.}
```

An ADR can be a single paragraph. The value is in recording *that* a decision was made and *why* — not in filling out sections. Numbered: `0001-slug.md`, increment by scanning `docs/adr/`. Optional sections (Status / Considered Options / Consequences) only when they add genuine value.

### What qualifies

- **Architectural shape** — "write model is event-sourced, read model projected into Postgres."
- **Integration patterns between contexts** — "Ordering and Billing communicate via domain events, not synchronous HTTP."
- **Technology choices that carry lock-in** — database, message bus, auth provider. Not every library — just the ones that would take a quarter to swap out.
- **Boundary and scope decisions** — "Customer data is owned by the Customer context; others reference it by ID only." Explicit no-s are as valuable as yes-s.
- **Deliberate deviations from the obvious path** — "manual SQL instead of an ORM because X." Stops the next engineer from "fixing" something deliberate.
- **Constraints not visible in code** — "can't use AWS because of compliance", "response times must be under 200ms."
- **Rejected alternatives when non-obvious** — considered GraphQL, picked REST for subtle reasons. Otherwise someone suggests GraphQL again in six months.

## Consumption rules (every skill)

1. **Before broad project reads**, check if `GLOSSARY.md` (or a legacy `CONTEXT.md`) exists at the repo root (or the relevant context in a multi-context repo; the map is `GLOSSARY-MAP.md`, legacy `CONTEXT-MAP.md`). If it exists, read it first so you use the project's vocabulary.
2. **Respect ADRs** — before proposing a design that touches an area with existing ADRs, read them. Don't re-litigate a settled decision unless the friction is real enough to warrant reopening.
3. **Update inline** — when a term is resolved during a session, update the glossary right there. Don't batch. Update whichever file the project already has; create `GLOSSARY.md` only when none exists.
4. **Flag conflicts** — if the user uses a term that conflicts with the glossary, surface it: "Your GLOSSARY.md defines 'cancellation' as X, but you seem to mean Y — which is it?"
5. **Challenge fuzzy language** — if the user uses an overloaded term, propose a precise canonical term.

## Where this is used

- **01-brainstorm** — creates/updates the glossary (`GLOSSARY.md`, legacy `CONTEXT.md`) as domain terms emerge.
- **02-plan** — reads the glossary for vocabulary; offers ADRs when a decision meets the three-condition threshold.
- **03-work** — reads the glossary so test names and interface vocabulary match; respects ADRs in the area being touched.
- **04-review** — checks whether the diff uses consistent domain vocabulary; flags ADR conflicts.
