import type { AgyModelListPort } from "@antigravity-connector/agy/Protocols/AgyModelListProtocol.ts";
import type {
  AgySessionCheckPort,
  AgySessionCheckResult,
} from "@antigravity-connector/agy/Protocols/AgySessionCheckProtocol.ts";
import { AgyFailedError } from "@antigravity-connector/agy/Errors/AgyFailedError.ts";
import { AgyOutputError } from "@antigravity-connector/agy/Errors/AgyOutputError.ts";
import { AgySessionRequiredError } from "@antigravity-connector/agy/Errors/AgySessionRequiredError.ts";
import { AgyTimeoutError } from "@antigravity-connector/agy/Errors/AgyTimeoutError.ts";

export type AgySessionCheckOptions = {
  modelList: AgyModelListPort;
  timeoutMs: number;
};

export class AgySessionCheckAdapter implements AgySessionCheckPort {
  static readonly LOGIN_URL_PREFIX = "https://accounts.google.com/";

  static readonly ENOENT_CODE = "ENOENT";

  static readonly NO_LOGIN_URL_REASON = "agy is not signed in: call GET /v1/auth to start the login";

  private readonly modelList: AgyModelListPort;

  private readonly timeoutMs: number;

  constructor(options: AgySessionCheckOptions) {
    this.modelList = options.modelList;
    this.timeoutMs = options.timeoutMs;
  }

  async check(): Promise<AgySessionCheckResult> {
    try {
      const models = await this.modelList.list(this.timeoutMs);
      return { kind: "connected", models };
    } catch (error: unknown) {
      return AgySessionCheckAdapter.buildResult(error, this.timeoutMs);
    }
  }

  static buildResult(error: unknown, timeoutMs: number): AgySessionCheckResult {
    if (error instanceof AgySessionRequiredError) {
      return AgySessionCheckAdapter.buildLoginResult(error.loginUrl);
    }
    if (error instanceof AgyTimeoutError) {
      return { kind: "unavailable", reason: `agy did not answer within ${timeoutMs} ms` };
    }
    if (error instanceof AgyOutputError || error instanceof AgyFailedError) {
      return { kind: "unavailable", reason: `agy answered unexpectedly: ${error.message}` };
    }
    if (AgySessionCheckAdapter.isMissingBinary(error)) {
      return { kind: "unavailable", reason: `agy binary not found: ${error.message}` };
    }
    const message = error instanceof Error ? error.message : "unknown error";
    return { kind: "unavailable", reason: `agy could not be run: ${message}` };
  }

  static buildLoginResult(loginUrl: string | undefined): AgySessionCheckResult {
    if (loginUrl === undefined) {
      return { kind: "unavailable", reason: AgySessionCheckAdapter.NO_LOGIN_URL_REASON };
    }
    const isExpectedHost = loginUrl.startsWith(AgySessionCheckAdapter.LOGIN_URL_PREFIX);
    if (!isExpectedHost) {
      return { kind: "unavailable", reason: "agy asked to log in without a login URL on the expected host" };
    }
    return { kind: "login_required", loginUrl };
  }

  static isMissingBinary(error: unknown): error is Error {
    return error instanceof Error && "code" in error && error.code === AgySessionCheckAdapter.ENOENT_CODE;
  }
}
