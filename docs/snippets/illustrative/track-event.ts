// The payload for the function `track_event`, and the handling of its result.
// The gateway supplies the way to invoke the function. This file shows the payload and the result only.

type TrackEventPayload = {
  projectToken: string; // 8 to 64 letters and digits; the Mixpanel project token
  event: string; // not empty
  distinctId: string; // not empty
  properties?: Record<string, unknown>; // must not contain a key named "token"
  time?: number; // seconds since the Unix epoch; defaults to the time of the call
};

type MixpanelResponse = { ok: boolean; raw: string };

const payload: TrackEventPayload = {
  projectToken: process.env["MIXPANEL_PROJECT_TOKEN"] ?? "",
  event: "<event-name>",
  distinctId: "<distinct-id>",
  properties: { plan: "<plan-name>" },
};

function interpret(result: MixpanelResponse): void {
  if (result.ok) {
    console.log("Mixpanel accepted the event.");
  } else {
    // ok is false when Mixpanel answered with a non-2xx status or a body other than 1.
    console.error("Mixpanel did not accept the event:", result.raw);
  }
}

// A refusal arrives as an error with a code.
function interpretError(error: { code?: string; message?: string }): void {
  if (error.code === "MIXPANEL_VALIDATION_ERROR") {
    console.error("The payload was refused, nothing was sent:", error.message);
  } else if (error.code === "MIXPANEL_EGRESS_FAILED") {
    console.error("The platform could not send to the ingestion host:", error.message);
  } else {
    console.error(error.code, error.message);
  }
}

console.log(JSON.stringify(payload));
export { interpret, interpretError };
