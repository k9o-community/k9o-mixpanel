import { describe, expect, test } from "bun:test";
import {
  track,
  peopleSet,
  peopleIncrement,
  INGESTION_HOSTS,
  type EgressFetch,
} from "../src/outbound.ts";
import { ExtensionError } from "../src/error.ts";
import { MIXPANEL_SETTINGS } from "../src/settings.ts";

const TOKEN = "0123456789abcdef0123456789abcdef";
const C = { projectToken: TOKEN };
const EU = { ...MIXPANEL_SETTINGS, region: "eu" as const };

type Call = { url: string; init: { method: string; headers: Record<string, string>; body?: string } };

function fakeEgress(res: { status?: number; body?: string } = {}): { egress: EgressFetch; calls: Call[] } {
  const calls: Call[] = [];
  return {
    calls,
    egress: async (url, init) => {
      calls.push({ url, init });
      return new Response(res.body ?? "1", { status: res.status ?? 200 });
    },
  };
}

async function code(p: Promise<unknown>): Promise<ExtensionError> {
  try {
    await p;
  } catch (e) {
    expect(e).toBeInstanceOf(ExtensionError);
    return e as ExtensionError;
  }
  throw new Error("expected rejection");
}

/** Decode a request back to host, path and the JSON in its form-encoded `data` body field. */
function decode(c: Call): { host: string; path: string; data: Record<string, unknown>; param: string } {
  const u = new URL(c.url);
  expect(u.protocol).toBe("https:");
  expect(u.search).toBe("");
  expect(c.init.method).toBe("POST");
  expect(c.init.headers).toEqual({ "Content-Type": "application/x-www-form-urlencoded" });
  const form = new URLSearchParams(c.init.body!);
  expect([...form.keys()]).toEqual(["data"]);
  const param = form.get("data")!;
  return { host: u.host, path: u.pathname, data: JSON.parse(Buffer.from(param, "base64").toString("utf8")), param };
}

describe("hosts", () => {
  test("a closed map of two ingestion hosts", () => {
    expect(INGESTION_HOSTS).toEqual({ us: "api.mixpanel.com", eu: "api-eu.mixpanel.com" });
    expect(Object.isFrozen(INGESTION_HOSTS)).toBe(true);
  });
});

