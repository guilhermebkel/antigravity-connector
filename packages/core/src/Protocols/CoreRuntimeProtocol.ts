import type { AgyRunService } from "@antigravity-connector/core/Services/AgyRunService.ts";
import type { AgySessionService } from "@antigravity-connector/core/Services/AgySessionService.ts";
import type { AgyUsageService } from "@antigravity-connector/core/Services/AgyUsageService.ts";
import type { ImageRunService } from "@antigravity-connector/core/Services/ImageRunService.ts";
import type { AgyLoginService } from "@antigravity-connector/core/Services/AgyLoginService.ts";
import type { AgyModelListService } from "@antigravity-connector/core/Services/AgyModelListService.ts";

export type CoreRuntime = {
  runService: AgyRunService;
  sessionService: AgySessionService;
  loginService: AgyLoginService;
  imageService: ImageRunService;
  usageService: AgyUsageService;
  modelListService: AgyModelListService;
  stopRunningCalls: () => void;
  checkSession: () => Promise<void>;
};
