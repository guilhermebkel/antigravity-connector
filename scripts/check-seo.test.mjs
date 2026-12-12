import { describe, expect, it } from "vitest";
import { checkLlms, checkNotFound, checkPage, checkRobots, checkSitemap, readPngSize } from "./check-seo.mjs";

const DOMAIN = "example.test";
const ORIGIN = `https://${DOMAIN}`;
const TITLE = "A tool for tests: one page, two doors";
const DESCRIPTION = [
  "A personal server that exposes a test subscription as an OpenAI-compatible API",
  "and an MCP server, in one process.",
].join(" ");
const QUESTION = "Is it official?";
const STATIC_TEXT = "Plain words that a crawler reads without running any script. ".repeat(8);
const OG_PROPERTIES = {
  "og:type": "website",
  "og:site_name": "tool",
  "og:url": `${ORIGIN}/`,
  "og:title": "tool: two doors",
  "og:description": "Two doors into one queue.",
  "og:image": `${ORIGIN}/og.png`,
  "og:image:width": "1200",
  "og:image:height": "630",
  "og:image:alt": "tool: two doors.",
  "og:locale": "en_US",
  "twitter:card": "summary_large_image",
  "twitter:title": "tool: two doors",
  "twitter:description": "Two doors into one queue.",
  "twitter:image": `${ORIGIN}/og.png`,
};
const GRAPH = {
  "@context": "https://schema.org",
  "@graph": [
    { "@type": "WebSite", "@id": `${ORIGIN}/#website`, "url": `${ORIGIN}/`, "name": "tool" },
    { "@type": "Person", "@id": `${ORIGIN}/#author`, "name": "A Person" },
    { "@type": "SoftwareApplication", "@id": `${ORIGIN}/#app`, "name": "tool", "author": { "@id": `${ORIGIN}/#author` } },
    { "@type": "FAQPage", "@id": `${ORIGIN}/#faq`, "mainEntity": [{ "@type": "Question", "name": QUESTION, "acceptedAnswer": { "@type": "Answer", "text": "No." } }] },
  ],
};

const buildUint32 = (value) => {
  const bytes = Buffer.alloc(4);
  bytes.writeUInt32BE(value);
  return bytes;
};
const buildPng = (width, height) =>
  Buffer.concat([Buffer.from("89504e470d0a1a0a", "hex"), buildUint32(13), Buffer.from("IHDR"), buildUint32(width), buildUint32(height), Buffer.alloc(5)]);
const readFile = (path) => ({ "og.png": buildPng(1200, 630) })[path];

const buildMetaTags = (properties) =>
  Object.entries(properties).map(([key, value]) => {
    const attribute = key.startsWith("og:") ? "property" : "name";
    return `<meta ${attribute}="${key}" content="${value}">`;
  }).join("\n");

const buildPage = ({
  lang = "en",
  title = TITLE,
  description = DESCRIPTION,
  canonical = `${ORIGIN}/`,
  robots = "index, follow",
  openGraph = OG_PROPERTIES,
  graph = GRAPH,
  body = `<main><h1>${TITLE}</h1><p>${STATIC_TEXT}</p><h2>Questions</h2><p>${QUESTION}</p><a href="https://github.com/x" target="_blank" rel="noopener">Code</a></main>`,
} = {}) => `<!doctype html>
<html lang="${lang}">
<head>
<title>${title}</title>
<meta name="description" content="${description}">
<meta name="robots" content="${robots}">
<link rel="canonical" href="${canonical}">
${buildMetaTags(openGraph)}
<script type="application/ld+json">${JSON.stringify(graph)}</script>
</head>
<body>${body}</body>
</html>`;
const check = (html) => checkPage({ readFile, html, pageFile: "index.html", domain: DOMAIN });
const findProblems = (options) => check(buildPage(options));

