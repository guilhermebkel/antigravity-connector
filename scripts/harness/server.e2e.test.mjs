import { chmodSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StreamableHTTPClientTransport } from "@modelcontextprotocol/sdk/client/streamableHttp.js";
import { API_KEY, startServer, stopAllServers } from "./ServerProcess.mjs";

const JSON_CONTENT_TYPE = "application/json";
const SAY_HELLO = "Say hello in one word.";
const FIXTURES = resolve(import.meta.dirname, "../../packages/protocol/src/Testing/fixtures");
const SEARCH_ENVELOPE_PATH = join(FIXTURES, "searchEnvelope.json");
const MODELS_PATH = join(import.meta.dirname, "../../packages/agy/src/Testing/fixtures/agyModels.tsv");
const AUTHORIZATION = `Bearer ${API_KEY}`;
const MODEL = "gemini-4-hydrogen";
const CHAT_BODY = { model: MODEL, messages: [{ role: "user", content: SAY_HELLO }] };
const START_EVENT = "start";
const END_EVENT = "end";

const readRuns = (path) => readFileSync(path, "utf8").trim().split("\n").filter((line) => line !== "");

describe("the built server, cross-door ordering", () => {
  let scratch;
  let server;
  let logPath;
  let gatePath;

  beforeAll(async () => {
    const prefix = join(tmpdir(), "e2e-order-");
    scratch = mkdtempSync(prefix);
    logPath = join(scratch, "runs.log");
    gatePath = join(scratch, "release");
    const wrapper = join(scratch, "agy-wrapper.sh");
    // Why: the first agy call is held open until the test creates the gate file, so the second call is sent while the first one runs.
    const script = [
      "#!/bin/bash",
      // Why: the session check runs `agy models` at start-up; it is answered at once so it does not wait for the gate.
      `if [ "$1" = "models" ]; then cat "${MODELS_PATH}"; exit 0; fi`,
      `echo "${START_EVENT}" >> "${logPath}"`,
      `while [ ! -e "${gatePath}" ]; do sleep 0.05; done`,
      `cat "${SEARCH_ENVELOPE_PATH}"`,
      `echo "${END_EVENT}" >> "${logPath}"`,
      "",
    ].join("\n");
    writeFileSync(wrapper, script);
    chmodSync(wrapper, 0o755);
    server = await startServer({ env: { AGY_BIN: wrapper, QUEUE_CONCURRENCY: "1" } });
  });

  afterAll(async () => {
    await stopAllServers();
    rmSync(scratch, { recursive: true, force: true });
  });

  it("with QUEUE_CONCURRENCY=1, a chat call and a tool call sent together never overlap in agy", async () => {
    const client = new Client({ name: "e2e", version: "0.0.0" });
    await client.connect(new StreamableHTTPClientTransport(new URL(`${server.baseUrl}/mcp`), {
      requestInit: { headers: { authorization: AUTHORIZATION } },
    }));
    const chat = fetch(`${server.baseUrl}/v1/chat/completions`, {
      method: "POST",
      headers: { "content-type": JSON_CONTENT_TYPE, "authorization": AUTHORIZATION },
      body: JSON.stringify(CHAT_BODY),
    });
    const search = client.callTool({ name: "web_search", arguments: { query: "[[fake-agy:stream-answer]] latest Node LTS" } });
    await vi.waitFor(() => {
      expect(readRuns(logPath)[0]).toBe(START_EVENT);
    });
    writeFileSync(gatePath, "");
    await Promise.all([chat, search]);
    await client.close();

    // Why: the startup session check and the live model list run `agy models`, which the wrapper answers without logging a run, so only the chat and the tool call are runs; each start is followed by its end, so the sequence shows no overlap whichever of the two ran first.
    expect(readRuns(logPath)).toStrictEqual([START_EVENT, END_EVENT, START_EVENT, END_EVENT]);
  });
});
