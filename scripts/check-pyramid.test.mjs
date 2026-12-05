import { describe, expect, it } from "vitest";
import { countByLevel, findPyramidProblems, getFileLevel, readUnitFiles } from "./check-pyramid.mjs";

const LIMITS = { goalE2eShare: 0.05, maxE2eShare: 0.05 };
const UNIT_FILE = "/repo/packages/core/src/Services/QueueService.test.ts";
const E2E_FILE = "/repo/scripts/harness/server.e2e.test.mjs";
const UNIT_SCRIPT_FILE = "/repo/scripts/check-pyramid.test.mjs";

describe("getFileLevel()", () => {
  it("reads a file named *.e2e.test.mjs as end-to-end", () => {
    expect(getFileLevel(E2E_FILE)).toBe("e2e");
  });

  it("reads every other test file as unit", () => {
    expect(getFileLevel(UNIT_FILE)).toBe("unit");
    expect(getFileLevel(UNIT_SCRIPT_FILE)).toBe("unit");
  });
});

describe("readUnitFiles()", () => {
  it("counts one case per executed assertion, and not the skipped ones", () => {
    const report = {
      testResults: [
        { name: UNIT_FILE, assertionResults: [{ status: "passed" }, { status: "failed" }, { status: "skipped" }] },
        { name: UNIT_SCRIPT_FILE, assertionResults: [{ status: "passed" }] },
      ],
    };

    expect(readUnitFiles(report)).toStrictEqual([UNIT_FILE, UNIT_FILE, UNIT_SCRIPT_FILE]);
  });
});

describe("countByLevel()", () => {
  it("counts each case by its level", () => {
    expect(countByLevel([UNIT_FILE, UNIT_FILE, E2E_FILE])).toStrictEqual({ unit: 2, e2e: 1 });
  });
});

describe("findPyramidProblems()", () => {
  it("passes when the end-to-end share is under the limit", () => {
    const { problems, notices } = findPyramidProblems({ counts: { unit: 97, e2e: 3 }, limits: LIMITS });

    expect(problems).toStrictEqual([]);
    expect(notices).toStrictEqual([]);
  });

  it("fails when the end-to-end share is above the limit, and names the share", () => {
    const { problems } = findPyramidProblems({ counts: { unit: 9, e2e: 1 }, limits: LIMITS });

    expect(problems).toHaveLength(1);
    expect(problems[0]).toContain("10.00%");
    expect(problems[0]).toContain("above the limit of 5.00%");
  });

  it("prints a notice, not a failure, while the share is above the goal but within the limit", () => {
    const limits = { goalE2eShare: 0.01, maxE2eShare: 0.05 };
    const { problems, notices } = findPyramidProblems({ counts: { unit: 97, e2e: 3 }, limits });

    expect(problems).toStrictEqual([]);
    expect(notices).toHaveLength(1);
    expect(notices[0]).toContain("above the goal of 1.00%");
  });

  it("passes when there are no cases at all", () => {
    const { problems, summary } = findPyramidProblems({ counts: { unit: 0, e2e: 0 }, limits: LIMITS });

    expect(problems).toStrictEqual([]);
    expect(summary).toBe("0 of 0 cases are end-to-end (0.00%)");
  });
});
