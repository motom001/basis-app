# Add `@basis-app/server` to your app

`@basis-app/server` gives an app accounts, sign-in with a second factor, sessions, sign-in protection, an OAuth 2.1 server for MCP connectors such as Claude, rights per person and tool, confirmation before changes, and a log of who did what. It is framework-independent: handlers take a Web `Request` and return a `Response`. The decisions behind it are in [ADR 0001](../adr/0001-server-technology.md).

[Deutsch](server.de.md) · Working example: [`examples/demo`](../../examples/demo) · Moving an existing app: [Ablago](../migration/ablago.md), [DomusVox](../migration/domusvox.md)

All names and addresses below are made up.

## 1. Install

```sh
npm install @basis-app/server @basis-app/ui
```

Node 22.13 or later. Argon2id uses Node's built-in `crypto.argon2` from Node 24.7, otherwise the optional `@node-rs/argon2`.

## 2. Storage and the server key

```ts
import { loadServerKey, sqliteStore } from "@basis-app/server";

const store = sqliteStore({ path: "/data/app.db" }); // one file, migrations run on open
const key = loadServerKey("/data/server.key"); // created on first start, mode 0600
```

`memoryStore()` is for tests. The server key encrypts secrets the server must read back (TOTP secrets). Back up the key together with the database, or those secrets are lost.

## 3. Services

```ts
import {
  Accounts,
  AuditLog,
  OAuthServer,
  PasswordSignIn,
  SecondFactor,
  Sessions,
  SignInFlow,
  SignInGuard,
} from "@basis-app/server";

const clock = Date.now;
const log = new AuditLog(store, clock);
const accounts = new Accounts(store, log, clock);
const password = new PasswordSignIn(store, log, clock);
const sessions = new Sessions(store, log, clock);
const secondFactor = new SecondFactor(store, log, clock, key, "Demo pantry");
const flow = new SignInFlow(
  store,
  log,
  clock,
  password,
  secondFactor,
  sessions,
  new SignInGuard(store, log, clock),
);
const oauth = new OAuthServer(store, log, { issuer: "https://pantry.example.org" });

// Locked or deleted accounts lose their sessions and connections at once.
accounts.onAccessEnded((id) => sessions.endAccount(id));
accounts.onAccessEnded((id) => oauth.endAccount(id));
```

`issuer` is the public address people and AI apps use. Create the first admin with the system actor:

```ts
const system = { account: null, via: "system", viaId: null } as const;
const admin = await accounts.create(system, {
  email: "admin@example.org",
  name: "Admin Demo",
  role: "admin",
});
await password.setPassword(system, admin.id, "a long made-up password");
```

**Everyone else gets a link**, so that nobody ever tells anybody a password:

```ts
import { PasswordLinks } from "@basis-app/server";

const links = new PasswordLinks({
  store,
  log,
  clock,
  passwords: password,
  publicUrl: "https://pantry.example.org",
  send: async ({ account, purpose, link, expiresAt }) => {
    // optional: e-mail the link in the account's language; without `send` the admin sees it
  },
});
accounts.onAccessEnded((id) => links.end(id));

const result = await links.issue(me.actor, person.id); // or { show: true }, { qr: true }
if (!result.sent) showToAdmin(result.link, result.qrSvg, result.mailError);
```

- An account without a password gets an **invitation** (7 days), otherwise a **password link** (1 hour). A new link ends the previous one. The old password stays valid until a new one is set at `/password/<token>`.
- Shown instead of mailed (no `send`, `show`, `qr`, or the mail failed), a password link for an account that was already used needs a fresh sign-in (`NotFresh`). The person then sees a notice after their next sign-in (`/account/notices`).
- A QR code (`qrSvg`) makes the link valid for at most one hour.
- With a sign-in provider, pass `passwordAllowed: (a) => provider.passwordAllowed(a)`: accounts that may sign in only through the provider get no password link (`Refused`, `provider-only`), and an open one stops working.
- Pass `links` to `pageRoutes` as well. Links are stored only as hashes; making and using one is logged (`password.link`, `password.link.used`).

## 4. Mount the routes

```ts
import { chain, oauthRoutes, pageRoutes } from "@basis-app/server";

const handler = chain(
  oauthRoutes(oauth), // /.well-known/oauth-*, /oauth/register, /authorize, /token, /revoke
  pageRoutes({ site: "Demo pantry", flow, sessions, oauth }), // /signin, /oauth/consent, /account/apps; more in 8b
  yourRoutes,
);
```

**Plain `node:http`:**

```ts
import { createServer } from "node:http";
import { nodeListener, parseTrust } from "@basis-app/server";

const { trust, error } = parseTrust(process.env.TRUST_PROXY); // "auto" when unset
if (error) console.warn(error);
createServer(nodeListener(handler, { trust })).listen(3000);
```

`siteFiles({ folder: "dist" })` as the last link of the chain serves the built page: its files, and `index.html` for every other path, because the router in the browser takes over there.

**Only the app itself shows its pages in a frame.** `siteFiles` and the sign-in pages say so to the browser (`frame-ancestors`, `X-Frame-Options`). For a page your app answers itself, add `frameHeaders()` to the headers. Where another address is meant to show the app, such as a dashboard, name it: `siteFiles({ folder: "dist", framedBy: ["https://home.example"] })`.

**Fastify:** answer before Fastify reads the body, and let Fastify handle the rest.

```ts
import Fastify from "fastify";
import { fromNode, fromThisSite, parseTrust, toNode } from "@basis-app/server";

const app = Fastify();
const { trust } = parseTrust(process.env.TRUST_PROXY);
app.addHook("onRequest", async (request, reply) => {
  const { request: req, info } = fromNode(request.raw, { trust });
  if (!fromThisSite(req, info)) return reply.code(403).send({ code: "other-site" });
  const res = await handler(req, info);
  if (res) {
    reply.hijack();
    await toNode(res, reply.raw);
  }
});
```

**Changes come only from pages of the app.** `nodeListener` answers 403 when a page at another address, port or subdomain sends a change with the cookie of the signed-in person. Reading, API keys and requests without a cookie are not affected. With another server, ask `fromThisSite` before your routes, as above.

`TRUST_PROXY` decides whose `X-Forwarded-For` the server believes: `auto` (private networks, never the gateway of the own Docker network), `false`, `true`, or a list such as `172.18.0.0/16`. The client address feeds sign-in protection, sessions and the log.

In your own routes, `sessionOf(sessions, req, info)` returns the signed-in person and an `actor` for the services. It returns `null` too for somebody who still has to set up a required second factor or passkey, so always ask it and never read the session yourself (`sessions.authenticate` knows no requirement).

**Fresh sign-in.** Sensitive actions need a sign-in from the last 10 minutes: setting up or removing a second factor, new recovery codes, granting or withdrawing admin rights, sign-in settings, and giving an app write rights. The services check it themselves and throw `NotFresh`; answer with `freshSignIn(next)`, which sends the person to `/signin/fresh` (password and, if set up, a code) and back to `next`. A change of password, second factor or admin rights ends the fresh state of the account's other sessions. An account that has no password, or may sign in only through the provider, confirms at the provider instead: the page offers its button, which asks the provider to sign in again (`prompt=login`) and replaces the session with a fresh one.

```ts
try {
  await secondFactor.begin(me.actor);
} catch (error) {
  if (error instanceof NotFresh) return freshSignIn("/account/security");
  throw error;
}
```

**In a window over the page.** A page built in the browser does not leave for it: `ConfirmIdentity` (`@basis-app/ui`) asks in a window, and the refused request goes out once more. Everything set and typed on the page stays. The Workbench brings the window along, and its pages use it; what an app adds:

```tsx
import { ConfirmIdentity, IDENTITY_TEXTS_EN, confirmingFetch } from "@basis-app/ui";
import "@basis-app/ui/dialog.css";

window.fetch = confirmingFetch(window.fetch.bind(window)); // for the app's own requests; `signInFetch` does it too
<ConfirmIdentity texts={IDENTITY_TEXTS_EN} />; // once near the root, only for pages outside the Workbench
```

