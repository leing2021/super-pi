# Findings schema

## Isolation frontmatter (required for every findings artifact)

Start every findings artifact with machine-readable isolation metadata:

```yaml
---
isolation: isolated   # or: degraded
spawn_error: cli_not_found | version | timeout | child_failed   # only when isolation: degraded
---
```

- `isolation: isolated` — produced by a fresh spawned reviewer session (no author context)
- `isolation: degraded` — isolated spawn failed; the review ran in the author's session with reduced independence. Downstream consumers (05-learn, handoff) must treat degraded findings as lower-confidence evidence.
- `spawn_error` — required when degraded: why the spawn failed (`cli_not_found`, `version`, `timeout`, or `child_failed` — the reviewer process exited nonzero or produced no non-empty findings file; diagnostic included) so the user knows what to fix before re-running

Each structured finding must include:

- `severity` — one of: `high`, `moderate`, `low`
- `summary` — one-line description of the issue
- `evidence` — code reference, diff excerpt, or file path
- `recommended action` — what should be done to address the finding

Optional fields:

- `related plan unit` — which implementation unit this relates to
- `related learning` — link to a `docs/solutions/` artifact
- `reviewer` — which reviewer persona flagged this
- `verdict` — the triage decision: `real` (genuine defect, gets fixed),
  `false-positive` (refuted with a concrete case from the code), or
  `intended` (deliberate design decision, cites its source). Orthogonal to
  `severity` and to the fixed / pushed back / deferred verification status;
  populated during the main session's Handling-findings triage and carried
  into incremental re-review so decided findings are not re-reported without
  new concrete evidence
- `autofixable` — whether this finding can be automatically fixed; a fix that would loosen a security or safety check the reviewed change itself adds or tightens is never autofixable — a person decides that (carried to the user with the finding, per the Fix loop guard-loosening rule)
- `autofix applied` — whether the autofix was applied
- `autofix summary` — description of what was changed

## Review summary block

End every review with a summary that includes:

- `rules applied` — language + rule files actually loaded for this review (mirror of the `Rules loaded:` manifest)
- findings count by severity: `high / moderate / low`
- verification status of confirmed findings (fixed / pushed back / deferred)
- `not checked` — material claims this round could not verify, each tagged
  `PARTIAL` (indirect or incomplete evidence) or `BLOCKED` (no evidence
  obtainable). Omit the field when everything material is verified; when it
  exists, never present all-green tests as full acceptance
