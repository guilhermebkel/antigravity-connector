import { chmodSync, mkdtempSync, readdirSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { AgyCliAdapter } from "@antigravity-connector/agy/Adapters/AgyCliAdapter.ts";
import { AgySessionCheckAdapter } from "@antigravity-connector/agy/Adapters/AgySessionCheckAdapter.ts";
import { AgySessionRequiredError } from "@antigravity-connector/agy/Errors/AgySessionRequiredError.ts";

const FAKE_BINARY = resolve(import.meta.dirname, "../Testing/FakeAgy.mjs");
const FAKE_NO_SESSION_BINARY = resolve(import.meta.dirname, "../Testing/FakeAgyModelsNoSession.mjs");
const FAKE_EMPTY_BINARY = resolve(import.meta.dirname, "../Testing/FakeAgyModelsEmpty.mjs");
const FAKE_SLOW_BINARY = resolve(import.meta.dirname, "../Testing/FakeAgyModelsSlow.mjs");
const CHECK_TIMEOUT_MS = 300;
const LONG_TIMEOUT_MS = 20000;
const LIVE_MODEL_ROW_COUNT = 23;
const LOGIN_URL = "https://accounts.google.com/o/oauth2/EXAMPLE";

let tempRoot = "";

const buildRunner = (binaryPath: string = FAKE_BINARY): AgyCliAdapter =>
  new AgyCliAdapter({
    binaryPath,
    tempRoot,
    parentEnv: {
      PATH: `${dirname(process.execPath)}:/usr/bin:/bin`,
      HOME: tempRoot,
      LANG: "C.UTF-8",
    },
  });

const buildCheck = (timeoutMs: number, binaryPath?: string): AgySessionCheckAdapter =>
  new AgySessionCheckAdapter({ modelList: buildRunner(binaryPath), timeoutMs });

beforeEach(() => {
  const prefix = join(tmpdir(), "agy-session-check-test-");
  tempRoot = mkdtempSync(prefix);
  for (const binary of [FAKE_BINARY, FAKE_NO_SESSION_BINARY, FAKE_EMPTY_BINARY, FAKE_SLOW_BINARY]) {
    chmodSync(binary, 0o755);
  }
});

afterEach(() => {
  rmSync(tempRoot, { recursive: true, force: true });
});

describe("AgySessionCheckAdapter.check", () => {
  it("returns connected with the live model list when agy lists its models", async () => {
    const result = await buildCheck(LONG_TIMEOUT_MS).check();

    expect(result.kind).toBe("connected");
    expect(result.models).toHaveLength(LIVE_MODEL_ROW_COUNT);
    expect(result.models?.[0]).toStrictEqual({ id: "gemini-4-neon-high", label: "Gemini Neon (High)" });
  });

  it("returns login_required without a URL when agy is not signed in, so /health says login_required", async () => {
    const result = await buildCheck(LONG_TIMEOUT_MS, FAKE_NO_SESSION_BINARY).check();

    expect(result).toStrictEqual({ kind: "login_required" });
  });

  it("returns unavailable naming the path when the binary does not exist", async () => {
    const missingPath = join(tempRoot, "no-such-agy");

    const result = await buildCheck(LONG_TIMEOUT_MS, missingPath).check();

    expect(result).toStrictEqual({
      kind: "unavailable",
      reason: `agy binary not found: spawn ${missingPath} ENOENT`,
    });
  });

  it("returns unavailable when agy exits cleanly and lists no model", async () => {
    const result = await buildCheck(LONG_TIMEOUT_MS, FAKE_EMPTY_BINARY).check();

    expect(result).toStrictEqual({
      kind: "unavailable",
      reason: "agy answered unexpectedly: agy output is not usable: agy models listed no model with an id",
    });
  });

  it("returns unavailable after the timeout and leaves no directory behind", async () => {
    const result = await buildCheck(CHECK_TIMEOUT_MS, FAKE_SLOW_BINARY).check();
    const remaining = readdirSync(tempRoot);

    expect(result).toStrictEqual({ kind: "unavailable", reason: `agy did not answer within ${CHECK_TIMEOUT_MS} ms` });
    expect(remaining).toStrictEqual([]);
  });
});

describe("AgySessionCheckAdapter.buildResult", () => {
  it("returns login_required with the URL when agy asks to log in on the expected host", () => {
    const result = AgySessionCheckAdapter.buildResult(new AgySessionRequiredError(LOGIN_URL), LONG_TIMEOUT_MS);

    expect(result).toStrictEqual({ kind: "login_required", loginUrl: LOGIN_URL });
  });

  it("returns login_required without a URL when agy asks to log in and gives none", () => {
    const result = AgySessionCheckAdapter.buildResult(new AgySessionRequiredError(undefined), LONG_TIMEOUT_MS);

    expect(result).toStrictEqual({ kind: "login_required" });
  });

  it("returns unavailable when the login URL is on another host", () => {
    const error = new AgySessionRequiredError("https://evil.example/o/oauth2/x");

    expect(AgySessionCheckAdapter.buildResult(error, LONG_TIMEOUT_MS)).toStrictEqual({
      kind: "unavailable",
      reason: "agy asked to log in without a login URL on the expected host",
    });
  });
});