- It opens on 403 `not-fresh` and on "not signed in" (section 4a). Only the server decides what needs it; a request it refused has changed nothing, so sending it again does nothing twice. A streamed body cannot be sent again and is left alone.
- The window asks `GET /signin/fresh` with `Accept: application/json` for the ways the account has (`FreshWays`): password and code, a passkey, one click while the password is switched off. The answer goes back as JSON to the same address. A provider opens in a small window of its own.
- `ConfirmLink` is the link to it on a page, `confirmIdentity()` asks from code.
- Without the window the page shows its link to `/signin/fresh` and comes back to `next`.
- Under a path: `<Workbench identity={{ signInPath: "/app/signin" }} />`, or `signInPath` of `ConfirmIdentity`.

![A step asks to confirm it is you, over the table of rights](../screenshots/server/signin-window-confirm.png)
![The sign-in has run out: the page stays under the window](../screenshots/server/signin-window-ran-out.png)

## 4a. The sign-in page and signing out mid-work

**Look.** One narrow column on the app's background: the app's name, the heading "Sign in", a short lead, the fields, one primary button, then the passkey link and the provider's button when they are on. Server-rendered, no script, strict headers, in English and German after the account or the browser, colours from `brand`.

**Variants** (`pageRoutes({ …, signIn: { identifier } })`):

| `identifier`      | Asks for                                            | For                                                                                                                      |
| ----------------- | --------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------ |
| `email` (default) | e-mail address and password                         | apps with several people                                                                                                 |
| `username`        | a user name or the e-mail address, and the password | people who know each other by name; a name counts only when exactly one active account has it                            |
| `none`            | the password only                                   | an app with one person or one admin; `account` names that account's e-mail address, else the one active account signs in |

In every variant a password manager still finds a user name (with `none` a hidden one), and the steps after the password are the same: the second factor or a recovery code, passkeys, the sign-in provider, sign-in protection with its waiting times. A refusal never says which part was wrong.

**Behaviour.**

- `GET /signin?next=/path` shows the page; signed in already, it goes straight to `next`. After signing in the person lands on `next` (a path on this site only), else on `home`.
- Every JSON route of the package answers "not signed in" with 401 and the header `X-Sign-In: /signin` (`SIGN_IN_HEADER`). A wrong password, a refused API key or a missing MCP token carry no such header.
- In the browser, wrap the page's `fetch` once: `const api = signInFetch(watchedFetch(reachability))` (`@basis-app/ui`). On the marker it goes to `/signin?next=<current address>`, once, and never from the sign-in page itself. No connection and 502/503/504 stay with the connection bar (`docs/guides/status.md`): being offline never sends anyone to sign in.
- Where `ConfirmIdentity` is mounted, as in the Workbench, the page is not left: the window says that the sign-in has run out and opens the sign-in page in a small window. Afterwards the page goes on with what was typed still there. Whoever chooses "Not now" stays on the page, and only the next change asks again. When another account signs in, nothing is sent again and the page loads anew.
- For the app's own HTML pages, answer a request without a session with `signInRedirect(request)`: a 303 to `/signin?next=…`.
- `POST /signout` ends the session (and at the provider, when set up) and shows the sign-in page.

**Under a path.** When the app lives at `https://example.org/app` and not at the root, give every route set the same `base`: `pageRoutes({ …, base: "/app" })`, `oidcRoutes({ …, base: "/app" })`, `passkeyRoutes({ …, base: "/app" })`. Pages, forms, links, redirects and the stylesheet then sit under `/app` (`/app/signin`, `/app/account` …), requests outside it are left to the app, and the provider's callback becomes `https://example.org/app/oidc/callback`. Tell the other pieces too: `new OAuthServer({ …, consentPath: "/app/oauth/consent" })`, `signInFetch(fetch, { signInPath: "/app/signin" })` in the browser, and `signInRedirect(request, "/app/signin")` for the app's own pages. The session cookie stays on `/`, so one sign-in covers the whole site.

![Sign in with e-mail address](../screenshots/server/signin-email.png)
![Sign in with user name](../screenshots/server/signin-username.png)
![Sign in with the password only](../screenshots/server/signin-none.png)

## 4b. Switch the password off, and the password hint

