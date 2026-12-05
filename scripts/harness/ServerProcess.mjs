import { spawn } from "node:child_process";
import { mkdtempSync, rmSync } from "node:fs";
import { createServer } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { env as inheritedEnv } from "node:process";
import { fileURLToPath } from "node:url";
import { assertBundleBuilt } from "./bundle-guard.mjs";

// Why: the harness starts the built bundle as a real process and passes only the env keys listed here (process.env is read in EnvUtil only).
export const FAKE_AGY_PATH = fileURLToPath(new URL("../../packages/agy/src/Testing/FakeAgy.mjs", import.meta.url));
export const DEFAULT_ENTRY = fileURLToPath(new URL("../../apps/server/dist/main.mjs", import.meta.url));
export const API_KEY = "e2e-api-key-0123456789abcdef";
const LOOPBACK_HOST = "127.0.0.1";
const DATA_DIRECTORY_PREFIX = join(tmpdir(), "acon-e2e-data-");
const HEALTH_POLL_MS = 100;
const HEALTH_ATTEMPTS = 150;
const HEALTH_REQUEST_MS = 1000;
const STOP_TIMEOUT_MS = 5000;
const START_ATTEMPTS = 5;
const ADDRESS_IN_USE = "EADDRINUSE";
const running = new Set();

export const findFreePort = () => new Promise((resolve, reject) => {
  const probe = createServer();
  probe.on("error", reject);
  probe.listen(0, LOOPBACK_HOST, () => {
    const { port } = probe.address();
    probe.close(() => resolve(port));
  });
});

const readExit = (child) => new Promise((resolve) => {
  child.once("exit", (code) => resolve(code));
});

const waitForHealth = async (baseUrl, child, readStderr) => {
  let lastProblem = "no answer";
  for (let attempt = 0; attempt < HEALTH_ATTEMPTS; attempt += 1) {
    if (child.exitCode !== null) {
      throw new Error(`the server exited with code ${child.exitCode} before /health answered:\n${readStderr()}`);
    }
    try {
      const response = await fetch(`${baseUrl}/health`, { signal: AbortSignal.timeout(HEALTH_REQUEST_MS) });
      if (response.ok) {
        return;
      }
      lastProblem = `status ${response.status}`;
    } catch (error) {
      // Why: the server answers only after it has started; a connection error means it is not up yet, and the last one is reported if it never is.
      lastProblem = error.message;
    }
    await new Promise((resolve) => {
      setTimeout(resolve, HEALTH_POLL_MS);
    });
  }
  throw new Error(`the server did not answer /health in time (${lastProblem}):\n${readStderr()}`);
};

const stopProcess = async (child, exited) => {
  if (child.exitCode !== null || child.signalCode !== null) {
    return;
  }
  child.kill("SIGTERM");
  // Why: a kill deadline, not a wait for a condition: the child gets STOP_TIMEOUT_MS to exit on SIGTERM before SIGKILL.
  const timer = setTimeout(() => {
    child.kill("SIGKILL");
  }, STOP_TIMEOUT_MS);
  await exited;
  clearTimeout(timer);
};

const startServerProcess = async ({ entry, port, env }) => {
  const dataDirectory = mkdtempSync(DATA_DIRECTORY_PREFIX);
  const child = spawn(process.execPath, [entry], {
    env: {
      API_KEY,
      PATH: inheritedEnv.PATH ?? "",
      HOME: inheritedEnv.HOME ?? "",
      HOST: LOOPBACK_HOST,
      PORT: String(port),
      AGY_BIN: FAKE_AGY_PATH,
      DATA_DIR: dataDirectory,
      ...env,
    },
    stdio: ["ignore", "pipe", "pipe"],
  });
  let stderr = "";
  child.stderr.setEncoding("utf8");
  child.stderr.on("data", (chunk) => {
    stderr += chunk;
  });
  const exited = readExit(child);
  const server = {
    child,
    port,
    baseUrl: `http://${LOOPBACK_HOST}:${port}`,
    readStderr: () => stderr,
    stop: async () => {
      await stopProcess(child, exited);
      running.delete(server);
      rmSync(dataDirectory, { recursive: true, force: true });
    },
  };
  running.add(server);
  try {
    await waitForHealth(server.baseUrl, child, () => stderr);
  } catch (error) {
    await server.stop();
    throw error;
  }
  return server;
};

export const startServer = async ({ entry = DEFAULT_ENTRY, env = {} } = {}) => {
  assertBundleBuilt(entry);
  for (let attempt = 1; ; attempt += 1) {
    const port = Number(env.PORT ?? (await findFreePort()));
    try {
      return await startServerProcess({ entry, port, env: { ...env, PORT: String(port) } });
    } catch (error) {
      // Why: the port is free when it is probed and taken before the server binds it, so another process can win that race; a new port is the fix only for that failure.
      const portWasTaken = error.message.includes(ADDRESS_IN_USE);
      if (!portWasTaken || env.PORT !== undefined || attempt >= START_ATTEMPTS) {
        throw error;
      }
    }
  }
};

export const stopAllServers = async () => {
  await Promise.all([...running].map((server) => server.stop()));
};
