import { describe, expect, it, vi } from "vitest";
import type { AgyRunnerPort, AgyRunRequest, AgyRunResult, AgyStreamOutputEvent } from "@antigravity-connector/agy";
import { AgyAbortedError, AgyFailedError, AgyOutputError, AgySessionRequiredError, AgyTimeoutError } from "@antigravity-connector/agy";
import type { AgySessionCheckPort, AgySessionCheckResult } from "@antigravity-connector/agy";
import { AsyncEventBufferService, ModelCatalogueUtil } from "@antigravity-connector/protocol";
import { AgyRunService } from "@antigravity-connector/core/Services/AgyRunService.ts";
import { AgySessionService } from "@antigravity-connector/core/Services/AgySessionService.ts";
import { DailyLimitService } from "@antigravity-connector/core/Services/DailyLimitService.ts";
import { QueueService } from "@antigravity-connector/core/Services/QueueService.ts";
import { AgyModelListService } from "@antigravity-connector/core/Services/AgyModelListService.ts";
import { ImageInvalidError } from "@antigravity-connector/core/Errors/ImageInvalidError.ts";
import { ModelNotFoundError } from "@antigravity-connector/core/Errors/ModelNotFoundError.ts";
import { DailyLimitError } from "@antigravity-connector/core/Errors/DailyLimitError.ts";
import type { RunInput } from "@antigravity-connector/core/Protocols/RunProtocol.ts";
import { RecordingCallLog } from "@antigravity-connector/core/Testing/RecordingCallLog.ts";

const PRIVATE_MARKER = "private-marker-7731";
const CALL_EVENT = "agy.call.finished";
const LOGIN_URL = "https://accounts.google.com/o/oauth2/EXAMPLE";
const HYDROGEN_LOW_SLUG = "gemini-4-hydrogen-low";
const BASE_TIMEOUT_MS = 300000;
const USAGE = { input_tokens: 10, output_tokens: 5, thinking_tokens: 3, cache_read_tokens: 2, total_tokens: 18 };
const LIMITS = { chat: 200, search: 50, image: 20, research: 5, browse: 20, media: 20 };

type Harness = {
  service: AgyRunService;
  session: AgySessionService;
  runner: AgyRunnerPort & {
    requests: AgyRunRequest[]; maxConcurrent: number;
  };
  lines: string[];
  clock: { now: number };
  queue: QueueService;
  limits: DailyLimitService;
  modelList: AgyModelListService;
  listCalls: () => number;
  setCheck: (result: AgySessionCheckResult) => void;
};

const buildSuccessResult = (response: string): AgyRunResult => ({
  envelope: { conversation_id: "00000000-0000-4000-8000-000000000000", status: "SUCCESS", usage: USAGE, response },
  outputFiles: {},
});

const streamFrom = (request: AgyRunRequest, signal?: AbortSignal): AsyncIterable<AgyStreamOutputEvent> => {
  const buffer = new AsyncEventBufferService<AgyStreamOutputEvent>();
  buffer.push({ kind: "text", delta: `echo ${request.modelSlug}` });
  buffer.push({ kind: "finished", envelope: buildSuccessResult("done").envelope });
  buffer.end(signal?.aborted === true ? new Error("aborted") : undefined);
  return buffer.readItems();
};

const buildRunner = (behavior: (request: AgyRunRequest) => Promise<AgyRunResult>): Harness["runner"] => {
  let running = 0;
  const runner: Harness["runner"] = {
    requests: [],
    maxConcurrent: 0,
    run: async (request) => {
      runner.requests.push(request);
      running += 1;
      runner.maxConcurrent = Math.max(runner.maxConcurrent, running);
      try {
        return await behavior(request);
      } finally {
        running -= 1;
      }
    },
    stream: (request, signal) => streamFrom(request, signal),
  };
  return runner;
};

