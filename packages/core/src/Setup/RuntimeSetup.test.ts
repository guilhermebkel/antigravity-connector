import { describe, expect, it } from "vitest";
import { RuntimeSetup } from "@antigravity-connector/core/Setup/RuntimeSetup.ts";

describe("RuntimeSetup.buildCheckModelSlug", () => {
  it("checks the session with the default model at low effort, in the slug agy accepts", () => {
    expect(RuntimeSetup.buildCheckModelSlug()).toBe("gemini-4-hydrogen-low");
  });
});
