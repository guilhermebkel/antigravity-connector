import type { ModelId } from "@antigravity-connector/protocol/Protocols/ModelIdProtocol.ts";

export class ModelInfoUtil {
  // Why: these describe what the models are for, from agy's own names and changelog and from our runs; the tiers are agy's roles, not benchmarks.
  static readonly MODEL_ID_TO_DESCRIPTION: Readonly<Record<ModelId, string>> = {
    "gemini-4-argon": "Pro tier, for analysis and harder questions where accuracy matters more than speed. Overkill for simple questions. Makes pictures.",
    "gemini-4-carbon": "Planner tier, for tasks that benefit from a plan first. For direct answers it is a poor fit, because it tends to write a plan instead of answering. Makes pictures.",
    "gemini-4-hydrogen": "Default. Executor tier and the best value for most tasks: quick and accurate on text, audio and video, and it makes pictures. Pick another model only when you need more depth (Neon, Argon) or a plan first (Carbon).",
    "gemini-4-neon": "Newest Gemini 4 model, for video and when you want the latest model. Slower than Hydrogen on audio. Makes pictures.",
  };

  static buildFieldDescription(hint: string): string {
    const options = Object.entries(ModelInfoUtil.MODEL_ID_TO_DESCRIPTION)
      .map(([id, description]) => `${id}: ${description}`)
      .join(" ");
    return `${hint} Models: ${options}`;
  }
}
