import { tmpdir } from "node:os";
import type { RunKind } from "@antigravity-connector/protocol";
import { AgyCliAdapter, AgyLoginAdapter, AgySessionCheckAdapter, AgyUsageAdapter } from "@antigravity-connector/agy";
import type { EnvNameToValue, Env } from "@antigravity-connector/core/Protocols/EnvProtocol.ts";
import type { LogSink } from "@antigravity-connector/core/Protocols/LogProtocol.ts";
import type { CoreRuntime } from "@antigravity-connector/core/Protocols/CoreRuntimeProtocol.ts";
import { AgyRunService } from "@antigravity-connector/core/Services/AgyRunService.ts";
import { AgySessionService } from "@antigravity-connector/core/Services/AgySessionService.ts";
import { DailyLimitService } from "@antigravity-connector/core/Services/DailyLimitService.ts";
import { QueueService } from "@antigravity-connector/core/Services/QueueService.ts";
import { AgyUsageService } from "@antigravity-connector/core/Services/AgyUsageService.ts";
import { AgyLoginService } from "@antigravity-connector/core/Services/AgyLoginService.ts";
import { ImageQuotaService } from "@antigravity-connector/core/Services/ImageQuotaService.ts";
import { ImageRunService } from "@antigravity-connector/core/Services/ImageRunService.ts";
import { CallLogService } from "@antigravity-connector/core/Services/CallLogService.ts";
import { ModelNotFoundError } from "@antigravity-connector/core/Errors/ModelNotFoundError.ts";
import { ModelCatalogueUtil } from "@antigravity-connector/protocol";

export type RuntimeSetupOptions = {
  env: Env;
  parentEnv: EnvNameToValue;
  logSink: LogSink;
  clock: () => number;
};

export class RuntimeSetup {
  static readonly SESSION_RECHECK_INTERVAL_MS = 30000;

  static readonly SESSION_CHECK_MODEL_ID = "gemini-4-hydrogen";

  static readonly SESSION_CHECK_EFFORT = "low";

  static build(options: RuntimeSetupOptions): CoreRuntime {
    const { env } = options;
    const adapter = new AgyCliAdapter({
      binaryPath: env.AGY_BIN,
      tempRoot: tmpdir(),
      parentEnv: options.parentEnv,
      outputWatchTiming: { ...AgyCliAdapter.DEFAULT_OUTPUT_WATCH_TIMING, afterResultWaitMs: env.AGY_OUTPUT_WAIT_MS },
    });
    const sessionService = new AgySessionService({
      checkPort: RuntimeSetup.buildCheckAdapter(adapter, env),
      clock: options.clock,
      minRecheckIntervalMs: RuntimeSetup.SESSION_RECHECK_INTERVAL_MS,
      logSink: options.logSink,
      secrets: [env.API_KEY],
    });
    const queue = new QueueService({ maxWaitMs: env.QUEUE_MAX_WAIT_MS, concurrency: env.QUEUE_CONCURRENCY });
    const loginAdapter = new AgyLoginAdapter({
      binaryPath: env.AGY_BIN,
      tempRoot: tmpdir(),
      parentEnv: options.parentEnv,
      modelSlug: RuntimeSetup.buildCheckModelSlug(),
    });
    const loginService = new AgyLoginService({
      queue,
      sessionService,
      loginPort: loginAdapter,
      clock: options.clock,
      logSink: options.logSink,
      secrets: [env.API_KEY],
    });
    const callLog = new CallLogService({ dataDirectory: env.DATA_DIR });
    const limits = RuntimeSetup.buildLimits(env, options.clock);
    RuntimeSetup.seedLimits(callLog, limits, new Date(options.clock()));
    const runService = new AgyRunService({
      queue,
      limits,
      callLog,
      runner: adapter,
      session: sessionService,
      baseTimeoutMs: env.AGY_TIMEOUT_MS,
      clock: options.clock,
      logSink: options.logSink,
      secrets: [env.API_KEY],
    });
    const usageService = new AgyUsageService({
      session: sessionService,
      clock: options.clock,
      port: new AgyUsageAdapter({
        runner: adapter,
        modelSlug: RuntimeSetup.buildCheckModelSlug(),
        timeoutMs: env.AGY_TIMEOUT_MS,
      }),
    });
    // Why: one quota gate for both doors, so a quota answer on /v1 also refuses the MCP tools.
    const imageService = new ImageRunService({ runService, quota: new ImageQuotaService({ clock: options.clock }) });
    return {
      runService,
      sessionService,
      loginService,
      imageService,
      usageService,
      stopRunningCalls: () => {
        adapter.stopAll();
        loginAdapter.stop();
      },
      checkSession: async () => {
        await queue.run(() => sessionService.check());
      },
    };
  }

  static buildCheckAdapter(adapter: AgyCliAdapter, env: Env): AgySessionCheckAdapter {
    const modelSlug = RuntimeSetup.buildCheckModelSlug();
    return new AgySessionCheckAdapter({ modelSlug, runner: adapter, timeoutMs: env.AGY_TIMEOUT_MS });
  }

  static buildCheckModelSlug(): string {
    const modelSlug = ModelCatalogueUtil.resolveSlug(
      RuntimeSetup.SESSION_CHECK_MODEL_ID,
      RuntimeSetup.SESSION_CHECK_EFFORT,
    );
    if (modelSlug === undefined) {
      throw new ModelNotFoundError(RuntimeSetup.SESSION_CHECK_MODEL_ID);
    }
    return modelSlug;
  }

  static seedLimits(callLog: CallLogService, limits: DailyLimitService, now: Date): void {
    const retentionCutoffMs = now.getTime() - CallLogService.RETENTION_DAYS * CallLogService.MS_PER_DAY;
    callLog.removeBefore(new Date(retentionCutoffMs).toISOString());
    const startOfDayIso = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate())).toISOString();
    limits.seed(callLog.countKindsSince(startOfDayIso));
  }

  static buildLimits(env: Env, clock: () => number): DailyLimitService {
    const runKindToLimit: Record<RunKind, number> = {
      chat: env.DAILY_LIMIT_CHAT,
      search: env.DAILY_LIMIT_SEARCH,
      research: env.DAILY_LIMIT_RESEARCH,
      image: env.DAILY_LIMIT_IMAGE,
      browse: env.DAILY_LIMIT_BROWSE,
      media: env.DAILY_LIMIT_MEDIA,
    };
    return new DailyLimitService({ runKindToLimit, clock: () => new Date(clock()) });
  }
}
