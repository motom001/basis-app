# @basis-app/server

**English** · [Deutsch](README.de.md)

Accounts, sign-in, OAuth 2.1 for MCP connectors, rights and a log, shared by every app of the family. Framework-free: an app keeps its own server ([ADR 0001](../../docs/adr/0001-server-technology.md)).

## What is in it

- **Accounts and sign-in:** password, passkeys, second factor, sign-in through a provider, invitations and roles.
- **Rights and log:** who may do what, and who did what.
- **Access for programs:** AI assistants over MCP, API keys and a REST API, with approvals before something changes.
- **Running the app:** encrypted backup and restore, maintenance mode, recycle bin, saved versions, e-mail, the first start with a setup code.
- **Storage:** one SQLite file, without a database server.

## What it is for

Sign-in, encryption and backup are the parts where a mistake costs most. Here they are built and tested once. The package is no framework: every part takes a web `Request` and returns a `Response`, so your app keeps its own server.

## When you need it

- **As soon as people sign in to your app** or it keeps data worth a backup.
- **As soon as an AI assistant or a script should use your app.**
- **Not** when everything runs in the browser and nobody signs in.

You can take single parts, such as the backup without the accounts. If your app needs PostgreSQL, add [`@basis-app/postgres`](../postgres/README.md).

## Storage

```ts
import { sqliteStore } from "@basis-app/server";

const store = sqliteStore({ path: "/data/accounts.db" });
```

`sqliteStore` keeps everything in one SQLite file through `node:sqlite` (Node ≥ 22.13, no native build) and applies missing migrations on open. `memoryStore()` is for tests. Another database fits behind the `Store` interface. With a backup, open it through `reopenableStore`, so that a restore can exchange the file while the app runs ([manual](../../docs/manual/backup.md#for-app-developers)).

## Saved versions of the app's entries

`Versions` keeps who changed what and when, compares two versions and restores one, for every kind of entry the app registers; `versionsRoutes` answers under `/api/versions`. How to use it: [handbook, "Saved versions of an entry"](../../website/handbook/pages/versions.md).

## Connectors (OAuth 2.1 for MCP)

`OAuthServer` lets an app such as Claude add the installation as a custom connector by its address alone. `oauthRoutes(oauth)` answers the metadata (RFC 9728, RFC 8414), registration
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
`Confirmations`, and every call is logged (guide section 5). With `Approvals`, the app asks the person
itself before an AI assistant or an API key changes something, with push notifications (`WebPush`, guide section 7a).

## Single sign-on (one app as provider)

`IdentityProvider` lets one installation sign people in to the other apps of the home: with
`OPENID_SCOPE` among the OAuth scopes and `ssoRoutes(idp, { oauth, oauthRoutes: oauthRoutes(oauth), authenticate })`
in place of `oauthRoutes(oauth)`, the authorization server also answers OpenID Connect (discovery, ES256 keys,
ID tokens, `userinfo`) for fixed apps an admin marked as "app of this home". See
[docs/manual/sso.md](../../docs/manual/sso.md).

## Guide

How to add the package to an app, with `node:http` and Fastify: [docs/guides/server.md](../../docs/guides/server.md) ([Deutsch](../../docs/guides/server.de.md)).