describe("checkPage()", () => {
  it("passes a page with one h1, a canonical, Open Graph, JSON-LD and static text", () => {
    expect(findProblems()).toStrictEqual([]);
  });

  it("reports a title outside 10 to 65 characters", () => {
    expect(findProblems({ title: "Short" })).toStrictEqual(["title: 5 characters, expected 10 to 65"]);
  });

  it("reports a description over 175 characters", () => {
    expect(findProblems({ description: "x".repeat(176) })).toStrictEqual(["description: 176 characters, expected 70 to 175"]);
  });

  it("reports two h1 elements", () => {
    const body = `<main><h1>One</h1><h1>Two</h1><p>${STATIC_TEXT}</p><p>${QUESTION}</p></main>`;

    expect(findProblems({ body })).toStrictEqual(["h1: expected one h1, found 2"]);
  });

  it("reports a canonical that is not the page URL on the domain, and an og:url that differs from it", () => {
    const html = buildPage({ canonical: "http://other.test/" });

    expect(check(html)).toStrictEqual([
      "canonical: http://other.test/ is not https://example.test/",
      "og:url: https://example.test/ is not the canonical http://other.test/",
    ]);
  });

  it("reports noindex on a page that should be indexed", () => {
    expect(findProblems({ robots: "noindex, nofollow" })).toStrictEqual([
      "robots: noindex on a page that should be indexed",
    ]);
  });

  it("reports a missing Open Graph or Twitter property", () => {
    const openGraph = { ...OG_PROPERTIES };
    delete openGraph["og:image:alt"];

    expect(findProblems({ openGraph })).toStrictEqual(["meta: no og:image:alt"]);
  });

  it("reports an og:image that is not 1200x630", () => {
    const html = buildPage();
    const readWrongSize = (path) => ({ "og.png": buildPng(1200, 600) })[path];

    expect(checkPage({ html, pageFile: "index.html", domain: DOMAIN, readFile: readWrongSize })).toStrictEqual([
      "og:image: 1200x600, expected 1200x630",
    ]);
  });

  it("reports a JSON-LD @id used twice", () => {
    const graph = { "@graph": [...GRAPH["@graph"], { "@type": "Thing", "@id": `${ORIGIN}/#author` }] };

    expect(findProblems({ graph })).toStrictEqual(["json-ld: @id is not unique: https://example.test/#author"]);
  });

  it("reports a missing SoftwareApplication node", () => {
    const graph = { "@graph": GRAPH["@graph"].filter((node) => node["@type"] !== "SoftwareApplication") };

    expect(findProblems({ graph })).toStrictEqual(["json-ld: no SoftwareApplication node"]);
  });

  it("reports an FAQ question that the visible text does not show", () => {
    const body = `<main><h1>${TITLE}</h1><p>${STATIC_TEXT}</p></main>`;

    expect(findProblems({ body })).toStrictEqual([`json-ld: FAQ question not visible on the page: ${QUESTION}`]);
  });

  it("reports static text under 300 characters", () => {
    const body = `<main><h1>${TITLE}</h1><p>${QUESTION}</p></main>`;

    expect(findProblems({ body })).toStrictEqual(["text: main has less than 300 characters of static text"]);
  });

  it("reports a target=_blank link without rel=noopener", () => {
    const body = `<main><h1>${TITLE}</h1><p>${STATIC_TEXT}</p><p>${QUESTION}</p><a href="https://github.com/x" target="_blank">Code</a></main>`;

    expect(findProblems({ body })).toStrictEqual(["link: target=_blank without rel=noopener: https://github.com/x"]);
  });

  it("reports a missing lang attribute", () => {
    expect(findProblems({ lang: "" })).toStrictEqual(["html: no lang"]);
  });
});

describe("readPngSize()", () => {
  it("reads the width and height of a PNG header", () => {
    const image = buildPng(1200, 630);

    expect(readPngSize(image)).toStrictEqual({ width: 1200, height: 630 });
  });

  it("returns undefined for a file that is not a PNG", () => {
    const notPng = Buffer.from("<svg></svg>, not a picture of any size");

    expect(readPngSize(notPng)).toBeUndefined();
  });
});