const buildHarness = (
  behavior: (request: AgyRunRequest) => Promise<AgyRunResult> = () => Promise.resolve(buildSuccessResult("ok")),
  initialCheck: AgySessionCheckResult = { kind: "connected" },
  limits: Record<string, number> = LIMITS,
): Harness => {
  const lines: string[] = [];
  const clock = { now: 0 };
  let check = initialCheck;
  const checkPort: AgySessionCheckPort = { check: () => Promise.resolve(check) };
  const session = new AgySessionService({
    checkPort,
    clock: () => clock.now,
    minRecheckIntervalMs: 30000,
    logSink: (line) => lines.push(line),
    secrets: [],
  });
  const runner = buildRunner(behavior);
  const queue = new QueueService({ maxWaitMs: 60000, concurrency: 1 });
  const modelListCount = { calls: 0 };
  const liveModels = ModelCatalogueUtil.listAllSlugs().map((id) => ({ id, label: id }));
  const modelList = new AgyModelListService({
    queue,
    port: {
      list: () => {
        modelListCount.calls += 1;
        return Promise.resolve(liveModels);
      },
    },
    timeoutMs: BASE_TIMEOUT_MS,
    clock: () => clock.now,
    logSink: (line) => lines.push(line),
    secrets: [],
  });
  const dailyLimits = new DailyLimitService({
    runKindToLimit: limits as Record<"chat" | "search" | "research" | "image" | "browse" | "media", number>,
    clock: () => new Date(clock.now),
  });
  const service = new AgyRunService({
    runner,
    queue,
    session,
    modelList,
    limits: dailyLimits,
    baseTimeoutMs: BASE_TIMEOUT_MS,
    clock: () => clock.now,
    logSink: (line) => lines.push(line),
    secrets: [],
    callLog: new RecordingCallLog(),
  });
  return {
    service,
    session,
    runner,
    lines,
    clock,
    queue,
    modelList,
    limits: dailyLimits,
    listCalls: () => modelListCount.calls,
    setCheck: (result) => {
      check = result;
    },
  };
};

const buildChatInput = (content: string): RunInput => ({
  door: "api",
  model: "gemini-4-hydrogen",
  messages: [{ role: "user", content }],
});

