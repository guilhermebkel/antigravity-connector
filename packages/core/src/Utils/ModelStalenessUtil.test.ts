import { describe, expect, it } from "vitest";
import { ModelStalenessUtil } from "@antigravity-connector/core/Utils/ModelStalenessUtil.ts";

const CARBON_LOW = "gemini-4-carbon-low";

const CATALOGUE_SLUGS = [
  "gemini-4-neon-low",
  "gemini-4-neon-medium",
  "gemini-4-neon-high",
  "gemini-4-hydrogen-low",
  "gemini-4-hydrogen-medium",
  "gemini-4-hydrogen-high",
  CARBON_LOW,
  "gemini-4-carbon-medium",
  "gemini-4-carbon-high",
];

describe("ModelStalenessUtil.buildReport", () => {
  it("reports nothing when every catalogue slug is live and no new family appears", () => {
    const report = ModelStalenessUtil.buildReport(new Set(CATALOGUE_SLUGS));

    expect(report).toStrictEqual({ missingSlugs: [], newFamilies: [] });
  });

  it("reports a catalogue slug that the live list lacks", () => {
    const live = new Set(CATALOGUE_SLUGS.filter((slug) => slug !== CARBON_LOW));

    expect(ModelStalenessUtil.buildReport(live).missingSlugs).toStrictEqual([CARBON_LOW]);
  });

  it("reports a live family that the catalogue does not have, once, whatever its efforts", () => {
    const live = new Set([...CATALOGUE_SLUGS, "gemini-helium-low", "gemini-helium-high", "gemini-helium-xhigh"]);

    expect(ModelStalenessUtil.buildReport(live).newFamilies).toStrictEqual(["gemini-helium"]);
  });

  it("ignores ids that are not a Gemini model with an effort suffix", () => {
    const live = new Set([...CATALOGUE_SLUGS, "gemini-pro-orchestrator", "gemini-pro-orchestrator-neon", "acme-model-low"]);

    expect(ModelStalenessUtil.buildReport(live).newFamilies).toStrictEqual([]);
  });
});
