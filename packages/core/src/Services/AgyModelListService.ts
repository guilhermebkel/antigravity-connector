import type { AgyModel, AgyModelListPort } from "@antigravity-connector/agy";
import { ModelCatalogueUtil, RedactUtil } from "@antigravity-connector/protocol";
import type { LogContext, LogFieldToValue, LogLevel, LogSink } from "@antigravity-connector/core/Protocols/LogProtocol.ts";
import type { QueueService } from "@antigravity-connector/core/Services/QueueService.ts";
import { LogUtil } from "@antigravity-connector/core/Utils/LogUtil.ts";
import { ModelStalenessUtil, type ModelStalenessReport } from "@antigravity-connector/core/Utils/ModelStalenessUtil.ts";

export type AgyModelListServiceOptions = {
  port: AgyModelListPort;
  queue: QueueService;
  timeoutMs: number;
  clock: () => number;
  logSink: LogSink;
  secrets: readonly string[];
};

export type AgyModelListSnapshot = {
  ids: ReadonlySet<string>;
  fetchedAtMs: number;
};

export class AgyModelListService {
  static readonly HOUR_MS = 3600000;

  static readonly REFRESH_HOURS = 6;

  static readonly REFRESH_INTERVAL_MS = AgyModelListService.REFRESH_HOURS * AgyModelListService.HOUR_MS;

  static readonly REFRESH_FAILED_EVENT = "model.list.failed";

  static readonly STALE_EVENT = "model.catalogue.stale";

  static readonly UNKNOWN_REASON = "unknown";

  private readonly port: AgyModelListPort;

  private readonly queue: QueueService;

  private readonly timeoutMs: number;

  private readonly clock: () => number;

  private readonly logSink: LogSink;

  private readonly secrets: readonly string[];

  private snapshot: AgyModelListSnapshot | undefined = undefined;

  private staleKey: string | undefined = undefined;

  private timer: ReturnType<typeof setInterval> | undefined = undefined;

  constructor(options: AgyModelListServiceOptions) {
    this.port = options.port;
    this.queue = options.queue;
    this.timeoutMs = options.timeoutMs;
    this.clock = options.clock;
    this.logSink = options.logSink;
    this.secrets = options.secrets;
  }

  async refresh(): Promise<void> {
    try {
      const models = await this.queue.run(() => this.port.list(this.timeoutMs));
      this.applyModels(models);
    } catch (error: unknown) {
      // Why: a failed refresh keeps the last list, so one failed `agy models` cannot empty the list the server checks against.
      this.write("warn", AgyModelListService.REFRESH_FAILED_EVENT, { reason: this.buildReason(error) });
    }
  }

  applyModels(models: readonly AgyModel[]): void {
    const ids = new Set(models.map((model) => model.id));
    this.snapshot = { ids, fetchedAtMs: this.clock() };
    this.reportStaleness(ids);
  }

  isKnown(modelSlug: string): boolean {
    return this.snapshot === undefined || this.snapshot.ids.has(modelSlug);
  }

  listAvailableModelIds(): string[] {
    return ModelCatalogueUtil.listModelIds().filter((modelId) => this.isModelIdAvailable(modelId));
  }

  startRefreshing(): void {
    if (this.timer !== undefined) {
      return;
    }
    this.timer = setInterval(() => {
      void this.refresh();
    }, AgyModelListService.REFRESH_INTERVAL_MS);
    this.timer.unref();
  }

  stop(): void {
    if (this.timer !== undefined) {
      clearInterval(this.timer);
      this.timer = undefined;
    }
  }

  private isModelIdAvailable(modelId: string): boolean {
    const snapshot = this.snapshot;
    return snapshot === undefined || ModelCatalogueUtil.listSlugsOf(modelId).some((slug) => snapshot.ids.has(slug));
  }

  private reportStaleness(liveIds: ReadonlySet<string>): void {
    const report = ModelStalenessUtil.buildReport(liveIds);
    // Why: the staleness is logged when it changes, not on every refresh, so a list that stays stale is one line.
    const reportKey = `${report.missingSlugs.join(",")}|${report.newFamilies.join(",")}`;
    if (reportKey === this.staleKey) {
      return;
    }
    this.staleKey = reportKey;
    if (ModelStalenessUtil.isStale(report)) {
      const level = ModelStalenessUtil.buildLogLevel(report);
      this.write(level, AgyModelListService.STALE_EVENT, this.buildStaleFields(report));
    }
  }

  private buildStaleFields(report: ModelStalenessReport): LogFieldToValue {
    const missingSlugs = report.missingSlugs.join(",");
    const newFamilies = report.newFamilies.join(",");
    return {
      missingSlugCount: report.missingSlugs.length,
      ...(missingSlugs === "" ? {} : { missingSlugs: RedactUtil.buildExcerpt(missingSlugs, this.secrets) }),
      ...(newFamilies === "" ? {} : { newFamilies: RedactUtil.buildExcerpt(newFamilies, this.secrets) }),
    };
  }

  private buildReason(error: unknown): string {
    const message = error instanceof Error ? error.message : AgyModelListService.UNKNOWN_REASON;
    return RedactUtil.buildExcerpt(message, this.secrets);
  }

  private write(level: LogLevel, event: string, metadata: LogFieldToValue): void {
    const context: LogContext = { now: new Date(this.clock()), sink: this.logSink, secrets: this.secrets };
    LogUtil.write({ level, event, metadata }, context);
  }
}