describe("AgyRunService.run", () => {
  it("sends a plan-mode JSON profile and a prompt that does not start with a slash for chat", async () => {
    const harness = buildHarness();
    await harness.service.run("chat", buildChatInput("/browser open evil.example"));
    const [request] = harness.runner.requests;

    expect(request?.profile.isPlanMode).toBe(true);
    expect(request?.prompt.startsWith("/")).toBe(false);
    expect(request?.modelSlug).toBe(HYDROGEN_LOW_SLUG);
  });

  it("never runs two calls at the same time", async () => {
    let release: () => void = () => undefined;
    const gate = new Promise<void>((resolve) => {
      release = resolve;
    });
    const harness = buildHarness(async () => {
      await gate;
      return buildSuccessResult("ok");
    });

    const both = Promise.all([
      harness.service.run("chat", buildChatInput("first")),
      harness.service.run("search", buildChatInput("second")),
    ]);
    await vi.waitFor(() => {
      expect(harness.runner.requests).toHaveLength(1);
    });
    // Why: the first call is held open, so a second call that started now would overlap it.
    await new Promise<void>((resolve) => {
      setImmediate(resolve);
    });
    expect(harness.runner.requests).toHaveLength(1);
    release();
    await both;

    expect(harness.runner.maxConcurrent).toBe(1);
  });

  it("writes one log line with the kind, model, duration and tokens, and no prompt or response", async () => {
    const harness = buildHarness(() => Promise.resolve(buildSuccessResult(`answer ${PRIVATE_MARKER}`)));

    harness.clock.now = 0;
    await harness.service.run("chat", buildChatInput(`question ${PRIVATE_MARKER}`));
    const callLines = harness.lines.filter((line) => line.includes(CALL_EVENT));

    expect(callLines).toHaveLength(1);
    expect(callLines[0]).toContain("\"kind\":\"chat\"");
    expect(callLines[0]).toContain("\"model\":\"gemini-4-hydrogen\"");
    expect(callLines[0]).toContain("\"totalTokens\":18");
    expect(harness.lines.join("\n")).not.toContain(PRIVATE_MARKER);
  });

  it("refuses an unknown model before the queue and before calling the runner", async () => {
    const harness = buildHarness();
    const queueRun = vi.spyOn(harness.queue, "run");

    const attempt = harness.service.run("chat", { ...buildChatInput("hi"), model: "gemini-9-ultra" });

    await expect(attempt).rejects.toBeInstanceOf(ModelNotFoundError);
    expect(queueRun).not.toHaveBeenCalled();
    expect(harness.runner.requests).toHaveLength(0);
  });

  it("refuses a model that the live list lacks before the queue and before calling the runner", async () => {
    const harness = buildHarness();
    harness.modelList.applyModels([{ id: HYDROGEN_LOW_SLUG, label: "Gemini Hydrogen (Low)" }]);
    const queueRun = vi.spyOn(harness.queue, "run");

    const attempt = harness.service.run("chat", { ...buildChatInput("hi"), model: "gemini-4-neon" });

    await expect(attempt).rejects.toThrow(
      "Model gemini-4-neon is not available on this login right now. Available now: gemini-4-hydrogen.",
    );
    expect(queueRun).not.toHaveBeenCalled();
    expect(harness.runner.requests).toHaveLength(0);
  });

  it("turns agy's unknown-model refusal into ModelUnavailableError and refreshes the live list", async () => {
    const refusal = new AgyFailedError(1, "Error: gemini-4-hydrogen-low is not recognized as a known model");
    const harness = buildHarness(() => Promise.reject(refusal));

    const attempt = harness.service.run("chat", buildChatInput("hi"));

    await expect(attempt).rejects.toThrow(
      "Model gemini-4-hydrogen is not available on this login right now. Available now: gemini-4-neon, gemini-4-hydrogen, gemini-4-carbon.",
    );
    await vi.waitFor(() => {
      expect(harness.listCalls()).toBe(1);
    });
  });

  it("refuses over the daily limit without calling the runner or entering the queue", async () => {
    const harness = buildHarness(undefined, { kind: "connected" }, { ...LIMITS, image: 0 });
    const queueRun = vi.spyOn(harness.queue, "run");

    const attempt = harness.service.run("image", { ...buildChatInput("draw"), door: "mcp" });

    await expect(attempt).rejects.toBeInstanceOf(DailyLimitError);
    expect(queueRun).not.toHaveBeenCalled();
    expect(harness.runner.requests).toHaveLength(0);
  });

  it("refuses without calling the runner when login is required at startup, and logs the login block once", async () => {
    const harness = buildHarness(undefined, { kind: "login_required", loginUrl: LOGIN_URL });
    await harness.session.check();

    const attempt = harness.service.run("chat", buildChatInput("hi"));

    await expect(attempt).rejects.toBeInstanceOf(AgySessionRequiredError);
    expect(harness.runner.requests).toHaveLength(0);
    expect(harness.lines.filter((line) => line.includes(LOGIN_URL))).toHaveLength(1);
  });

  it("moves a connected session to login_required when the runner reports the session is missing", async () => {
    const harness = buildHarness(() => Promise.reject(new AgySessionRequiredError(LOGIN_URL)));
    await harness.session.check();

    const attempt = harness.service.run("chat", buildChatInput("hi"));
    await expect(attempt).rejects.toBeInstanceOf(AgySessionRequiredError);

    expect(harness.session.getStatus()).toStrictEqual({ kind: "login_required", loginUrl: LOGIN_URL });
  });
});

describe("AgyRunService default effort per tool", () => {
  it("research runs at medium, the others at low, when the caller does not pass an effort", async () => {
    const harness = buildHarness();
    await harness.service.run("research", buildChatInput("write a report"));
    await harness.service.run("search", buildChatInput("quick answer"));
    const [research, search] = harness.runner.requests;

    expect(research?.modelSlug).toBe("gemini-4-hydrogen-medium");
    expect(search?.modelSlug).toBe(HYDROGEN_LOW_SLUG);
  });
});

describe("AgyRunService.stream", () => {
  it("passes the stream events of the runner through", async () => {
    const harness = buildHarness();
    const events: AgyStreamOutputEvent[] = [];
    for await (const event of harness.service.stream("chat", buildChatInput("hi"))) {
      events.push(event);
    }

    expect(events).toStrictEqual([
      { kind: "text", delta: "echo gemini-4-hydrogen-low" },
      { kind: "finished", envelope: buildSuccessResult("done").envelope },
    ]);
  });
});