For an app with one person at home (Ablago's protection level `ohne`): the person may switch the password off on purpose, and every person may keep a password hint.

```ts
import { AdminMode, PasswordOff } from "@basis-app/server";

const passwordOff = new PasswordOff({ store, log, clock, adminAreas });
flow.passwordOff = passwordOff; // the sign-in page, the confirm page and the hint
accounts.beforeNewActive((actor) => passwordOff.refuseWhileOff(actor)); // no second account while it is off
password.onNewPassword((id, p) => passwordOff.afterNewPassword(id, p)); // a hint that gives it away goes
const adminMode = new AdminMode({ short: store.short, accounts: store.accounts, log, passwordOff });
// and `passwordOff` in `accountRoutes({ … })`: /api/account/password-off and /api/account/password-hint
```

- **Off only with one person.** An admin with full administration switches it off after a fresh sign-in, after reading the warning, and only while their account is the only active one (`Refused("conflict", "one-account")`). While it is off, creating or unlocking a second account is refused (`password-off`); should one come into being anyway (the emergency access, a sign-in provider), the password counts as on again at once.
- **While it is off** the sign-in page shows one button ("Continue as <name>") and signs in that account. Sign-in protection with its waiting times, a second factor or passkey that is set up and the confirmation before big steps (section 7) still hold; API keys and AI connections are not touched. "Confirm it is you" (`/signin/fresh`) is one click, and the admin mode starts without a fresh sign-in (`how: "password-off"`), as in Ablago.
- **Switching it on again** needs a new password (and takes a hint); every other session of the account ends.
- **The hint** is one short sentence (at most `PASSWORD_HINT_MAX`, 120 characters), set with the current password and refused when it contains the password. The sign-in page shows it after a wrong password in the variant `none` only, where the account is known without anyone typing it.
- The log has `signin.password-off`, `signin.password-on` (with `reason: "accounts"` when it went on by itself), `signin.password` and `signin.fresh` with `how: "password-off"`, and `password.hint`.
- The Workbench shows the switch with `PasswordOffSetting` (a red notice while it is off) and the hint under "My account" → "Password".

![Sign-in while the password is off](../screenshots/server/signin-off.png)
![The password hint after a wrong password](../screenshots/server/signin-hint.png)

## 5. Serve MCP tools

Describe each tool once; `mcpRoutes` does the rest: sign-in through the OAuth server, a tool list that shows only what the person and the connection may use, the input checked against its JSON Schema, write tools through the confirmation (section 7), and every call in the log.

```ts
import { Confirmations, McpTools, Rights, mcpRoutes } from "@basis-app/server";

const rights = new Rights(store, log, clock);
const confirmations = new Confirmations(store, log, clock, rights);
const tools = new McpTools(rights, [
  {
    name: "pantry.list", // for rights and the log; in MCP "pantry_list" (or set mcpName)
    title: { en: "See the pantry", de: "Vorrat ansehen" },
    description: "Lists what is in the pantry.",
    kind: "read",
    run: async () => (await pantry()).join("\n"),
  },
  {
    name: "pantry.add",
    title: { en: "Add to the pantry", de: "Vorrat ergänzen" },
    description: "Adds an item. The first call returns a preview.",
    kind: "write",
    level: "confirm",
    inputSchema: {
      type: "object",
      properties: { item: { type: "string", minLength: 1 } },
      required: ["item"],
    },
    summary: ({ item }) => ({ item }), // into the log; never secrets
    preview: async ({ item }) => `Would add ${item}.`,
    run: async ({ item }) => addToPantry(item),
  },
]);

const handler = chain(
  oauthRoutes(oauth),
  mcpRoutes({
    oauth,
    rights,
    confirmations,
    log,
    tools,
    server: { name: "pantry", version: "1.0.0" },
  }),
  pageRoutes({ site: "Demo pantry", flow, sessions, oauth }),
);
```

- An app that passes on what other systems answer creates the list with `new McpTools(rights, tools, { hideSecrets: true })`: passwords, tokens and keys are then replaced by `(hidden)` in every answer and every preview, however deep, before the caller, the person who is asked or the log gets them (`hideSecrets`, also usable alone). It is a net: a tool still leaves out the secrets it knows. The request log follows the same rule, and `requests.start()` takes secrets out of details that an earlier version kept.
- A tool at level `confirm` gets an optional input `confirmation`. The first call answers with the preview and the token, in the person's language, and asks the assistant to come back with it once the person agrees. A read tool whose reading is asked (`R` at `ask`) answers the same way, and over REST with 202.
- `tools.add(tool)` and `tools.remove(name)` work while the server runs (tools of installed packages); `Rights` follows.
- Then connected AI assistants hear `notifications/tools/list_changed`, one per burst of changes (`tools.onChange`): 2026 clients on their `subscriptions/listen` stream, 2025 clients in their session. A 2025 client that starts with `initialize` gets a session (`Mcp-Session-Id`) bound to its OAuth connection; it ends after 30 minutes without a request, and a request without a session is answered on its own as before.
- A tool that throws answers "The tool failed"; the log gets `failed` with the error's name, never its message.
- A tool that could not do its job (a refused password, a device out of reach) returns `{ text, failed: true }`, with the reason in `text`. The assistant gets it marked as an error, the REST API adds `failed: true`, and the log says `failed`. The reason stays with the answer: the line keeps none of a read.
- A `preview` that finds out that the change cannot be made throws `new PreviewRefused(reason)`. The call ends there with `{ text: reason, failed: true }`: nobody is asked and there is no token. For a tool of a package, a preview that answers `failed: true` does the same.
- `run` may return `{ text, data }`; `data` goes out as `structuredContent`, with the text as its field `text` unless `data` has its own: some assistants (Claude among them) read only `structuredContent` when it is there.
- A tool with `instances` (a package with several devices, ADR 0004) takes the input `instance`. Rights, read rules and the log see each call as `<system>.@<instance>.<rest>` (`wallbox.@garage.status`); each instance is a group of the matrix, titled with its name. `tools/list` names only the instances the connection may use, and a call without `instance` takes the only usable one.

The parts below (sections 5a, 6 and 7) are what `mcpRoutes` uses; you need them only for your own endpoint.

## 5a. Protect an MCP endpoint by hand

```ts
import { bearerOf, insufficientScope, unauthorized } from "@basis-app/server";

const mcp = async (req: Request) => {
  if (new URL(req.url).pathname !== "/mcp") return null;
  const access = await oauth.authenticate(bearerOf(req));
  if (!access) return unauthorized(oauth, bearerOf(req) !== null); // 401 with resource_metadata
  if (!access.scopes.length) return insufficientScope(oauth, ["mcp:read"]);
  // access.account, access.scopes, access.actor (via "connection")
  return runYourMcpServer(req, access);
};
```

`mcpRoutes` uses the official MCP TypeScript SDK with `WebStandardStreamableHTTPServerTransport`, one server per request.

Admins can also set up an app with a fixed client ID and secret (`oauth.createFixedClient`), limit the return addresses (`oauth.setAllowedRedirects`), and turn on client ID metadata documents (`metadataDocuments: true`).

## 6. Register tools with rights

```ts
import { Confirmations, Rights } from "@basis-app/server";

const rights = new Rights(store, log, clock, {
  tools: [
    { name: "pantry.list", title: { en: "See the pantry", de: "Vorrat ansehen" }, kind: "read" },
    {
      name: "pantry.add",
      title: { en: "Add to the pantry", de: "Vorrat ergänzen" },
      kind: "write",
      level: "confirm",
    },
  ],
});
```

Levels are `none`, `read`, `confirm` (write only after confirmation) and `write`. Admins set them per role (`rights.setForRole`) and per person (`rights.setForPerson`). `rights.authorize({ account, tool, through })` answers `allow`, `confirm` or `deny`; `through` is `{ scopes }` for a connection and `null` for a person in the browser. A connection never gets more than its scopes, and never admin rights.

**Groups and connected apps: the rights matrix.** A tool name is a path: a level set on `docker` or `docker.containers` holds for every tool below it, unless a deeper row sets its own (`registerGroup` gives a group a title). Levels can also be set per connection, that is per connected app of a person (`through: { scopes, connection: grantId }`): the connection's own row, else the column "new connections" (`connection-default`), else `connectionDefault` (default `write`, no extra cap; `read` starts every new app read-only). The effective level is the lowest of person, connection and scopes. A tool may lock itself for AI assistants (`assistant: "none" | "read" | "confirm"` on the tool): what a connection inherits for it from a group, the column of new connections or `connectionDefault` is capped by that level, and only the tool's own row lifts it, in the connection's column or the column of new connections. People in the browser are not affected, and API keys only where the app sets `lockKeys: true`: then a tool that locks itself and changes something is locked for a key too until a row of the key's column allows it, its own or that of a group or package above it. With `groupsOpenLocked: true` the same holds for AI assistants: allowing a group or package opens the locked tools below it too, and only what no row allows stays locked.

```ts
const rights = new Rights(store, log, clock, {
  groups: [{ name: "docker", title: { en: "Docker", de: "Docker" } }],
  connectionDefault: "read",
});
await rights.setMany(me.actor, [
  { column: { kind: "connection", id: grantId }, row: "docker.containers", level: "confirm" },
  { column: { kind: "connection-default" }, row: "omada", level: "none" },
]);
const matrix = await rights.matrix(me.actor, columns); // rows as a tree, cells with set and effective level
```

`rightsRoutes({ rights, oauth, store, authenticate })` serves the matrix as JSON under `/api/rights` (GET; PUT `{ changes: [{ column, row, level }] }`) for the Workbench page. Columns: new connections, every open connection with app, person and last use, with `apiKeys` every API key, the roles only where `roles` names them (none by default), and with `?people=1` the people. An API key's column cuts it down further than its level (`through.app` `key:<id>`; its own row, else no extra cap); `rights.endKey(id)` drops the levels of a revoked key. Giving an app or a key a writing level needs a fresh sign-in. A connection that is ended and made again is a new connection and starts with the default; call `rights.endConnection(id)` to drop the levels of an ended one.

**One table: C, R, U, D and X ([ADR 0006](../adr/0006-one-table-of-rights.md)).** Instead of a level, a row can set single rights: create, read, update, delete, execute, each `no`, `ask` (confirmed per call) or `yes`. A change holds at once, for the row and everything below, and can be taken back:

```ts
await rights.moveToTable({ connections: grantIds, keys: keyIds }); // at start: read rules and levels move in, nothing changes
const change = await rights.setGrant(me.actor, {
  column: { kind: "connection", id: grantId },
  row: "docker.containers",
  rights: ["X"],
  grant: "ask",
});
if (change) await rights.undo(me.actor, change.id);
```

A tool names what a call needs with `rights` (`["X"]` for a restart), and a call needs all of them. A tool with several actions names them by a required input: `{ by: "action", values: { rename: ["U"], remove: ["D"] } }`; `authorize` then takes the checked arguments as `args` (`Confirmations.run` passes them), and `rights.offer` says which values are open. When an update of a tool says something else, both hold until an admin accepts it (`acceptNeeds`, `POST /api/rights/accept` `{ row, needs }` with the `update.now` the row showed; 409 `needs-changed` when the package says something else by then), unless nobody could do more by it. Without it a read tool needs R, a writing one C, U, D and X. After the move, a new app starts with a copy of the column of new ones. Over HTTP: `PUT /api/rights` `{ change: { column, row, rights, grant } }`, `POST /api/rights/undo` `{ id }`; the GET answer has `table` with what holds for each tool in the end, the last changes and, in `closed`, what may be closed since the move because its package was not loaded. Allowing more needs a fresh sign-in, taking away does not.

With `grant: "yes"` in the column of a connection or key, its calls run without asking, also where the default of the tool asks the person. A row of the person or their role that asks or refuses still holds. `rights.neededUnasked({ account, tool, through, args })` names the rights such a change has to allow to end the questions, or null when it would not, for a button beside a question; `columnOfApp(through)` gives the column.

**Extra rights of API keys.** An app may name rights of its own that a key is given on purpose, such as Ablago's "read passwords": `new ApiKeys({ …, extras: [{ id: "passwords", title: { en: "Read passwords", de: "Passwörter lesen" }, help: { en: …, de: … }, levels: ["read", "write"] }] })`. A key stores the ids it was given when it was made (`POST /api/keys` `{ …, extras: ["passwords"] }`, listed in `GET /api/keys/options`); giving one needs a fresh sign-in and sends the notice of a key that reads more (`noticeText(…, extras)`). The app asks `access.has("passwords")` (`ApiKeys.access`), and a tool asks `context.has?.("passwords")`: true for the person in the browser and for a key that was given it, false for every other key and for AI connections, over REST and MCP alike (`hasExtra(through, id)`). A right the app no longer names counts as not given.

## 7. Confirmation before a change

```ts
const confirmations = new Confirmations(store, log, clock, rights);

const result = await confirmations.run({
  actor: access.actor,
  tool: "pantry.add",
  through: { scopes: access.scopes },
  args: { item, amount },
  token: confirmation ?? null,
  preview: async () => `Would add ${amount} × ${item}.`,
  run: async () => addToPantry(item, amount),
});
// "preview": show result.preview, ask the person, call again with result.token
// "done": the change ran; "denied": rights or token did not fit
```

The token works once, for five minutes, only for the same person, connection, tool and arguments.

## 7a. The app asks the person itself

The token of section 7 shows that the caller asked twice, not that a person agreed: an AI assistant can send it back by itself. A script with an API key does the same. With `approvals`, a call of an AI assistant (a connection) or of an API key gets no token. The app holds the call, tells the person, and runs it only after their yes:

```ts
const push = new WebPush({ settings: store.settings, key, subject: publicUrl, clock });
const approvals = new Approvals({ store, log, clock, push, url: `${publicUrl}/approvals` });
const confirmations = new Confirmations(store, log, clock, rights, requests, approvals);
accounts.onAccessEnded((id) => approvals.endAccount(id));
accounts.onAccessEnded((id) => push.endAccount(id));

approvalRoutes({ approvals, push, authenticate }); // /api/approvals and /api/push, for everyone signed in
webAppRoutes({
  name,
  start: "/workbench",
  icons: { 192: png192, 512: png512 },
  background: "#ffffff",
});
```

- **The call waits.** At most 40 seconds (`holdMs`, below the 60 seconds many proxies allow), then the caller learns that the app still waits (over REST: 202 with `status: "waiting"`), and calls again with the same arguments. The person has 10 minutes; a yes counts for one call within 5 minutes, a no refuses the same call for a minute without asking again.
- **Only the person answers,** signed in in the browser: no AI assistant, no API key, no admin signed in as them. They see the preview and the input as it was sent (secrets masked).
- **A release** lets one connection or API key change one system without asking for 15 or 60 minutes. A call that can delete is asked every time; that includes every tool that does not name its `rights` (section 6). So is reading that the rights ask for (`reads` in the request): a release is about changes.
- **Notifications** go through the push service of the browser maker (Web Push), encrypted for the device. It learns the address of the app (`subject`), not the text. The server reaches only the known push services, so it needs a way to the internet. On an iPhone or iPad the page has to be on the Home Screen (iOS 16.4 or newer); link the manifest and the icon in the page: `<link rel="manifest" href="/app.webmanifest">`, `<link rel="apple-touch-icon" href="/app-icon-192.png">`. Put `webAppRoutes` where no session is needed.
- **Whether one went out** stands in the log (`approval.notify`, with the reason when it failed) and at each device (`sentAt`, `failedAt`). When the push service is busy or cannot be reached, it is tried again after 5 seconds, 30 seconds and 2 minutes while the request waits. "Sent" means that the push service took it. Whether the phone showed it, no app learns: a phone without a connection, a focus mode or the settings of the phone can still keep it back.
- **A device that gets none any more** stands under `lost` of `GET /api/push`: its push service does not know it, or the signing key is another one. Call `renewPush(browserPush(), send)` of `@basis-app/workbench` when a signed-in person opens the app; it switches them on again there without a question, if the browser still allows them. `<ApprovalsPage>` does so by itself. An app with a page of its own also shows `lost`.
- **The key** that signs notifications is sealed with the server key; register `pushKeyKind(store.settings)` with `Encryption`, so that a key change reaches it.
- Calls of a person in the browser keep the token. A key that should change something without asking needs it allowed "without asking" in its column of the rights (`setGrant` with `yes`).

In the Workbench: `APPROVALS_AREA` and `<ApprovalsPage>` of `@basis-app/workbench`.

## 8. The log

Every service writes to the log: sign-ins, account changes, rights, OAuth connections, tool calls with `previewed` and `confirmed`. A tool call names the connected app (`app`); a write tool also keeps its preview and its result as text (`preview`, `result`, each cut at 2000 characters), so the log shows what was changed. Tool texts never carry secrets. Entries are chained by hash; `log.verify()` finds a changed entry. Admins read everything, everyone else only their own entries: `log.read(account, { action: "tool.call" })`. Never put secrets into `details`.

## 8a. Account and log routes for the Workbench

`accountRoutes({ store, accounts, passwords: password, sessions, secondFactor, oauth, links, authenticate })` serves JSON for one's own account under `/api/account` (profile, picture, e-mail, password, signed-in devices, second factor, connected apps) and, for admins, `/api/accounts` (list, create with an invitation, change, lock, delete, links, reset the second factor, sessions). `logRoutes({ log, retention, authenticate })` serves `/api/log` (filter and page; admins see everything, everyone else their own entries), `/api/log/verify` and `/api/log/retention`. The Workbench's "My account" page builds on them.

`authenticate` is usually `async (req) => (await sessionOf(sessions, req, info))?.actor ?? null`. Changes are accepted only as JSON; a refusal answers `{ error, code }` with a fixed sentence in the person's language, and `code: "not-fresh"` means: send the person to `/signin/fresh?next=…` and try again.

**Status, admin areas and absence.** With `adminAreas: new AdminAreas(store, log, clock)` and `absences: new Absences(store, log, clock)` the rows of `/api/accounts` also carry `lastActiveAt`, `activeNow` (activity within `ACTIVE_MINUTES`, 15), `adminAreas` and `absence`. `adminAreas` is `null` for full administration (the default for admins), a list of Workbench area paths, or `[]` for people who manage nothing; `adminAreas.managedAreas(actor)` fits the Workbench's `Rights` port. Every admin may read; giving admin rights and changing another admin's account needs full administration and a fresh sign-in (403 `full-admin` otherwise). `DELETE /api/accounts/:id/sessions/:sessionId` signs out one device. An absence is `{ on, from, to, deputyId }` with days as `YYYY-MM-DD`; people set their own with `PUT /api/account/absence`, admins with `PATCH /api/accounts/:id`, and `absences.deputyFor(accountId, day)` tells the app who stands in (at most three steps along a chain). Without `absences` the rows carry no `absence`, and the user page of the Workbench leaves the section "Absence" out (an app without tasks to hand on, such as CustosHome).

**Sign-in protection.** Admins choose whom a second factor is required of: `GET /api/account/second-factor/requirement` gives `{ requirement: { admin, person } }`, and `PUT` with `{ admin?, person? }` switches it (fresh sign-in, logged as `second-factor.requirement`). It is off by default. A passkey fulfils it too. It applies to sign-ins from then on: whoever still lacks one sets it up at the next sign-in, and sessions that were already running get a notice. The passkey requirement has its own route, `/api/passkeys/requirement` (`passkeyRoutes`). Both are open to full administration and to the areas `sign-in-protection` and `users`; `own` in the answer says whether who asks has set it up already.

**What a requirement closes.** The app does nothing for it: `SignInFlow` tells the sessions, and `sessionOf` treats a person who still lacks what is required as not signed in. Every page then leads over `/signin` to `/signin/required`, which names what is missing and offers a passkey or the authenticator app; afterwards the person goes on where they wanted to go.

![What a requirement still asks for, before the app opens](../screenshots/server/required.png)

- Only what is named is open until then: that page, setting up the second factor (`/signin/second-factor`), one's own passkeys, confirming it is you, and signing out. Accounts of others, the requirements themselves and signing in as another person stay closed.
- Whoever looks after the sign-in protection can switch the requirement for admins off on that page, with a fresh sign-in, so that nobody is shut out by it.
- A session that ran before goes on. `setUp` of `GET /api/account` is then `passkey` or `second-factor`, and `SetUpNotice` of `@basis-app/workbench` shows the notice with the way there.
- A passkey counts only for the fixed https address (`publicUrl`), for both requirements. Without one the page does not offer it.
- An admin signed in as another person is not held up by what that person lacks.
- After a sign-in through a provider the app asks for its own second factor as well when the person has one, and a requirement holds there too. API keys and connected apps keep working.

`GET /api/account/sign-in-protection` gives `{ settings: { account, address, exceptions }, blocks, address, fresh }`: the failed tries allowed and the minutes of a lock, what is never locked, the locks that apply now, and the address of who asks (pass the `info` of the request: `accountApi(request, info)`). `PUT` saves `account`, `address` and `exceptions`; loosening needs a fresh sign-in. `POST …/unlock` with `{ kind, email, address }` lifts one lock. All three are open to full administration and to the areas `sign-in-protection` and `users`. `accountRoutes` always serves them, with a guard on the same store; a `SignInGuard` with `options` of its own goes in as `guard`.

`oidcRoutes` serves the settings of the sign-in through a provider under `/api/oidc`. Saving needs a fresh sign-in and, with `adminAreas`, full administration, because the provider decides who signs in as whom.

In the Workbench all of it is the area **Sign-in protection**. It comes along with `USERS_AREA`, and the Workbench shows `SignInProtectionPage` there without content from the app. Parts whose routes the app does not serve are left out. An app with a page of its own returns it as the content of `sign-in-protection`.

**Retention.** `new LogRetention(store, log, clock)` keeps everything until an admin sets the days (30 to 3650, fresh sign-in). `retention.start()` trims older entries every six hours; the change and every trim are logged.

## 8b. Account pages without the Workbench

An app without its own screens gives `pageRoutes` the services and gets the account pages as plain HTML, in English and German, usable with the keyboard and a screen reader:

```ts
pageRoutes({
  site: "Demo pantry",
  flow,
  sessions,
  oauth,
  links,
  account: { accounts, passwords: password, secondFactor },
  brand: { accent: "#2f6f4f", logo: markSvg }, // optional; #rgb or #rrggbb, accentInk defaults to white
});
```

- `/account`: name and language, e-mail address, password (ends every other session), the second factor, signed-in devices with "this device" and sign-out for one or all others, a link to the connected apps.
- `/account/second-factor`: set up with a QR code and the key to type by hand, then the ten recovery codes, shown once and ready to print; new codes; remove.
- `/admin/accounts` (admins): every account with role, second factor, "no password yet" and open links; create an account with its invitation link; lock, unlock, a new password link (also as QR code), remove the second factor.

Steps that need a fresh sign-in lead to `/signin/fresh` and back; the person then sends the form again. `brand` is served as `/_basis/brand.css` and linked from every page. `brand.logo`, the app's mark as one SVG document, is served as `/_basis/logo.svg`, stands beside the app's name on every page and is the tab's icon; a `prefers-color-scheme: dark` rule inside it follows dark mode. `accentDark` and `accentDarkInk` give the accent for dark mode; without them dark mode keeps the accent of `@basis-app/ui`. A brand with only a mark keeps the colours of `@basis-app/ui`. An app's own page (a setup page) shows it with `pageAssets({ logo })` and `layout(…, { logo: true })`. Mounting the pages under a path prefix follows in a later version.

![My account](../screenshots/server/account.png)
![Set up the second factor](../screenshots/server/second-factor.png)
![Recovery codes](../screenshots/server/recovery-codes.png)
![Accounts](../screenshots/server/accounts.png)

## 8c. Sign in as another person

An admin with full administration can sign in as another person for up to an hour, to see and fix what that person sees without ever asking for their password (glossary: "Reproduce a problem").

```ts
import { SignInAs } from "@basis-app/server";

const signInAs = new SignInAs({ store, log, clock, sessions, adminAreas }); // adminAreas optional
pageRoutes({ …, signInAs }); // serves /signin/as and /signin/back, shows the bar, offers it in /admin/accounts
accountRoutes({ …, signInAs }); // GET /api/account names `signedInAs` and `signInAsNotices`
```

- **Who, from where.** Only an admin with full administration, from their own session with a fresh sign-in, starts it: a form `POST /signin/as` with `account` and `next` (the Workbench's user page: `<UserDetail signInAs="/signin/as" … />`). Never for another admin, a locked account or oneself. AI connections and API keys can never start it, and such a session can never start another.
- **The session knows both.** A new session of the person (`bas_as_…`) starts beside the admin's own, which stays and waits in a second cookie. `sessionOf` gives the actor `signedInBy: { id, name }`. Every page of `pageRoutes` shows "Signed in as ‹name› · Back to my own account"; the app's own pages show it with `account.signedInAs` of the `AppBar` (or `SignedInAsBar`) of `@basis-app/ui`. `POST /signin/back` ends it and brings the admin's own session back; signing out ends both.
- **Nothing sensitive.** In such a session the password, the e-mail address, the second factor, passkeys, API keys, connected apps, the emergency sheet, admin rights and the admin mode answer 403 with a plain sentence (`code: "signed-in-as"`, `SignedInAs`); it is never fresh and never an admin. An app's own sensitive routes call `refuseSignedInAs(actor)`.
- **Logged.** Starting and ending are logged (`signin.as`, `signin.as.end`), and every entry from such a session names the admin as `details.signedInBy`.
- **The person is told.** After their next sign-in the person sees "‹admin› was signed in as you on ‹date›" (`/account/notices`, the Workbench's "My account"), until they confirm it; the admin cannot confirm it for them.
- **It ends by itself** after an hour (`maxMs`), when the admin's own session ends, when the admin is locked, deleted or loses full administration, and when the person becomes an admin. A session whose record is gone fails closed.

![Signed in as another person: the bar on every page](../screenshots/server/sign-in-as.png)
![The notice at the person's next sign-in](../screenshots/server/sign-in-as-notice.png)
![Workbench: Users → a person → Access → Reproduce a problem](../screenshots/workbench/users-sign-in-as-en.png)

## 9. Emergency access

When no admin can sign in, access is opened locally only ([ADR 0001](../adr/0001-server-technology.md)). Whoever can write into the data folder puts a file `RESCUE` there; the server checks it every 30 seconds.

```ts
import { join } from "node:path";
import { Rescue } from "@basis-app/server";

const rescue = new Rescue({
  store,
  log,
  clock,
  accounts,
  passwords: password,
  secondFactor,
  file: join(dataDir, "RESCUE"),
  publicUrl: "https://pantry.example.org",
  notify: async (event, admins) => {
    // for example: e-mail every other admin that the emergency access was used
  },
});
rescue.start();
// and give it to the pages, so that /rescue/<token> is served:
pageRoutes({ site: "Demo pantry", flow, sessions, oauth, rescue });
```

What the person running the server does, for example with Docker:

```sh
# as the owner of the data folder
owner=$(docker exec pantry stat -c %u:%g /data)
# a new admin "Emergency admin <date>" without a password
docker exec --user "$owner" pantry sh -c 'echo EMERGENCY_ACCESS > /data/RESCUE'
# or: a new password for an existing admin
docker exec --user "$owner" pantry sh -c 'echo "EMERGENCY_ACCESS admin@example.org" > /data/RESCUE'
# half a minute later the one-time link is in the file
docker exec --user "$owner" pantry cat /data/RESCUE
```

The command runs as the owner of the data folder: without `--user` it would be root, and with `cap_drop: [ALL]` root may not write into a folder that belongs to somebody else.

- The link works **once** and for **15 minutes**; then the file deletes itself. It leads to a page that sets a new password. No password is ever written to disk.
- For an existing admin, using the link also ends all their sessions and removes their second factor.
- Every step is in the log with `via: "rescue"` (`rescue.link`, `rescue.used`, `rescue.file` for a file without the keyword), and `notify` tells the other admins. A failing `notify` is logged and does not stop the access.
- Nothing is reachable over HTTP without the link.
- `rescue.open(actor)` lists emergency admins that are still active and still carry their given name. Show them to admins as a red notice until someone renames, locks or deletes the account.
- An app with a console of its own can call `rescue.issue()` (or `rescue.issue("admin@example.org")`) and print the link instead of using the file.
- **The word and the place of an earlier version.** An app that moves to the package keeps what its own manual printed: `keywords: ["NOTFALLZUGANG"]` takes that word too (any case, with or without an address), and `alsoIn: keyDir` also looks for a `RESCUE` file in that folder, for example next to the earlier key file. The answer goes into the file that asked. A file with an unknown word is logged as before (`rescue.file`, `reason: "unknown-keyword"`) and gets a note which words work; the note deletes itself after 15 minutes like a link.

## 10. Connect in claude.ai

1. Run the app behind https (for a test, `cloudflared tunnel --url http://localhost:3000`) and set `issuer` to that address.
2. In claude.ai: **Settings → Connectors → Add custom connector**, address `https://…/mcp`.
3. Claude registers itself, opens the sign-in page, then the consent page. After "Allow", Claude has a token for that person.
4. People see and disconnect their apps at `/account/apps`.

**Pairing new AI assistants.** Like pairing a Zigbee device, a new AI assistant is accepted only while an admin has opened pairing: Workbench → AI assistants → "Allow a new AI assistant for 2 minutes" (`PUT /api/assistants/pairing` with `{ "open": true }`, fresh sign-in). A countdown shows the time left; pairing closes after the first new approval or when the time is up, and the log records opening, closing and the app that paired. While it is closed, the consent page says so and offers no "Allow". What stays as before: an AI assistant the person has already approved (same app, same return address, even when Claude registers itself anew) and one an admin set up reconnect at any time. An app without the Workbench area passes `pairing: "open"` to the `OAuthServer` to accept every AI assistant, as the demo does; `oauth.openPairing(actor, seconds)` and `oauth.closePairing(actor)` serve an app's own switch.

Step by step with the demo (`npm run demo`, then the tunnel; afterwards `/api/log?action=tool.call` shows the preview and the confirmed run): [`examples/demo/README.md`](../../examples/demo/README.md).

## 11. Container start

Run the app as the user that may write its data folder, never as root. The image starts as root (no `USER`), and the start file calls `startContainer` before it imports the app:

```ts
import { startContainer } from "@basis-app/server";

await startContainer({
  app: "CustosHome",
  dir: process.env.CUSTOSHOME_DATA_DIR ?? "/data",
  port: Number(process.env.CUSTOSHOME_PORT ?? 8080),
  sockets: [process.env.CUSTOSHOME_DOCKER_SOCKET ?? "/var/run/docker.sock"],
});
await import("./main.ts");
```

- A data folder of a normal user (a NAS user, for example) is used as that user; nothing is changed.
- A folder of root, by user or by group, or a missing one is created, and what belongs to root goes to the image's user (`node`, 1000:1000).
- Each mounted socket in `sockets` adds its group, read from the socket; group root never.
- Then root is dropped for good, and a write test runs.

The container never just stops. When the folder cannot be written, `startContainer` opens the app's port with the start page: it names the folder, both ids and the fix (`sudo chown -R 1000:1000 …`), links the [help page](../manual/start-problems.md) and checks again every 10 seconds. Once the folder can be written, it frees the port and returns, and the app starts without a restart. When root cannot be dropped (no `SETUID`/`SETGID`), the page names the lines the compose file needs and the app is never imported, so nothing of it runs as root. `startAsDataOwner` alone does the same without the page and throws the problem.

The same explanation works during the app's own start: `startup.fail(error)` recognises a `StartProblem` and the usual Node.js errors (`EACCES`/`EPERM`/`EROFS` with a path, `ENOSPC`, `ECONNREFUSED` …, see `startProblemOf`) and shows the problem's text in the browser's language with a link to its section of the help page (`helpUrl` sets an app's own page, `null` none). `/api/status` and the 503 answers carry `problem` with its code. `startup.retry()` goes back to "starting" for an app that tries again. Other errors still show only the step; their message goes only to the log.

In the compose file: `cap_drop: [ALL]`, `cap_add: [SETUID, SETGID, CHOWN]`, `security_opt: ["no-new-privileges:true"]`. Started without root (`docker run --user`, outside a container) only the write test runs.

### Settings from Home Assistant

Home Assistant shows the options of an app as a form and writes the answers to `/data/options.json` before every start. `takeHomeAssistantOptions` fills in what the environment does not say, with the app's prefix: `public_url` becomes `DOMUSPAGINA_PUBLIC_URL`. Call it first in the start file, before any module that reads a setting is loaded; that is why `settings.js` is imported after it:

```ts
import { startContainer, takeHomeAssistantOptions } from "@basis-app/server";

takeHomeAssistantOptions({ prefix: "DOMUSPAGINA" });
const { dataDir, port } = await import("./settings.js");
await startContainer({ app: "DomusPagina", dir: dataDir, port });
await import("./main.js");
```

- A variable that is set wins over the option. An empty variable or option counts as not set.
- Yes and no become `1` and `0`, a list becomes text with commas. Groups of options are left out.
- The log names the variables, never their values. Without the file, that is outside Home Assistant, nothing happens.
- Offer only what differs from home to home, such as the public address. The port and the data folder are fixed inside the container.

Which options the form shows stands in the app's `config.yaml` in [homeassistant-apps](https://github.com/motom001/homeassistant-apps/blob/main/docs/add-an-app.md):

```yaml
options: {}
schema:
  public_url: url?
```

## 12. The first start

As long as nobody has set up the app, every page leads to its setup assistant. Whoever goes through it becomes the admin and is signed in; no password and no code stand in the log.

```ts
import { FirstSetup, firstSetupRoutes } from "@basis-app/server";

const setup = new FirstSetup({ store, accounts, passwords });
const firstSetup = firstSetupRoutes({ setup, sessions, page: "/setup", home: "/" });

return chain(firstSetup, passkeyPages, pages, api, start); // first of all, before sign-in
```

- `GET /api/setup` answers `{ open, minLength }`. `POST /api/setup` with `{ name, email, password, locale }` makes the admin and sets the session cookie; what does not fit comes back as `{ error }`, and the assistant has a sentence for each.
- While the setup is open, every GET that wants HTML leads to `page`, which your app serves with [`FirstSetup` of `@basis-app/ui`](setup.md). Afterwards `page` leads to `home`.
- **One account of any kind closes the setup for good.** An app in use never falls back into it, also after an update to this version. Of two people at the same time only the first gets in (within one process).
- **Whoever opens the fresh app first becomes its admin.** That is on purpose: a code in the log was a hurdle for everybody. Tell your admins to set the app up right after the start, before they open it to the internet; the assistant says it too.

### With a setup code

The usual first start has no code. For an app that wants to ask for one all the same, there is `SetupCode`: as long as the app has no admin, its setup page asks for it. The admin opens the app's usual address, behind the reverse proxy too, and types the code; nobody copies a link from the log.

```ts
import { SetupCode } from "@basis-app/server";

const setupCode = new SetupCode({ folder: dataDir });
await setupCode.provide(); // the same code over restarts, in <data>/SETUP_CODE (0600)
console.log(setupCode.logLines("CustosHome").join("\n"));

// in the setup form: "ok" | "wrong" | "missing" | "locked" (ten wrong codes lock for ten minutes) | "done"
if (setupCode.check(form.get("code")) === "ok") {
  // … create the admin …
  await setupCode.remove();
}
```

Spaces, dashes and lower case in the typed code do not matter. The page says where the code stands: the log of the container and the file `SETUP_CODE` in the data folder.

**From home without the code**. By default everybody types the code. Three options make the first start easier without leaving the app open to strangers:

```ts
import { SetupCode, isLocalClient, ownSetupCode, setupCodeWindow } from "@basis-app/server";

const mode = "outside"; // "always" (default) | "outside" | "never"
const own = ownSetupCode(process.env.CUSTOSHOME_SETUP_CODE); // { code } | { problem } | null
const setupCode = new SetupCode({
  folder: dataDir,
  mode,
  own: own && "code" in own ? own.code : null,
  windowMinutes: setupCodeWindow(process.env.CUSTOSHOME_SETUP_WINDOW, mode),
});

const local = isLocalClient(info.address); // RequestInfo.address
await setupCode.checkShared(code, local); // like check; also "not-local" (mode "never", from outside)
```

- **`mode`**: `outside` asks only people from outside the home network. `never` has no code at all, and then the setup works only from the home network; from outside the answer is `not-local`. "Local" is the address the server believes, never a gateway of its own networks.
- **`windowMinutes`**: in the first minutes after every start nobody needs the code. Whoever begins then may finish: `issuePass(local)` gives this browser a pass, which it sends in place of the code. It holds for two hours at most and is worthless after the setup.
- **`own`**: a code chosen beforehand, for someone who starts the container for another person. `ownSetupCode` refuses short and simple ones. It is not written to the log.
- **Several processes**: the first one calls `provide()`, the others `adopt()`. After `shareCounter(shortState)` wrong codes count for all of them in `checkShared`.

## 13. Take over accounts from an app's own store

An app that kept its own accounts moves them into the package once, before it serves the package's routes. Nobody sets a new password, sets up a new second factor or hands out a new key. The app reads its own store and hands the data over in one generic form; the package knows no app.

```ts
import { AuditLog, importAccounts, keyFingerprint } from "@basis-app/server";

const data = {
  source: "ablago", // for the log
  accounts: [
    {
      id: "…", // kept, so that everything the app keys by person still fits
      email: "ada@example.org",
      name: "Ada",
      role: "admin",
      adminAreas: null, // null = full administration, or a list of Workbench areas
      locale: "de",
      locked: false,
      createdAt,
      updatedAt,
      lastSignInAt,
      passwordHash: "scrypt$16384$8$5$…$…", // or Argon2id (PHC)
      totp: { secret: "JBSW…", confirmedAt, lastStep }, // in plain, base32 or bytes; sealed here
      recoveryCodeHashes: ["…"], // SHA-256 hex of each unused code, upper case without separators
      passkeys: [
        {
          credentialId,
          publicKey,
          counter,
          name,
          rpId,
          transports,
          multiDevice,
          createdAt,
          lastUsedAt,
        },
      ],
      apiKeys: [
        { name, hash, prefix: "dms_AbC123…", level: "read", expiresAt, createdAt, lastUsedAt },
      ],
      absence: { on: false, from: null, to: null, deputyId: null },
    },
  ],
  emergencySheet: { codeHash, fingerprint: keyFingerprint(key), at, by: "Ada" },
  secondFactorRequirement: { required: { admin: true, person: false }, since: { admin: at } },
};

const check = await importAccounts(store, serverKey, data, { dryRun: true });
// check.counts: accounts, passwords, scryptPasswords, secondFactors, recoveryCodes, passkeys, apiKeys …
// check.problems: [{ code: "duplicate-email", account: "…", field: "email" }, …] – never a value
await importAccounts(store, serverKey, data, { log: new AuditLog(store, clock) });
```

- **Once, all or nothing.** It runs only on a store without accounts and writes everything in one transaction (`store.imports`, both built-in stores have it). Any problem refuses the whole import with `ImportRefused` (its `report` names the problems); nothing is written then.
- **A dry run** (`dryRun: true`) checks everything and writes nothing: an e-mail address twice, an id twice, a hash it cannot check (only Argon2id and scrypt are accepted), an unknown API key level, a `tool` key without its tool, a recovery code without a second factor, a deputy who is not imported, a broken passkey.
- **The log** gets one entry `accounts.import` (`via: "system"`) with the source and the counts, never a hash, secret or code.
- **Passwords** are copied as they are. scrypt hashes are checked and rehashed to Argon2id at the next sign-in.
- **The second factor**: the secret comes in plain and is sealed with the server key that `SecondFactor` uses; with the last used time step, a code used before the move does not count again. Recovery codes are hashed the same way as by `SecondFactor` and are copied as they are.
- **Passkeys** keep working while the address (`rpId`) stays the same.
- **API keys** keep their hash and visible start. Give `ApiKeys` the earlier prefix, so the keys are accepted: `new ApiKeys({ store, earlierPrefixes: ["dms_"] })`. New keys get `bas_key_`. A prefix starting with `bas_` is refused.
- **The emergency sheet** keeps working: the hash of its code may be SHA-256 or scrypt (`scrypt$N$r$p$salt$hash`), and `Encryption` checks either until the code is used or a new sheet is printed. Pass `store.settings` as the `settings` of `Encryption`, so that it finds the record; `fingerprint` is that of the key on the sheet, so the sheet counts as current only if the key file stays the same.
- **Not carried over:** sessions (everyone signs in once after the update; say so in the release notes), open invitation and reset links (send them again), service accounts, the settings of a sign-in provider, the app's own log.

### Ablago

This mapping is for an app that moves its accounts here. An app that keeps its tables takes the checks one by one ([section 16](#16-only-the-checks-at-sign-in)).

The mapping for Ablago's store (`motom001/dms`, paths under `server/src/`). Do the switch in one release, with a backup before it: import, then serve the package's routes, then remove Ablago's own.

| `ImportedAccount`               | Ablago                                                                                                                                                                                                                                             |
| ------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `id`, `email`, `name`, `locale` | `benutzer`: id (UUID), e-mail (addresses ending in `.invalid` pass), name, `sprache`                                                                                                                                                               |
| `role`, `adminAreas`            | `verwaltung`: with the full area → `admin`, `null`; with some areas → `admin` with that list; empty → `person`                                                                                                                                     |
| `locked`                        | `aktiv = false`                                                                                                                                                                                                                                    |
| `passwordHash`                  | `scrypt$N$r$p$salt$hash` as stored                                                                                                                                                                                                                 |
| `totp`                          | setting `zweifaktor_<id>`: `geheimnis` decrypted with Ablago's key (`dms1$…`) gives the base32 text; `seit` → `confirmedAt`; `letzterSchritt` → `lastStep`                                                                                         |
| `recoveryCodeHashes`            | `codes` of the same setting, as stored (the same SHA-256 of the cleaned code)                                                                                                                                                                      |
| `passkeys`                      | setting `passkeys_<id>`: `nr` → `id`, `id` → `credentialId`, `oeffentlich` → `publicKey`, `zaehler` → `counter`, `mehrgeraete` → `multiDevice`, the rest by name                                                                                   |
| `apiKeys`                       | table `api_schluessel`: `hash`, `praefix` → `prefix`; `recht` `lesen` → `read`, `schreiben` → `write`, `zaehler` and `betrieb` → `tool` with Ablago's two narrow tools; `passwoerter` → `extras: ["passwords"]` with that extra right in `ApiKeys` |
| `absence`                       | `setzeAbwesenheit`: on, from, to, deputy                                                                                                                                                                                                           |
| `emergencySheet`                | the emergency code (`konten/notfall.ts`): its scrypt hash and date; `fingerprint` of Ablago's key file (the same file is read)                                                                                                                     |
| `secondFactorRequirement`       | `zweifaktor_pflicht` `{ admin, mitglied }` → `{ admin, person }` with its date                                                                                                                                                                     |

Then `new ApiKeys({ …, earlierPrefixes: ["dms_"] })` and `new Encryption({ …, earlierCheckWords: ["Ablago"] })`.

## 14. Backup: own file names, ZIP, several processes

`new Backups({ folder, sources, settings, backupKey, emergencySheetDownloaded, … })` makes encrypted backups on a schedule, keeps as many as retention says, checks them and restores them as a test. Three options are for apps that need more:

- **`format`**: the names in the files, for an app that already wrote backups before it used this package. It chooses the first line, the purpose of the key, the extension, the words in the file names and the names in header, entries and metadata (`BackupFormat`, default `BACKUP_FORMAT`). The layout stays the same (AES-256-GCM over gzip over entries), so old files stay readable. Pass the same `format` to `Offsite`.
- **`envelope`**: `GET /api/backup/<name>/zip` delivers the backup as a ZIP: the unchanged file, a readable text with date, reason, fingerprint, checksum and next steps, and the facts as JSON without the person who started it. The ZIP is made while it is sent, and a download can be continued. `envelope: { app: "CustosHome", region: () => "de-DE" }` is enough; `readme`, `facts` and `help` replace or add texts.
- **`lock`**: with several processes on one folder only one backs up, checks or restores at a time, and a schedule runs once. With PostgreSQL: `lock: () => locks.take({ space: 4711 }, "backup")` with a `LockConnection` of `@basis-app/postgres`. The state of a run (`currentRun()`) lives in the process that does it, so an app with several processes asks that one.

**PostgreSQL as a source**: `postgresSource` of `@basis-app/postgres` stands next to `folderSource` and reads the tables without pg_dump, see [its README](../../packages/postgres/README.md#backup). A source of your own that makes something outside the staging folder while it checks (a second schema, for example) removes it in `discard` and, after a restart, in `removeLeftovers`.

**A restore without a second copy on disk**: a source with `receive` gets its items while the backup is read, instead of finding them in the staging folder. `postgresSource` fills its second schema that way, so no readable rows lie on disk. A source of files can check them in a test restore without writing any. Whether the backup is genuine and complete is certain only at `verify`. The sources are then put in place from the last to the first, so the files are there before the database that points to them (list the database first).

An app that already has its own words and notes around restoring uses three more options: `saveTestResult` keeps the results of test restores, `carriesNotes` says that the app writes its notes about backup files into the restored data itself, and `onStep` of `postgresSource` tells what the database is doing. `readBackup`, `readBackupHeader` and `backupChecksum` read a backup file directly.

**Off-site copies made by packages**: `Offsite` copies to one WebDAV folder by itself. An app whose packages do that uses `PackageOffsite` instead, also as the `offsite` hook:

```ts
const offsite = new PackageOffsite({
  folder,
  settings,
  packages: { installed, announce, list, fetch }, // how the app talks to its packages
  lock: () => backups.lock(),
  notifyAdmins,
});
const backups = new Backups({ folder, settings, offsite /* … */ });
```

`announce` tells the packages about a new backup. The app gives them three calls of its own: `metadata`, `chunk` (read the encrypted file in parts) and `report` (how far they are). It passes on how a call ended with `answered` and `gaveUp`. A package only reaches backups it was told about, and never the key. `remote()` lists what exists only off site, `hide` and `show` tidy that list, and `fetchBack` asks a package for a backup, which it delivers with `receive`. The file gets its name only when size and SHA-256 are right. `status()` and `notify()` say when copies fail or stay away for more than 2 days.

A ZIP from such a download goes into the backup folder as it is, by hand or through the upload. `backups.inZips()` lists it, and check, test restore and restore read the backup at its place in the ZIP. A ZIP that was packed anew or cut off is listed with the reason. Retention never touches these.

The log says why a backup failed in one word (`backup.failed` with `cause`: `space`, `key` or `error`) and names a run that a restart cut off (`backup.aborted`). The `offsite` hook hears through `backupsRemoved` which backups are gone.

## 15. The setup as a file

Someone who sets up an app a second time, or for somebody else, loads the answers from a file instead of typing them again. `@basis-app/server/setup` reads, checks and writes such a file; the app says what is in it.

```ts
import { EMAIL_PATTERN, SetupFile, reference } from "@basis-app/server/setup";

const setupFile = new SetupFile<Plan>({
  app: "CustosHome",
  schema: {
    type: "object",
    additionalProperties: false,
    required: ["custoshome-setup", "account"],
    properties: {
      "custoshome-setup": { const: 1 },
      account: {
        type: "object",
        additionalProperties: false,
        required: ["email"],
        properties: { email: { type: "string", pattern: EMAIL_PATTERN }, password: reference() },
      },
    },
  },
  toPlan: (file) => planOf(file), // the fields become the app's plan
  toFile: (plan) => fieldsOf(plan), // and back, in their order
  referenceExample: "${CUSTOSHOME_ACCOUNT_PASSWORD}",
  comments: (locale) => ({ head: ["…"], fields: { account: "…", "mail.port": "…" } }),
});

const { plan, errors, notes } = setupFile.read(text, "de"); // errors: { line, field, text }
const yaml = setupFile.write(plan, "de");
```

- **YAML or JSON.** The app chooses the names of the fields and keeps them in one language. Reading and writing give the same file.
- **Errors name line and field** in English or German, all at once: "Line 9, optional.address: The address must start with http:// or https://."
- **No secrets.** A password stands in the file at most as a reference to an environment variable (`reference()`); a password in plain is refused and never repeated in the answer. With `additionalProperties: false` nothing the schema does not know gets in.
- **The setup code** is there too: `import { SetupCode } from "@basis-app/server/setup"`, for an app that needs nothing else of the package.
- **Your own words.** `wording: (locale) => ({ "error.const": "…" })` replaces single messages, with the same placeholders; the others keep the shared text.
- **Older files.** `upgrade` turns an older form into today's; `renamed` keeps the older name in the errors, `notes` tells the person what no longer counts. `problems` finds contradictions between fields.
- **The schema is the app's to publish** (`schemaText()`), so editors help while typing. `SetupSchema` lists the parts of JSON Schema that are checked.
- **Limits.** 64 KB (`maxBytes`), no aliases.

Read a file only for someone who may set up the app: check the setup code first.

## 16. Only the checks at sign-in

An app that keeps its own accounts, tables and sentences does not have to move them to use the rules. `@basis-app/server/sign-in` holds the checks one by one, without accounts, sessions and log. The app says where its entries are; it decides who may do what, writes its own log and turns the reasons into sentences. The classes of the other sections are built on the same parts.

```ts
import {
  PasskeyCeremony,
  SignInGuard,
  checkSecondFactor,
  scryptPasswords,
} from "@basis-app/server/sign-in";

const passwords = scryptPasswords(); // writes scrypt$16384$8$5$salt$hash
const { ok, stale } = await passwords.verify(typed, row?.hash ?? null);

const how = await checkSecondFactor(
  {
    secret, // null when it cannot be read: then only recovery codes work
    lastStep: row.lastStep,
    useStep: (step) => table.useStep(row.id, row.lastStep, step), // compare and set
    useRecoveryCode: (hash) => table.useRecoveryCode(row.id, hash),
  },
  code,
  Date.now(),
); // "totp", "recovery" or null

const guard = new SignInGuard({ settings, short, accounts }, log, Date.now, events, options);
```

- **Passwords.** `scryptPasswords` is for an app whose older versions and backups can only read scrypt. Only a weaker hash is `stale`. A missing or unreadable hash costs the same work, so the answer does not tell whether an account exists. `HashBusy`: answer 503 with `Retry-After`.
- **Second factor.** Store the time step and the used recovery code by compare-and-set; otherwise the same code counts twice when two requests arrive together. `RoleRequirement` holds the requirement per role, for the second factor and for passkeys.
- **Passkeys.** `PasskeyCeremony` makes and checks challenges; `PasskeyRecords` finds a passkey and stores its counter. When passkeys are kept per account, `find` gets the account the device names. That is a hint where to look, never a proof.
- **Provider.** `OidcClient` returns the checked claims of the ID token. Recognise people by `iss` and `sub`; an e-mail address counts only when the provider verified it.
- **Sign-in protection.** `options.entries` names the entries and their form, so that running blocks stay. `options.seen` says whether the app or a trusted proxy has seen an address: exceptions count only then. `events.blocked` is told of every block. `check(…, { account: false })` leaves out the block per account, `unlockPair` lifts one pair.
