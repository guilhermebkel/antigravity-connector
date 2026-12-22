# 0021. The model catalogue follows the live list

Status: accepted (2026-12-22). Amends [0017](0017-audio-and-video-tools-by-upload.md): the Gemini 4 ids and efforts stay, the slugs are now named by a rule, and `gemini-3.8-flash` is removed.

## Context

agy checks the `--model` value against the models the owner's login can use right now. That list is served by Google per account. The agy version does not fix it: agy 1.5.18 still has "Gemini 4 Neon" and "Gemini 3.8 Flash" in its built-in tables, but a model that is not in the live list is refused.

The live list changed between two dates:

- On 2026-12-12 it had `Gemini 4 Neon`, `Gemini 4 Carbon` and `Gemini 4 Hydrogen`. `Gemini 3.8 Flash` was already refused.
- On 2026-12-22 it had `Gemini Neon`, `Gemini Carbon`, `Gemini Helium` and `Gemini Hydrogen`, each with effort levels, and `Orchestrator` rows. The "4" was dropped from the names, and Helium is new.

The server still sent `gemini-3.8-flash-low`, so agy answered `model gemini-3.8-flash-low is not recognized as a known model or custom model in settings`. Every tool failed, because the session check runs before each call with a catalogue model, and `check_auth` and `check_usage` use the same model. A stale catalogue therefore stopped the whole server, not one tool.

agy's own changelog, which is in the binary, says that `--model` and `/model` accept a model name, a slug or a label. Slugs are stable ids for users. A base model name without `--effort` takes the default thinking level. `agy models` lists the models with their slugs, tab-separated, and spends no quota.

## Decision

- **Public ids** stay `gemini-4-neon`, `gemini-4-hydrogen`, `gemini-4-carbon` and `gemini-4-argon`. A client keeps sending the same ids.
- **Efforts** are `low`, `medium` and `high`. `xhigh` is not offered ([0017](0017-audio-and-video-tools-by-upload.md)).
- **Slug rule:** `gemini-<family>-<low|medium|high>`, the kebab case of the display name with the effort last. For example, `Gemini Neon (Low)` is `gemini-neon-low`.
- **Removed:** `gemini-3.8-flash`, and its slugs.
- **Not added:** `Gemini Helium`. Its role has not been measured.
- **Default model** for every MCP tool, for the `/v1` image route and for the session check: `gemini-4-hydrogen`. The session check runs at `low` effort.

## Consequences

- The session check shares the catalogue with the tools. A catalogue that no longer matches the live list stops every tool, so the catalogue must be checked against the live list when it changes.
- The slugs and the rule are not confirmed against a live login. The sandbox has no login.
- `gemini-4-argon` was in neither error list. It may be gone from the live list; the next live check decides whether it stays.
- Follow-up idea, not done here: read the live list with `agy models` at start-up and compare it with the catalogue.

## Not verified yet

- The slug rule: `gemini-neon-low` and the other slugs are inferred from the display names and from the binary's slug list. They must be confirmed with `agy models` in the container.
- Whether `gemini-4-argon` still exists on the live list.
- The defaults for the image tool and the session check were chosen for the Executor tier; their quota and answer quality are not measured here.
