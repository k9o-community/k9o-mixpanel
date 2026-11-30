/**
 * k9o-mixpanel: install handling RETIRED.
 *
 * No extension holds a vendor credential, at install, at rest or at use. The
 * Mixpanel project token is a public ingestion identifier, not a credential;
 * it is a per-call parameter of each operation and is never stored. There is
 * nothing to install, so install refuses rather than accept and keep a value.
 *
 * What remains here is credential-free: the region/custody compatibility
 * check (a pure function of non-secret inputs).
 */

import { ExtensionError, MixpanelErrorCode } from "./error.ts";

import type { MixpanelRegion } from "./outbound.ts";
export type { MixpanelRegion } from "./outbound.ts";

/** Why every credential-handling entry point refuses. */
export const RETIRED_MESSAGE =
  "Mixpanel install is retired. The extension stores nothing: pass the project token on each call; the region is an install setting (ruling 2026-10-10/11).";

// Outbound operations (plain egress to the region's ingestion host).
export {
  track,
  peopleSet,
  peopleIncrement,
  INGESTION_HOSTS,
  type TrackOptions,
  type PeopleSetOptions,
  type PeopleIncrementOptions,
  type MixpanelResponse,
  type EgressFetch,
} from "./outbound.ts";
export { platformEgress } from "./egress.ts";
export { MIXPANEL_SETTINGS, type MixpanelSettings } from "./settings.ts";

/** Pure, non-secret: a region must match the project's data-custody zone. */
export function isRegionCompatibleWithCustody(custody: string, region: MixpanelRegion): boolean {
  const norm = custody.trim().toLowerCase();
  return (region === "us" && norm === "us") || (region === "eu" && norm === "eu");
}

/** Retired: refuses. See RETIRED_MESSAGE. */
export async function install(..._args: unknown[]): Promise<never> {
  throw new ExtensionError(MixpanelErrorCode.CREDENTIAL_BROKER_UNAVAILABLE, RETIRED_MESSAGE);
}

/** Retired: nothing is held, so there is nothing to clear. */
export function uninstall(): void {}
