# 0021. The model catalogue follows the live list

Status: accepted (2026-12-22). Amends [0017](0017-audio-and-video-tools-by-upload.md): the public ids and efforts stay, the slugs are now the ids of the live list, `gemini-3.8-flash` is removed and `gemini-4-argon` is removed.

## Context

agy checks the `--model` value against the models the owner's login can use right now. That list is served by Google per account, so the agy version does not fix it: agy 1.5.18 still has older names in its built-in tables, but a model that is not in the live list is refused.

- An earlier live list showed the models as `Gemini 4 Neon`, `Gemini 4 Carbon` and `Gemini 4 Hydrogen`, and `Gemini 3.8 Flash` was already refused.
- The live list on 2026-12-22 (`agy models`) shows `Gemini Neon`, `Gemini Carbon`, `Gemini Hydrogen` and `Gemini Helium`, with effort levels, plus two `Orchestrator` rows and rows for other providers. The display names lost the "4", but the ids kept it: `gemini-4-neon-low`, `gemini-4-hydrogen-medium`, and so on. `Gemini Helium` is new. No `Argon` model is in the list.
- `gemini-3.8-flash-*` was retired. The session check still used `gemini-3.8-flash-low`, and the session check runs before every call, so every tool failed, and `check_auth` and `check_usage` failed too. A stale catalogue stopped the whole server, not one tool.
- The slugs for Neon, Carbon and Hydrogen never changed. A change that dropped the "4" from them (`gemini-neon-low`) was refused by agy, because the slug is the id and the id keeps the "4".

agy's changelog, which is in the binary, says that `--model` and `/model` accept a model name, a slug or a label. `agy models` prints the list as tab-separated rows: id, label. It has no header row (its header line goes to stderr), and it spends no quota.

## Decision

- **Public ids** are `gemini-4-neon`, `gemini-4-hydrogen` and `gemini-4-carbon`. A client keeps sending the same ids. `gemini-4-argon` is removed.
- **Slugs** are the first column of `agy models`, `gemini-4-<family>-<low|medium|high>`. The catalogue in `ModelCatalogueUtil` is checked against a copy of that list by a test.
- **Efforts** are `low`, `medium` and `high`. `xhigh` is not offered ([0017](0017-audio-and-video-tools-by-upload.md)), although the live list has it for some models.
- **Removed:** `gemini-3.8-flash`, and `gemini-4-argon`, which is not in the live list.
- **Not added:** `Gemini Helium`. Its role has not been measured.
- **Default model** for every MCP tool, for the `/v1` image route and for the session check: `gemini-4-hydrogen`. The session check runs at `low` effort.

## Consequences

- The session check shares the catalogue with the tools. A catalogue that no longer matches the live list stops every tool, so the catalogue must be compared with the live list whenever it changes. The test reads `packages/protocol/src/Testing/fixtures/agyModels.tsv`; refresh that copy from `agy models` when the catalogue changes.
- The fixture is a copy from one login on 2026-12-22. Google can change the live list at any time, so the test proves only that the catalogue matched on that date.
- The server does not compare the catalogue with the live list at run time, so a retired model is found only when a call fails.
- Follow-up, not done here: read `agy models` at start-up (tab-separated, no header; the header text goes to stderr), compare it with the catalogue, and make the session check independent of the catalogue so that one retired model cannot stop every tool.
