import { readdirSync, readFileSync } from "node:fs";
import { join, relative } from "node:path";
import { pathToFileURL } from "node:url";
import { JSDOM } from "jsdom";

export const SITE_ROOT = "site";
const HTML_SUFFIX = ".html";
const FOCUSABLE_SELECTOR = [
  "a[href]",
  "button:not([disabled])",
  "input:not([disabled])",
  "select:not([disabled])",
  "textarea:not([disabled])",
  "[tabindex]:not([tabindex='-1'])",
].join(", ");
const SKIP_LINK_NAME = "Skip to content";
const SKIP_LINK_TARGET = "main";
const ONE = 1;
const LABELLED_BY = "aria-labelledby";

export const findFocusOrderProblems = (document) => {
  const problems = [];
  // Why: the first Tab of a visitor reaches the skip link, which jumps over the header to the main landmark.
  const first = document.querySelector(FOCUSABLE_SELECTOR);
  const target = first?.getAttribute("href")?.slice(1) ?? "";
  const targetElement = target === "" ? null : document.getElementById(target);
  const isSkipName = first?.textContent.trim() === SKIP_LINK_NAME;
  const isSkipTarget = targetElement?.tagName.toLowerCase() === SKIP_LINK_TARGET;
  const isSkipLink = isSkipName && isSkipTarget;
  if (!isSkipLink) {
    problems.push("focus order: the first focusable element is not a skip link to the main landmark");
  }
  // Why: a positive tabindex moves a control ahead of the skip link and out of the reading order.
  for (const element of document.querySelectorAll("[tabindex]")) {
    if (Number(element.getAttribute("tabindex")) > 0) {
      problems.push(`focus order: positive tabindex on ${element.tagName.toLowerCase()}`);
    }
  }
  return problems;
};

export const findLandmarkProblems = (document) => {
  const problems = [];
  // Why: a screen reader lists the page by its landmarks, so one main, one header and one footer must exist.
  const mainCount = document.querySelectorAll("main").length;
  if (mainCount !== ONE) {
    problems.push(`landmark: main count is ${mainCount}`);
  }
  for (const landmark of ["header", "footer"]) {
    const count = document.querySelectorAll(landmark).length;
    if (count < ONE) {
      problems.push(`landmark: ${landmark} count is ${count}`);
    }
  }
  return problems;
};

export const findSectionProblems = (document) =>
  // Why: a section is a named region only through aria-labelledby, and only while the id it points to names it with text.
  [...document.querySelectorAll("section")].flatMap((section) => {
    const id = section.getAttribute(LABELLED_BY);
    if (id === null) {
      return [`section: ${section.id || "(no id)"} has no ${LABELLED_BY}`];
    }
    const heading = document.getElementById(id);
    if (heading === null || heading.textContent.trim() === "") {
      return [`section: ${section.id || "(no id)"} -> ${id} names nothing`];
    }
    return [];
  });

export const findImageProblems = (document) =>
  // Why: an image without alt is read as a file name; decorative images say so with an empty alt.
  [...document.querySelectorAll("img")]
    .filter((image) => !image.hasAttribute("alt"))
    .map((image) => `image: no alt on ${image.getAttribute("src") ?? "(no src)"}`);

export const checkDocument = (html) => {
  const { document } = new JSDOM(html).window;
  return [
    ...findFocusOrderProblems(document),
    ...findLandmarkProblems(document),
    ...findSectionProblems(document),
    ...findImageProblems(document),
  ];
};

const listHtml = (directory) =>
  readdirSync(directory, { withFileTypes: true }).flatMap((entry) => {
    const path = join(directory, entry.name);
    if (entry.isDirectory()) {
      return listHtml(path);
    }
    return entry.name.endsWith(HTML_SUFFIX) ? [path] : [];
  });

export const checkSite = (root = SITE_ROOT) =>
  listHtml(root).flatMap((file) =>
    checkDocument(readFileSync(file, "utf8")).map((problem) => `${relative(root, file)}: ${problem}`));

const isMain = () => process.argv[1] !== undefined && import.meta.url === pathToFileURL(process.argv[1]).href;

if (isMain()) {
  const problems = checkSite();
  if (problems.length > 0) {
    process.stderr.write(`${problems.join("\n")}\n`);
    process.exitCode = 1;
  } else {
    process.stdout.write("check-landmarks: a skip link comes first, the page has one main, header and footer, every section is named and every image has alt.\n");
  }
}
