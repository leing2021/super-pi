# Performance Optimization

## Context Window Management

Avoid last 20% of context window for:
- Large-scale refactoring
- Feature implementation spanning multiple files
- Debugging complex interactions

Lower context sensitivity tasks:
- Single-file edits
- Independent utility creation
- Documentation updates

> Provider-specific model selection, reasoning-effort controls, and hook
> configuration are out of scope for this package's common rules — they belong
> to the host agent's own documentation and change too fast to mirror here.
> (Claude Code guidance removed 2026-12-12; source was the ECC absorption.)
