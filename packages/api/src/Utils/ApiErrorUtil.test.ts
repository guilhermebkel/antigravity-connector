import { describe, expect, it } from "vitest";
import { ImageQuotaError, ModelUnavailableError } from "@antigravity-connector/core";
import { ApiErrorUtil } from "@antigravity-connector/api/Utils/ApiErrorUtil.ts";

describe("ApiErrorUtil.build", () => {
  it("answers a model that is not on the login as 503 server_error, with the models available now", () => {
    const response = ApiErrorUtil.build(new ModelUnavailableError("gemini-4-neon", ["gemini-4-hydrogen"]));

    expect(response.statusCode).toBe(503);
    expect(response.body.error).toStrictEqual({
      code: "model_unavailable",
      message: "Model gemini-4-neon is not available on this login right now. Available now: gemini-4-hydrogen.",
      param: null,
      type: "server_error",
    });
  });

  it("answers an image quota as 429 rate_limit_error, with the reset time in the message", () => {
    const response = ApiErrorUtil.build(new ImageQuotaError("2026-11-28T11:09:00.000Z", 42));

    expect(response.statusCode).toBe(429);
    expect(response.body.error).toMatchObject({ code: "image_quota_exhausted", type: "rate_limit_error" });
    expect(response.body.error.message).toContain("2026-11-28T11:09:00.000Z");
  });
});
