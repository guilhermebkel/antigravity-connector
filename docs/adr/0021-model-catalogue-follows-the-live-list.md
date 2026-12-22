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
- **Default model** for every MCP tool and for the `/v1` image route: `gemini-4-hydrogen`.
- **Live list.** The server reads `agy models` (tab-separated, no header; the header text goes to stderr). It reads the list in the session check, which spends no quota because it runs no model, and then every six hours (`AgyModelListService`). A failed refresh keeps the last list and logs `model.list.failed`.
- **Session check** runs `agy models`, not a model call. A login that agy reports as missing (`Please sign in to view available models`) is `login_required` with no URL, so `/health` says `login_required`, as it did before this ADR. The URL comes only from `GET /v1/auth`, through the login adapter. Any other failure is `unavailable`. A retired model therefore cannot stop every tool.
- **A slug the live list lacks** is refused before agy runs, with `model_unavailable` (HTTP 503, `server_error` on `/v1`; a tool error on MCP). The message names the models that are available now. When agy refuses a slug with `is not recognized as a known model`, the server refreshes the list and gives the same error.
- **`GET /v1/models`** lists the public ids that have at least one slug in the live list. Before the first list it lists every catalogue id. The MCP enums stay static.
- **Staleness log.** When the live list and the catalogue differ, the server logs `model.catalogue.stale` once per change, with the number of missing slugs, the missing slugs and the new Gemini families. The level is `warn` when a catalogue slug is missing from the live list, and `info` when the only drift is a new family (a new family is news, not a failure; [log standards](../log-standards.md)). The server does not change the catalogue itself; that is a code change in `ModelCatalogueUtil`.

## Consequences

- The session check does not depend on the catalogue, so a model that Google retires cannot stop every tool. A call for a retired model fails only that call, with `model_unavailable`.
- A new model that the catalogue lacks is not offered to clients until the catalogue is changed. The staleness log says so, but nothing adds the model by itself.
- The test reads `packages/protocol/src/Testing/fixtures/agyModels.tsv`; refresh that copy from `agy models` when the catalogue changes. The fixture is a copy from one login on 2026-12-22, so the test proves only that the catalogue matched on that date.
- The live list is per login. Two logins can show different lists, and the server keeps one list, the one of the login it runs with.
