import Fastify, { type FastifyInstance } from "fastify";
import { afterEach, describe, expect, it } from "vitest";
import type { ModelList } from "@antigravity-connector/protocol";
import { AgyModelListService, QueueService } from "@antigravity-connector/core";
import { ModelsRoute } from "@antigravity-connector/api/Routes/ModelsRoute.ts";

const CLOCK_MS = 1700000000000;
const TIMEOUT_MS = 1000;

let app: FastifyInstance | undefined = undefined;

const buildModelList = (): AgyModelListService => new AgyModelListService({
  port: { list: () => Promise.reject(new Error("the live list is not read in this test")) },
  queue: new QueueService({ maxWaitMs: TIMEOUT_MS, concurrency: 1 }),
  timeoutMs: TIMEOUT_MS,
  clock: () => CLOCK_MS,
  logSink: () => undefined,
  secrets: [],
});

const buildApp = async (modelIdSource: { listAvailableModelIds(): readonly string[] }): Promise<FastifyInstance> => {
  const server = Fastify();
  ModelsRoute.register(server, () => CLOCK_MS, modelIdSource);
  await server.ready();
  app = server;
  return server;
};

const readIds = (body: string): string[] => (JSON.parse(body) as ModelList).data.map((model) => model.id);

afterEach(async () => {
  await app?.close();
  app = undefined;
});

describe("GET /v1/models", () => {
  it("lists only the model ids that the live list has a slug for", async () => {
    const modelList = buildModelList();
    modelList.applyModels([
      { id: "gemini-4-neon-low", label: "Gemini Neon (Low)" },
      { id: "gemini-4-hydrogen-high", label: "Gemini Hydrogen (High)" },
    ]);
    const server = await buildApp(modelList);

    const response = await server.inject({ method: "GET", url: "/v1/models" });

    expect(response.statusCode).toBe(200);
    expect(readIds(response.body)).toStrictEqual(["gemini-4-neon", "gemini-4-hydrogen"]);
  });

  it("lists every catalogue id before the live list is known", async () => {
    const server = await buildApp(buildModelList());

    const response = await server.inject({ method: "GET", url: "/v1/models" });

    expect(readIds(response.body)).toStrictEqual(["gemini-4-neon", "gemini-4-hydrogen", "gemini-4-carbon"]);
  });
});
