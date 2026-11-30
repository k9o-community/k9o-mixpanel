# Mixpanel usage guide

Tasks in the order you do them. For orientation, see the [README](README.md); for every field and error, see the [API reference](api-reference.md). Placeholders are listed in the README.

For: integrators and operators.

## Contents

1. [Send an event](#1-send-an-event)
2. [Read the result and handle a refusal](#2-read-the-result-and-handle-a-refusal)
3. [Update a people profile](#3-update-a-people-profile)
4. [Increment a profile counter](#4-increment-a-profile-counter)
5. [Change the Mixpanel project token](#5-change-the-mixpanel-project-token)
6. [Stop it and remove it](#6-stop-it-and-remove-it)
7. [Follow the data end to end](#7-follow-the-data-end-to-end)

## 1. Send an event

**Goal**: Get one named event into a Mixpanel project.

**Before you start**:

- The extension is installed in the project.
- You have the Mixpanel project token of the project that receives the event: 8 to 64 letters and digits. Keep it in your own environment, for example in `MIXPANEL_PROJECT_TOKEN`. The extension has no field for it and no Vault secret.
- The project's egress allows `api.mixpanel.com`.
- No snippet belongs to this task. Calling a declared function needs a gateway and an install, and the gateway supplies the way to invoke it.

**Steps**:

1. Build the payload for the function `track_event`: `projectToken`, `event`, `distinctId`, and optionally `properties` (an object) and `time` (seconds since the Unix epoch). Do not put a `region` in it, and do not put a `token` key in `properties`.
2. Invoke the function `track_event` with that payload, the way your gateway gives for a declared function.
3. Read the answer. It is `{ "ok": true, "raw": "1" }` when Mixpanel accepted the event.

**Check**: In the Mixpanel project that owns the token, the event appears under `<event-name>` for `<distinct-id>`. Mixpanel shows it on its own schedule; the extension does not read it back.

**When it goes wrong**:

- `MIXPANEL_VALIDATION_ERROR`: the payload was refused and nothing was sent. The message names the field. See [API reference section 7](api-reference.md#7-errors).
- `MIXPANEL_EGRESS_FAILED`: allow `api.mixpanel.com` for the project and call again.
- `ok: false` with a `raw` body: Mixpanel did not accept the event. Check the token.

**Next**: handle the result in code (task 2).

## 2. Read the result and handle a refusal

**Goal**: Tell an accepted event from a Mixpanel refusal and from a refused payload.

**Before you start**: Task 1 describes the payload. A call has two kinds of outcome: a result with `ok` (Mixpanel answered), and an error with a code (the extension refused or could not send).

**Steps**:

1. Build the payload from the snippet. It reads the token from the environment.
2. Pass the function's result to `interpret`, and a raised error to `interpretError`.

`snippets/illustrative/track-event.ts`

Illustrative: shows the shape of the call. Replace the placeholders for your project.

```ts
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
```

**Check**: `interpret` logs nothing but the accepted line when `ok` is `true`. When Mixpanel refuses, `ok` is `false` and `raw` holds Mixpanel's body. `ok: false` is a result, not an error, so wrap the call for both outcomes.

**When it goes wrong**:

- `ok` is `false` and `raw` is `0`: Mixpanel answered 200 and did not accept the payload.
- A `MIXPANEL_VALIDATION_ERROR` with the message about `region`: remove the `region` field. Every call goes to the US host.

**Next**: update a profile (task 3).

## 3. Update a people profile

**Goal**: Set properties on the Mixpanel people profile of one distinct id.

**Before you start**: The same as task 1. The profile is created in Mixpanel when `$set` reaches an id that has none; that is Mixpanel's behaviour.

**Steps**:

1. Build the payload for `people_set` from the snippet: `projectToken`, `distinctId`, `properties`.
2. Invoke the function `people_set` with it.

`snippets/illustrative/people-set.ts`

Illustrative: shows the shape of the call. Replace the placeholders for your project.

```ts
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
```

**Check**: The profile of `<distinct-id>` in Mixpanel shows the properties. The result is `{ "ok": true, "raw": "1" }`.

**When it goes wrong**:

- `MIXPANEL_VALIDATION_ERROR`: `distinctId` is blank, `projectToken` is invalid or the payload has `region`.
- `ok: false`: Mixpanel did not accept the update. Read `raw`.

**Next**: increment a counter (task 4).

## 4. Increment a profile counter

**Goal**: Add to numeric counters on a people profile.

**Before you start**: The same as task 3. Every value in `properties` is a finite number.

**Steps**:

1. Build the payload for `people_increment` from the snippet. Always send `properties`.
2. Invoke the function `people_increment` with it. Each call adds again; a repeated call counts twice.

`snippets/illustrative/people-increment.ts`

Illustrative: shows the shape of the call. Replace the placeholders for your project.

```ts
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
```

**Check**: The counter on the profile is higher by the amount you sent.

**When it goes wrong**:

- `MIXPANEL_VALIDATION_ERROR` with `must be a finite number`: a value is a string, `NaN` or infinite. Send numbers.
- An error with no `MIXPANEL_*` code: `properties` was absent. Send it.

**Next**: change the token (task 5).

## 5. Change the Mixpanel project token

**Goal**: Send to a different Mixpanel project, or after you rotate the token.

**Before you start**: You hold the new token.

**Steps**:

1. Replace the value your caller reads, for example `MIXPANEL_PROJECT_TOKEN`.
2. Send the next call. The token travels in each call, so nothing in the extension changes.

**Check**: The next event appears in the Mixpanel project that owns the new token.

**When it goes wrong**:

- `ok: true` and nothing in the project you expect: the caller still reads the old token. The extension holds no token to update.

**Next**: stop and remove (task 6).

## 6. Stop it and remove it

**Goal**: Stop the extension sending and leave nothing behind.

**Steps**:

1. Stop the callers that invoke the three functions.
2. Uninstall the extension from the project.

**Check**: No further request reaches `api.mixpanel.com` from the project through this extension.

**Data removed**: The extension stores nothing, so nothing in the project needs removal. Events and profile properties already sent stay in Mixpanel. Delete them in Mixpanel under your own retention policy.

## 7. Follow the data end to end

**What arrives**: A payload from a caller: the token, an event name or a profile, a distinct id, properties.

**Where it is stored**: Nowhere in the project. The extension has no table and writes no audit event.

**What leaves**: One HTTPS `POST` per call to `api.mixpanel.com`, path `/track` or `/engage`, with a form field `data` that holds the base64 of a JSON body. The token is inside that body. The URL carries no query string.

**What comes back**: Mixpanel's status and body. The extension returns `ok` (2xx and body `1`) and the body as `raw`.
