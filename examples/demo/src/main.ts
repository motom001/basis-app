import { randomBytes } from "node:crypto";
import { mkdirSync } from "node:fs";
import { join } from "node:path";
import {
  Startup,
  chain,
  listenEarly,
  loadServerKey,
  nodeListener,
  parseTrust,
  sqliteStore,
} from "@basis-app/server";
import { createDemo } from "./app.ts";
import { type PublicUrlSource, banner, connectPage, waitForTunnel } from "./public-url.ts";

/**
 * Starts the demo pantry. Settings come from the environment:
 *   PUBLIC_URL   the https address people and Claude use, for example your reverse proxy's (required for claude.ai)
 *   TUNNEL_URL_FROM  without PUBLIC_URL: ask a cloudflared quick tunnel for its address, for example
 *                http://tunnel:2000/quicktunnel (see docker-compose.yml)
 *   PORT         default 3000
 *   DATA_DIR     default ./.demo-data
 *   TRUST_PROXY  default auto (see @basis-app/server)
 * On the first start it creates the made-up account demo@example.org and prints its password once.
 * Emergency access: write EMERGENCY_ACCESS into DATA_DIR/RESCUE, and the one-time link appears in that file.
 */
const port = Number(process.env.PORT ?? 3000);
const tunnelFrom = process.env.TUNNEL_URL_FROM?.trim();
const dir = process.env.DATA_DIR ?? ".demo-data";
const { trust, error } = parseTrust(process.env.TRUST_PROXY);
if (error) console.warn(error);

// The very first thing: the port is open and shows "Demo pantry is starting …" (#155).
const startup = new Startup({
  appName: "Demo pantry",
  steps: [
    { key: "prepare" },
    { key: "address", title: { en: "Public address", de: "Öffentliche Adresse" } },
    { key: "database" },
    { key: "services" },
  ],
  onError: (e, step) => console.error(`Start stopped in step ${step}:`, e),
});
const early = await listenEarly(startup, { port, trust });
console.log(`Start page on http://localhost:${early.port}`);

startup.step("prepare");
mkdirSync(dir, { recursive: true, mode: 0o700 });

startup.step("address");
let source: PublicUrlSource = "PUBLIC_URL";
let publicUrl = process.env.PUBLIC_URL?.trim();
if (!publicUrl && tunnelFrom) {
  source = "tunnel";
  console.log(`Waiting for the tunnel's public address (${tunnelFrom}) …`);
  try {
    publicUrl = await waitForTunnel(tunnelFrom);
  } catch (e) {
    startup.fail(e);
    // Keep the start page up for a while so it can tell why, then let the container restart.
    setTimeout(() => process.exit(1), 30_000);
    await new Promise(() => {});
  }
}
if (!publicUrl) source = "localhost";
const issuer = (publicUrl ?? `http://localhost:${port}`).replace(/\/+$/u, "");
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

let created: string | null = null;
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
  created = password;
}

// Ready: the same port now serves the pantry.
early.serve(
  nodeListener(chain(connectPage(issuer, source), demo.handler), {
    trust,
    onError: (e) => console.error(e),
  }),
);
console.log(
  banner([
    "Demo pantry is ready.",
    "",
    `Public address:          ${issuer}`,
    `Connector for claude.ai: ${issuer}/mcp`,
    `Sign in:                 ${issuer}/signin`,
    `Log of the tool calls:   ${issuer}/api/log?action=tool.call`,
    created
      ? `Made-up account:         demo@example.org / ${created} (shown only now)`
      : "Made-up account:         demo@example.org (password from the first start)",
    ...(source === "localhost"
      ? ["", "claude.ai cannot reach localhost: start with the tunnel or set PUBLIC_URL."]
      : []),
  ]),
);
