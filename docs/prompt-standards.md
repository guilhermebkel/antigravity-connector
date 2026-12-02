# Prompt standards

How everything a model reads from this server is written. `pnpm test` enforces the rules marked **(test)**; the rest are checked in review. How a tool is designed is in `docs/mcp-standards.md`. Anyone can run this server from the public image, so these texts must make sense to a model that knows nothing about the owner's setup.

## What counts as a prompt asset

- The server `instructions` (`packages/mcp/src/Utils/McpInstructionsUtil.ts`).
- The description of every tool and of every field of its input schema (`.describe()` in the Zod schema).
- Error and refusal messages that go back to the model (`McpErrorUtil`).

## Each asset stands alone

An asset is read alone, at a different moment, by a model that has not seen the others. So each one is self-contained, does one job, and does not break when another asset changes.

- **A description says what its own tool takes and gives.** It may name a neighbor tool to route ("use `web_search` for a short answer"), never to prescribe a sequence.
- **The instructions name tools, never their parameters.** Parameters and values live in the schema descriptions.
- **No asset names the owner, the VPS or a private path.** The server is public software.

## One home for each rule

| Rule is about | Home |
| --- | --- |
| What the server is, the shared limits, the usual order of calls | The server `instructions`, once |
| When to use a tool, when not to, what it returns, duration, quota, limits | The tool description |
| What a field value means, its format and range | The field description in the Zod schema |
| How to fix this call | The error message |
| A rule that must hold | Code with a test. A description may repeat it as a limit so the model does not try |

## English only

Every asset and every message back to the model is in English. The reply to the person is in the person's language: that is the client's job.

## How to write

Adapted from ASD-STE100 (Simplified Technical English), for readers that cannot ask a question.

**Do not change what a text orders.** A rewrite never adds, removes or weakens an instruction. "Never" does not become "avoid".

- One term per concept; exact names in code format (`get_result`, not "the result tool").
- A number instead of a vague word: "about 45 seconds", not "a while".
- One instruction per sentence, in the imperative; the condition comes before the action.
- Say what to do, not only what to avoid.
- Keep a sentence to about 20 words.
- Mark an example as an example.
- Handle the empty case: what the tool returns when it finds nothing.

### Format by kind of text

- **Tool description.** In this order, one sentence each: what it does; when to use it; when not to, and which neighbor to use; what it returns and what it returns when empty; duration, quota and limits.
- **Field description.** The exact format, the allowed values or range, the default and one short example when the format is not obvious.
- **Error message.** What failed (the exact name), why if known, and what to do next: try again, change a field, or stop and tell the person. No stack trace and no secret **(test)**.

## Before you merge

- Does each sentence have one reading?
- Is every rule in its one home?
- Does the text hold for someone who runs the public image, not only the owner?
- Did `pnpm test` and `pnpm check:tool-docs` pass?
