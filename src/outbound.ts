/**
 * k9o-mixpanel: outbound Mixpanel ingestion operations.
 *
 * No credential is involved. The project token is a public-by-design ingestion identifier
 * (not a credential, plain configuration), so the caller passes it per call and this
 * package never stores it. Each request goes out through an injected `EgressFetch` (production:
 * the platform's plain egress, src/egress.ts) to the ingestion host of the INSTALL's region
 * (src/settings.ts). Residency is install configuration: a `region` in a call is refused, because a
 * caller must not be able to send EU data to the US host.
 *
 * Mixpanel wants the token INSIDE the base64(JSON) `data` value: `properties.token` for /track and
 * `$token` for /engage. That is where it is written. The value travels as an
 * application/x-www-form-urlencoded POST body, never in the URL, so personal data stays out of logs.
 *
 * Operations: track (POST /track), peopleSet and peopleIncrement (POST /engage).
 */

import { ExtensionError, MixpanelErrorCode } from "./error.ts";
import { platformEgress, type EgressFetch } from "./egress.ts";
import { MIXPANEL_SETTINGS, type MixpanelSettings } from "./settings.ts";

export type { EgressFetch } from "./egress.ts";

// ---------------------------------------------------------------------------
// Hosts
// ---------------------------------------------------------------------------

export type MixpanelRegion = "us" | "eu";

/**
 * The ingestion host per data-residency region. A closed map: the install setting names a region, never a
 * host. These are the same hosts the manifest grants under `egress.fetch`.
 */
export const INGESTION_HOSTS: Readonly<Record<MixpanelRegion, string>> = Object.freeze({
  us: "api.mixpanel.com",
  eu: "api-eu.mixpanel.com",
});

// ---------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------

type Common = {
  /** The Mixpanel project token (public identifier). Supplied per call, never stored. */
  projectToken: string;
};

export type TrackOptions = Common & {
  event: string;
  distinctId: string;
  properties?: Record<string, unknown>;
  time?: number; // seconds since epoch
};

export type PeopleSetOptions = Common & {
  distinctId: string;
  properties: Record<string, unknown>;
};

export type PeopleIncrementOptions = Common & {
  distinctId: string;
  properties: Record<string, number>;
};

export type MixpanelResponse = { ok: boolean; raw: string };

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

/** Letters and digits only, so the token can never carry a separator into the query or the JSON. */
const PROJECT_TOKEN = /^[A-Za-z0-9]{8,64}$/;

function invalid(message: string): ExtensionError {
  return new ExtensionError(MixpanelErrorCode.VALIDATION_ERROR, message);
}

function requireCommon(op: string, opts: Common, settings: MixpanelSettings): { token: string; host: string } {
  if ("region" in (opts as object)) {
    throw invalid(`${op}: region is install configuration and must not be sent in the call.`);
  }
  if (typeof opts.projectToken !== "string" || !PROJECT_TOKEN.test(opts.projectToken)) {
    throw invalid(`${op}: projectToken is required (8-64 letters and digits).`);
  }
  if (!Object.prototype.hasOwnProperty.call(INGESTION_HOSTS, settings.region)) {
    throw invalid(`${op}: the install region setting must be "us" or "eu".`);
  }
  return { token: opts.projectToken, host: INGESTION_HOSTS[settings.region] };
}

/** base64(JSON) as Mixpanel's `data` parameter expects (standard alphabet, padded). */
function b64(payload: unknown): string {
  return Buffer.from(JSON.stringify(payload)).toString("base64");
}

async function ingest(
  egress: EgressFetch,
  host: string,
  path: "/track" | "/engage",
  payload: unknown,
): Promise<MixpanelResponse> {
  let res: Response;
  try {
    res = await egress(`https://${host}${path}`, {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({ data: b64(payload) }).toString(),
    });
  } catch (e) {
    // The request carries the token and the event payload: never echo it.
    throw new ExtensionError(
      MixpanelErrorCode.EGRESS_FAILED,
      `Mixpanel ingestion could not be sent: ${e instanceof Error ? e.name : "egress failure"}. ` +
        "The ingestion host must be allowed for this project.",
      { path, host },
    );
  }
  const raw = await res.text().catch(() => "");
  return { ok: res.status >= 200 && res.status < 300 && raw.trim() === "1", raw };
}

// ---------------------------------------------------------------------------
// Operations
// ---------------------------------------------------------------------------

/**
 * track: POST /track, form body data=base64({event, properties:{..., distinct_id, time, token}}).
 *
 * `properties` must not contain `token`: the token comes from `projectToken`, so a second one in
 * the property bag is ambiguous and is refused rather than passed on.
 */
export async function track(opts: TrackOptions, egress: EgressFetch = platformEgress, settings: MixpanelSettings = MIXPANEL_SETTINGS): Promise<MixpanelResponse> {
  if (!opts.event || opts.event.trim() === "") throw invalid("track: event is required.");
  if (!opts.distinctId || opts.distinctId.trim() === "") throw invalid("track: distinctId is required.");
  if (opts.properties && Object.prototype.hasOwnProperty.call(opts.properties, "token")) {
    throw invalid("track: properties must not contain 'token'; pass it as projectToken.");
  }
  const { token, host } = requireCommon("track", opts, settings);
  const event = {
    event: opts.event,
    properties: {
      ...(opts.properties ?? {}),
      distinct_id: opts.distinctId,
      time: opts.time ?? Math.floor(Date.now() / 1000),
      token,
    },
  };
  return ingest(egress, host, "/track", event);
}

/** peopleSet: POST /engage, form body data=base64({$token, $distinct_id, $set}). */
export async function peopleSet(opts: PeopleSetOptions, egress: EgressFetch = platformEgress, settings: MixpanelSettings = MIXPANEL_SETTINGS): Promise<MixpanelResponse> {
  if (!opts.distinctId || opts.distinctId.trim() === "") {
    throw invalid("peopleSet: distinctId is required.");
  }
  const { token, host } = requireCommon("peopleSet", opts, settings);
  return ingest(egress, host, "/engage", { $token: token, $distinct_id: opts.distinctId, $set: opts.properties });
}

/** peopleIncrement: POST /engage, form body data=base64({$token, $distinct_id, $add}). */
export async function peopleIncrement(
  opts: PeopleIncrementOptions,
  egress: EgressFetch = platformEgress,
  settings: MixpanelSettings = MIXPANEL_SETTINGS,
): Promise<MixpanelResponse> {
  if (!opts.distinctId || opts.distinctId.trim() === "") {
    throw invalid("peopleIncrement: distinctId is required.");
  }
  for (const [k, v] of Object.entries(opts.properties)) {
    if (typeof v !== "number" || !Number.isFinite(v)) {
      throw invalid(`peopleIncrement: property '${k}' must be a finite number (got ${typeof v}).`);
    }
  }
  const { token, host } = requireCommon("peopleIncrement", opts, settings);
  return ingest(egress, host, "/engage", { $token: token, $distinct_id: opts.distinctId, $add: opts.properties });
}
