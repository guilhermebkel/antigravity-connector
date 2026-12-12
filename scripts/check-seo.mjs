import { existsSync, readdirSync, readFileSync } from "node:fs";
import { join, relative } from "node:path";
import { pathToFileURL } from "node:url";
import { JSDOM } from "jsdom";

export const SITE_ROOT = "site";
const CNAME_FILE = "CNAME";
const SITEMAP_FILE = "sitemap.xml";
const ROBOTS_FILE = "robots.txt";
const LLMS_FILE = "llms.txt";
const NOT_FOUND_FILE = "404.html";
const HTML_SUFFIX = ".html";
const INDEX_FILE = "index.html";
export const TITLE_LENGTH = { min: 10, max: 65 };
export const DESCRIPTION_LENGTH = { min: 70, max: 175 };
export const IMAGE_SIZE = { width: 1200, height: 630 };
// Why: the text a page shows without running its script is what a crawler and an AI assistant read; a page of a few words fails.
export const MIN_STATIC_TEXT_LENGTH = 300;
const OPEN_GRAPH_KEYS = ["og:type", "og:site_name", "og:url", "og:title", "og:description", "og:image", "og:image:width", "og:image:height", "og:image:alt", "og:locale"];
const TWITTER_KEYS = ["twitter:card", "twitter:title", "twitter:description", "twitter:image"];
const REQUIRED_TYPES = ["WebSite", "Person", "SoftwareApplication"];
const JSON_LD_SELECTOR = "script[type='application/ld+json']";
const SAFE_EXTERNAL_REL = "noopener";
const PNG_SIGNATURE = "89504e470d0a1a0a";
const PNG_SIGNATURE_BYTES = 8;
const PNG_IHDR = "IHDR";
const PNG_IHDR_OFFSET = 12;
const PNG_IHDR_END = 16;
const PNG_WIDTH_OFFSET = 16;
const PNG_HEIGHT_OFFSET = 20;
const PNG_HEADER_END = 24;
const SITEMAP_LOC_OPEN = "<loc>";
const SITEMAP_LOC_CLOSE = "</loc>";
const MARKDOWN_LINK_OPEN = "](";
const LINK_TARGET_END = ")";
const ROBOTS_FIELD_SEPARATOR = ":";
const ROBOTS_COMMENT = "#";
const USER_AGENT = "user-agent";
const DISALLOW = "disallow";
const ROOT_PATH = "/";
// Why: these are the crawlers of search engines and AI assistants; the site allows all of them (a decision of the owner, docs/seo-standards.md).
export const CRAWLERS = [
  "Googlebot", "Bingbot", "GPTBot", "OAI-SearchBot", "ChatGPT-User", "ClaudeBot", "Claude-SearchBot", "Claude-User",
  "PerplexityBot", "Perplexity-User", "Google-Extended", "Applebot", "Applebot-Extended", "CCBot",
];

export const readPngSize = (buffer) => {
  const signature = buffer.subarray(0, PNG_SIGNATURE_BYTES).toString("hex");
  if (signature !== PNG_SIGNATURE || buffer.length < PNG_HEADER_END) {
    return undefined;
  }
  if (buffer.subarray(PNG_IHDR_OFFSET, PNG_IHDR_END).toString("latin1") !== PNG_IHDR) {
    return undefined;
  }
  return { width: buffer.readUInt32BE(PNG_WIDTH_OFFSET), height: buffer.readUInt32BE(PNG_HEIGHT_OFFSET) };
};

export const listHtmlFiles = (root, directory = root) =>
  readdirSync(directory, { withFileTypes: true }).flatMap((entry) => {
    const path = join(directory, entry.name);
    if (entry.isDirectory()) {
      return listHtmlFiles(root, path);
    }
    return entry.name.endsWith(HTML_SUFFIX) ? [relative(root, path)] : [];
  });

export const findUrlPath = (file) => (file === INDEX_FILE ? ROOT_PATH : `${ROOT_PATH}${file}`);

