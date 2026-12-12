import { createServer } from "node:http";
import { readFile } from "node:fs/promises";
import { extname, join, normalize, resolve as resolvePath } from "node:path";
import { pathToFileURL } from "node:url";
import { chromium } from "playwright";
import * as chromeLauncher from "chrome-launcher";
import lighthouse from "lighthouse";
import desktopConfig from "lighthouse/core/config/desktop-config.js";

export const PERF_PORT = 3111;
export const PERF_ROUTES = ["/"];
// Why: the scores are Lighthouse's 0 to 1 category scores; accessibility is 1 because a lower score is a finding, not a budget.
export const SCORE_BUDGETS = { "performance": 0.9, "accessibility": 1, "best-practices": 0.95, "seo": 0.95 };
// Why: the timings are read on the phone profile only, where the page is slowest; they are in the units Lighthouse reports (ms, unitless CLS).
export const MOBILE_TIMING_BUDGETS = {
  "largest-contentful-paint": 2000,
  "cumulative-layout-shift": 0.02,
  "total-blocking-time": 300,
};
// Why: one Lighthouse run can spike on the CI runner, so each profile runs this many times and the median of each number is the one checked.
export const RUNS_PER_PROFILE = 3;
// Why: the owner's visit counter is outside this repository; blocked, so its third-party chain does not move the timings.
export const BLOCKED_URL_PATTERNS = ["*static.guilherr.me*"];
const SERVER_ATTEMPTS = 100;
const SERVER_RETRY_MS = 100;
const SITE_FOLDER = "site";
const SITE_HOST = "localhost";
const INDEX_FILE = "index.html";
const CONTENT_TYPES = {
  ".html": "text/html; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".png": "image/png",
  ".svg": "image/svg+xml",
  ".ico": "image/x-icon",
  ".woff2": "font/woff2",
  ".webmanifest": "application/manifest+json",
  ".xml": "application/xml; charset=utf-8",
  ".txt": "text/plain; charset=utf-8",
};
const DEFAULT_CONTENT_TYPE = "application/octet-stream";
const NOT_FOUND = 404;
const FORBIDDEN = 403;
const HTTP_OK = 200;
// Why: the phone profile is Lighthouse's default; the desktop profile is its desktop config.
const PROFILE_CONFIG = { mobile: undefined, desktop: desktopConfig };
const SORT_PAIR = 2;

export const findBudgetFailures = ({ route, profile, scores, timings }) => {
  const label = `${route} (${profile})`;
  const scoreFailures = Object.entries(SCORE_BUDGETS)
    .filter(([category, budget]) => scores[category] < budget)
    .map(([category, budget]) => `${label} ${category} ${scores[category]} < ${budget}`);
  const timingFailures = Object.entries(MOBILE_TIMING_BUDGETS)
    .filter(([audit, budget]) => profile === "mobile" && timings[audit] > budget)
    .map(([audit, budget]) => `${label} ${audit} ${timings[audit]} > ${budget}`);
  return [...scoreFailures, ...timingFailures];
};

export const findContentType = (path) => CONTENT_TYPES[extname(path)] ?? DEFAULT_CONTENT_TYPE;

export const startSiteServer = (root, port) =>
  new Promise((resolve) => {
    // Why: the site is plain files, so the check serves them as a browser would; a path that leaves the site folder is refused.
    const base = resolvePath(root);
    const server = createServer(async (request, response) => {
      const pathname = decodeURIComponent(new URL(request.url, `http://${SITE_HOST}`).pathname);
      const file = normalize(join(base, pathname.endsWith("/") ? `${pathname}${INDEX_FILE}` : pathname));
      if (!file.startsWith(base)) {
        response.writeHead(FORBIDDEN);
        response.end();
        return;
      }
      try {
        const content = await readFile(file);
        response.writeHead(HTTP_OK, { "Content-Type": findContentType(file) });
        response.end(content);
      } catch {
        response.writeHead(NOT_FOUND);
        response.end();
      }
    });
    server.listen(port, SITE_HOST, () => resolve(server));
  });

