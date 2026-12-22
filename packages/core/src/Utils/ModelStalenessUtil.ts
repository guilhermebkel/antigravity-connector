import { ModelCatalogueUtil } from "@antigravity-connector/protocol";

export type ModelStalenessReport = {
  missingSlugs: string[];
  newFamilies: string[];
};

export class ModelStalenessUtil {
  // Why: a family is a model id without its effort suffix; these are the suffixes agy lists (see ADR 0021).
  static readonly FAMILY_PATTERN = /^(gemini-(?:4-)?[a-z]+)-(?:low|medium|high|xhigh)$/;

  static buildReport(liveIds: ReadonlySet<string>): ModelStalenessReport {
    const catalogueSlugs = ModelCatalogueUtil.listAllSlugs();
    const missingSlugs = catalogueSlugs.filter((slug) => !liveIds.has(slug));
    const catalogueFamilies = new Set(ModelStalenessUtil.readFamilies(catalogueSlugs));
    const liveFamilies = ModelStalenessUtil.readFamilies([...liveIds]);
    const newFamilies = [...new Set(liveFamilies)].filter((family) => !catalogueFamilies.has(family)).sort();
    return { missingSlugs, newFamilies };
  }

  static isStale(report: ModelStalenessReport): boolean {
    return report.missingSlugs.length > 0 || report.newFamilies.length > 0;
  }

  static readFamilies(ids: readonly string[]): string[] {
    return ids.flatMap((id) => {
      const family = ModelStalenessUtil.FAMILY_PATTERN.exec(id)?.[1];
      return family === undefined ? [] : [family];
    });
  }
}