const readMetaValue = (document, key) =>
  [...document.querySelectorAll("meta")]
    .find((meta) => meta.getAttribute("name") === key || meta.getAttribute("property") === key)
    ?.getAttribute("content") ?? undefined;

const readVisibleText = (document) => document.body.textContent.replace(/\s+/gu, " ").trim();

const readStaticText = (document, selector) => (document.querySelector(selector)?.textContent ?? "").replace(/\s+/gu, " ").trim();

export const checkOgImage = ({ readMeta, domain, readFile }) => {
  const url = readMeta("og:image") ?? "";
  const prefix = `https://${domain}${ROOT_PATH}`;
  if (!url.startsWith(prefix)) {
    return [`og:image: ${url || "(none)"} is not on ${prefix}`];
  }
  const buffer = readFile(url.slice(prefix.length));
  if (buffer === undefined) {
    return [`og:image: file missing for ${url}`];
  }
  const size = readPngSize(buffer);
  if (size === undefined) {
    return [`og:image: ${url} is not a PNG`];
  }
  if (size.width !== IMAGE_SIZE.width || size.height !== IMAGE_SIZE.height) {
    return [`og:image: ${size.width}x${size.height}, expected ${IMAGE_SIZE.width}x${IMAGE_SIZE.height}`];
  }
  return [];
};

const findJsonLdProblems = (document) => {
  const nodes = [];
  const problems = [];
  for (const script of document.querySelectorAll(JSON_LD_SELECTOR)) {
    try {
      const parsed = JSON.parse(script.textContent);
      nodes.push(...(parsed["@graph"] ?? [parsed]));
    } catch (error) {
      problems.push(`json-ld: invalid JSON (${error.message})`);
    }
  }
  const ids = nodes.map((node) => node["@id"]).filter((id) => id !== undefined);
  for (const id of new Set(ids)) {
    if (ids.filter((other) => other === id).length > 1) {
      problems.push(`json-ld: @id is not unique: ${id}`);
    }
  }
  const types = new Set(nodes.flatMap((node) => [node["@type"]].flat()));
  for (const type of REQUIRED_TYPES.filter((required) => !types.has(required))) {
    problems.push(`json-ld: no ${type} node`);
  }
  return { problems, nodes };
};

const findFaqProblems = (nodes, text) => {
  // Why: an FAQ answer that is only in the markup is not shown to a visitor, so the question must also be in the visible text.
  const questions = nodes
    .filter((node) => [node["@type"]].flat().includes("FAQPage"))
    .flatMap((node) => [node.mainEntity ?? []].flat());
  return questions
    .map((question) => question.name)
    .filter((name) => !text.includes(name))
    .map((name) => `json-ld: FAQ question not visible on the page: ${name}`);
};

const findHeadProblems = ({ document, pageFile, domain }) => {
  const problems = [];
  const canonical = document.querySelector("link[rel='canonical']")?.getAttribute("href") ?? "";
  const expectedUrl = `https://${domain}${findUrlPath(pageFile)}`;
  const title = document.querySelector("title")?.textContent.trim() ?? "";
  const description = readMetaValue(document, "description") ?? "";
  const robots = readMetaValue(document, "robots") ?? "";
  const ogUrl = readMetaValue(document, "og:url");
  if ((document.documentElement.getAttribute("lang") ?? "") === "") {
    problems.push("html: no lang");
  }
  const h1Count = document.querySelectorAll("h1").length;
  if (h1Count !== 1) {
    problems.push(`h1: expected one h1, found ${h1Count}`);
  }
  if (title.length < TITLE_LENGTH.min || title.length > TITLE_LENGTH.max) {
    problems.push(`title: ${title.length} characters, expected ${TITLE_LENGTH.min} to ${TITLE_LENGTH.max}`);
  }
  if (description.length < DESCRIPTION_LENGTH.min || description.length > DESCRIPTION_LENGTH.max) {
    problems.push(`description: ${description.length} characters, expected ${DESCRIPTION_LENGTH.min} to ${DESCRIPTION_LENGTH.max}`);
  }
  if (canonical !== expectedUrl) {
    problems.push(`canonical: ${canonical || "(none)"} is not ${expectedUrl}`);
  }
  if (ogUrl !== canonical) {
    problems.push(`og:url: ${ogUrl ?? "(none)"} is not the canonical ${canonical}`);
  }
  if (robots.includes("noindex")) {
    problems.push("robots: noindex on a page that should be indexed");
  }
  return problems;
};

