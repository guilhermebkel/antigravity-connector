import { existsSync } from "node:fs";

export const BUILD_HINT = "Run pnpm build first.";

export const assertBundleBuilt = (entry, exists = existsSync) => {
  if (!exists(entry)) {
    // Why: the harness starts the built bundle, so a missing bundle fails before any process is spawned, with the command that builds it.
    throw new Error(`The server bundle ${entry} does not exist. ${BUILD_HINT}`);
  }
};
