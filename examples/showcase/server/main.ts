import { randomBytes } from "node:crypto";
import { mkdirSync, readFileSync, statSync } from "node:fs";
import { extname, join, normalize, resolve } from "node:path";
import {
  Absences,
  Accounts,
  AdminAreas,
  AuditLog,
  type Handler,
  PasswordLinks,
  PasswordSignIn,
  type RequestInfo,
  SecondFactor,
  ServiceAccounts,
  Sessions,
  SignInAs,
  SignInFlow,
  SignInGuard,
  accountRoutes,
  chain,
  loadServerKey,
  nodeListener,
  pageRoutes,
  parseTrust,
  serviceAccountRoutes,
  sessionOf,
  sqliteStore,
} from "@basis-app/server";
import { createServer } from "node:http";

/**
 * The showcase as an image with a real server (#174). The page is the same build as on GitHub
 * Pages; what differs: sign-in, accounts and system accounts are real (`@basis-app/server`, one
 * SQLite file in DATA_DIR), so Workbench → Users manages people who can sign in. The rest of the
 * showcase still runs in the tab with made-up data.
 *
 *   PORT         default 8080
 *   DATA_DIR     default ./.showcase-data
 *   PUBLIC_URL   the address people use; default http://localhost:PORT
 *   TRUST_PROXY  default auto (see @basis-app/server)
 *   SITE_DIR     the built page; default ../dist
 *
 * On the first start it creates the made-up admin demo@example.org and prints its password once,
 * plus two made-up people and a few system accounts, so the list is not empty.
 */
const port = Number(process.env.PORT ?? 8080);
const dir = process.env.DATA_DIR ?? ".showcase-data";
const site = resolve(process.env.SITE_DIR ?? new URL("../dist", import.meta.url).pathname);
const publicUrl = (process.env.PUBLIC_URL?.trim() || `http://localhost:${String(port)}`).replace(
  /\/+$/u,
  "",
);
const { trust, error } = parseTrust(process.env.TRUST_PROXY);
if (error) console.warn(error);
mkdirSync(dir, { recursive: true, mode: 0o700 });

const store = sqliteStore({ path: join(dir, "showcase.db") });
const clock = Date.now;
const log = new AuditLog(store, clock);
const accounts = new Accounts(store, log, clock);
const passwords = new PasswordSignIn(store, log, clock);
const sessions = new Sessions(store, log, clock);
const secondFactor = new SecondFactor(
  store,
  log,
  clock,
  loadServerKey(join(dir, "server.key")),
  "basis-app showcase",
);
const flow = new SignInFlow(
  store,
  log,
  clock,
  passwords,
  secondFactor,
  sessions,
  new SignInGuard(store, log, clock),
);
accounts.onAccessEnded((id) => sessions.endAccount(id));
// No mail here: an admin passes invitation and password links on by hand.
const links = new PasswordLinks({ store, log, clock, passwords, publicUrl });
const adminAreas = new AdminAreas(store, log, clock);
// Workbench → Users → a person → Access: "Sign in as …" for up to an hour, visibly and logged (#347).
const signInAs = new SignInAs({ store, log, clock, sessions, adminAreas });
const absences = new Absences(store, log, clock);
const serviceAccounts = new ServiceAccounts({
  store,
  log,
  clock,
  farReaching: (rights) => rights.some((r) => r.endsWith(":*:read") || r === "data:*"),
});

// The JSON routes need the session, which needs to know whether the request came over https.
const infos = new WeakMap<Request, RequestInfo>();
const authenticate = async (request: Request) => {
  const info = infos.get(request);
  return info ? ((await sessionOf(sessions, request, info))?.actor ?? null) : null;
};
const accountApi = accountRoutes({
  store,
  accounts,
  passwords,
  sessions,
  secondFactor,
  links,
  authenticate,
  adminAreas,
  absences,
  signInAs,
  clock,
});
const serviceApi = serviceAccountRoutes({ accounts: serviceAccounts, authenticate, log });

const TYPES: Record<string, string> = {
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".svg": "image/svg+xml",
  ".png": "image/png",
  ".ico": "image/x-icon",
  ".woff2": "font/woff2",
  ".webmanifest": "application/manifest+json",
};

/** The built page: files as they are, every other path gets index.html (the router takes over). */
const page: Handler = async (request) => {
  if (request.method !== "GET" && request.method !== "HEAD") return null;
  const path = decodeURIComponent(new URL(request.url).pathname);
  if (path.startsWith("/api/")) return null;
  const file = normalize(join(site, path));
  const inside = file.startsWith(site);
  const found = inside && statSync(file, { throwIfNoEntry: false })?.isFile();
  const target = found ? file : join(site, "index.html");
  const immutable = found && path.startsWith("/assets/");
  return new Response(readFileSync(target), {
    headers: {
      "content-type": TYPES[extname(target)] ?? "application/octet-stream",
      "cache-control": immutable ? "public, max-age=31536000, immutable" : "no-cache",
    },
  });
};

const root: Handler = async (request, info) => {
  if (new URL(request.url).pathname !== "/") return null;
  const me = await sessionOf(sessions, request, info);
  return new Response(null, {
    status: 303,
    headers: { Location: me ? "/workbench/users" : "/signin" },
  });
};

const handler: Handler = async (request, info) => {
  infos.set(request, info);
  return chain(
    root,
    pageRoutes({
      site: "basis-app showcase",
      flow,
      sessions,
      links,
      signInAs,
      home: "/workbench/users",
      account: { accounts, passwords, secondFactor },
    }),
    async (r) => (await accountApi(r)) ?? null,
    async (r) => (await serviceApi(r)) ?? null,
    page,
  )(request, info);
};

// First start: a made-up admin, two made-up people and a few system accounts.
let created: string | null = null;
if ((await store.accounts.list()).length === 0) {
  const system = { account: null, via: "system", viaId: null } as const;
  const admin = await accounts.create(system, {
    email: "demo@example.org",
    name: "Demo Admin",
    role: "admin",
  });
  created = randomBytes(12).toString("base64url");
  await passwords.setPassword(system, admin.id, created);
  await accounts.create(system, { email: "mo@example.org", name: "Mo Beispiel" });
  await accounts.create(system, { email: "sam@example.org", name: "Sam Muster" });
  await serviceAccounts.createForPackage("org.example.weather", ["net:api.example.org"], {
    name: "Weather",
  });
  await serviceAccounts.createForPackage("org.example.notes", ["data:notes:read"], {
    name: "Notes",
  });
  await serviceAccounts.createForPackage("org.example.backup-cloud", ["data:*:read"], {
    name: "Cloud backup",
  });
  await serviceAccounts.createForProgram("morning", ["devices:lights"], {
    name: "Good morning routine",
  });
}

createServer(nodeListener(handler, { trust, onError: (e) => console.error(e) })).listen(
  port,
  () => {
    console.log(
      [
        "basis-app showcase is ready.",
        `Open:     ${publicUrl}`,
        created
          ? `Sign in:  demo@example.org / ${created} (shown only now)`
          : "Sign in:  demo@example.org (password from the first start)",
      ].join("\n"),
    );
  },
);
