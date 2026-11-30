# Mixpanel API reference

Everything the Mixpanel extension exposes. Checked against `manifest.ts`, `src/background.ts`, `src/functions.ts`, `src/outbound.ts`, `src/egress.ts`, `src/settings.ts`, `src/error.ts`, `src/main.ts`, `openapi.yaml` and the tests in `test/`. Extension version `1.1.1`. For orientation, see the [README](README.md).

## Contents

1. [Functions](#1-functions)
2. [Routes and webhooks](#2-routes-and-webhooks)
3. [Tables](#3-tables)
4. [Schedules](#4-schedules)
5. [Settings](#5-settings)
6. [Events the extension writes](#6-events-the-extension-writes)
7. [Errors](#7-errors)

## 1. Functions

The extension declares three functions, all with runtime `bun`, tier `sandbox` and entry point `src/background.ts`. The gateway supplies the address for invoking a declared function. The code names no role or scope that a caller needs, and the extension holds no credential: the platform sends through its plain egress.

All three take a JSON object as payload and return the same result:

| Field | Type | Notes |
|---|---|---|
| `ok` | boolean | `true` when Mixpanel answered with a status from 200 to 299 and a body that is `1` once whitespace is trimmed. |
| `raw` | string | Mixpanel's response body. An empty string when the body cannot be read. |

A Mixpanel answer that is not accepted comes back as `ok: false`, not as an error. A payload the extension refuses, and a send that fails, come back as an error (section 7).

The three functions share these rules:

- A payload with a `region` field is refused with `MIXPANEL_VALIDATION_ERROR` and nothing is sent. The test is on the presence of the key, so `region` with any value, or with no value, is refused.
- `projectToken` must be a string of 8 to 64 letters and digits.
- The host is `api.mixpanel.com`. Neither the payload nor any install setting changes it.
- The token is written inside the request body and never into the URL.
- No payload field other than the ones listed below is read.

### `track_event`

Sends one named event with properties to Mixpanel as `POST https://api.mixpanel.com/track`.

| | |
|---|---|
| Called by | any caller the gateway allows to invoke the function; the code checks no role |
| Needs | no credential and no Vault secret; acts in the project the call targets, through the platform's plain egress |
| Idempotent | no. Each call sends one event. Mixpanel's own de-duplication is Mixpanel's. |
| Limits | none set by the extension |

**Input**

| Field | Type | Required | Default | Notes |
|---|---|---|---|---|
| `projectToken` | string | yes | none | 8 to 64 letters and digits. Sent as `properties.token`. |
| `event` | string | yes | none | Not empty and not blank. |
| `distinctId` | string | yes | none | Not empty and not blank. Sent as `properties.distinct_id`. |
| `properties` | object | no | `{}` | Free-form. A key named `token` is refused. Keys named `distinct_id` and `time` are overwritten by the extension's values. |
| `time` | number | no | the time of the call, in whole seconds since the Unix epoch | Sent as `properties.time` and not checked. |

**Output**: the result above.

**Errors**

| Code | Status | When | What to do |
|---|---|---|---|
| `MIXPANEL_VALIDATION_ERROR` | set by the gateway | `event` or `distinctId` is blank, `properties` has a `token` key, the payload has `region`, or `projectToken` is invalid | Fix the payload. See section 7 for each message. |
| `MIXPANEL_EGRESS_FAILED` | set by the gateway | The send did not leave or the request failed | Allow `api.mixpanel.com` for the project and call again. |

**Example**: `snippets/illustrative/track-event.ts`

### `people_set`

Sets properties on one people profile with `$set`, as `POST https://api.mixpanel.com/engage`.

| | |
|---|---|
| Called by | any caller the gateway allows to invoke the function; the code checks no role |
| Needs | no credential and no Vault secret |
| Idempotent | yes in effect: `$set` to the same values leaves the profile the same. The extension keeps no key. |
| Limits | none set by the extension |

**Input**

| Field | Type | Required | Default | Notes |
|---|---|---|---|---|
| `projectToken` | string | yes | none | 8 to 64 letters and digits. Sent as `$token`. |
| `distinctId` | string | yes | none | Not empty and not blank. Sent as `$distinct_id`. |
| `properties` | object | yes | none | Sent as `$set`. The extension does not check its keys or values. |

**Output**: the result above.

**Errors**

| Code | Status | When | What to do |
|---|---|---|---|
| `MIXPANEL_VALIDATION_ERROR` | set by the gateway | `distinctId` is blank, the payload has `region`, or `projectToken` is invalid | Fix the payload. |
| `MIXPANEL_EGRESS_FAILED` | set by the gateway | The send did not leave or the request failed | Allow `api.mixpanel.com` and call again. |

**Example**: `snippets/illustrative/people-set.ts`

### `people_increment`

Adds to numeric counters on one people profile with `$add`, as `POST https://api.mixpanel.com/engage`.

| | |
|---|---|
| Called by | any caller the gateway allows to invoke the function; the code checks no role |
| Needs | no credential and no Vault secret |
| Idempotent | no. Each call adds again. |
| Limits | none set by the extension |

**Input**

| Field | Type | Required | Default | Notes |
|---|---|---|---|---|
| `projectToken` | string | yes | none | 8 to 64 letters and digits. Sent as `$token`. |
| `distinctId` | string | yes | none | Not empty and not blank. Sent as `$distinct_id`. |
| `properties` | object of number | yes | none | Every value a finite number (not `NaN`, not infinity, not a string). Sent as `$add`. |

When `properties` is absent, the function fails with a `TypeError` before it validates, and the error carries no `MIXPANEL_*` code. Always send `properties`.

**Output**: the result above.

**Errors**

| Code | Status | When | What to do |
|---|---|---|---|
| `MIXPANEL_VALIDATION_ERROR` | set by the gateway | `distinctId` is blank, a value is not a finite number, the payload has `region`, or `projectToken` is invalid | Fix the payload. |
| `MIXPANEL_EGRESS_FAILED` | set by the gateway | The send did not leave or the request failed | Allow `api.mixpanel.com` and call again. |

**Example**: `snippets/illustrative/people-increment.ts`

## 2. Routes and webhooks

None. The manifest declares the runtime API prefix `/api/mixpanel` and the spec `./openapi.yaml`. The package registers no route handler, no backend-for-frontend route and no hook, and it declares no webhook ingress.

`openapi.yaml` lists no paths; it only describes the three sandbox functions under `x-k9o-functions`.

## 3. Tables

None. The package has no migration and creates no table.

## 4. Schedules

None. The extension declares no schedule.

## 5. Settings

The extension declares no install setting. The code applies one fixed value, taken from the functional specification, and reads no install setting and no request value.

| Name | Type | Default | Range | Takes effect | Who can change it |
|---|---|---|---|---|---|
| `region` | string | `us` | none: the value is fixed | not applicable | no one. No install can change it. |

The value decides the ingestion host: `us` is `api.mixpanel.com`. The package also holds the host `api-eu.mixpanel.com` in its host map and the manifest grants it under `egress.fetch`. The fixed value never selects it, and a request value changes nothing.

Permissions the manifest declares:

| Domain | Action | Qualifier |
|---|---|---|
| `documents` | `read` | `*` |
| `collections` | `read` | `*` |
| `egress` | `fetch` | `api.mixpanel.com`, `api-eu.mixpanel.com` |

The code reads no document and no collection. The extension declares no `requires` entry, so it names no credential role and no Vault secret.

## 6. Events the extension writes

None. The extension writes no audit event.

## 7. Errors

The extension raises two codes. Each error carries the code and a message. The HTTP status is set by the gateway that runs the function; the extension does not set one.

### `MIXPANEL_VALIDATION_ERROR`

The payload was refused and nothing was sent. A retry with the same payload fails again. The checks run in this order, and the first failure is returned.

| Function | Order of checks |
|---|---|
| `track_event` | `event`, `distinctId`, `token` in `properties`, `region`, `projectToken` |
| `people_set` | `distinctId`, `region`, `projectToken` |
| `people_increment` | `distinctId`, each `properties` value, `region`, `projectToken` |

Messages (`<op>` is `track`, `peopleSet` or `peopleIncrement`):

| Reason (message) | Meaning |
|---|---|
| `track: event is required.` | `event` is missing, empty or blank. |
| `<op>: distinctId is required.` | `distinctId` is missing, empty or blank. |
| `track: properties must not contain 'token'; pass it as projectToken.` | `properties` has a `token` key. |
| `peopleIncrement: property '<name>' must be a finite number (got <type>).` | A value in `properties` is not a finite number. |
| `<op>: region is install configuration and must not be sent in the call.` | The payload has a `region` key. |
| `<op>: projectToken is required (8-64 letters and digits).` | `projectToken` is missing, is not a string, or does not match 8 to 64 letters and digits. |
| `<op>: the install region setting must be "us" or "eu".` | The fixed region is not a key of the host map. The fixed value is `us`, so a caller does not meet this message. |

### `MIXPANEL_EGRESS_FAILED`

The send did not complete. The message reads `Mixpanel ingestion could not be sent: <error name>. The ingestion host must be allowed for this project.` The error details hold the path (`/track` or `/engage`) and the host. The error never carries the token, the payload or the URL.

A retry can succeed once the project's egress allows `api.mixpanel.com`, or once a transient failure clears. A refusal by the platform's sender (an unallowed host, an internal host, an IP literal, a credential header or a token-named query parameter) arrives here. The extension does not retry.

### `MIXPANEL_CREDENTIAL_BROKER_UNAVAILABLE`

Defined in the package and raised only by the package's `install` function, which always refuses. Nothing registers that function, so no caller receives this code.