describe("track request shape", () => {
  test("POST https://<install region host>/track with form body data= holding event, properties, distinct_id, time and the token inside properties", async () => {
    const { egress, calls } = fakeEgress();
    const r = await track(
      { ...C, event: "Signed Up", distinctId: "u-1", properties: { plan: "ascent" }, time: 1700000000 },
      egress,
    );
    expect(r).toEqual({ ok: true, raw: "1" });
    expect(calls).toHaveLength(1);
    const c = calls[0]!;
    expect(c.init.method).toBe("POST");
    expect(c.init.headers).toEqual({ "Content-Type": "application/x-www-form-urlencoded" });
    const { host, path, data } = decode(c);
    expect(host).toBe("api.mixpanel.com");
    expect(path).toBe("/track");
    expect(data).toEqual({
      event: "Signed Up",
      properties: { plan: "ascent", distinct_id: "u-1", time: 1700000000, token: TOKEN },
    });
  });

  test("the host comes from the install settings: eu setting goes to the EU host, default to the US host, never from the payload", async () => {
    const { egress, calls } = fakeEgress();
    await track({ ...C, event: "e", distinctId: "d" }, egress, EU);
    await track({ ...C, event: "e", distinctId: "d" }, egress);
    expect(decode(calls[0]!).host).toBe("api-eu.mixpanel.com");
    expect(decode(calls[1]!).host).toBe("api.mixpanel.com");
    expect(MIXPANEL_SETTINGS.region).toBe("us");
  });

  test("time defaults to now in seconds", async () => {
    const { egress, calls } = fakeEgress();
    const before = Math.floor(Date.now() / 1000);
    await track({ ...C, event: "e", distinctId: "d" }, egress);
    const t = (decode(calls[0]!).data["properties"] as { time: number }).time;
    expect(t).toBeGreaterThanOrEqual(before);
    expect(t).toBeLessThanOrEqual(Math.floor(Date.now() / 1000));
  });

  test("no event data in the URL or query string; the body is a form-encoded standard-base64 data field", async () => {
    const { egress, calls } = fakeEgress();
    await track({ ...C, event: "secret-event", distinctId: "u-secret", properties: { email: "a@b.c" }, time: 1 }, egress);
    const c = calls[0]!;
    expect(c.url).toBe("https://api.mixpanel.com/track");
    for (const frag of ["secret-event", "u-secret", "a@b.c", TOKEN, "data=", "?"]) expect(c.url).not.toContain(frag);
    expect(c.init.body!.startsWith("data=")).toBe(true);
    const { param } = decode(c);
    expect(/^[A-Za-z0-9+/]+={0,2}$/.test(param)).toBe(true);
  });

  test("a region in the call is refused and sends nothing", async () => {
    const { egress, calls } = fakeEgress();
    for (const region of ["eu", "us", "api.mixpanel.com", undefined]) {
      const e = await code(track({ ...C, region, event: "X", distinctId: "u" } as never, egress));
      expect(e.code).toBe("MIXPANEL_VALIDATION_ERROR");
      expect(e.message).toContain("region");
    }
    expect((await code(peopleSet({ ...C, region: "eu", distinctId: "u", properties: {} } as never, egress))).code).toBe("MIXPANEL_VALIDATION_ERROR");
    expect((await code(peopleIncrement({ ...C, region: "eu", distinctId: "u", properties: {} } as never, egress))).code).toBe("MIXPANEL_VALIDATION_ERROR");
    expect(calls).toHaveLength(0);
  });

  test("a token in the property bag is refused (pass projectToken), no call", async () => {
    const { egress, calls } = fakeEgress();
    const e = await code(track({ ...C, event: "X", distinctId: "u", properties: { token: "abc" } }, egress));
    expect(e.code).toBe("MIXPANEL_VALIDATION_ERROR");
    expect(calls).toHaveLength(0);
  });

  test("the property bag cannot override distinct_id, time or token", async () => {
    const { egress, calls } = fakeEgress();
    await track({ ...C, event: "X", distinctId: "real", time: 5, properties: { distinct_id: "fake", time: 1 } }, egress);
    const props = decode(calls[0]!).data["properties"] as Record<string, unknown>;
    expect(props["distinct_id"]).toBe("real");
    expect(props["time"]).toBe(5);
    expect(props["token"]).toBe(TOKEN);
  });
});

describe("people operations request shape", () => {
  test("peopleSet: POST /engage with $token, $distinct_id and $set", async () => {
    const { egress, calls } = fakeEgress();
    await peopleSet({ ...C, distinctId: "u-1", properties: { plan: "ascent", email: "a@x.io" } }, egress);
    const { host, path, data } = decode(calls[0]!);
    expect(host).toBe("api.mixpanel.com");
    expect(path).toBe("/engage");
    expect(data).toEqual({ $token: TOKEN, $distinct_id: "u-1", $set: { plan: "ascent", email: "a@x.io" } });
  });

  test("peopleIncrement: POST /engage with $token and $add, EU host for an eu install setting", async () => {
    const { egress, calls } = fakeEgress();
    await peopleIncrement({ ...C, distinctId: "u-1", properties: { sessions: 1, page_views: 5 } }, egress, EU);
    const { host, path, data } = decode(calls[0]!);
    expect(host).toBe("api-eu.mixpanel.com");
    expect(path).toBe("/engage");
    expect(data).toEqual({ $token: TOKEN, $distinct_id: "u-1", $add: { sessions: 1, page_views: 5 } });
  });
});

