import { describe, expect, it } from "vitest";
import { assertBundleBuilt } from "./harness/bundle-guard.mjs";

describe("assertBundleBuilt()", () => {
  it("passes when the bundle exists", () => {
    expect(() => assertBundleBuilt("/repo/apps/server/dist/main.mjs", () => true)).not.toThrow();
  });

  it("refuses a bundle that has not been built, and names the build command", () => {
    expect(() => assertBundleBuilt("/repo/apps/server/dist/main.mjs", () => false)).toThrow(/Run pnpm build first/);
  });

  it("names the missing path in the message", () => {
    expect(() => assertBundleBuilt("/scratch/main.mjs", () => false)).toThrow(/The server bundle \/scratch\/main\.mjs does not exist/);
  });
});
