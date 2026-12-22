import { chmodSync, mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { RuntimeSetup } from "@antigravity-connector/core/Setup/RuntimeSetup.ts";
import { EnvUtil } from "@antigravity-connector/core/Utils/EnvUtil.ts";

const FAKE_AGY = resolve(import.meta.dirname, "../../../agy/src/Testing/FakeAgy.mjs");
const FAKE_AGY_MISSING = resolve(import.meta.dirname, "../../../agy/src/Testing/no-such-agy");
const API_KEY = "test-api-key-0123456789abcdef";
const FIXED_NOW_MS = 1700000000000;

let dataDirectory = "";

const buildRuntime = (binaryPath: string): ReturnType<typeof RuntimeSetup.build> => {
  const env = EnvUtil.load({ API_KEY, AGY_BIN: binaryPath, DATA_DIR: dataDirectory });
  const nodeDirectory = dirname(process.execPath);
  return RuntimeSetup.build({
    env,
    parentEnv: { HOME: dataDirectory, PATH: `${nodeDirectory}:/usr/bin:/bin`, LANG: "C.UTF-8" },
    logSink: () => undefined,
    clock: () => FIXED_NOW_MS,
  });
};

beforeEach(() => {
  const prefix = join(tmpdir(), "runtime-setup-test-");
  dataDirectory = mkdtempSync(prefix);
  chmodSync(FAKE_AGY, 0o755);
});

afterEach(() => {
  rmSync(dataDirectory, { recursive: true, force: true });
});

describe("RuntimeSetup session check", () => {
  it("connects when agy lists its models, without running a model", async () => {
    const runtime = buildRuntime(FAKE_AGY);

    await runtime.checkSession();
    runtime.stopRunningCalls();

    expect(runtime.sessionService.getStatus().kind).toBe("connected");
  });

  it("reports unavailable with the path when the agy binary does not exist", async () => {
    const runtime = buildRuntime(FAKE_AGY_MISSING);

    await runtime.checkSession();
    runtime.stopRunningCalls();

    expect(runtime.sessionService.getStatus()).toStrictEqual({
      kind: "unavailable",
      reason: `agy binary not found: spawn ${FAKE_AGY_MISSING} ENOENT`,
    });
  });
});
