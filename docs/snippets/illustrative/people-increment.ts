// The payload for the function `people_increment` ($add on a people profile), and the handling of its result.
// The gateway supplies the way to invoke the function. This file shows the payload and the result only.

type PeopleIncrementPayload = {
  projectToken: string; // 8 to 64 letters and digits
  distinctId: string; // not empty
  properties: Record<string, number>; // every value a finite number; sent as $add
};

type MixpanelResponse = { ok: boolean; raw: string };

const payload: PeopleIncrementPayload = {
  projectToken: process.env["MIXPANEL_PROJECT_TOKEN"] ?? "",
  distinctId: "<distinct-id>",
  properties: { logins: 1 },
};

function interpretError(error: { code?: string; message?: string }): void {
  if (error.code === "MIXPANEL_VALIDATION_ERROR") {
    // For example: a value that is not a finite number, or a missing distinctId. Nothing was sent.
    console.error(error.message);
  }
}

function interpret(result: MixpanelResponse): void {
  if (!result.ok) {
    console.error("Mixpanel did not accept the increment:", result.raw);
  }
}

console.log(JSON.stringify(payload));
export { interpret, interpretError };
