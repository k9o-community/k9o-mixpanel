/**
 * k9o-mixpanel — Mixpanel event analytics connector (Pattern C).
 *
 * Operations (src/outbound.ts):
 *   - track(event, distinctId, properties)
 *   - peopleSet(distinctId, props): $set people profile properties
 *   - peopleIncrement(distinctId, props): $add numeric counters
 *
 * This package holds NO vendor credential and declares NO `requires`
 * entry. The Mixpanel project token is a public-by-design ingestion identifier, not a credential: each operation takes it per call and
 * writes it into the request itself (`properties.token` for /track, `$token` for /engage). Nothing
 * is stored. The operations send through the platform's plain egress to the ingestion host of the
 * US host, api.mixpanel.com. The dispatch context carries no project data region and the platform has no install-settings reader, so no install can select the EU host (api-eu.mixpanel.com); the manifest grants only the US host under `egress.fetch`, and the EU host is added back only once a platform-supplied region exists. No EU residency is claimed.
 * Install handling is retired.
 *
 * Not declared: the India residency host (api-in.mixpanel.com). The region type is "us" | "eu".
 *
 * Sandbox functions (src/background.ts): track_event, people_set, people_increment, one per operation above.
 *
 * No `hooks` declared: the validator refuses hooks without
 * surfaces.runtime_api.function, which this package does not have. The
 * enable/purge handlers it used to name had no implementation in src/.
 *
 */

import type { Manifest } from "@k9o/extension-manifest";
import { MANIFEST_VERSION_V2_LAUNCH } from "@k9o/extension-manifest";

type ListingExtension = {
  listing: {
    tagline: string;
    summary: string;
    description: string;
    appIconUrl?: string;
    bannerUrl?: string;
    previewUrls?: readonly string[];
    categories_secondary: readonly string[];
    keywords: readonly string[];
    // appIconUrl, bannerUrl and previewUrls are not declared: the validator requires an https:// URL and the
    // `/brand/extensions/mixpanel/...` paths are not one. Declare them with the real asset host once it exists.
  };
};

export const manifest: Manifest & ListingExtension = {
  manifest_version: MANIFEST_VERSION_V2_LAUNCH,
  slug: "mixpanel",
  name: "Mixpanel",
  version: "1.1.5",
  publisher: { name: "Kilimanjaro", url: "https://kilimanjaro.dev" },
  description:
    "Mixpanel event analytics in Pathmaker Workflows: track events + people profile updates. Events go to Mixpanel's US ingestion host (api.mixpanel.com).",
  permissions: [
    { domain: "egress",      action: "fetch", qualifier: ["api.mixpanel.com"] },
  ],
  surfaces: {
    console: null,
    runtime_api: { spec: "./openapi.yaml" },
    background_logic: {
      runtime_tier: "wasm",
      functions: [
        {
          name: "track_event",
          runtime: "bun",
          tier: "sandbox",
          entry_point: "src/background.ts",
          description: "Sends one named event with properties to Mixpanel's US ingestion host.",
        },
        {
          name: "people_set",
          runtime: "bun",
          tier: "sandbox",
          entry_point: "src/background.ts",
          description: "Sets people profile properties ($set) for one distinct id through Mixpanel's US ingestion host.",
        },
        {
          name: "people_increment",
          runtime: "bun",
          tier: "sandbox",
          entry_point: "src/background.ts",
          description: "Increments numeric people profile counters ($add) for one distinct id through Mixpanel's US ingestion host.",
        },
      ],
    },
  },
  attribution: { built_by: "Kilimanjaro", function_category: "analytics-bi" },
  listing: {
    tagline: "Mixpanel events in Workflows — track + people profile updates.",
    documentation_url: "https://github.com/k9o-community/k9o-mixpanel/docs/",
    summary: "Mixpanel from Workflows: track events, $set + $add people profile updates.",
    description: [
      "**Bring Mixpanel event analytics into Pathmaker Workflows.** Events go to Mixpanel's US ingestion host.",
      "",
      "- **track(event, distinctId, properties)** — emit named event with structured properties to your Mixpanel project",
      "- **peopleSet(distinctId, props)** — set people profile properties ($set operation)",
      "- **peopleIncrement(distinctId, props)** — increment numeric counters on people profiles ($add operation)",
      "- **Region** — every call goes to api.mixpanel.com. A `region` in a call is refused, so a caller cannot send events to another host",
      "",
      "Pattern C analytics-event. Sibling to k9o-segment for the customer-data-platform cluster. Useful for funnel + retention + cohort analytics downstream of Kilimanjaro Workflows.",
    ].join("\n"),
    categories_secondary: ["analytics", "event-analytics", "event-tracking"],
    keywords: ["mixpanel", "analytics", "event-analytics", "funnel", "retention"],
  },
};
