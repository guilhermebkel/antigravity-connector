import type { OpenAiErrorCode } from "@antigravity-connector/protocol";

export class ModelUnavailableError extends Error {
  readonly code: OpenAiErrorCode = "model_unavailable";

  constructor(modelId: string, availableModelIds: readonly string[]) {
    super(`Model ${modelId} is not available on this login right now. ${ModelUnavailableError.buildAvailableText(availableModelIds)}`);
    this.name = "ModelUnavailableError";
  }

  static buildAvailableText(availableModelIds: readonly string[]): string {
    if (availableModelIds.length === 0) {
      return "No model is available right now.";
    }
    return `Available now: ${availableModelIds.join(", ")}.`;
  }
}
