import { describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { manifest } from "../manifest.ts";
import { handlers } from "../src/functions.ts";
import type { EgressFetch } from "../src/outbound.ts";
import { MIXPANEL_SETTINGS } from "../src/settings.ts";

const TOKEN = "0123456789abcdef0123456789abcdef";
const root = join(import.meta.dir, "..");

function fakeEgress() {
  const calls: { url: string; init: { method: string; headers: Record<string, string>; body?: string } }[] = [];
  const egress: EgressFetch = async (url, init) => {
    calls.push({ url, init });
    return new Response("1", { status: 200 });
  };
  return { egress, calls };
}
function decode(c: { url: string; init: { method: string; body?: string } }): { host: string; path: string; data: Record<string, unknown> } {
  const u = new URL(c.url);
  expect(u.search).toBe("");
  expect(c.init.method).toBe("POST");
  return { host: u.host, path: u.pathname, data: JSON.parse(Buffer.from(new URLSearchParams(c.init.body!).get("data")!, "base64").toString("utf8")) };
}

describe("mixpanel sandbox functions", () => {
  const declared = manifest.surfaces.background_logic?.functions ?? [];

  test("declared function names equal the names handled in src/background.ts", () => {
    const text = readFileSync(join(root, "src", "background.ts"), "utf8");
    const handled = [...text.matchAll(/functions\.handle\(\s*"([a-z_]+)"/g)].map((m) => m[1] as string).sort();
    expect(declared.map((f) => f.name).sort()).toEqual(handled);
    expect(handled).toEqual(["people_increment", "people_set", "track_event"]);
    expect(Object.keys(handlers).sort()).toEqual(handled);
  });

  test("every function is a bun sandbox entry on src/background.ts with a description", () => {
    for (const f of declared) {
      expect(f.runtime).toBe("bun");
      expect(f.tier).toBe("sandbox");
      expect(f.entry_point).toBe("src/background.ts");
      expect(f.description?.length ?? 0).toBeGreaterThan(10);
    }
  });

  test("still no requires role and no authenticated_send: the functions use plain egress", () => {
    expect(manifest.requires).toBeUndefined();
    expect(readFileSync(join(root, "src", "background.ts"), "utf8")).not.toContain("createRouteSender");
  });

  test("build:function script is declared", () => {
    const pkg = JSON.parse(readFileSync(join(root, "package.json"), "utf8"));
    expect(pkg.scripts["build:function"]).toContain("src/background.ts");
  });

  test("track_event dispatches to track on the install region's host", async () => {
    const { egress, calls } = fakeEgress();
    const out = await handlers.track_event({ projectToken: TOKEN, event: "signup", distinctId: "u1", properties: { plan: "pro" } }, egress, { ...MIXPANEL_SETTINGS, region: "eu" });
    expect(out.ok).toBe(true);
    expect(calls).toHaveLength(1);
    const d = decode(calls[0]!);
    expect(d).toMatchObject({ host: "api-eu.mixpanel.com", path: "/track" });
    expect(d.data).toMatchObject({ event: "signup", properties: { plan: "pro", distinct_id: "u1", token: TOKEN } });
  });

  test("people_set dispatches to peopleSet ($set)", async () => {
    const { egress, calls } = fakeEgress();
    await handlers.people_set({ projectToken: TOKEN, distinctId: "u1", properties: { name: "Ada" } }, egress);
    const d = decode(calls[0]!);
    expect(d).toMatchObject({ host: "api.mixpanel.com", path: "/engage" });
    expect(d.data).toEqual({ $token: TOKEN, $distinct_id: "u1", $set: { name: "Ada" } });
  });

  test("people_increment dispatches to peopleIncrement ($add)", async () => {
    const { egress, calls } = fakeEgress();
    await handlers.people_increment({ projectToken: TOKEN, distinctId: "u1", properties: { logins: 2 } }, egress);
    expect(decode(calls[0]!).data).toEqual({ $token: TOKEN, $distinct_id: "u1", $add: { logins: 2 } });
  });

  test.each(["track_event", "people_set", "people_increment"] as const)("%s refuses a payload region and sends nothing", async (name) => {
    const { egress, calls } = fakeEgress();
    const p = { projectToken: TOKEN, region: "eu", event: "e", distinctId: "u1", properties: {} };
    await expect(handlers[name](p, egress)).rejects.toMatchObject({ code: "MIXPANEL_VALIDATION_ERROR" });
    expect(calls).toHaveLength(0);
  });

  test.each(["track_event", "people_set", "people_increment"] as const)("%s refuses an empty payload with a validation error and sends nothing", async (name) => {
    const { egress, calls } = fakeEgress();
    await expect(handlers[name](undefined, egress)).rejects.toMatchObject({ code: "MIXPANEL_VALIDATION_ERROR" });
    expect(calls).toHaveLength(0);
  });
});

describe("mixpanel makes no EU residency claim while the region is a fixed default", () => {
  test("the listing says events go to the US host and claims no install region setting or EU residency", () => {
    const text = JSON.stringify((manifest as unknown as { listing: unknown; description: string }).listing) + (manifest as unknown as { description: string }).description;
    expect(text).toContain("US ingestion host");
    expect(text.toLowerCase()).not.toContain("install setting");
    expect(text.toLowerCase()).not.toContain("install-level");
    expect(text.toLowerCase()).not.toContain("eu data residency");
  });
});
