/**
 * Effective install settings for mixpanel.
 *
 * The platform offers no install-settings reader to an extension yet, so the SPEC DEFAULT applies and no request value is read
 * (settings are never read from the request body; a caller must not decide the install's
 * configuration). Defaults are from the functional specification, section 14 (Feature flags).
 *
 * `region` is a fixed "us": the dispatch context carries no project data region and no install can set one, so the
 * package claims no EU residency. When the platform supplies the project's
 * region, `isRegionCompatibleWithCustody` (src/main.ts) refuses a call whose host region does not match it.
 */
import type { MixpanelRegion } from "./outbound.ts";

export interface MixpanelSettings {
  /** Mixpanel data residency region, which decides the ingestion host that receives events. Spec section 14 (`region`): "us". */
  readonly region: MixpanelRegion;
}

export const MIXPANEL_SETTINGS: MixpanelSettings = Object.freeze({
  region: "us",
});
