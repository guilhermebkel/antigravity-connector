import { describe, expect, it } from "vitest";
import { startServer, stopAllServers } from "./ServerProcess.mjs";

describe("starting the built server", () => {
  it("AC4: a server that is still running when the suite ends is stopped", async () => {
    const server = await startServer();
    expect(server.child.exitCode).toBeNull();
    await stopAllServers();
    expect(server.child.exitCode !== null || server.child.signalCode !== null).toBe(true);
  });
});