describe("checkSitemap()", () => {
  const xml = "<urlset><url><loc>https://example.test/</loc></url></urlset>";

  it("passes a sitemap that lists every page on the domain", () => {
    expect(checkSitemap({ xml, pageUrls: ["https://example.test/"], domain: DOMAIN })).toStrictEqual([]);
  });

  it("reports a page the sitemap does not list", () => {
    expect(checkSitemap({ xml, pageUrls: ["https://example.test/", "https://example.test/blog/"], domain: DOMAIN })).toStrictEqual([
      "sitemap: page missing https://example.test/blog/",
    ]);
  });

  it("reports a sitemap entry on another domain", () => {
    const foreign = "<urlset><url><loc>https://other.test/</loc></url></urlset>";

    expect(checkSitemap({ xml: foreign, pageUrls: [], domain: DOMAIN })).toStrictEqual([
      "sitemap: https://other.test/ is not on https://example.test/",
    ]);
  });
});

describe("checkRobots()", () => {
  const SITEMAP = "Sitemap: https://example.test/sitemap.xml";

  it("passes a robots.txt that allows every crawler and names the sitemap", () => {
    expect(checkRobots({ text: `User-agent: *\nAllow: /\n\nUser-agent: GPTBot\nAllow: /\n\n${SITEMAP}`, domain: DOMAIN })).toStrictEqual([]);
  });

  it("passes a rule that blocks only a path", () => {
    expect(checkRobots({ text: `User-agent: *\nDisallow: /private/\n${SITEMAP}`, domain: DOMAIN })).toStrictEqual([]);
  });

  it("reports an AI crawler blocked from the whole site", () => {
    expect(checkRobots({ text: `User-agent: GPTBot\nDisallow: /\n\n${SITEMAP}`, domain: DOMAIN })).toStrictEqual([
      "robots: GPTBot blocked from the whole site",
    ]);
  });

  it("reports every crawler blocked by the * group", () => {
    expect(checkRobots({ text: `User-agent: *\nDisallow: /\n${SITEMAP}`, domain: DOMAIN })).toStrictEqual([
      "robots: * blocked from the whole site",
    ]);
  });

  it("reports a missing Sitemap line", () => {
    expect(checkRobots({ text: "User-agent: *\nAllow: /", domain: DOMAIN })).toStrictEqual([
      "robots: no Sitemap line for https://example.test/sitemap.xml",
    ]);
  });
});

describe("checkLlms()", () => {
  it("passes a llms.txt whose links are pages of the site", () => {
    const text = "# Tool\n\n> Summary.\n\n- [Install](https://example.test/#install): the commands";

    expect(checkLlms({ text, pageUrls: ["/"], domain: DOMAIN })).toStrictEqual([]);
  });

  it("reports a link that leaves the site", () => {
    expect(checkLlms({ text: "# Tool\n\n- [Code](https://github.com/x)", pageUrls: ["/"], domain: DOMAIN })).toStrictEqual([
      "llms.txt: link is not on the site: https://github.com/x",
    ]);
  });

  it("reports a link to a page that does not exist", () => {
    expect(checkLlms({ text: "# Tool\n\n- [Blog](https://example.test/blog/)", pageUrls: ["/"], domain: DOMAIN })).toStrictEqual([
      "llms.txt: link to a page that does not exist: https://example.test/blog/",
    ]);
  });

  it("reports a file without its H1 title first", () => {
    expect(checkLlms({ text: "Tool", pageUrls: ["/"], domain: DOMAIN })).toStrictEqual([
      "llms.txt: the first line is not the H1 title",
    ]);
  });
});

describe("checkNotFound()", () => {
  it("passes a 404 page with noindex", () => {
    const html = "<html><head><meta name=\"robots\" content=\"noindex\"></head></html>";

    expect(checkNotFound(html)).toStrictEqual([]);
  });

  it("reports a 404 page that can be indexed", () => {
    expect(checkNotFound("<html><head></head></html>")).toStrictEqual(["404: no noindex"]);
  });
});