const findSocialProblems = (document) => [...OPEN_GRAPH_KEYS, ...TWITTER_KEYS]
  .filter((key) => readMetaValue(document, key) === undefined)
  .map((key) => `meta: no ${key}`);

const findLinkProblems = (document) => [...document.querySelectorAll("a[target='_blank']")]
  .filter((link) => !(link.getAttribute("rel") ?? "").split(/\s+/u).includes(SAFE_EXTERNAL_REL))
  .map((link) => `link: target=_blank without rel=${SAFE_EXTERNAL_REL}: ${link.getAttribute("href")}`);

export const checkPage = ({ html, pageFile, domain, readFile }) => {
  const { document } = new JSDOM(html).window;
  const readMeta = (key) => readMetaValue(document, key);
  const jsonLd = findJsonLdProblems(document);
  const text = readVisibleText(document);
  const mainText = readStaticText(document, "main");
  return [
    ...findHeadProblems({ document, pageFile, domain }),
    ...findSocialProblems(document),
    ...checkOgImage({ readMeta, domain, readFile }),
    ...jsonLd.problems,
    ...findFaqProblems(jsonLd.nodes, text),
    ...(mainText.length < MIN_STATIC_TEXT_LENGTH ? [`text: main has less than ${MIN_STATIC_TEXT_LENGTH} characters of static text`] : []),
    ...findLinkProblems(document),
  ];
};

const addRobotsLine = ({ groups, field, value, previousWasRule }) => {
  const isAgentLine = field === USER_AGENT;
  // Why: a user-agent line after a rule starts a new group; user-agent lines in a row share one group.
  if (!isAgentLine) {
    groups.at(-1)?.rules.push({ field, value });
    return true;
  }
  if (previousWasRule || groups.length === 0) {
    groups.push({ agents: [value], rules: [] });
  } else {
    groups.at(-1).agents.push(value);
  }
  return false;
};

const readRobotsGroups = (text) => {
  const groups = [];
  let previousWasRule = false;
  for (const rawLine of text.split("\n")) {
    const line = rawLine.split(ROBOTS_COMMENT)[0].trim();
    const separator = line.indexOf(ROBOTS_FIELD_SEPARATOR);
    if (separator !== -1) {
      const field = line.slice(0, separator).trim().toLowerCase();
      const value = line.slice(separator + 1).trim();
      previousWasRule = addRobotsLine({ groups, field, value, previousWasRule });
    }
  }
  return groups;
};

export const checkRobots = ({ text, domain }) => {
  const sitemapLine = `Sitemap: https://${domain}${ROOT_PATH}${SITEMAP_FILE}`;
  const blockedAgents = readRobotsGroups(text)
    .filter((group) => group.rules.some((rule) => rule.field === DISALLOW && rule.value === ROOT_PATH))
    .flatMap((group) => group.agents)
    .filter((agent) => agent === "*" || CRAWLERS.includes(agent));
  return [
    ...blockedAgents.map((agent) => `robots: ${agent} blocked from the whole site`),
    ...(text.includes(sitemapLine) ? [] : [`robots: no Sitemap line for https://${domain}${ROOT_PATH}${SITEMAP_FILE}`]),
  ];
};

export const readSitemapLocs = (xml) =>
  xml
    .split(SITEMAP_LOC_OPEN)
    .slice(1)
    .map((part) => part.split(SITEMAP_LOC_CLOSE)[0].trim());

