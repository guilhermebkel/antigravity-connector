import { describe, expect, it } from "vitest";
import { ModelCatalogueUtil } from "@antigravity-connector/protocol/Utils/ModelCatalogueUtil.ts";

describe("ModelCatalogueUtil.resolveSlug", () => {
  it.each([
    { modelId: "gemini-4-hydrogen", effort: "low", slug: "gemini-hydrogen-low" },
    { modelId: "gemini-4-hydrogen", effort: "high", slug: "gemini-hydrogen-high" },
    { modelId: "gemini-4-argon", effort: "medium", slug: "gemini-argon-medium" },
    { modelId: "gemini-4-neon", effort: "high", slug: "gemini-neon-high" },
    { modelId: "gemini-4-carbon", effort: "medium", slug: "gemini-carbon-medium" },
  ])("maps $modelId at $effort to $slug", ({ modelId, effort, slug }) => {
    expect(ModelCatalogueUtil.resolveSlug(modelId, effort)).toBe(slug);
  });

  it("returns nothing for an unknown model id", () => {
    expect(ModelCatalogueUtil.resolveSlug("gemini-9-ultra", "low")).toBeUndefined();
  });

  it("returns nothing for an effort level this model does not support", () => {
    expect(ModelCatalogueUtil.resolveSlug("gemini-4-argon", "xhigh")).toBeUndefined();
  });

  it("returns nothing for an id that is only an inherited property name", () => {
    expect(ModelCatalogueUtil.resolveSlug("toString", "low")).toBeUndefined();
  });
});

describe("ModelCatalogueUtil catalogue", () => {
  const effortToSlugs = Object.values(ModelCatalogueUtil.MODEL_ID_TO_EFFORT_TO_SLUG);
  const slugs = effortToSlugs.flatMap((effortToSlug) => Object.values(effortToSlug));

  it("lists every slug as gemini-<family>-<effort>, the shape of the live model list", () => {
    expect(slugs.length).toBeGreaterThan(0);
    for (const slug of slugs) {
      expect(slug).toMatch(/^gemini-[a-z]+-(low|medium|high)$/);
    }
  });

  it("never lists a retired version number in a slug", () => {
    for (const slug of slugs) {
      expect(slug).not.toContain("3.8");
      expect(slug).not.toContain("-4-");
    }
  });
});
