import type { ModelId, ReasoningEffort } from "@antigravity-connector/protocol/Protocols/ModelIdProtocol.ts";

export class ModelCatalogueUtil {
  // Why: agy takes the slug of the account's live model list, which is the display name in kebab case with the
  // effort last ("Gemini Neon (Low)" is "gemini-neon-low"). Google renames and retires models without a new agy
  // version, so a pinned agy does not freeze this list; see docs/adr/0021-model-catalogue-follows-the-live-list.md.
  static readonly MODEL_ID_TO_EFFORT_TO_SLUG: Readonly<Record<ModelId, Readonly<Record<ReasoningEffort, string>>>> = {
    "gemini-4-neon": {
      low: "gemini-neon-low",
      medium: "gemini-neon-medium",
      high: "gemini-neon-high",
    },
    "gemini-4-hydrogen": {
      low: "gemini-hydrogen-low",
      medium: "gemini-hydrogen-medium",
      high: "gemini-hydrogen-high",
    },
    "gemini-4-carbon": {
      low: "gemini-carbon-low",
      medium: "gemini-carbon-medium",
      high: "gemini-carbon-high",
    },
    "gemini-4-argon": {
      low: "gemini-argon-low",
      medium: "gemini-argon-medium",
      high: "gemini-argon-high",
    },
  };

  static listModelIds(): string[] {
    return Object.keys(ModelCatalogueUtil.MODEL_ID_TO_EFFORT_TO_SLUG);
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
