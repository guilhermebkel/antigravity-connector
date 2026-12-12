import { describe, expect, it } from "vitest";
import { checkDocument } from "./check-landmarks.mjs";

const SKIP = "<a class=\"skip-link\" href=\"#main\">Skip to content</a>";
const HEADER = "<header><nav>Links</nav></header>";
const FOOTER = "<footer>Foot</footer>";
const SECTION = "<section aria-labelledby=\"doors-title\" id=\"doors\"><h2 id=\"doors-title\">Doors</h2><img src=\"a.svg\" alt=\"A door\"></section>";
const buildPage = ({ skip = SKIP, main = "<main id=\"main\">", section = SECTION, header = HEADER } = {}) =>
  `<!doctype html><html lang="en"><body>${skip}${header}${main}${section}</main>${FOOTER}</body></html>`;

const findProblems = (options) => checkDocument(buildPage(options));

describe("checkDocument()", () => {
  it("passes a page with a skip link first, one main, a named section and images with alt", () => {
    expect(findProblems()).toStrictEqual([]);
  });

  it("reports a first focusable element that is not the skip link", () => {
    expect(findProblems({ skip: "" })).toStrictEqual([
      "focus order: the first focusable element is not a skip link to the main landmark",
    ]);
  });

  it("reports a skip link whose target is not the main landmark", () => {
    expect(findProblems({ main: "<div id=\"main\">" })).toStrictEqual([
      "focus order: the first focusable element is not a skip link to the main landmark",
      "landmark: main count is 0",
    ]);
  });

  it("reports a positive tabindex", () => {
    expect(findProblems({ section: `${SECTION}<button tabindex="2">Go</button>` })).toStrictEqual([
      "focus order: positive tabindex on button",
    ]);
  });

  it("reports a missing header landmark", () => {
    expect(findProblems({ header: "" })).toStrictEqual(["landmark: header count is 0"]);
  });

  it("reports a section with no aria-labelledby", () => {
    expect(findProblems({ section: "<section id=\"doors\"><h2>Doors</h2></section>" })).toStrictEqual([
      "section: doors has no aria-labelledby",
    ]);
  });

  it("reports a section whose aria-labelledby names nothing", () => {
    expect(findProblems({ section: "<section aria-labelledby=\"gone\" id=\"doors\"><h2>Doors</h2></section>" })).toStrictEqual([
      "section: doors -> gone names nothing",
    ]);
  });

  it("reports an image with no alt attribute", () => {
    expect(findProblems({ section: "<section aria-labelledby=\"doors-title\" id=\"doors\"><h2 id=\"doors-title\">Doors</h2><img src=\"a.svg\"></section>" })).toStrictEqual([
      "image: no alt on a.svg",
    ]);
  });
});
