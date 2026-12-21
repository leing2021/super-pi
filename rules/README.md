# Rules
## Structure

Rules are organized into a **common** layer plus **language-specific** directories:

```
rules/
├── common/          # Language-agnostic principles (always install)
│   ├── coding-style.md
│   ├── git-workflow.md
│   ├── testing.md
│   ├── performance.md
│   ├── patterns.md
│   └── security.md
├── typescript/      # TypeScript/JavaScript specific
├── python/          # Python specific
├── golang/          # Go specific
├── rust/            # Rust specific
├── web/             # Web and frontend specific
├── php/             # PHP specific
├── cpp/             # C++ specific
├── java/            # Java specific
├── react/           # React framework overlay (loads on top of typescript/)
├── react-native/    # React Native framework overlay (loads on top of react/)
└── vue/             # Vue framework overlay (loads on top of typescript/)
```

- **common/** contains universal principles — no language-specific code examples.
- **Language directories** extend the common rules with framework-specific patterns, tools, and code examples. Each file references its common counterpart. Bundled languages: TypeScript, Python, Go, Rust, Web, PHP, Java, C++. Other languages: add a project-level `rules/language-detection.md` marker row plus your own rules directory (same table format as the built-in map in the super-pi package).
- **Framework overlays** (`react/`, `react-native/`, `vue/`) load **on top of** the detected language directory when the project's `package.json` lists the dependency — see the Framework overlay section of `skills/references/language-detection.md`.
- **`review-checklist.md`** (optional, per language) holds precise, actionable defect patterns for code review — distinct from `patterns.md` which holds reusable design patterns. Currently used by `golang/`, `python/`, and `typescript/`.

## Installation

> **Important:** Copy entire directories — do NOT flatten with `/*`.
> Common and language-specific directories contain files with the same names.
> Flattening them into one directory causes language-specific files to overwrite
> common rules, and breaks the relative `../common/` references used by
> language-specific files.
> Keep the MIT notices in [THIRD-PARTY-NOTICES.md](../THIRD-PARTY-NOTICES.md) with any redistributed rules.

```bash
# Install common rules (required for all projects) — copy to your agent's
# rules location; for pi installs the package-level rules/ are picked up
# automatically, and project-level {repo-root}/rules/ override them.
cp -r rules/common <your-rules-root>/common

# Install language-specific rules based on your project's tech stack
cp -r rules/typescript <your-rules-root>/typescript
cp -r rules/python <your-rules-root>/python
cp -r rules/golang <your-rules-root>/golang
cp -r rules/web <your-rules-root>/web

# Attention ! ! ! Configure according to your actual project requirements; the configuration here is for reference only.
```

## Rules vs Skills

- **Rules** define standards, conventions, and checklists that apply broadly (e.g., "tests protect observable behavior", "no hardcoded secrets").
- **Skills** (`skills/` directory) provide deep, actionable reference material for specific tasks (e.g., `github-commit-super-pi`).

Language-specific rule files reference relevant skills where appropriate. Rules tell you *what* to do; skills tell you *how* to do it.

## Adding a New Language

To add support for a new language (e.g., `zig/`):

1. Create a `rules/rust/` directory
2. Add files that extend the common rules:
   - `coding-style.md` — formatting tools, idioms, error handling patterns
   - `testing.md` — test framework, coverage tools, test organization
   - `patterns.md` — language-specific design patterns
   - `security.md` — secret management, security scanning tools
   - `review-checklist.md` — *(optional)* precise defect patterns for code review, used together with `common/code-review.md`
3. Each file should start with:
   ```
   > This file extends [common/xxx.md](../common/xxx.md) with <Language> specific content.
   ```
4. Reference existing skills if available, or create new ones under `skills/`.

For non-language domains like `web/`, follow the same layered pattern when there is enough reusable domain-specific guidance to justify a standalone ruleset.

End users of this package do not need to modify it to support a new language: create a project-level `{repo-root}/rules/<lang>/` directory and a marker row in `{repo-root}/rules/language-detection.md` — see "Project-level extensions" in `skills/references/language-detection.md`.

## Rule Priority

When language-specific rules and common rules conflict, **language-specific rules take precedence** (specific overrides general). This follows the standard layered configuration pattern (similar to CSS specificity or `.gitignore` precedence).

- `rules/common/` defines universal defaults applicable to all projects.
- `rules/golang/`, `rules/python/`, `rules/typescript/`, etc. override those defaults where language idioms differ.

### Example

`common/coding-style.md` recommends immutability as a default principle. A language-specific `golang/coding-style.md` can override this:

> Idiomatic Go uses pointer receivers for struct mutation — see [common/coding-style.md](../common/coding-style.md) for the general principle, but Go-idiomatic mutation is preferred here.

### Common rules with override notes

Rules in `rules/common/` that may be overridden by language-specific files are marked with:

> **Language note**: This rule may be overridden by language-specific rules for languages where this pattern is not idiomatic.
