import type { AgyModel } from "@antigravity-connector/agy/Protocols/AgyModelListProtocol.ts";
import type { AgyProcessOutcome } from "@antigravity-connector/agy/Protocols/AgyRunnerProtocol.ts";
import { AgyOutcomeUtil } from "@antigravity-connector/agy/Utils/AgyOutcomeUtil.ts";
import { AgyOutputError } from "@antigravity-connector/agy/Errors/AgyOutputError.ts";
import { AgySessionRequiredError } from "@antigravity-connector/agy/Errors/AgySessionRequiredError.ts";

export class AgyModelListUtil {
  // Why: agy prints this when the login is missing, on stderr, with no login URL, and exits non-zero.
  static readonly SIGN_IN_TEXT = "Please sign in to view available models";

  static readonly LINE_SEPARATOR = "\n";

  static readonly COLUMN_SEPARATOR = "\t";

  static readModels(outcome: AgyProcessOutcome, timeoutMs: number, secrets: readonly string[]): AgyModel[] {
    const combinedOutput = `${outcome.stdout}\n${outcome.stderr}`;
    if (combinedOutput.includes(AgyModelListUtil.SIGN_IN_TEXT)) {
      throw new AgySessionRequiredError(undefined);
    }
    const processFailure = AgyOutcomeUtil.findProcessFailure(outcome, timeoutMs, secrets);
    if (processFailure !== undefined) {
      throw processFailure;
    }
    const models = AgyModelListUtil.parse(outcome.stdout);
    if (models.length === 0) {
      throw new AgyOutputError("agy models listed no model with an id");
    }
    return models;
  }

  static parse(stdout: string): AgyModel[] {
    return stdout
      .split(AgyModelListUtil.LINE_SEPARATOR)
      .filter((line) => line.includes(AgyModelListUtil.COLUMN_SEPARATOR))
      .flatMap((line) => AgyModelListUtil.parseRow(line));
  }

  static parseRow(line: string): AgyModel[] {
    const separatorIndex = line.indexOf(AgyModelListUtil.COLUMN_SEPARATOR);
    const id = line.slice(0, separatorIndex).trim();
    if (id === "") {
      return [];
    }
    const label = line.slice(separatorIndex + AgyModelListUtil.COLUMN_SEPARATOR.length).trim();
    return [{ id, label }];
  }
}
