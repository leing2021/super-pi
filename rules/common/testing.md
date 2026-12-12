# Testing Requirements

## Minimum Test Coverage: 80%

Test Types (ALL required):
1. **Unit Tests** - Individual functions, utilities, components
2. **Integration Tests** - API endpoints, database operations
3. **E2E Tests** - Critical user flows (framework chosen per language)

## Test-Driven Development

MANDATORY workflow:
1. Write test first (RED)
2. Run test - it should FAIL
3. Write minimal implementation (GREEN)
4. Run test - it should PASS
5. Refactor (IMPROVE)
6. Verify coverage (80%+)

## Troubleshooting Test Failures

1. Use **tdd-guide** agent
2. Check test isolation
3. Verify mocks are correct
4. Fix implementation, not tests (unless tests are wrong)

## Test Antipatterns

Two failure modes make a test worthless while it still passes. Both are blocked by the same bar: **expected values and mock behaviour must come from an independent source of truth** — a known-good literal, a worked example, the spec, a recorded response, the dependency's docs or types, or a contract test. Never from recomputing the way the code does.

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

## Agent Support

- **tdd-guide** - Use PROACTIVELY for new features, enforces write-tests-first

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