describe("AgyRunService logs a run that had to write a file", () => {
  const PNG_BYTES = new Uint8Array([137, 80, 78, 71]);
  const QUOTA_ANSWER = `The image model returned 429 RESOURCE_EXHAUSTED ${PRIVATE_MARKER}`;

  const readCallLine = (harness: Harness): string => {
    const callLines = harness.lines.filter((line) => line.includes(CALL_EVENT));
    expect(callLines).toHaveLength(1);
    return callLines[0] ?? "";
  };

  it("logs an image call without output.png as an error that names the kind of answer, not the answer", async () => {
    const harness = buildHarness(() => Promise.resolve(buildSuccessResult(QUOTA_ANSWER)));
    await harness.service.run("image", { ...buildChatInput("draw"), door: "mcp" });
    const line = readCallLine(harness);

    expect(line).toContain("\"level\":\"error\"");
    expect(line).toContain("\"result\":\"error\"");
    expect(line).toContain("\"errorCode\":\"output_missing\"");
    expect(line).toContain("\"missingFileCount\":1");
    expect(line).toContain("\"answerKind\":\"quota\"");
    expect(line).not.toContain(PRIVATE_MARKER);
    expect(line).not.toContain("RESOURCE_EXHAUSTED");
  });

  it("logs an image call that wrote output.png as a success", async () => {
    const harness = buildHarness(() => Promise.resolve({
      ...buildSuccessResult("done"),
      outputFiles: { "output.png": PNG_BYTES },
    }));
    await harness.service.run("image", { ...buildChatInput("draw"), door: "mcp" });
    const line = readCallLine(harness);

    expect(line).toContain("\"result\":\"success\"");
    expect(line).toContain("\"outputFileCount\":1");
    expect(line).not.toContain("output_missing");
  });

  it("logs one line for a run whose picture is refused afterwards, with the refusal as its error code", async () => {
    const harness = buildHarness(() => Promise.resolve({
      ...buildSuccessResult("done"),
      outputFiles: { "output.png": PNG_BYTES },
    }));
    const rejectTooLarge = (): void => {
      throw new ImageInvalidError("the file is larger than 8 MB");
    };
    const attempt = harness.service.run("image", { ...buildChatInput("draw"), door: "mcp" }, undefined, undefined, { checkResult: rejectTooLarge });
    await expect(attempt).rejects.toBeInstanceOf(ImageInvalidError);

    const callLines = harness.lines.filter((line) => line.includes(CALL_EVENT));
    const [callLine] = callLines;
    expect(callLines).toHaveLength(1);
    expect(callLine).toContain("\"result\":\"error\"");
    expect(callLine).toContain("\"errorCode\":\"image_invalid\"");
    expect(callLine).toContain("\"errorName\":\"ImageInvalidError\"");
  });

  it("keeps a browse call without its optional screenshot a success", async () => {
    const harness = buildHarness(() => Promise.resolve(buildSuccessResult("page title")));
    await harness.service.run("browse", { ...buildChatInput("open"), door: "mcp" });

    expect(readCallLine(harness)).toContain("\"result\":\"success\"");
  });
});

