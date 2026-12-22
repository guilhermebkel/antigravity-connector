import { afterEach, describe, expect, it, vi } from "vitest";
import type { AgyModel, AgyModelListPort } from "@antigravity-connector/agy";
import { AgyModelListService } from "@antigravity-connector/core/Services/AgyModelListService.ts";
import { QueueService } from "@antigravity-connector/core/Services/QueueService.ts";

const CLOCK_MS = 1700000000000;
const NEON_LOW = "gemini-4-neon-low";
const HYDROGEN_LOW = "gemini-4-hydrogen-low";
const HYDROGEN_HIGH = "gemini-4-hydrogen-high";
const CARBON_LOW = "gemini-4-carbon-low";
const HELIUM_LOW = "gemini-helium-low";
const HELIUM_FAMILY = "gemini-helium";
const FAMILY_IDS = ["gemini-4-neon", "gemini-4-hydrogen", "gemini-4-carbon"];
const CLOCK_ISO = "2023-11-14T22:13:20.000Z";
const TIMEOUT_MS = 20000;
const SIX_HOURS_MS = 21600000;
const ALL_SLUGS = [
  NEON_LOW,
  "gemini-4-neon-medium",
  "gemini-4-neon-high",
  HYDROGEN_LOW,
  "gemini-4-hydrogen-medium",
  HYDROGEN_HIGH,
  CARBON_LOW,
  "gemini-4-carbon-medium",
  "gemini-4-carbon-high",
];

type ScriptedPort = {
  port: AgyModelListPort;
  calls: () => number;
  setNext: (outcome: AgyModel[] | Error) => void;
};

const buildModels = (ids: readonly string[]): AgyModel[] => ids.map((id) => ({ id, label: id }));

const buildScriptedPort = (initial: AgyModel[] | Error): ScriptedPort => {
  const state: {
    next: AgyModel[] | Error;
    count: number;
  } = {
    next: initial,
    count: 0,
  };
  return {
    port: {
      list: () => {
        state.count += 1;
        return state.next instanceof Error ? Promise.reject(state.next) : Promise.resolve(state.next);
      },
    },
    calls: () => state.count,
    setNext: (outcome) => {
      state.next = outcome;
    },
  };
};

const buildService = (scripted: ScriptedPort, lines: string[]): AgyModelListService => new AgyModelListService({
  port: scripted.port,
  queue: new QueueService({ maxWaitMs: TIMEOUT_MS, concurrency: 1 }),
  timeoutMs: TIMEOUT_MS,
  clock: () => CLOCK_MS,
  logSink: (line) => lines.push(line),
  secrets: [],
});

afterEach(() => {
  vi.useRealTimers();
});

describe("AgyModelListService before any list", () => {
  it("knows every catalogue slug and lists every model id until agy has answered", () => {
    const service = buildService(buildScriptedPort([]), []);

    expect(service.isKnown(CARBON_LOW)).toBe(true);
    expect(service.isKnown("gemini-9-ultra-low")).toBe(true);
    expect(service.listAvailableModelIds()).toStrictEqual(FAMILY_IDS);
  });
});

describe("AgyModelListService.refresh", () => {
  it("checks slugs against the list agy returned and lists only the ids with a live slug", async () => {
    const scripted = buildScriptedPort(buildModels([NEON_LOW, HYDROGEN_HIGH]));
    const service = buildService(scripted, []);

    await service.refresh();

    expect(service.isKnown(NEON_LOW)).toBe(true);
    expect(service.isKnown(CARBON_LOW)).toBe(false);
    expect(service.listAvailableModelIds()).toStrictEqual(["gemini-4-neon", "gemini-4-hydrogen"]);
  });

  it("keeps the last list and logs a warning when agy cannot list its models", async () => {
    const scripted = buildScriptedPort(buildModels(ALL_SLUGS));
    const lines: string[] = [];
    const service = buildService(scripted, lines);
    await service.refresh();
    scripted.setNext(new Error("agy models did not finish"));

    await service.refresh();

    expect(service.listAvailableModelIds()).toStrictEqual(FAMILY_IDS);
    expect(service.isKnown(CARBON_LOW)).toBe(true);
    expect(lines.map((line) => JSON.parse(line) as unknown)).toStrictEqual([
      { time: CLOCK_ISO, level: "warn", event: "model.list.failed", reason: "agy models did not finish" },
    ]);
  });
});

