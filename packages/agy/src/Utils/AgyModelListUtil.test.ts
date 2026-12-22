import { describe, expect, it } from "vitest";
import type { AgyProcessOutcome } from "@antigravity-connector/agy/Protocols/AgyRunnerProtocol.ts";
import { AgyModelListUtil } from "@antigravity-connector/agy/Utils/AgyModelListUtil.ts";

const TIMEOUT_MS = 20000;
const CARBON_ID = "gemini-4-carbon-low";
const SECRETS: readonly string[] = [];
const ROWS = [
  "gemini-4-neon-low\tGemini Neon (Low)",
  "gemini-4-hydrogen-high\tGemini Hydrogen (High)",
].join("\n");

const buildOutcome = (overrides: Partial<AgyProcessOutcome>): AgyProcessOutcome => ({
  exitCode: 0,
  stdout: "",
  stderr: "",
  isTimedOut: false,
  ...overrides,
});

describe("AgyModelListUtil.parse", () => {
  it("reads the id and the label of each tab-separated row", () => {
    expect(AgyModelListUtil.parse(`${ROWS}\n`)).toStrictEqual([
      { id: "gemini-4-neon-low", label: "Gemini Neon (Low)" },
      { id: "gemini-4-hydrogen-high", label: "Gemini Hydrogen (High)" },
    ]);
  });

  it("skips lines without a tab, such as a header", () => {
    expect(AgyModelListUtil.parse(`Fetching available models...\n${ROWS}`)).toHaveLength(2);
  });

  it("skips a row whose id is empty", () => {
    expect(AgyModelListUtil.parse("\tNo id here\ngemini-4-carbon-low\tGemini Carbon (Low)")).toStrictEqual([
      { id: CARBON_ID, label: "Gemini Carbon (Low)" },
    ]);
  });

  it("keeps a row whose label is empty", () => {
    expect(AgyModelListUtil.parse(`${CARBON_ID}\t`)).toStrictEqual([{ id: CARBON_ID, label: "" }]);
  });

  it("returns nothing for empty output", () => {
    expect(AgyModelListUtil.parse("")).toStrictEqual([]);
  });
});

describe("AgyModelListUtil.readModels", () => {
  it("returns the models of a successful run", () => {
    const models = AgyModelListUtil.readModels(buildOutcome({ stdout: `${ROWS}\n` }), TIMEOUT_MS, SECRETS);

    expect(models).toStrictEqual([
      { id: "gemini-4-neon-low", label: "Gemini Neon (Low)" },
      { id: "gemini-4-hydrogen-high", label: "Gemini Hydrogen (High)" },
    ]);
  });

  it("refuses with AgySessionRequiredError when agy asks to sign in, even though it exits non-zero", () => {
    const outcome = buildOutcome({
      exitCode: 1,
      stderr: "Fetching available models...\nError: Please sign in to view available models. Launch the CLI without arguments to sign in.\n",
    });

    expect(() => AgyModelListUtil.readModels(outcome, TIMEOUT_MS, SECRETS)).toThrow("agy is not logged in: open the login URL and enter the authorization code");
  });

  it("refuses with AgyTimeoutError when the run was stopped at its timeout", () => {
    const outcome = buildOutcome({ exitCode: null, isTimedOut: true });

    expect(() => AgyModelListUtil.readModels(outcome, TIMEOUT_MS, SECRETS)).toThrow("agy did not finish within 20000 ms and was stopped");
  });

  it("refuses with AgyFailedError when agy exits non-zero for another reason", () => {
    const outcome = buildOutcome({ exitCode: 2, stderr: "boom" });

    expect(() => AgyModelListUtil.readModels(outcome, TIMEOUT_MS, SECRETS)).toThrow("agy failed with exit code 2: boom");
  });

  it("refuses with AgyOutputError when a successful run lists no model", () => {
    const outcome = buildOutcome({ stdout: "Fetching available models...\n" });

    expect(() => AgyModelListUtil.readModels(outcome, TIMEOUT_MS, SECRETS)).toThrow("agy output is not usable: agy models listed no model with an id");
  });
});
