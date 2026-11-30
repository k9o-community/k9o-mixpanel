import { describe, expect, test } from "bun:test";
import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { manifest } from "../manifest.ts";
import * as main from "../src/main.ts";
import { install, uninstall, isRegionCompatibleWithCustody, RETIRED_MESSAGE, INGESTION_HOSTS } from "../src/main.ts";
import { MixpanelErrorCode } from "../src/error.ts";

describe("mixpanel manifest", () => {
  test("slug, no trailblazer attribution, no pricing block", () => {
    expect(manifest.slug).toBe("mixpanel");
    expect(manifest.attribution?.trailblazer).toBeUndefined();
    expect(manifest.pricing).toBeUndefined(); // pricing is omitted
  });

  test("declares no hooks and no webhookIngress", () => {
    expect(manifest.hooks).toBeUndefined();
    expect((manifest as { webhookIngress?: unknown }).webhookIngress).toBeUndefined();
  });

  test("declares NO requires entry and grants egress to exactly the US ingestion host", () => {
    expect(manifest.requires).toBeUndefined();
    const egress = manifest.permissions.find((p) => p.domain === "egress");
    expect(egress).toEqual({ domain: "egress", action: "fetch", qualifier: ["api.mixpanel.com"] });
    const text = readFileSync(join(import.meta.dir, "..", "manifest.ts"), "utf8");
    expect(text).not.toContain("PENDING platform support");
    expect(text).not.toContain("mixpanel-ingest");
  });

  test("the manifest's granted hosts are the US ingestion host only, and a subset of the code's ingestion hosts", () => {
    const egress = manifest.permissions.find((p) => p.domain === "egress") as unknown as { qualifier: string[] };
    expect(egress.qualifier).toEqual([INGESTION_HOSTS.us]);
    for (const h of egress.qualifier) expect(Object.values(INGESTION_HOSTS)).toContain(h);
  });
});

describe("isRegionCompatibleWithCustody", () => {
  test("us<->us + eu<->eu; mismatches refused", () => {
    expect(isRegionCompatibleWithCustody("us", "us")).toBe(true);
    expect(isRegionCompatibleWithCustody(" EU ", "eu")).toBe(true);
    expect(isRegionCompatibleWithCustody("us", "eu")).toBe(false);
    expect(isRegionCompatibleWithCustody("eu", "us")).toBe(false);
  });
});

describe("install (retired)", () => {
  test("refuses with MIXPANEL_CREDENTIAL_BROKER_UNAVAILABLE whatever it is given", async () => {
    const args: unknown[][] = [
      [],
      [{ config: { MIXPANEL_PROJECT_TOKEN: "mp_proj_token_test_xxx", MIXPANEL_REGION: "us" } }],
      [{}, {}],
    ];
    for (const a of args) {
      let err: unknown;
      try {
        await install(...a);
      } catch (e) {
        err = e;
      }
      expect((err as { code?: string }).code).toBe(MixpanelErrorCode.CREDENTIAL_BROKER_UNAVAILABLE);
      expect((err as Error).message).toBe(RETIRED_MESSAGE);
    }
  });

  test("uninstall is a harmless no-op", () => {
    expect(uninstall()).toBeUndefined();
  });

  test("main.ts re-exports the outbound seam", () => {
    for (const k of ["track", "peopleSet", "peopleIncrement", "INGESTION_HOSTS", "platformEgress"]) {
      expect((main as Record<string, unknown>)[k]).toBeDefined();
    }
  });
});

describe("no vendor-credential custody in src", () => {
  const srcDir = join(import.meta.dir, "..", "src");
  const files = readdirSync(srcDir).filter((f) => f.endsWith(".ts"));

  test("src has files to check", () => {
    expect(files).toContain("outbound.ts");
  });

  test("no src file mentions kibo, client_secret, refresh_token, Authorization or process.env", () => {
    const offenders: string[] = [];
    for (const f of files) {
      const text = readFileSync(join(srcDir, f), "utf8");
      for (const needle of [/kibo/i, /client_secret/i, /refresh_token/i, /authorization/i, /process\.env/]) {
        if (needle.test(text)) offenders.push(`${f}: ${needle}`);
      }
    }
    expect(offenders).toEqual([]);
  });

  test("only outbound.ts names an ingestion host; only egress.ts imports the extension client", () => {
    for (const f of files) {
      const text = readFileSync(join(srcDir, f), "utf8");
      if (f !== "outbound.ts") expect(/api(-eu)?\.mixpanel\.com/.test(text)).toBe(false);
      if (f !== "egress.ts" && f !== "background.ts") expect(text).not.toContain("@k9o/extension-runtime");
    }
  });

  test("outbound.ts does not call fetch", () => {
    const text = readFileSync(join(srcDir, "outbound.ts"), "utf8");
    expect(/\bfetch\s*\(/.test(text)).toBe(false);
  });
});

describe("mixpanel permissions", () => {
  test("no permission has the qualifier *, and no documents or collections grant: the code reads none", () => {
    for (const p of manifest.permissions) {
      const q = (p as { qualifier?: unknown }).qualifier;
      expect(q === "*" || (Array.isArray(q) && q.includes("*"))).toBe(false);
    }
    expect(manifest.permissions.some((p) => p.domain === "documents" || p.domain === "collections")).toBe(false);
  });
});
