import { spawnSync } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

export const UNIT_REPORT = ".vitest/unit.json";
export const E2E_CONFIG = "vitest.e2e.config.mjs";
export const LIMITS_FILE = "scripts/pyramid.json";
const E2E_FILE = /\.e2e\.test\.mjs$/;
const EXECUTED_STATUSES = new Set(["passed", "failed"]);
const PERCENT = 100;
const SHARE_DECIMALS = 2;

export const getFileLevel = (file) => (E2E_FILE.test(file) ? "e2e" : "unit");

export const readUnitFiles = (report) => report.testResults.flatMap((result) => result.assertionResults
  // Why: the unit level comes from the JSON report of `pnpm test`, because `vitest list` cannot see the cases that RuleTester registers.
  .filter((assertion) => EXECUTED_STATUSES.has(assertion.status))
  .map(() => result.name));

export const countByLevel = (files) => {
  const counts = { unit: 0, e2e: 0 };
  for (const file of files) {
    counts[getFileLevel(file)] += 1;
  }
  return counts;
};

export const findPyramidProblems = ({ counts, limits }) => {
  const total = counts.unit + counts.e2e;
  const share = counts.e2e / Math.max(total, 1);
  const summary = `${counts.e2e} of ${total} cases are end-to-end (${(share * PERCENT).toFixed(SHARE_DECIMALS)}%)`;
  const problems = share > limits.maxE2eShare
    ? [`${summary}, above the limit of ${(limits.maxE2eShare * PERCENT).toFixed(SHARE_DECIMALS)}%: move a case to a unit test first (docs/test-standards.md).`]
    : [];
  const notices = share > limits.goalE2eShare ? [`${summary}, above the goal of ${(limits.goalE2eShare * PERCENT).toFixed(SHARE_DECIMALS)}%.`] : [];
  return { problems, notices, summary };
};

const readJson = (path) => JSON.parse(readFileSync(path, "utf8"));

const readE2eFiles = () => {
  const result = spawnSync("pnpm", ["--silent", "exec", "vitest", "list", "--json", "--config", E2E_CONFIG], { encoding: "utf8" });
  if (result.status !== 0) {
    throw new Error(`vitest list could not read the e2e cases:\n${result.stderr}`);
  }
  return JSON.parse(result.stdout).map((testCase) => testCase.file);
};

const runPyramidCheck = () => {
  if (!existsSync(UNIT_REPORT)) {
    throw new Error(`${UNIT_REPORT} is missing: run pnpm test first, it writes the unit report.`);
  }
  const counts = countByLevel([...readUnitFiles(readJson(UNIT_REPORT)), ...readE2eFiles()]);
  const { problems, notices, summary } = findPyramidProblems({ counts, limits: readJson(LIMITS_FILE) });
  for (const notice of notices) {
    process.stderr.write(`Pyramid notice: ${notice}\n`);
  }
  if (problems.length > 0) {
    process.stderr.write(`${problems.join("\n")}\n`);
    process.exitCode = 1;
    return;
  }
  process.stderr.write(`Pyramid: ${summary}.\n`);
};

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  runPyramidCheck();
}
