import { describe, expect, it } from "vitest";
import { PngSignatureUtil } from "@antigravity-connector/mcp/Testing/PngSignatureUtil.ts";

describe("PngSignatureUtil.hasPngSignature()", () => {
  it("accepts bytes that start with the eight PNG signature bytes", () => {
    const bytes = new Uint8Array([137, 80, 78, 71, 13, 10, 26, 10, 0, 0, 0, 13]);

    expect(PngSignatureUtil.hasPngSignature(bytes)).toBe(true);
  });

  it("refuses a JPEG, which starts with a different signature", () => {
    const bytes = new Uint8Array([255, 216, 255, 224, 0, 16, 74, 70, 73, 70]);

    expect(PngSignatureUtil.hasPngSignature(bytes)).toBe(false);
  });

  it("refuses bytes shorter than the signature", () => {
    const bytes = new Uint8Array([137, 80, 78]);

    expect(PngSignatureUtil.hasPngSignature(bytes)).toBe(false);
  });
});