describe("AgyModelListService staleness log", () => {
  it("logs the missing slug and the new family once when the list first shows them", () => {
    const lines: string[] = [];
    const service = buildService(buildScriptedPort([]), lines);
    const live = [...ALL_SLUGS.filter((slug) => slug !== CARBON_LOW), HELIUM_LOW];

    service.applyModels(buildModels(live));

    expect(lines.map((line) => JSON.parse(line) as unknown)).toStrictEqual([
      {
        time: CLOCK_ISO,
        level: "warn",
        event: AgyModelListService.STALE_EVENT,
        missingSlugCount: 1,
        missingSlugs: CARBON_LOW,
        newFamilies: HELIUM_FAMILY,
      },
    ]);
  });

  it("logs a new family alone at info, since no model the server offers is gone", () => {
    const lines: string[] = [];
    const service = buildService(buildScriptedPort([]), lines);

    service.applyModels(buildModels([...ALL_SLUGS, HELIUM_LOW]));

    expect(lines.map((line) => JSON.parse(line) as unknown)).toStrictEqual([
      {
        time: CLOCK_ISO,
        level: "info",
        event: AgyModelListService.STALE_EVENT,
        missingSlugCount: 0,
        newFamilies: HELIUM_FAMILY,
      },
    ]);
  });

  it("logs again at warn when a slug goes missing after the new family was logged at info", () => {
    const lines: string[] = [];
    const service = buildService(buildScriptedPort([]), lines);

    service.applyModels(buildModels([...ALL_SLUGS, HELIUM_LOW]));
    service.applyModels(buildModels([...ALL_SLUGS.filter((slug) => slug !== CARBON_LOW), HELIUM_LOW]));

    expect(lines.map((line) => JSON.parse(line) as unknown)).toStrictEqual([
      {
        time: CLOCK_ISO,
        level: "info",
        event: AgyModelListService.STALE_EVENT,
        missingSlugCount: 0,
        newFamilies: HELIUM_FAMILY,
      },
      {
        time: CLOCK_ISO,
        level: "warn",
        event: AgyModelListService.STALE_EVENT,
        missingSlugCount: 1,
        missingSlugs: CARBON_LOW,
        newFamilies: HELIUM_FAMILY,
      },
    ]);
  });

  it("does not log again while the same list stays stale", () => {
    const lines: string[] = [];
    const service = buildService(buildScriptedPort([]), lines);
    const live = buildModels(ALL_SLUGS.filter((slug) => slug !== CARBON_LOW));

    service.applyModels(live);
    service.applyModels(live);

    expect(lines).toHaveLength(1);
  });

  it("stays silent for a list that matches the catalogue", () => {
    const lines: string[] = [];
    const service = buildService(buildScriptedPort([]), lines);

    service.applyModels(buildModels(ALL_SLUGS));

    expect(service.listAvailableModelIds()).toStrictEqual(FAMILY_IDS);
    expect(lines).toStrictEqual([]);
  });
});

describe("AgyModelListService refresh timer", () => {
  it("refreshes every six hours until it is stopped", async () => {
    vi.useFakeTimers();
    const scripted = buildScriptedPort(buildModels(ALL_SLUGS));
    const service = buildService(scripted, []);

    service.startRefreshing();
    await vi.advanceTimersByTimeAsync(SIX_HOURS_MS);
    expect(scripted.calls()).toBe(1);

    service.stop();
    await vi.advanceTimersByTimeAsync(SIX_HOURS_MS);
    expect(scripted.calls()).toBe(1);
  });
});
