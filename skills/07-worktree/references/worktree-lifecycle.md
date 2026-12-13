# Worktree lifecycle

## Default flow

1. `create` — derive branch name from plan topic or task description
2. `detect` — check if already in a worktree (avoid nested worktrees)
3. Execute work via `03-work` in the worktree directory
4. `merge` — merge feature branch back to main
5. `cleanup` — remove worktree and delete branch (with confirmation; refused while uncommitted files exist — see Error handling)

## Branch naming

- Use `feat/<slug>` for feature work
- Use `fix/<slug>` for bug fixes
- Use `chore/<slug>` for maintenance tasks
- Slug is derived from the plan or task topic using `normalizeSlug`

## Error handling

- If worktree creation fails, check for existing worktrees with `detect`
- If merge has conflicts, report them and let the user resolve
- If cleanup is **blocked** (uncommitted/untracked files exist in the worktree), stop: list the files and ask the user to choose — commit them to the branch, move them into the repo root, or leave the worktree in place. No answer means leave it in place. Never force-remove (`--force`, `rm`, `git clean`) — these files exist nowhere else and are unrecoverable once deleted
- If removal is refused by git itself, surface the refusal instead of retrying with force