describe("validation (no call made)", () => {
  test("rejects bad input with MIXPANEL_VALIDATION_ERROR", async () => {
    const { egress, calls } = fakeEgress();
    const cases: Array<[Promise<unknown>, string]> = [
      [track({ ...C, event: "", distinctId: "u" }, egress), "event is required"],
      [track({ ...C, event: "  ", distinctId: "u" }, egress), "event is required"],
      [track({ ...C, event: "X", distinctId: "" }, egress), "distinctId is required"],
      [track({ ...C, event: "X", distinctId: "  " }, egress), "distinctId is required"],
      [peopleSet({ ...C, distinctId: " ", properties: {} }, egress), "distinctId is required"],
      [peopleSet({ ...C, distinctId: "", properties: {} }, egress), "distinctId is required"],
      [peopleIncrement({ ...C, distinctId: " ", properties: {} }, egress), "distinctId is required"],
      [peopleIncrement({ ...C, distinctId: "u", properties: { n: "five" as unknown as number } }, egress), "must be a finite number"],
      [peopleIncrement({ ...C, distinctId: "u", properties: { n: NaN } }, egress), "must be a finite number"],
      [peopleIncrement({ ...C, distinctId: "u", properties: { n: Infinity } }, egress), "must be a finite number"],
    ];
    for (const [p, msg] of cases) {
      const e = await code(p);
      expect(e.code).toBe("MIXPANEL_VALIDATION_ERROR");
      expect(e.message).toContain(msg);
    }
    expect(calls).toHaveLength(0);
  });

  test("projectToken is required on every operation", async () => {
    const { egress, calls } = fakeEgress();
    const badTokens: unknown[] = [undefined, "", "short", "has space 1234567", "a/b/c/d/e/f/g/h", "x".repeat(65), 5, null, "tok&data=1234567"];
    for (const projectToken of badTokens) {
      for (const run of [
        () => track({ event: "X", distinctId: "u", projectToken } as never, egress),
        () => peopleSet({ distinctId: "u", properties: {}, projectToken } as never, egress),
        () => peopleIncrement({ distinctId: "u", properties: {}, projectToken } as never, egress),
      ]) {
        expect((await code(run())).code).toBe("MIXPANEL_VALIDATION_ERROR");
      }
    }
    expect(calls).toHaveLength(0);
  });

  test("an invalid install region setting is refused, never used as a host", async () => {
    const { egress, calls } = fakeEgress();
    for (const region of ["evil.example.com", "__proto__", "toString", "US", undefined]) {
      expect((await code(track({ ...C, event: "X", distinctId: "u" }, egress, { region } as never))).code).toBe("MIXPANEL_VALIDATION_ERROR");
    }
    expect(calls).toHaveLength(0);
  });
});

describe("response mapping", () => {
  const run = (res: { status?: number; body?: string }) => track({ ...C, event: "X", distinctId: "u" }, fakeEgress(res).egress);

  test("200 + body '1' (with whitespace) is ok", async () => {
    expect(await run({ status: 200, body: " 1\n" })).toEqual({ ok: true, raw: " 1\n" });
  });

  test("200 + body '0' is not ok", async () => {
    expect(await run({ status: 200, body: "0" })).toEqual({ ok: false, raw: "0" });
  });

  test("non-2xx with body '1' is not ok; failures return, not throw", async () => {
    for (const status of [400, 401, 429, 500]) {
      expect((await run({ status, body: "1" })).ok).toBe(false);
    }
    expect((await run({ status: 500, body: "boom" })).raw).toBe("boom");
  });
});

describe("platform egress failure", () => {
  test("MIXPANEL_EGRESS_FAILED, and the error never carries the token, the payload or the URL", async () => {
    const egress: EgressFetch = async (url) => {
      throw new Error(`blocked ${url}`);
    };
    const e = await code(track({ ...C, event: "secret-event-name", distinctId: "u-7", properties: { email: "a@b.c" } }, egress));
    expect(e.code).toBe("MIXPANEL_EGRESS_FAILED");
    const blob = JSON.stringify({ m: e.message, d: e.details });
    expect(blob).not.toContain(TOKEN);
    expect(blob).not.toContain("secret-event-name");
    expect(blob).not.toContain("a@b.c");
    expect(blob).not.toContain("data=");
    expect(e.message).not.toContain("blocked");
  });
});
