# Mixpanel

The Mixpanel extension runs three sandbox functions that send one event, one people-profile `$set` or one people-profile `$add` to Mixpanel's US ingestion host, `api.mixpanel.com`. It connects to Mixpanel in one direction: the extension sends to Mixpanel and reads nothing back except the ingestion answer.

This page is for evaluators, integrators and operators. For tasks in order, read [usage-guide.md](usage-guide.md). For every function, field and error, read [api-reference.md](api-reference.md).

## Contents

1. [Quick start](#1-quick-start)
2. [What it does and does not do](#2-what-it-does-and-does-not-do)
3. [Requirements](#3-requirements)
4. [Install and configure](#4-install-and-configure)
5. [Troubleshooting](#5-troubleshooting)
6. [What it stores and where it sends data](#6-what-it-stores-and-where-it-sends-data)
7. [Limits](#7-limits)
8. [Placeholders](#8-placeholders)
9. [Where to go next](#9-where-to-go-next)

## 1. Quick start

The extension has no quick start that runs from a clean project, because every call needs a gateway, an installed extension and a Mixpanel project of your own.

You need:

1. The extension installed in a project.
2. Your Mixpanel project token, kept in your own environment, for example in `MIXPANEL_PROJECT_TOKEN`.
3. The project's egress allowing `api.mixpanel.com`.

The first task of the [usage guide](usage-guide.md) sends one event. The gateway supplies the address for invoking a declared function; the extension does not state it.

### Example

This builds the payload for the function `track_event` and reads its result. The gateway supplies the way to invoke the function. It is `snippets/illustrative/track-event.ts`.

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

For tasks in order, read the [usage guide](usage-guide.md). For ready-to-adapt code, see the [snippets](snippets/illustrative/).

## 2. What it does and does not do

It does:

- Declare three functions: `track_event`, `people_set` and `people_increment`. Each takes a JSON payload and returns `{ "ok": boolean, "raw": string }`.
- Send `track_event` to Mixpanel as `POST https://api.mixpanel.com/track`: one event with its properties, the distinct id, a time and the project token.
- Send `people_set` and `people_increment` to Mixpanel as `POST https://api.mixpanel.com/engage`, as `$set` and `$add` on one people profile.
- Take the Mixpanel project token in every call, and write it into the request. The extension stores it nowhere.
- Send every request to the US ingestion host. A call that carries a `region` field is refused with `MIXPANEL_VALIDATION_ERROR` and sends nothing.
- Report `ok: true` only when Mixpanel answers with a 2xx status and the body `1`.
- Return a Mixpanel refusal (a non-2xx status, or a body other than `1`) as `ok: false` with Mixpanel's body in `raw`. It does not throw for that.

It does not:

- Choose a region. The region is fixed at `us`. No install setting, no call field and no project setting changes it. The manifest grants the host `api-eu.mixpanel.com`, and no code path sends to it. The extension makes no EU data-residency claim.
- Hold a credential. The manifest declares no `requires` entry and no Vault secret. The project token is an identifier you pass in each call.
- Pull data from Mixpanel. It has no cohort sync, no export, no query and no read of any Mixpanel record.
- Stream events on its own. It sends nothing until a caller invokes one of the three functions. It subscribes to no Gate event, no webhook and no schedule.
- Send group (B2B company) profile updates, `$unset`, `$append`, `$set_once`, `$delete`, identity merges or alias calls. The three operations above are the whole surface.
- Send in bulk. Each call sends one event or one profile update. It does not call Mixpanel's `/import` endpoint.
- Retry. A failed send is reported once; the caller decides whether to call again.
- Create tables, write audit events, cache a result or keep any record of a call.
- Register a route. The manifest declares the prefix `/api/mixpanel`, `openapi.yaml` lists no paths, and the package registers no route handler. Only the three functions are callable.
- Show a Console page. The manifest declares no Console surface.
- Install or uninstall through a handler. The package's `install` function always refuses, and nothing registers it.

## 3. Requirements

| Need | Detail |
|---|---|
| Project | A project with the extension installed (version `1.1.1`). |
| Mixpanel project token | The token of the Mixpanel project that receives the data: 8 to 64 letters and digits. The caller supplies it in each call. |
| Egress | The platform's egress must allow `api.mixpanel.com` for the project. The manifest grants `api.mixpanel.com` and `api-eu.mixpanel.com` under `egress.fetch`. |
| Permissions | The manifest declares `documents.read` on `*`, `collections.read` on `*` and `egress.fetch` for the two hosts. The code reads no document and no collection. |
| Runtime | Three sandbox functions on the `bun` runtime, entry point `src/background.ts`. |
| Vault | No Vault secret. The extension declares none. |

## 4. Install and configure

The extension has one setting and it is fixed.

| Name | Type | Default | Allowed range | What changes when it is set |
|---|---|---|---|---|
| `region` | string | `us` | `us` only in effect | Nothing. The code reads no install setting and no request value. No install can change it. |

A `region` field in a call is refused. A `region` in an install setting is not read.

The project token is not a setting. Pass it as `projectToken` in each call.

## 5. Troubleshooting

| You see | Cause | Fix |
|---|---|---|
| `MIXPANEL_VALIDATION_ERROR`, message ends `region is install configuration and must not be sent in the call.` | The payload has a `region` field, even an empty one. | Remove `region`. Every call goes to the US host. |
| `MIXPANEL_VALIDATION_ERROR`, message `<op>: projectToken is required (8-64 letters and digits).` | `projectToken` is missing, is not a string, or has a character other than a letter or digit. | Pass the token as it appears in Mixpanel's project settings. |
| `MIXPANEL_VALIDATION_ERROR`, message `track: properties must not contain 'token'; pass it as projectToken.` | The `properties` object has a `token` key. | Remove it and pass `projectToken`. |
| `MIXPANEL_VALIDATION_ERROR`, message `... distinctId is required.` | `distinctId` is missing or blank. | Send a non-blank `distinctId`. |
| `MIXPANEL_VALIDATION_ERROR`, message `track: event is required.` | `event` is missing or blank. | Send a non-blank `event`. |
| `MIXPANEL_VALIDATION_ERROR`, message `peopleIncrement: property '<name>' must be a finite number (got <type>).` | A value in `properties` is not a finite number. | Send numbers only. |
| `MIXPANEL_EGRESS_FAILED` | The platform's egress refused the send or the request failed. The message names the failure kind and says the host must be allowed for the project. | Allow `api.mixpanel.com` for the project. Call again. |
| `ok: false` and `raw` is `0` | Mixpanel answered 200 with `0`: it did not accept the payload. | Check the token and the payload against Mixpanel's ingestion rules. |
| `ok: false` and `raw` holds a Mixpanel message | Mixpanel answered with a non-2xx status. | Read `raw`. The extension does not interpret it. |
| `ok: true` but the event is not in the Mixpanel project | The token belongs to a different Mixpanel project, or the project is in another region. | Use the token of the project that receives the data. The extension sends to the US host only. |
| Data for an EU Mixpanel project does not arrive | The extension cannot send to the EU host. | Use a US-region Mixpanel project. |
| An error that is not a `MIXPANEL_*` code from `people_increment` when `properties` is absent | The function reads `properties` as an object and fails before it validates. | Always send `properties` to `people_increment`. |

## 6. What it stores and where it sends data

**Stored.** The extension has no migration and creates no table. It writes no audit event, keeps no cache and sets no retention period, because it keeps nothing. The project token and the event data exist only inside the request that is sent.

**Sent.** Each call makes one HTTPS `POST` through the platform's egress to `api.mixpanel.com`.

| Path | Function | Body |
|---|---|---|
| `/track` | `track_event` | Form field `data`: base64 of JSON `{ event, properties }`. `properties` holds your properties, then `distinct_id`, `time` and `token`. |
| `/engage` | `people_set` | Form field `data`: base64 of JSON `{ $token, $distinct_id, $set }`. |
| `/engage` | `people_increment` | Form field `data`: base64 of JSON `{ $token, $distinct_id, $add }`. |

The content type is `application/x-www-form-urlencoded`. The URL carries no query string, so no event data and no token appear in the URL. The request carries no `Authorization` header. The platform's egress refuses any host the manifest does not grant, an internal host, an IP literal, and a credential header or token-named query parameter.

**Allow-list.** Allow `api.mixpanel.com` if your project restricts egress.

Mixpanel keeps what it receives under its own terms and retention. The extension does not delete from Mixpanel.

## 7. Limits

| Limit | Value |
|---|---|
| Project token | 8 to 64 characters, letters and digits only |
| Requests per call | 1 |
| Ingestion hosts used | 1 (`api.mixpanel.com`) |
| Rate limit, payload cap, timeout, retries | The extension sets none. |
| Increment values | Finite numbers only |

Limits that Mixpanel applies to its own ingestion are Mixpanel's, and the extension does not repeat them.

## 8. Placeholders

| Placeholder | Meaning |
|---|---|
| `<event-name>` | The name of the event to send, for example a name your analytics plan uses. |
| `<distinct-id>` | The Mixpanel distinct id of the person the event or profile belongs to. |
| `<plan-name>`, `<display-name>` | Example property values. |
| `MIXPANEL_PROJECT_TOKEN` | An environment variable name that holds your Mixpanel project token in the snippets. |

## 9. Where to go next

- [usage-guide.md](usage-guide.md): send an event, update a profile, increment a counter, read the result, handle a refusal, remove the extension.
- [api-reference.md](api-reference.md): the three functions, the settings, the errors and what the extension does not register.
- [snippets/illustrative](snippets/illustrative/): code for each function or route, with placeholders for your own values.
