import type { FastifyInstance } from "fastify";
import { ModelCatalogueUtil } from "@antigravity-connector/protocol";
import { ImageQuotaService, ImageRunService, type AgyLoginService, type AgyRunService } from "@antigravity-connector/core";
import type { ModelIdSource } from "@antigravity-connector/api/Protocols/ModelIdSourceProtocol.ts";
import { AuthRoute } from "@antigravity-connector/api/Routes/AuthRoute.ts";
import { ChatCompletionRoute } from "@antigravity-connector/api/Routes/ChatCompletionRoute.ts";
import { ImagesRoute } from "@antigravity-connector/api/Routes/ImagesRoute.ts";
import { ModelsRoute } from "@antigravity-connector/api/Routes/ModelsRoute.ts";
import { ChatCompletionService } from "@antigravity-connector/api/Services/ChatCompletionService.ts";
import { ConversationRegistryService } from "@antigravity-connector/api/Services/ConversationRegistryService.ts";
import { ImageGenerationService } from "@antigravity-connector/api/Services/ImageGenerationService.ts";

export type ApiSetupOptions = {
  runService: AgyRunService;
  loginService: AgyLoginService;
  imageService?: ImageRunService;
  modelIdSource?: ModelIdSource;
  clock: () => number;
  keepAliveMs?: number;
};

export class ApiSetup {
  static readonly KEEP_ALIVE_MS = 15000;

  // Why: without a live list, every catalogue id is offered; the server then checks the live list when it runs a call.
  static readonly CATALOGUE_ONLY_SOURCE: ModelIdSource = {
    listAvailableModelIds: () => ModelCatalogueUtil.listModelIds(),
  };

  static register(app: FastifyInstance, options: ApiSetupOptions): void {
    const conversations = new ConversationRegistryService({ clock: options.clock });
    const service = new ChatCompletionService({
      runService: options.runService,
      clock: options.clock,
      conversations,
    });
    const imageService = new ImageGenerationService({
      imageService: options.imageService ?? new ImageRunService({
        runService: options.runService,
        quota: new ImageQuotaService({ clock: options.clock }),
      }),
      clock: options.clock,
    });
    ModelsRoute.register(app, options.clock, options.modelIdSource ?? ApiSetup.CATALOGUE_ONLY_SOURCE);
    ChatCompletionRoute.register(app, service, { keepAliveMs: options.keepAliveMs ?? ApiSetup.KEEP_ALIVE_MS });
    ImagesRoute.register(app, imageService);
    AuthRoute.register(app, options.loginService);
  }
}
