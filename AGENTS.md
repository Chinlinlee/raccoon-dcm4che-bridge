# AGENTS.md

## Rule: specs and task lists live in GitHub issues, never in this repo

- Do **not** create or commit spec or task-list files in the repository tree. This includes (non-exhaustively) `spec/`, `tasks/plan.md`, `tasks/todo.md`, `SPEC*.md`, and any `docs/intent/` copies of specs. If a skill or workflow defaults to writing such a file, redirect its output to a GitHub issue instead.
- Specs are published as a GitHub issue whose body is the full spec text. Implementation plans and task breakdowns are published as a GitHub issue (its own issue, or a section/comment clearly separated from the spec issue) containing the full plan and task list.
- Link the related issues to each other (spec ↔ plan/tasks) so either one can be found from the other. Do not leave a dangling local path as the only reference.
- When a spec or plan changes, update the GitHub issue body (or add a comment recording the change) — do not resurrect a local file to edit.
- Exception: this `AGENTS.md` itself lives in the repo root, as do code, tests, and user-facing docs (`readme.md`). The rule covers planning artifacts only (specs, plans, task lists, intent statements), not product documentation.

## Project basics (for orientation)

- pnpm workspace monorepo; main package in `packages/bridge/`, platform native packages in `packages/native-*/`.
- Tests: `pnpm test` from the root (forwards to the bridge package's jest suite in `packages/bridge/test/`).
- Releases use Changesets (`pnpm changeset`, `pnpm version-packages`, `pnpm publish-packages`); do not bump package versions by hand outside that flow.
