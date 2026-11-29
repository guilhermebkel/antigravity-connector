import type { ReasoningEffort, RunKind } from "@antigravity-connector/protocol";
import type { AgyRunProfile } from "@antigravity-connector/agy";

type RunKindSpec = {
  effort: ReasoningEffort;
  isPlanMode: boolean;
  shouldSkipPermissions: boolean;
  timeoutMultiplier: number;
  expectedOutputFileNames: readonly string[];
  shouldWaitForOutputFiles: boolean;
};

export class RunProfileUtil {
  static readonly RESEARCH_TIMEOUT_MULTIPLIER = 2;

  static readonly IMAGE_TIMEOUT_MULTIPLIER = 0.6;

  static readonly RUN_KIND_TO_SPEC: Readonly<Record<RunKind, RunKindSpec>> = {
    chat: {
      effort: "low",
      isPlanMode: true,
      shouldSkipPermissions: false,
      timeoutMultiplier: 1,
      expectedOutputFileNames: [],
      shouldWaitForOutputFiles: false,
    },
    search: {
      effort: "low",
      isPlanMode: true,
      shouldSkipPermissions: false,
      timeoutMultiplier: 1,
      expectedOutputFileNames: [],
      shouldWaitForOutputFiles: false,
    },
    research: {
      effort: "medium",
      isPlanMode: true,
      shouldSkipPermissions: false,
      timeoutMultiplier: RunProfileUtil.RESEARCH_TIMEOUT_MULTIPLIER,
      expectedOutputFileNames: [],
      shouldWaitForOutputFiles: false,
    },
    image: {
      effort: "low",
      isPlanMode: false,
      // Why: an image run has no one to answer agy's approval prompts; without this flag a command the agent runs waits for an approval that never comes and the run ends in agy_timeout.
      shouldSkipPermissions: true,
      timeoutMultiplier: RunProfileUtil.IMAGE_TIMEOUT_MULTIPLIER,
      expectedOutputFileNames: ["output.png"],
      shouldWaitForOutputFiles: true,
    },
    media: {
      effort: "low",
      isPlanMode: true,
      shouldSkipPermissions: false,
      timeoutMultiplier: 1,
      expectedOutputFileNames: [],
      shouldWaitForOutputFiles: false,
    },
    browse: {
      effort: "low",
      isPlanMode: false,
      shouldSkipPermissions: false,
      timeoutMultiplier: 1,
      expectedOutputFileNames: ["screenshot.png"],
      shouldWaitForOutputFiles: false,
    },
  };

  static build(kind: RunKind, baseTimeoutMs: number): AgyRunProfile {
    const spec = RunProfileUtil.RUN_KIND_TO_SPEC[kind];
    return {
      isPlanMode: spec.isPlanMode,
      shouldSkipPermissions: spec.shouldSkipPermissions,
      timeoutMs: Math.round(baseTimeoutMs * spec.timeoutMultiplier),
      expectedOutputFileNames: spec.expectedOutputFileNames,
      shouldWaitForOutputFiles: spec.shouldWaitForOutputFiles,
    };
  }
}
