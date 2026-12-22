import type { AgySessionCheckPort } from "@antigravity-connector/agy";
import { AgySessionRequiredError } from "@antigravity-connector/agy";
import type { AgyModel } from "@antigravity-connector/agy";
import type { LogContext, LogEntry, LogSink } from "@antigravity-connector/core/Protocols/LogProtocol.ts";
import type { AgySessionKind, AgySessionStatus } from "@antigravity-connector/core/Protocols/AgySessionStatusProtocol.ts";
import { AgyUnavailableError } from "@antigravity-connector/core/Errors/AgyUnavailableError.ts";
import { LogUtil } from "@antigravity-connector/core/Utils/LogUtil.ts";

export type AgySessionOptions = {
  checkPort: AgySessionCheckPort;
  clock: () => number;
  minRecheckIntervalMs: number;
  logSink: LogSink;
  secrets: readonly string[];
  onModels?: (models: readonly AgyModel[]) => void;
};

export class AgySessionService {
  static readonly LOGIN_COMMAND = "GET /v1/auth, then POST /v1/auth with the code";

  static readonly LOGIN_MESSAGE = "agy is not logged in: GET /v1/auth gives the login link; POST the code to /v1/auth";

  static readonly UNKNOWN_REASON = "unknown";

  static readonly KIND_TO_REFUSAL: Readonly<Record<AgySessionKind, (status: AgySessionStatus) => Error>> = {
    login_required: (status) => new AgySessionRequiredError(status.loginUrl),
    unavailable: (status) => new AgyUnavailableError(status.reason ?? AgySessionService.UNKNOWN_REASON),
    connected: () => new AgyUnavailableError("the session has not been checked yet"),
    unchecked: () => new AgyUnavailableError("the session has not been checked yet"),
  };

  static readonly KIND_TO_LOG_ENTRY: Readonly<Record<AgySessionKind, (status: AgySessionStatus) => LogEntry>> = {
    login_required: (status) => ({
      level: "warn",
      event: "agy.login.required",
      metadata: {
        ...(status.loginUrl === undefined ? {} : { loginUrl: status.loginUrl }),
        command: AgySessionService.LOGIN_COMMAND,
        message: AgySessionService.LOGIN_MESSAGE,
      },
    }),
    unavailable: (status) => ({
      level: "warn",
      event: "agy.session.unavailable",
      metadata: { reason: status.reason ?? AgySessionService.UNKNOWN_REASON },
    }),
    connected: () => ({ level: "info", event: "agy.session.connected", metadata: {} }),
    unchecked: () => ({ level: "info", event: "agy.session.unchecked", metadata: {} }),
  };

  private readonly checkPort: AgySessionCheckPort;

  private readonly clock: () => number;

  private readonly minRecheckIntervalMs: number;

  private readonly logSink: LogSink;

  private readonly secrets: readonly string[];

  private readonly onModels: ((models: readonly AgyModel[]) => void) | undefined;

  private status: AgySessionStatus = { kind: "unchecked" };

  private lastCheckAtMs: number | undefined = undefined;

  constructor(options: AgySessionOptions) {
    this.checkPort = options.checkPort;
    this.clock = options.clock;
    this.minRecheckIntervalMs = options.minRecheckIntervalMs;
    this.logSink = options.logSink;
    this.secrets = options.secrets;
    this.onModels = options.onModels;
  }

  getStatus(): AgySessionStatus {
    return this.status;
  }

  async check(): Promise<AgySessionStatus> {
    const result = await this.checkPort.check();
    this.lastCheckAtMs = this.clock();
    if (result.models !== undefined) {
      this.onModels?.(result.models);
    }
    this.applyStatus(result);
    return this.status;
  }

  async ensureConnected(): Promise<void> {
    if (this.isConnected()) {
      return;
    }
    if (this.canRecheck()) {
      await this.check();
    }
    if (this.isConnected()) {
      return;
    }
    throw AgySessionService.KIND_TO_REFUSAL[this.status.kind](this.status);
  }

  assertNotKnownDown(): void {
    if (this.isConnected() || this.canRecheck()) {
      return;
    }
    throw AgySessionService.KIND_TO_REFUSAL[this.status.kind](this.status);
  }

  reportSessionRequired(loginUrl: string | undefined): void {
    if (loginUrl === undefined) {
      this.applyStatus({ kind: "unavailable", reason: "agy asked to log in without a login URL" });
      return;
    }
    if (this.status.kind === "login_required" && this.status.loginUrl === loginUrl) {
      return;
    }
    this.applyStatus({ kind: "login_required", loginUrl });
  }

  private isConnected(): boolean {
    return this.status.kind === "connected";
  }

  private canRecheck(): boolean {
    if (this.lastCheckAtMs === undefined) {
      return true;
    }
    return this.clock() - this.lastCheckAtMs >= this.minRecheckIntervalMs;
  }

  private applyStatus(status: AgySessionStatus): void {
    this.status = status;
    const entry = AgySessionService.KIND_TO_LOG_ENTRY[status.kind](status);
    LogUtil.write(entry, this.buildContext());
  }

  private buildContext(): LogContext {
    return { now: new Date(this.clock()), secrets: this.secrets, sink: this.logSink };
  }
}
