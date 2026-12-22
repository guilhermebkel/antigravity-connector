import { describe, expect, it } from "vitest";
import { ImageInvalidError, ImageNotProducedError, ImageQuotaError, ImageTimeoutError, ModelUnavailableError } from "@antigravity-connector/core";
import { McpErrorUtil } from "@antigravity-connector/mcp/Utils/McpErrorUtil.ts";

describe("McpErrorUtil.describe for image calls", () => {
  it("names the last step and the silent time when an image call times out", () => {
    const text = McpErrorUtil.describe(new ImageTimeoutError({ step: "subagent ACTIVE", idleMs: 200000 }));

    expect(text).toContain("did not make the image in time");
    expect(text).toContain("last step: subagent ACTIVE, silent for 200 s");
    expect(text).toContain("out of quota");
  });

  it("still gives a clear text when agy sent nothing before the timeout", () => {
    const text = McpErrorUtil.describe(new ImageTimeoutError());

    expect(text).toContain("did not make the image in time.");
    expect(text).not.toContain("last step");
  });

  it("keeps agy's answer as the reason when no image was written", () => {
    const text = McpErrorUtil.describe(new ImageNotProducedError("429 RESOURCE_EXHAUSTED"));

    expect(text).toContain("429 RESOURCE_EXHAUSTED");
  });

  it("says the image quota is used up, with the reset time, and that no image was made", () => {
    const text = McpErrorUtil.describe(new ImageQuotaError("2026-11-28T11:09:00.000Z", 42));

    expect(text).toContain("The image quota of the subscription is used up, so no image was made.");
    expect(text).toContain("2026-11-28T11:09:00.000Z");
    expect(text).not.toContain("did not produce an image");
  });

  it("says why the picture was refused, so a file too large is not reported as a wrong type", () => {
    const tooLarge = McpErrorUtil.describe(new ImageInvalidError("the file is larger than 8 MB"));
    const wrongType = McpErrorUtil.describe(new ImageInvalidError("the file is not a PNG or JPEG image"));

    expect(tooLarge).toContain("the file is larger than 8 MB");
    expect(wrongType).toContain("the file is not a PNG or JPEG image");
    expect(tooLarge).not.toContain("not a PNG");
  });
});

describe("McpErrorUtil.describe for a model that is not on the login", () => {
  it("names the model, the models available now, and tells the caller to pick one, without a reset", () => {
    const text = McpErrorUtil.describe(new ModelUnavailableError("gemini-4-neon", ["gemini-4-hydrogen", "gemini-4-carbon"]));

    expect(text).toBe(
      "The call did not run: Model gemini-4-neon is not available on this login right now. Available now: gemini-4-hydrogen, gemini-4-carbon. What to do: call the tool again with one of the models named in the message.",
    );
    expect(text).not.toContain("reset");
  });
});