export const findMedian = (values) => {
  const sorted = [...values].sort((first, second) => first - second);
  const middle = Math.floor(sorted.length / SORT_PAIR);
  if (sorted.length % SORT_PAIR === 0) {
    return (sorted[middle - 1] + sorted[middle]) / SORT_PAIR;
  }
  return sorted[middle];
};

export const readMedianResult = (results) => {
  const readMedianOf = (pick) => {
    const values = results.map(pick);
    return findMedian(values);
  };
  const scores = Object.fromEntries(
    Object.keys(SCORE_BUDGETS).map((category) => [category, readMedianOf((result) => result.scores[category])]),
  );
  const timings = Object.fromEntries(
    Object.keys(MOBILE_TIMING_BUDGETS).map((audit) => [audit, readMedianOf((result) => result.timings[audit])]),
  );
  return { scores, timings };
};

export const readResult = (lhr) => {
  const scores = Object.fromEntries(Object.entries(lhr.categories).map(([name, category]) => [name, category.score]));
  const timings = Object.fromEntries(
    Object.keys(MOBILE_TIMING_BUDGETS).map((audit) => [audit, lhr.audits[audit].numericValue]),
  );
  return { scores, timings };
};

const isServerUp = async (url) => {
  try {
    await fetch(url);
    return true;
  } catch {
    return false;
  }
};

const waitForServer = async (url) => {
  // Why: the server starts in the background; the loop retries the connection, it does not sleep for a fixed time.
  for (let attempt = 0; attempt < SERVER_ATTEMPTS; attempt += 1) {
    const isUp = await isServerUp(url);
    if (isUp) {
      return;
    }
    await new Promise((resolve) => setTimeout(resolve, SERVER_RETRY_MS));
  }
  throw new Error(`perf: the server at ${url} did not start.`);
};

const startChrome = async () => {
  try {
    return await chromeLauncher.launch({
      chromePath: chromium.executablePath(),
      chromeFlags: ["--headless=new", "--no-sandbox"],
    });
  } catch (error) {
    throw new Error(`perf: Chromium cannot start (${error.message}). Run pnpm exec playwright install chromium.`, { cause: error });
  }
};

const runProfiles = async ({ chrome, route }) => {
  const failures = [];
  for (const profile of Object.keys(PROFILE_CONFIG)) {
    const flags = { port: chrome.port, output: "json", logLevel: "error", blockedUrlPatterns: BLOCKED_URL_PATTERNS };
    const results = [];
    for (let run = 0; run < RUNS_PER_PROFILE; run += 1) {
      const runnerResult = await lighthouse(`http://localhost:${PERF_PORT}${route}`, flags, PROFILE_CONFIG[profile]);
      results.push(readResult(runnerResult.lhr));
    }
    const { scores, timings } = readMedianResult(results);
    process.stdout.write(`${route} ${profile} (median of ${RUNS_PER_PROFILE}): ${JSON.stringify(scores)} ${JSON.stringify(timings)}\n`);
    failures.push(...findBudgetFailures({ route, profile, scores, timings }));
  }
  return failures;
};

const isMain = () => process.argv[1] !== undefined && import.meta.url === pathToFileURL(process.argv[1]).href;

if (isMain()) {
  const url = `http://localhost:${PERF_PORT}/`;
  // Why: a server already on the port would answer the run with another site's pages, so the run stops instead of measuring it.
  if (await isServerUp(url)) {
    throw new Error(`perf: port ${PERF_PORT} is already in use; stop the process on it first.`);
  }
  const server = await startSiteServer(SITE_FOLDER, PERF_PORT);
  const chrome = await startChrome();
  const failures = [];
  try {
    await waitForServer(url);
    for (const route of PERF_ROUTES) {
      failures.push(...(await runProfiles({ chrome, route })));
    }
  } finally {
    await chrome.kill();
    server.close();
    server.closeAllConnections();
  }
  for (const failure of failures) {
    process.stderr.write(`over budget: ${failure}\n`);
  }
  if (failures.length > 0) {
    process.exitCode = 1;
  }
}
