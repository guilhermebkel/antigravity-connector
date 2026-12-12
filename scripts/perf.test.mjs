import { describe, expect, it } from "vitest";
import { findBudgetFailures, findContentType, findMedian, readMedianResult, readResult } from "./perf.mjs";

const GOOD_SCORES = { "performance": 1, "accessibility": 1, "best-practices": 1, "seo": 1 };
const GOOD_TIMINGS = { "largest-contentful-paint": 800, "cumulative-layout-shift": 0, "total-blocking-time": 40 };

describe("findBudgetFailures()", () => {
  it("reports no failure when every score and phone timing is within its budget", () => {
    expect(findBudgetFailures({ route: "/", profile: "mobile", scores: GOOD_SCORES, timings: GOOD_TIMINGS })).toStrictEqual([]);
  });

  it("reports an accessibility score under 1 with the route, profile and budget", () => {
    const scores = { ...GOOD_SCORES, accessibility: 0.98 };

    expect(findBudgetFailures({ route: "/", profile: "desktop", timings: GOOD_TIMINGS, scores })).toStrictEqual([
      "/ (desktop) accessibility 0.98 < 1",
    ]);
  });

  it("reports a phone timing over its budget, and does not read the timings on the desktop profile", () => {
    const timings = { ...GOOD_TIMINGS, "largest-contentful-paint": 2500 };

    expect(findBudgetFailures({ route: "/", profile: "mobile", scores: GOOD_SCORES, timings })).toStrictEqual([
      "/ (mobile) largest-contentful-paint 2500 > 2000",
    ]);
    expect(findBudgetFailures({ route: "/", profile: "desktop", scores: GOOD_SCORES, timings })).toStrictEqual([]);
  });
});

describe("findMedian()", () => {
  it("returns the middle value of an odd number of runs", () => {
    expect(findMedian([0.97, 1, 0.99])).toBe(0.99);
  });

  it("returns the mean of the two middle values of an even number of runs", () => {
    expect(findMedian([100, 300, 200, 400])).toBe(250);
  });
});

describe("readMedianResult()", () => {
  it("takes the median of each score and each timing across the runs", () => {
    const results = [
      { scores: { ...GOOD_SCORES, seo: 0.9 }, timings: { ...GOOD_TIMINGS, "total-blocking-time": 10 } },
      { scores: GOOD_SCORES, timings: { ...GOOD_TIMINGS, "total-blocking-time": 50 } },
      { scores: GOOD_SCORES, timings: { ...GOOD_TIMINGS, "total-blocking-time": 30 } },
    ];

    expect(readMedianResult(results)).toStrictEqual({ scores: GOOD_SCORES, timings: { ...GOOD_TIMINGS, "total-blocking-time": 30 } });
  });
});

describe("readResult()", () => {
  it("reads the category scores and the three phone timings of a Lighthouse result", () => {
    const lhr = {
      categories: { "performance": { score: 1 }, "accessibility": { score: 1 }, "best-practices": { score: 1 }, "seo": { score: 1 } },
      audits: {
        "largest-contentful-paint": { numericValue: 800 },
        "cumulative-layout-shift": { numericValue: 0 },
        "total-blocking-time": { numericValue: 40 },
      },
    };

    expect(readResult(lhr)).toStrictEqual({ scores: GOOD_SCORES, timings: GOOD_TIMINGS });
  });
});

describe("findContentType()", () => {
  it("names the type of each file the site serves", () => {
    expect(findContentType("/site/index.html")).toBe("text/html; charset=utf-8");
    expect(findContentType("/site/fonts/geist-latin-500-normal.woff2")).toBe("font/woff2");
    expect(findContentType("/site/og.png")).toBe("image/png");
  });

  it("serves a file it does not know as an octet stream", () => {
    expect(findContentType("/site/file.unknown")).toBe("application/octet-stream");
  });
});
