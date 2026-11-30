/**
 * k9o-mixpanel — plain (uncredentialed) egress for ingestion.
 *
 * The Mixpanel project token is a public-by-design ingestion identifier, not a
 * credential, so ingestion does not go
 * through the authenticated-send seam. It goes out through the platform's plain egress
 * (`k9o.fetch`) to the two hosts this package's manifest grants. The platform refuses any other
 * host, an internal host, an IP literal, and a credential header or token-named query parameter.
 *
 * Kept apart from outbound.ts so that file stays free of the SDK import and of any network call.
 */

import { createExtensionClient } from "@k9o/extension-runtime";

/** The shape of `k9o.fetch`, narrowed to what ingestion sends. Tests inject their own. */
export type EgressFetch = (
  url: string,
  init: { method: string; headers: Record<string, string>; body?: string },
) => Promise<Response>;

/** Production default: the platform's egress proxy. The client is built per call (it reads the sandbox context). */
export const platformEgress: EgressFetch = (url, init) => createExtensionClient().fetch(url, init);
