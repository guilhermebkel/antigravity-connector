import type { AgyModel } from "@antigravity-connector/agy/Protocols/AgyModelListProtocol.ts";

export type AgySessionCheckKind = "connected" | "login_required" | "unavailable";

export type AgySessionCheckResult = {
  kind: AgySessionCheckKind;
  loginUrl?: string;
  reason?: string;
  models?: AgyModel[];
};

export interface AgySessionCheckPort { check(): Promise<AgySessionCheckResult> }
