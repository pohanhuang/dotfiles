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

## Harvester contributions

For repositories in the GitHub `harvester` organization, including forks targeting
those repositories, apply these rules before preparing any public submission:

- Read the target repository's current `CONTRIBUTING.md`, the Developer Guide's
  contribution policy, and the applicable PR/issue template. Follow their current
  requirements rather than assuming this summary is exhaustive.
- Disclose AI-generated or substantially AI-modified code and technical content.
  Minor single-line completions, spelling/grammar fixes, and meaning-preserving
  translations are exempt; when uncertain, disclose.
- Every commit containing AI-assisted changes needs an AI attribution trailer,
  such as `Assisted-by: Pi`, in addition to the human `Signed-off-by` trailer.
  Never put an AI tool in `Signed-off-by` or invent a human's certification.
- PRs: use the actual template and tick its AI disclosure checkbox when applicable.
  Keep commits small and focused; check the linked issue's milestone and flag a
  missing milestone, since AI-generated PRs receive lower priority without one.
- The human author must review/edit the changes, commit messages, and PR text,
  understand the reasoning, and run relevant builds/tests themselves. Separate
  agent-run evidence from human verification; never claim the latter or tick
  human-review/test attestations without confirmation.
- Address automated review feedback before requesting maintainer review: fix
  relevant findings and explain why others do not apply. Maintainers decide.
- Issues: disclose AI use before a human-written TL;DR of fewer than 100 words.
  Do not generate that TL;DR. Use real versions/logs/reproduction steps, identify
  what the human verified, label unverified claims, and keep the report concise.
- Reviews/comments: require independent human validation and the human's own
  wording, not pasted AI reviews. Disclose AI-generated analysis in comments;
  responses to maintainers must reflect the human's own verified understanding.
- Show the exact proposed submission and obtain explicit human review/approval
  before opening/updating issues or PRs or posting reviews/comments. A request to
  prepare a draft is not permission to publish it. Do not treat ordinary agent
  work as project-approved automation exempt from review.

## Workspace

On startup read `.pi/<current-branch>/workspace.md` if it exists.
Background only: intent, constraints, decisions. Code wins on conflict.

## Code references

When mentioning any code reference, append inline after the mention.

- Always use the full absolute path: `/absolute/path/to/file:line`

## Todo

If a todo.md or task description contains a TODO list, follow it step by step.
Load and apply the todo skill: `/todo`
