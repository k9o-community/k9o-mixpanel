// The payload for the function `people_set` ($set on a people profile), and the handling of its result.
// The gateway supplies the way to invoke the function. This file shows the payload and the result only.

type PeopleSetPayload = {
  projectToken: string; // 8 to 64 letters and digits
  distinctId: string; // not empty
  properties: Record<string, unknown>; // sent as $set, not checked
};

type MixpanelResponse = { ok: boolean; raw: string };

const payload: PeopleSetPayload = {
  projectToken: process.env["MIXPANEL_PROJECT_TOKEN"] ?? "",
  distinctId: "<distinct-id>",
  properties: { name: "<display-name>", plan: "<plan-name>" },
};

function interpret(result: MixpanelResponse): void {
  if (!result.ok) {
    console.error("Mixpanel did not accept the profile update:", result.raw);
  }
}

console.log(JSON.stringify(payload));
export { interpret };