export const checkSitemap = ({ xml, pageUrls, domain }) => {
  const locs = readSitemapLocs(xml);
  const prefix = `https://${domain}${ROOT_PATH}`;
  return [
    ...locs.filter((loc) => !loc.startsWith(prefix)).map((loc) => `sitemap: ${loc} is not on ${prefix}`),
    ...pageUrls.filter((url) => !locs.includes(url)).map((url) => `sitemap: page missing ${url}`),
  ];
};

const readMarkdownTargets = (text) =>
  text
    .split(MARKDOWN_LINK_OPEN)
    .slice(1)
    .map((part) => part.split(LINK_TARGET_END)[0].trim());

const findLlmsLinkProblem = ({ url, pageUrls, domain }) => {
  const prefix = `https://${domain}${ROOT_PATH}`;
  if (!url.startsWith(prefix)) {
    return `llms.txt: link is not on the site: ${url}`;
  }
  const path = `${ROOT_PATH}${url.slice(prefix.length)}`.split("#")[0];
  return pageUrls.includes(path) ? undefined : `llms.txt: link to a page that does not exist: ${url}`;
};

export const checkLlms = ({ text, pageUrls, domain }) => {
  const titleProblems = text.startsWith("# ") ? [] : ["llms.txt: the first line is not the H1 title"];
  const linkProblems = readMarkdownTargets(text)
    .map((url) => findLlmsLinkProblem({ url, pageUrls, domain }))
    .filter((problem) => problem !== undefined);
  return [...titleProblems, ...linkProblems];
};

export const checkNotFound = (html) => {
  const { document } = new JSDOM(html).window;
  return (readMetaValue(document, "robots") ?? "").includes("noindex") ? [] : ["404: no noindex"];
};

export const checkSite = ({ root = SITE_ROOT } = {}) => {
  const readFile = (relativePath) => {
    const path = join(root, relativePath);
    return existsSync(path) ? readFileSync(path) : undefined;
  };
  const readText = (relativePath) => readFile(relativePath)?.toString("utf8");
  const domain = readText(CNAME_FILE)?.trim() ?? "";
  if (domain === "") {
    return [`${CNAME_FILE}: no domain`];
  }
  const pageFiles = listHtmlFiles(root).filter((file) => file !== NOT_FOUND_FILE);
  const pageUrlPaths = pageFiles.map(findUrlPath);
  const pageProblems = pageFiles.flatMap((file) =>
    checkPage({ html: readText(file), pageFile: file, domain, readFile }).map((problem) => `${file}: ${problem}`));
  const notFound = readText(NOT_FOUND_FILE);
  const notFoundProblems = notFound === undefined ? [] : checkNotFound(notFound).map((problem) => `${NOT_FOUND_FILE}: ${problem}`);
  const sitemap = readText(SITEMAP_FILE);
  const sitemapProblems = sitemap === undefined
    ? [`${SITEMAP_FILE}: missing`]
    : checkSitemap({ xml: sitemap, pageUrls: pageUrlPaths.map((path) => `https://${domain}${path}`), domain });
  const robots = readText(ROBOTS_FILE);
  const robotsProblems = robots === undefined ? [`${ROBOTS_FILE}: missing`] : checkRobots({ text: robots, domain });
  const llms = readText(LLMS_FILE);
  const llmsProblems = llms === undefined ? [`${LLMS_FILE}: missing`] : checkLlms({ text: llms, pageUrls: pageUrlPaths, domain });
  return [...pageProblems, ...notFoundProblems, ...sitemapProblems, ...robotsProblems, ...llmsProblems];
};

const isMain = () => process.argv[1] !== undefined && import.meta.url === pathToFileURL(process.argv[1]).href;

if (isMain()) {
  const problems = checkSite();
  if (problems.length > 0) {
    process.stderr.write(`${problems.join("\n")}\n`);
    process.exitCode = 1;
  } else {
    process.stdout.write(
      "check-seo: every page has one h1, a canonical, Open Graph, JSON-LD and static text; the sitemap, robots.txt and llms.txt agree.\n",
    );
  }
}
