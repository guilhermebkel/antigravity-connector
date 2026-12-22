import type { ModelId, ReasoningEffort } from "@antigravity-connector/protocol/Protocols/ModelIdProtocol.ts";

export class ModelCatalogueUtil {
  // Why: a slug is the first column of `agy models`. agy checks --model against the account's live list, which
  // Google changes without a new agy version, so this catalogue must match that list; see ADR 0021.
  static readonly MODEL_ID_TO_EFFORT_TO_SLUG: Readonly<Record<ModelId, Readonly<Record<ReasoningEffort, string>>>> = {
    "gemini-4-neon": {
      low: "gemini-4-neon-low",
      medium: "gemini-4-neon-medium",
      high: "gemini-4-neon-high",
    },
    "gemini-4-hydrogen": {
      low: "gemini-4-hydrogen-low",
      medium: "gemini-4-hydrogen-medium",
      high: "gemini-4-hydrogen-high",
    },
    "gemini-4-carbon": {
      low: "gemini-4-carbon-low",
      medium: "gemini-4-carbon-medium",
      high: "gemini-4-carbon-high",
    },
  };

  static listModelIds(): string[] {
    return Object.keys(ModelCatalogueUtil.MODEL_ID_TO_EFFORT_TO_SLUG);
  }

  static listSlugsOf(modelId: string): string[] {
    if (!Object.hasOwn(ModelCatalogueUtil.MODEL_ID_TO_EFFORT_TO_SLUG, modelId)) {
      return [];
    }
    return Object.values(ModelCatalogueUtil.MODEL_ID_TO_EFFORT_TO_SLUG[modelId as ModelId]);
  }

  static listAllSlugs(): string[] {
    return ModelCatalogueUtil.listModelIds().flatMap((modelId) => ModelCatalogueUtil.listSlugsOf(modelId));
  }

  static resolveSlug(modelId: string, effort: string): string | undefined {
    if (!Object.hasOwn(ModelCatalogueUtil.MODEL_ID_TO_EFFORT_TO_SLUG, modelId)) {
      return undefined;
    }
    const effortToSlug: Readonly<Record<string, string>>
      = ModelCatalogueUtil.MODEL_ID_TO_EFFORT_TO_SLUG[modelId as ModelId];
    return Object.hasOwn(effortToSlug, effort) ? effortToSlug[effort] : undefined;
  }
}
