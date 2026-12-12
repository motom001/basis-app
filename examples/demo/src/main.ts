import { randomBytes } from "node:crypto";
import { mkdirSync } from "node:fs";
import { join } from "node:path";
import {
  Startup,
  listenEarly,
  loadServerKey,
  nodeListener,
  parseTrust,
  sqliteStore,
} from "@basis-app/server";
import { createDemo } from "./app.ts";

/**
 * Starts the demo pantry. Settings come from the environment:
 *   PUBLIC_URL   the https address people and Claude use, for example your tunnel (required for claude.ai)
 *   PORT         default 3000
 *   DATA_DIR     default ./.demo-data
 *   TRUST_PROXY  default auto (see @basis-app/server)
 * On the first start it creates the made-up account demo@example.org and prints its password once.
 * Emergency access: write EMERGENCY_ACCESS into DATA_DIR/RESCUE, and the one-time link appears in that file.
 */
const port = Number(process.env.PORT ?? 3000);
const issuer = (process.env.PUBLIC_URL ?? `http://localhost:${port}`).replace(/\/+$/u, "");
const dir = process.env.DATA_DIR ?? ".demo-data";
const { trust, error } = parseTrust(process.env.TRUST_PROXY);
if (error) console.warn(error);

// The very first thing: the port is open and shows "Demo pantry is starting …" (#155).
const startup = new Startup({
  appName: "Demo pantry",
  onError: (e, step) => console.error(`Start stopped in step ${step}:`, e),
});
const early = await listenEarly(startup, { port, trust });
console.log(`Start page on http://localhost:${early.port}`);

startup.step("prepare");
mkdirSync(dir, { recursive: true, mode: 0o700 });
startup.step("database");

const store = sqliteStore({ path: join(dir, "demo.db") });
const demo = createDemo({
  store,
  key: loadServerKey(join(dir, "server.key")),
  issuer,
  rescueFile: join(dir, "RESCUE"),
});
demo.rescue?.start();
startup.step("services");

if ((await store.accounts.list()).length === 0) {
  const system = { account: null, via: "system", viaId: null } as const;
  const account = await demo.accounts.create(system, {
    email: "demo@example.org",
    name: "Demo Person",
    role: "admin",
  });
  const password = randomBytes(12).toString("base64url");
  await demo.password.setPassword(system, account.id, password);
  console.log(`Made-up account: demo@example.org / ${password} (shown only now)`);
}

// Ready: the same port now serves the pantry.
early.serve(nodeListener(demo.handler, { trust, onError: (e) => console.error(e) }));
console.log(`Demo pantry on http://localhost:${early.port}, public address ${issuer}`);
console.log(`Add ${issuer}/mcp in claude.ai as a custom connector.`);
