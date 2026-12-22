import { describe, expect, it } from "vitest";
import { ModelStalenessUtil } from "@antigravity-connector/core/Utils/ModelStalenessUtil.ts";

const CARBON_LOW = "gemini-4-carbon-low";
const HELIUM_FAMILY = "gemini-helium";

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

describe("ModelStalenessUtil.buildLogLevel", () => {
  it("is warn when a catalogue slug is missing from the live list", () => {
    expect(ModelStalenessUtil.buildLogLevel({ missingSlugs: [CARBON_LOW], newFamilies: [] })).toBe("warn");
  });

  it("is info when the only drift is a new family", () => {
    expect(ModelStalenessUtil.buildLogLevel({ missingSlugs: [], newFamilies: [HELIUM_FAMILY] })).toBe("info");
  });

  it("is warn when a missing slug and a new family come together", () => {
    expect(ModelStalenessUtil.buildLogLevel({ missingSlugs: [CARBON_LOW], newFamilies: [HELIUM_FAMILY] })).toBe("warn");
  });
});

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

    expect(ModelStalenessUtil.buildReport(live).newFamilies).toStrictEqual([HELIUM_FAMILY]);
  });

  it("ignores ids that are not a Gemini model with an effort suffix", () => {
    const live = new Set([...CATALOGUE_SLUGS, "gemini-pro-orchestrator", "gemini-pro-orchestrator-neon", "acme-model-low"]);

    expect(ModelStalenessUtil.buildReport(live).newFamilies).toStrictEqual([]);
  });
});
