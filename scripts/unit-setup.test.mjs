import { describe, expect, it } from "vitest";
import "./unit-setup.mjs";

describe("unit-setup", () => {
  it("refuses a request to a host outside loopback before any bytes leave", async () => {
    await expect(fetch("https://example.com/")).rejects.toThrow(/may not reach example\.com/);
  });

  it("runs the dates in UTC, so a local date reads the same in every time zone", () => {
    expect(new Date("2026-01-01T00:00:00").getUTCHours()).toBe(0);
    expect(new Date("2026-06-15T12:00:00").getHours()).toBe(12);
  });
});
