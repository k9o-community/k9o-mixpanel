/**
 * The sandbox function handlers for mixpanel, one per outbound operation in src/outbound.ts. Kept apart from
 * src/background.ts (which starts the invoke server on import) so tests can call them with a fake egress.
 *
 * No credential is involved: the project token is a per-call payload field, the region is the install setting (src/settings.ts), and ingestion goes out through the platform's
 * plain egress (`k9o.fetch`) to the two hosts the manifest grants. There is no role to bind and no authenticated sender.
 */
import {
  peopleIncrement,
  peopleSet,
  track,
  type EgressFetch,
  type MixpanelResponse,
  type PeopleIncrementOptions,
  type PeopleSetOptions,
  type TrackOptions,
} from "./outbound.ts";
import { MIXPANEL_SETTINGS, type MixpanelSettings } from "./settings.ts";

export type FunctionHandlers = {
  track_event(payload: unknown, egress: EgressFetch, settings?: MixpanelSettings): Promise<MixpanelResponse>;
  people_set(payload: unknown, egress: EgressFetch, settings?: MixpanelSettings): Promise<MixpanelResponse>;
  people_increment(payload: unknown, egress: EgressFetch, settings?: MixpanelSettings): Promise<MixpanelResponse>;
};

export const handlers: FunctionHandlers = {
  track_event: (payload, egress, settings = MIXPANEL_SETTINGS) => track((payload ?? {}) as TrackOptions, egress, settings),
  people_set: (payload, egress, settings = MIXPANEL_SETTINGS) => peopleSet((payload ?? {}) as PeopleSetOptions, egress, settings),
  people_increment: (payload, egress, settings = MIXPANEL_SETTINGS) => peopleIncrement((payload ?? {}) as PeopleIncrementOptions, egress, settings),
};
