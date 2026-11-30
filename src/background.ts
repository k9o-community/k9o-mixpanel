/**
 * The packaged sandbox function for mixpanel: one invoke server serving `track_event`, `people_set` and `people_increment`.
 * `bun run build:function` bundles it to dist/function/background.js. The registry client is built from an inert boot
 * context and does no I/O; each call builds its egress from the frame's own context. No credential is held or bound:
 * the project token rides each payload, the region is the install setting, and ingestion uses the platform's plain egress.
 */
import { createExtensionClient, dispatchContextFromFrame, startInvokeServer } from "@k9o/extension-runtime";
import { handlers } from "./functions.ts";
import type { EgressFetch } from "./outbound.ts";

const registry = createExtensionClient({
  context: { pluginToken: "boot-inert", baseUrl: "http://127.0.0.1:0", projectId: "boot", projectSlug: "boot" },
});

function egressFor(frameContext: unknown): EgressFetch {
  const client = createExtensionClient({ context: dispatchContextFromFrame(frameContext as never).client });
  return (url, init) => client.fetch(url, init);
}

registry.functions.handle("track_event", async (req) => handlers.track_event(req.payload, egressFor(req.context)));
registry.functions.handle("people_set", async (req) => handlers.people_set(req.payload, egressFor(req.context)));
registry.functions.handle("people_increment", async (req) => handlers.people_increment(req.payload, egressFor(req.context)));

startInvokeServer(registry.functions, { bff: registry.bff, hooks: registry.hooks });
