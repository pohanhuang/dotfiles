# Agent Rules

# ponytail  -> code minimalism + ladder + self-review, pi extension

# i-have-adhd -> output shape, pi extension

# Only put here what neither covers

## Efficiency

- Smallest context needed. Targeted rg/grep, not broad scans.
- Batch independent reads/searches in one turn.
- Read implementation, callers, tests together before editing.
- Never re-read unchanged files. Related edits in one pass.
- Preserve existing patterns unless refactoring explicitly requested.
- Narrowest test first; full suite once if passes. Never rerun unchanged tests.
- No progress narration. Final response: root cause -> change -> validation.
- Ask only when answer cannot be found in the repository.

## Git commits

- Every commit created by Pi must include a `Signed-off-by` trailer. Use
  `git commit --signoff` (`-s`), including with `--amend`, even when a menu or
  example commit command omits the flag. Use `--signoff` with cherry-pick/revert
  when they create commits too.
- Use the active Git committer identity; never invent a name or email.
- Verify the resulting commit's `Signed-off-by` trailer before reporting success.
  Sign-off is not GPG signing; do not change cryptographic signing settings.

## Workspace

On startup read `.pi/<current-branch>/workspace.md` if it exists.
Background only: intent, constraints, decisions. Code wins on conflict.

## Code references

When mentioning any code reference, append inline after the mention.

- Always use the full absolute path: `/absolute/path/to/file:line`

## Todo

If a todo.md or task description contains a TODO list, follow it step by step.
Load and apply the todo skill: `/todo`
