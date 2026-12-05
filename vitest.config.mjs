import { readdirSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { defineConfig } from "vitest/config";

// Why: the harness scripts have no workspace of their own, so they get an inline project; every app and package is an inline project too, because a project given as a glob does not inherit the setup and env of this file.
const MINUTE_MS = 60_000;
const WORKSPACE_FOLDERS = ["apps", "packages"];
const UNIT_SETUP = fileURLToPath(new URL("scripts/unit-setup.mjs", import.meta.url));
const workspaceProjects = WORKSPACE_FOLDERS.flatMap((folder) => readdirSync(folder, { withFileTypes: true })
  .filter((entry) => entry.isDirectory())
  .map((entry) => ({ root: `${folder}/${entry.name}`, test: { name: `${folder}/${entry.name}` } })));

export default defineConfig({
  test: {
    // Why: TZ is set through the test env, not in the setup file, so the code under test and the setup never read process.env (lint local/no-process-env).
    env: { TZ: "UTC" },
    // Why: a fetch that reaches a real host would make the unit suite depend on the network; scripts/unit-setup.mjs allows loopback only.
    setupFiles: [UNIT_SETUP],
    // Why: the packages start empty and gain tests one issue at a time; an empty project is not a failure.
    passWithNoTests: true,
    projects: [
      ...workspaceProjects,
      {
        test: {
          name: "scripts",
          include: ["scripts/*.test.mjs", "lint-staged.config.test.mjs"],
          testTimeout: MINUTE_MS,
          hookTimeout: MINUTE_MS,
        },
      },
    ],
  },
});
