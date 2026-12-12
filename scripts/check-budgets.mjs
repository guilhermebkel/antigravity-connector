import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { gzipSync } from "node:zlib";
import { pathToFileURL } from "node:url";
import { JSDOM } from "jsdom";

export const SITE_ROOT = "site";
export const HOME_FILE = "index.html";
const BYTES_PER_KIB = 1024;
// Why: each ceiling is the gzip size the home page has today plus a short margin; a raise needs a reason in docs/seo-standards.md.
export const BUDGETS_KIB = { html: 16, css: 8, js: 2, images: 8 };
const ICON_RELS = ["icon", "apple-touch-icon"];
const JSON_LD = "application/ld+json";
const EXTERNAL_FONT_HOSTS = ["fonts.googleapis.com", "fonts.gstatic.com"];
const FONT_FACE_RULE = "@font-face";
const WOFF2_SUFFIX = ".woff2";
const WOFF2_MAGIC = "wOF2";
const URL_START = "url(";
const QUOTES = /["']/gu;
const EXTERNAL_SOURCE = /^(?:https?:)?\/\//u;

export const measureGzipBytes = (content) => gzipSync(content).length;

export const isLocalSource = (source) => !EXTERNAL_SOURCE.test(source) && !source.startsWith("data:");

const readAttributeValues = (elements, attribute) =>
  elements.map((element) => element.getAttribute(attribute)).filter((value) => value !== null);

export const collectAssets = (document) => {
  const links = [...document.querySelectorAll("link")];
  const scripts = [...document.querySelectorAll("script")].filter((script) => script.type !== JSON_LD);
  const icons = links.filter((link) => ICON_RELS.includes(link.rel));
  const stylesheets = links.filter((link) => link.rel === "stylesheet");
  return {
    scriptSources: readAttributeValues(scripts, "src"),
    inlineScripts: scripts.filter((script) => !script.hasAttribute("src")).map((script) => script.textContent),
    inlineStyles: [...document.querySelectorAll("style")].map((style) => style.textContent),
    stylesheetSources: readAttributeValues(stylesheets, "href"),
    imageSources: [...readAttributeValues([...document.querySelectorAll("img")], "src"), ...readAttributeValues(icons, "href")],
  };
};

export const findOverBudget = ({ category, bytes, budgetKib }) => {
  const budget = budgetKib * BYTES_PER_KIB;
  return bytes > budget ? `over the ${category} budget: ${bytes} bytes gzip > ${budget} (${budgetKib} KiB)` : undefined;
};

export const readFontFaces = (css) =>
  css
    .split(FONT_FACE_RULE)
    .slice(1)
    .map((rest) => rest.slice(0, rest.indexOf("}")));

export const readFirstFontUrl = (block) => {
  const start = block.indexOf(URL_START);
  if (start === -1) {
    return undefined;
  }
  const end = block.indexOf(")", start);
  return block.slice(start + URL_START.length, end).replace(QUOTES, "").trim();
};

const findFormatProblem = (firstUrl) => (firstUrl.endsWith(WOFF2_SUFFIX) ? [] : [`font: first format is not woff2: ${firstUrl}`]);

const findSubsetProblem = (block, firstUrl) =>
  block.includes("unicode-range") ? [] : [`font: no unicode-range (not a subset): ${firstUrl}`];

const findSwapProblem = (block, firstUrl) => (block.includes("font-display") ? [] : [`font: no font-display: ${firstUrl}`]);

export const findFontFaceProblems = (css) =>
  readFontFaces(css).flatMap((block) => {
    const firstUrl = readFirstFontUrl(block) ?? "(no url)";
    // Why: each @font-face loads woff2 first (the smallest format a browser reads), names a unicode-range (a subset of one script) and says how it swaps in.
    return [...findFormatProblem(firstUrl), ...findSubsetProblem(block, firstUrl), ...findSwapProblem(block, firstUrl)];
  });

export const findExternalFontHosts = (html) =>
  EXTERNAL_FONT_HOSTS.filter((host) => html.includes(host)).map((host) => {
    // Why: the fonts are self-hosted (ADR 0020), so a visit never asks a font host for anything.
    return `font: external font host ${host}`;
  });

export const isWoff2 = (buffer) => buffer.subarray(0, WOFF2_MAGIC.length).toString("latin1") === WOFF2_MAGIC;

const checkFontFile = (url, readFile) => {
  const buffer = readFile(url);
  if (buffer === undefined) {
    return [`missing file: ${url}`];
  }
  return isWoff2(buffer) ? [] : [`font: not a woff2 file: ${url}`];
};

const checkFontFiles = (css, readFile) =>
  readFontFaces(css).flatMap((block) => {
    const url = readFirstFontUrl(block);
    return url === undefined || url.startsWith("data:") ? [] : checkFontFile(url, readFile);
  });

const readSourceBytes = (readFile, source, problems) => {
  const content = readFile(source);
  if (content === undefined) {
    problems.push(`missing file: ${source}`);
    return Buffer.alloc(0);
  }
  return content;
};

const readSourceText = (readFile, source, problems) => readSourceBytes(readFile, source, problems).toString("utf8");

export const checkBudgets = ({ html, readFile }) => {
  const problems = [];
  const assets = collectAssets(new JSDOM(html).window.document);
  const scriptText = [
    ...assets.inlineScripts,
    ...assets.scriptSources.filter(isLocalSource).map((source) => readSourceText(readFile, source, problems)),
  ];
  const styleText = [
    ...assets.inlineStyles,
    ...assets.stylesheetSources.filter(isLocalSource).map((source) => readSourceText(readFile, source, problems)),
  ];
  const imageBuffers = assets.imageSources
    .filter(isLocalSource)
    .map((source) => readSourceBytes(readFile, source, problems));
  const styleBytes = Buffer.from(styleText.join("\n"));
  const scriptBytes = Buffer.from(scriptText.join("\n"));
  const imageSizes = imageBuffers.map((buffer) => measureGzipBytes(buffer));
  const measured = {
    html: measureGzipBytes(Buffer.from(html)),
    css: measureGzipBytes(styleBytes),
    js: measureGzipBytes(scriptBytes),
    images: imageSizes.reduce((sum, size) => sum + size, 0),
  };
  for (const [category, budgetKib] of Object.entries(BUDGETS_KIB)) {
    const problem = findOverBudget({ bytes: measured[category], category, budgetKib });
    if (problem !== undefined) {
      problems.push(problem);
    }
  }
  for (const css of styleText) {
    problems.push(...findFontFaceProblems(css), ...checkFontFiles(css, readFile));
  }
  problems.push(...findExternalFontHosts(html));
  return { problems, measured };
};

const readSiteFile = (source) => {
  // Why: the page names files relative to the site folder; a path that leaves that folder is never read.
  const relative = source.split(/[?#]/u)[0];
  if (relative.startsWith("/") || relative.includes("..")) {
    return undefined;
  }
  const path = join(SITE_ROOT, relative);
  return existsSync(path) ? readFileSync(path) : undefined;
};

const isMain = () => process.argv[1] !== undefined && import.meta.url === pathToFileURL(process.argv[1]).href;

if (isMain()) {
  const html = readFileSync(join(SITE_ROOT, HOME_FILE), "utf8");
  const { problems, measured } = checkBudgets({ html, readFile: readSiteFile });
  process.stdout.write(
    `check-budgets: gzip html ${measured.html}, css ${measured.css}, js ${measured.js}, images ${measured.images} bytes.\n`,
  );
  for (const problem of problems) {
    process.stderr.write(`${problem}\n`);
  }
  if (problems.length > 0) {
    process.exitCode = 1;
  }
}
