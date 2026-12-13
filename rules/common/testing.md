# Testing Requirements

## Test philosophy: behavior first

Tests exist to protect observable behavior. The bar is behavior coverage: every new user-visible behavior and failure mode ships with a test that fails before the fix and passes after. Test count and coverage percentage are not goals.

## Coverage is a signal, not the goal

No bundled coverage gate. If the project pins a coverage percentage (project-level `rules/` override), honor it — but a green percentage never substitutes for behavior tests: untested critical paths and post-hoc mock choreography can both hide behind 100%.

## Test types — choose what protects the behavior

1. **Unit (behavior/invariants/security)** — parsers, auth/privacy boundaries, concurrency/races, state machines, storage invariants, plus observable external-boundary assertions ("at-most-once billing debit", "zero messages sent without consent")
2. **Integration** — when real wiring between components carries the behavior
3. **E2E** — reserve browser E2E for UI behavior (rendering, DOM interaction, navigation). Multi-service API/webhook/CLI/worker flows route to headless programmatic E2E against contract-backed local twins (official simulators, spec-backed stubs, ephemeral-port stand-ins) — not because mocking is forbidden, but because mocking hides real failures at those seams

## Test-Driven Development

MANDATORY workflow:
1. Write test first (RED)
2. Run test - it should FAIL
3. Write minimal implementation (GREEN)
4. Run test - it should PASS
5. Refactor (IMPROVE)
6. Verify behavior: the new test fails on the unfixed code and passes after

## Live verification targets what tests leave open

Before live/manual verification of a change, read what the project's automated tests actually assert for the affected area — a mock marks where coverage stops, and an expectation no test asserts is open by default. Spend live checks on the open expectations; each live finding about changed behavior gets a recommended regression test. Declare whatever stays unverified as `not checked` instead of letting green tests imply it.

## Troubleshooting Test Failures

1. Check test isolation
2. Verify mocks are correct
3. Fix implementation, not tests (unless tests are wrong)

## Test Antipatterns

These failure modes make a test worthless while it still passes. All are blocked by the same bar: **expected values and mock behaviour must come from an independent source of truth** — a known-good literal, a worked example, the spec, a recorded response, the dependency's docs or types, or a contract test. Never from recomputing the way the code does.

**Tautological** — the assertion recomputes the expected value the way the code does, so it passes by construction and can never disagree with the implementation. Tell: change the algorithm and the test still passes.

```typescript
// BAD: expected value is recomputed by the same logic under test
const expected = items.reduce((sum, i) => sum + i.price, 0)
expect(calculateTotal(items)).toBe(expected)

// GOOD: expected value is an independent, known literal
expect(calculateTotal([{ price: 10 }, { price: 5 }])).toBe(15)
```

**Mock drift** — a boundary mock returns, raises, or writes something the real dependency never would, so the suite passes against behaviour that does not exist. Take the mock's behaviour from an independent source of truth too: a recorded response, the dependency's docs or types, or a contract test.

```typescript
// BAD: mock invents a field the real API does not return
const userClient = { get: async () => ({ id: 1, plan: "pro", vip: true }) }

// GOOD: mock mirrors a recorded response / the API's declared type
const userClient = { get: async () => ({ id: 1, plan: "pro" }) }
```

**Post-hoc mock choreography** — tests written after the code that mock internal collaborators and assert private helper call counts or call sequences. They break on harmless refactors without protecting user behavior. Assert at the external boundary instead.

**Untested test** — a test that has never been seen to fail. Before trusting a new or refactored test, knock out the behavior — stub the function under test or revert the fix — and confirm the suite goes red. A test that cannot fail is decoration.

## Stateful systems: reference-model escape hatch (advisory)

When the change touches stateful code (locks, leases, queues, retries, caches, persistence), define externally observable invariants and consider a small independent reference model before patching. Cover deterministic interleavings where applicable: conflict + expiry, cancellation + retries, starvation under continuous traffic, restart recovery. Minimize failing traces into permanent regression tests. When the same invariant fails again after a fix, stop spot-fixing and switch to comparing against the reference model.

## Test Structure (AAA Pattern)

Prefer Arrange-Act-Assert structure for tests:

```typescript
test('calculates similarity correctly', () => {
  // Arrange
  const vector1 = [1, 0, 0]
  const vector2 = [0, 1, 0]

  // Act
  const similarity = calculateCosineSimilarity(vector1, vector2)

  // Assert
  expect(similarity).toBe(0)
})
```

### Test Naming

Use descriptive names that explain the behavior under test:

```typescript
test('returns empty array when no markets match query', () => {})
test('throws error when API key is missing', () => {})
test('falls back to substring search when Redis is unavailable', () => {})
```
