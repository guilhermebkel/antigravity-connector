import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { ModelCatalogueUtil } from "@antigravity-connector/protocol/Utils/ModelCatalogueUtil.ts";

const LIVE_MODELS_FIXTURE = resolve(import.meta.dirname, "../Testing/fixtures/agyModels.tsv");
const TAB = "\t";
const readLiveModelIds = (): string[] => readFileSync(LIVE_MODELS_FIXTURE, "utf8")
  .split("\n")
  // Why: the header line "Fetching available models..." has no tab, so only the tab-separated rows are model ids.
  .filter((line) => line.includes(TAB))
  .map((line) => line.split(TAB)[0] ?? "");

describe("ModelCatalogueUtil.resolveSlug", () => {
  it.each([
    { modelId: "gemini-4-hydrogen", effort: "low", slug: "gemini-4-hydrogen-low" },
    { modelId: "gemini-4-hydrogen", effort: "high", slug: "gemini-4-hydrogen-high" },
    { modelId: "gemini-4-neon", effort: "high", slug: "gemini-4-neon-high" },
    { modelId: "gemini-4-carbon", effort: "medium", slug: "gemini-4-carbon-medium" },
  ])("maps $modelId at $effort to $slug", ({ modelId, effort, slug }) => {
    expect(ModelCatalogueUtil.resolveSlug(modelId, effort)).toBe(slug);
  });

  it("returns nothing for an unknown model id", () => {
    expect(ModelCatalogueUtil.resolveSlug("gemini-9-ultra", "low")).toBeUndefined();
  });

  it("returns nothing for an effort level this model does not support", () => {
    expect(ModelCatalogueUtil.resolveSlug("gemini-4-neon", "xhigh")).toBeUndefined();
  });

  it("returns nothing for an id that is only an inherited property name", () => {
    expect(ModelCatalogueUtil.resolveSlug("toString", "low")).toBeUndefined();
  });
});

describe("ModelCatalogueUtil.listSlugsOf and listAllSlugs", () => {
  it("lists the three efforts of a model id", () => {
    expect(ModelCatalogueUtil.listSlugsOf("gemini-4-carbon")).toStrictEqual([
      "gemini-4-carbon-low",
      "gemini-4-carbon-medium",
      "gemini-4-carbon-high",
    ]);
  });

  it("lists nothing for an unknown model id", () => {
    expect(ModelCatalogueUtil.listSlugsOf("toString")).toStrictEqual([]);
  });

  it("lists every slug of the catalogue", () => {
    expect(ModelCatalogueUtil.listAllSlugs()).toHaveLength(9);
    expect(ModelCatalogueUtil.listAllSlugs()).toContain("gemini-4-neon-medium");
  });
});

describe("ModelCatalogueUtil catalogue", () => {
  const effortToSlugs = Object.values(ModelCatalogueUtil.MODEL_ID_TO_EFFORT_TO_SLUG);
  const slugs = effortToSlugs.flatMap((effortToSlug) => Object.values(effortToSlug));

  it("has every slug in the live agy model list", () => {
    // Why: the list is read first so that an empty or unreadable fixture cannot make the check below pass.
    const liveIds = readLiveModelIds();
    expect(liveIds).toContain("gemini-4-hydrogen-low");
    for (const slug of slugs) {
      expect(liveIds).toContain(slug);
    }
  });

  it("never contains the retired 3.8 Flash model", () => {
    expect(slugs.length).toBeGreaterThan(0);
    for (const slug of slugs) {
      expect(slug).not.toContain("3.8");
    }
  });
});