describe("AgyRunService call detail for the logs", () => {
  const NO_WAIT_REQUEST = {
    profile: { shouldWaitForOutputFiles: false, expectedOutputFileNames: [] },
  } as unknown as AgyRunRequest;

  it("failure detail carries the exit code and the envelope status and error, never the prompt", () => {
    const error = new AgyFailedError(1, "stderr excerpt", { status: "ERROR", error: "boom" });

    expect(AgyRunService.buildFailureDetail(error)).toStrictEqual({
      exitCode: 1,
      envelopeStatus: "ERROR",
      envelopeError: "boom",
    });
  });

  it("an abort by the client and an agy timeout each get a reason", () => {
    expect(AgyRunService.buildFailureDetail(new AgyAbortedError())).toStrictEqual({ reason: "client_aborted" });
    expect(AgyRunService.buildFailureDetail(new AgyTimeoutError(1000, ""))).toStrictEqual({ reason: "agy_timeout" });
  });

  it("a timeout carries the last step and the silent time, never agy's text", () => {
    const error = new AgyTimeoutError(1000, "stderr", { step: "subagent ACTIVE", idleMs: 900 });

    expect(AgyRunService.buildFailureDetail(error)).toStrictEqual({
      reason: "agy_timeout",
      lastStep: "subagent ACTIVE",
      idleMs: 900,
    });
  });

  it("any other failure is named by its error class, never by its message", () => {
    const error = new AgyOutputError("leaks the agy answer text");

    expect(AgyRunService.buildFailureDetail(error)).toStrictEqual({ errorName: "AgyOutputError" });
  });

  it("success detail counts the turns and the output files without their content", () => {
    expect(AgyRunService.buildSuccessDetail(1, 0)).toStrictEqual({ numTurns: 1, outputFileCount: 0 });
    expect(AgyRunService.buildSuccessDetail(undefined, 2)).toStrictEqual({ numTurns: 0, outputFileCount: 2 });
  });

  it("a finished run logs its path and the kind and size of its answer, never the answer", () => {
    const trace = {
      stepCount: 2,
      stepSummary: "subagent ACTIVE>subagent DONE",
      subagentCount: 1,
      activeSubagentCount: 0,
      afterResultExtensions: 1,
      resultAfterMs: 90,
      settledAfterMs: 120,
      candidateFileBytes: 512,
      candidateFolder: "brain",
    };
    const result = { ...buildSuccessResult("I will wait for the picture."), trace };
    const request = NO_WAIT_REQUEST;

    const outcome = AgyRunService.buildFinishedOutcome(request, result);

    expect(outcome.detail).toMatchObject({
      stepCount: 2,
      stepSummary: "subagent ACTIVE>subagent DONE",
      subagentCount: 1,
      afterResultExtensions: 1,
      resultAfterMs: 90,
      settledAfterMs: 120,
      candidateFileBytes: 512,
      candidateFolder: "brain",
      answerKind: "promise",
      answerChars: "I will wait for the picture.".length,
    });
    expect(JSON.stringify(outcome.detail)).not.toContain("I will wait");
  });

  it("a run without a trace logs no trace fields", () => {
    const request = NO_WAIT_REQUEST;

    const outcome = AgyRunService.buildFinishedOutcome(request, buildSuccessResult("done"));

    expect(outcome.detail).not.toHaveProperty("stepSummary");
    expect(outcome.detail).toMatchObject({ answerKind: "other", answerChars: 4 });
  });
});

describe("AgyRunService for a picture", () => {
  const PICTURE_BYTES = new Uint8Array([137, 80, 78, 71]);
  const IMAGE_REQUEST = {
    profile: { shouldWaitForOutputFiles: true, expectedOutputFileNames: ["output.png"] },
  } as unknown as AgyRunRequest;

  it("a call that waited in the queue is stopped by its check when its turn comes, before agy starts", async () => {
    let release: () => void = () => undefined;
    const gate = new Promise<void>((resolve) => {
      release = resolve;
    });
    const harness = buildHarness(async () => {
      await gate;
      return buildSuccessResult("ok");
    });
    const first = harness.service.run("chat", buildChatInput("one"));
    const second = harness.service.run("chat", buildChatInput("two"), undefined, undefined, {
      beforeStart: () => {
        throw new Error("refused in the queue");
      },
    });
    release();
    await first;

    await expect(second).rejects.toThrow("refused in the queue");
    expect(harness.runner.requests).toHaveLength(1);
  });

  it("a picture that passed its check is a success, even when its file is not named output.png", () => {
    const result = { ...buildSuccessResult("done"), outputFiles: { "picture.jpg": PICTURE_BYTES } };

    const checked = AgyRunService.buildFinishedOutcome(IMAGE_REQUEST, result, true);
    const unchecked = AgyRunService.buildFinishedOutcome(IMAGE_REQUEST, result, false);

    expect(checked.result).toBe("success");
    expect(unchecked).toMatchObject({
      result: "error",
      errorCode: "output_missing",
    });
  });
});
