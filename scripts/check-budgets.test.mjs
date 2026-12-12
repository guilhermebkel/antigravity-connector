import { describe, expect, it } from "vitest";
import { checkBudgets, findExternalFontHosts, findFontFaceProblems, findOverBudget, isWoff2, BUDGETS_KIB } from "./check-budgets.mjs";

const BYTES_PER_KIB = 1024;
const WOFF2_FILE = Buffer.concat([Buffer.from("wOF2"), Buffer.alloc(16)]);
const FONT_CSS = "@font-face { font-family: Geist; font-display: swap; src: url(fonts/geist.woff2) format(\"woff2\"); unicode-range: U+0000-00FF; }";
const PAGE = `<!doctype html><html><head><style>${FONT_CSS}</style><script>console.log("a");</script></head><body></body></html>`;

const buildNoise = (length) => {
  // Why: pseudo-random bytes do not gzip, so the image budget is reached with a small, fixed input.
  const bytes = Buffer.alloc(length);
  let seed = 7;
  for (let index = 0; index < length; index += 1) {
    seed = (seed * 1103515245 + 12345) % 2147483648;
    bytes[index] = (seed >>> 16) & 0xff;
  }
  return bytes;
};

describe("findOverBudget()", () => {
  it("passes a size equal to the budget", () => {
    expect(findOverBudget({ category: "js", bytes: 2 * BYTES_PER_KIB, budgetKib: 2 })).toBeUndefined();
  });

  it("reports a size one byte over the budget", () => {
    expect(findOverBudget({ category: "js", bytes: 2 * BYTES_PER_KIB + 1, budgetKib: 2 })).toBe(
      "over the js budget: 2049 bytes gzip > 2048 (2 KiB)",
    );
  });
});

describe("findFontFaceProblems()", () => {
  it("passes a woff2 font with a unicode-range and font-display", () => {
    expect(findFontFaceProblems(FONT_CSS)).toStrictEqual([]);
  });

  it("reports a font whose first format is not woff2", () => {
    const css = "@font-face { font-display: swap; src: url(fonts/geist.woff) format(\"woff\"); unicode-range: U+0000-00FF; }";

    expect(findFontFaceProblems(css)).toStrictEqual(["font: first format is not woff2: fonts/geist.woff"]);
  });

  it("reports a font with no unicode-range and no font-display", () => {
    const css = "@font-face { src: url(fonts/geist.woff2) format(\"woff2\"); }";

    expect(findFontFaceProblems(css)).toStrictEqual([
      "font: no unicode-range (not a subset): fonts/geist.woff2",
      "font: no font-display: fonts/geist.woff2",
    ]);
  });
});

describe("findExternalFontHosts()", () => {
  it("reports a Google Fonts request in the page", () => {
    const html = "<link href=\"https://fonts.googleapis.com/css2?family=Geist\" rel=\"stylesheet\">";

    expect(findExternalFontHosts(html)).toStrictEqual(["font: external font host fonts.googleapis.com"]);
  });

  it("passes a page that loads its fonts from itself", () => {
    expect(findExternalFontHosts(PAGE)).toStrictEqual([]);
  });
});

describe("isWoff2()", () => {
  it("recognizes the woff2 signature and rejects another file", () => {
    const otherFile = Buffer.from("wOFF");

    expect(isWoff2(WOFF2_FILE)).toBe(true);
    expect(isWoff2(otherFile)).toBe(false);
  });
});

describe("checkBudgets()", () => {
  it("passes a small page with a self-hosted woff2 font", () => {
    const readFile = (path) => ({ "fonts/geist.woff2": WOFF2_FILE })[path];

    expect(checkBudgets({ html: PAGE, readFile }).problems).toStrictEqual([]);
  });

  it("reports an image over the image budget", () => {
    const html = "<!doctype html><html><head><link rel=\"icon\" href=\"big.png\"></head><body></body></html>";
    const readFile = (path) => ({ "big.png": buildNoise(BUDGETS_KIB.images * BYTES_PER_KIB * 2) })[path];

    const { problems } = checkBudgets({ html, readFile });

    expect(problems).toHaveLength(1);
    expect(problems[0].startsWith("over the images budget: ")).toBe(true);
  });

  it("reports an icon the page names that the site folder does not have", () => {
    const html = "<!doctype html><html><head><link rel=\"apple-touch-icon\" href=\"missing.png\"></head><body></body></html>";

    expect(checkBudgets({ html, readFile: () => undefined }).problems).toStrictEqual(["missing file: missing.png"]);
  });

  it("reports a font file that is not woff2", () => {
    const readFile = (path) => ({ "fonts/geist.woff2": Buffer.from("not a font") })[path];

    expect(checkBudgets({ html: PAGE, readFile }).problems).toStrictEqual(["font: not a woff2 file: fonts/geist.woff2"]);
  });
});
