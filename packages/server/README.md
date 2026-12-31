# @basis-app/server

Accounts, sign-in, OAuth 2.1 for MCP connectors, rights and a log, shared by Ablago, DomusVox, laserlog and CustosHome. Framework-free: an app keeps its own server ([ADR 0001](../../docs/adr/0001-server-technology.md)).

**Status:** in progress, milestone "server: accounts and OAuth for MCP". Not on npm yet.

## Storage

```ts
import { sqliteStore } from "@basis-app/server";

const store = sqliteStore({ path: "/data/accounts.db" });
```

`sqliteStore` keeps everything in one SQLite file through `node:sqlite` (Node ≥ 22.13, no native build) and applies missing migrations on open. `memoryStore()` is for tests. Another database fits behind the `Store` interface.

## Saved versions of the app's entries

`Versions` keeps who changed what and when, compares two versions and restores one, for every kind of entry the app registers; `versionsRoutes` answers under `/api/versions`. How to use it: [handbook, "Saved versions of an entry"](../../website/handbook/pages/versions.md).

## Connectors (OAuth 2.1 for MCP)

`OAuthServer` lets an app such as Claude add the installation as a custom connector by its address alone
(taken over from DomusVox). `oauthRoutes(oauth)` answers the metadata (RFC 9728, RFC 8414), registration
(RFC 7591), `/oauth/authorize` with PKCE, `/oauth/token` and `/oauth/revoke` as a Web `Request` → `Response`
handler. Admins can also set up an app with a fixed client ID and secret, limit the allowed return addresses,
and turn on client ID metadata documents. Refresh tokens are replaced on every use; a reused one or a code used
twice ends the connection. Wire `accounts.onAccessEnded((id) => oauth.endAccount(id))` so that locked or
deleted accounts lose their connections. At the MCP endpoint, `oauth.authenticate(bearerOf(req))` gives the
account, the scopes in force and an actor for the log; without it answer `unauthorized(oauth)`.

## MCP tools

`McpTools` holds the app's tools (name, titles in English and German, kind, JSON Schema of the input, `run`,
and `preview` for write tools) and registers them in `Rights`; tools come and go while the server runs.
`mcpRoutes({ oauth, rights, confirmations, log, tools, server })` serves them over MCP Streamable HTTP: only
the tools the person and the connection may use are listed, input is checked, write tools go through
`Confirmations`, and every call is logged (#191, guide section 5). With `Approvals`, the app asks the person
itself before an AI assistant or an API key changes something, with push notifications (`WebPush`, #561, guide section 7a).

## Single sign-on (one app as provider)

`IdentityProvider` lets one installation sign people in to the other apps of the home (#32): with
`OPENID_SCOPE` among the OAuth scopes and `ssoRoutes(idp, { oauth, oauthRoutes: oauthRoutes(oauth), authenticate })`
in place of `oauthRoutes(oauth)`, the authorization server also answers OpenID Connect (discovery, ES256 keys,
ID tokens, `userinfo`) for fixed apps an admin marked as "app of this home". See
[docs/manual/sso.md](../../docs/manual/sso.md).

## Guide

How to add the package to an app, with `node:http` and Fastify: [docs/guides/server.md](../../docs/guides/server.md) ([Deutsch](../../docs/guides/server.de.md)).
