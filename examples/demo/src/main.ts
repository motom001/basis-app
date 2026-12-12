import { randomBytes } from "node:crypto";
import { mkdirSync } from "node:fs";
import { createServer } from "node:http";
import { join } from "node:path";
import { loadServerKey, nodeListener, parseTrust, sqliteStore } from "@basis-app/server";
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
mkdirSync(dir, { recursive: true, mode: 0o700 });

const store = sqliteStore({ path: join(dir, "demo.db") });
const demo = createDemo({
  store,
  key: loadServerKey(join(dir, "server.key")),
  issuer,
  rescueFile: join(dir, "RESCUE"),
});
demo.rescue?.start();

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

const { trust, error } = parseTrust(process.env.TRUST_PROXY);
if (error) console.warn(error);
createServer(nodeListener(demo.handler, { trust, onError: (e) => console.error(e) })).listen(
  port,
  () => {
    console.log(`Demo pantry on http://localhost:${port}, public address ${issuer}`);
    console.log(`Add ${issuer}/mcp in claude.ai as a custom connector.`);
  },
);
