# Harness standards

The harness is `AGENTS.md`, the standards docs, lint rules, check scripts, `package.json` commands, templates (pull request and issue), and `docs/agents/`.

How to change it: each rule is one line; **(review)** is answered in review.

**A tool before a sentence (review).** A new pattern is enforced by a type, a lint rule or a script first; it becomes a line of text only when no tool can express it. For example `pnpm check` runs `scripts/ensure-deps.mjs` first, instead of telling agents to run `pnpm install` by hand.

**What the harness tests check (test).** `scripts/architecture.test.mjs` reads the `package.json` files and fails when a package depends on one it may not. `scripts/lint-rules.test.mjs` proves each lint rule fires through the real configuration. `scripts/doc-paths.test.mjs` fails when a doc or a config names a path that does not exist. `scripts/check-pyramid.mjs` fails when the end-to-end share of the cases is above `scripts/pyramid.json` (see `docs/test-standards.md`, "The pyramid").

## Classes and where the fix goes

Each finding is exactly one class; the class picks the fix.

| Class | When | Fix |
| --- | --- | --- |
| Rule ignored | The harness already says it and the agent still does the opposite | A check; never more text |
| Partial or outdated | The rule exists but is incomplete, ambiguous or false today | Fix the line where it lives |
| Missing | Nothing covers it | Add it in the piece that does the work, not in `AGENTS.md`, unless it applies to every session |
| Structure change | A request repeats, a fixed sequence is rediscovered (a script), a piece is never used (remove it), a large always-loaded piece is needed only sometimes (split it) | Change the structure, not a longer rule |
| Out of scope | The cause is outside the harness | A recommendation only |
| Already handled | An open issue or pull request covers it | Listed with its number; not suggested again |

- **Placement order (review).** Take the first of these that can express the rule: a type or compiler option; a lint rule (built-in, then local in `packages/tooling/eslint-local-rules.mjs` with its test), set at today's worst case when it is a limit; a script or test that `pnpm check` runs; a template or checklist; a line in `AGENTS.md` or a standards doc marked **(review)** with the reason no tool can check it; an ADR when it is a decision with a cost.
- **Cheapest adequate fix (review).** Delete or tighten before adding. A script before a longer prompt. Rarely needed detail out of `AGENTS.md`.
- **Conflict is a finding (review).** Two rules for the same thing are fixed by keeping the one where the work is done and removing the other.
- **Environment exemptions (review).** `local/no-process-env` is off only for these four files, named here because the `.oxlintrc.json` override cannot carry a reason: `scripts/acceptance/measure.mjs`, `scripts/harness/ServerProcess.mjs`, `packages/agy/src/Testing/FakeAgyLogin.mjs` and `packages/agy/src/Adapters/AgyLoginAdapter.test.ts`. The reason: harness and fixtures that build the environment of a child process, which the `process.env` member rule cannot tell apart from a read in product code. Any other file, including a sibling of these, keeps the rule; a new file that needs the exemption is added here and to the override in the same change, never with a glob.
