# ADR 0001: Technology of @basis-app/server

**English** · [Deutsch](0001-server-technology.de.md)

- **Status:** proposed
- **Date:** 2026-12-12
- **Issue:** #12, milestone "server: accounts and OAuth for MCP"

## Context

`@basis-app/server` brings accounts, sign-in with a second factor, sign-in protection, emergency access, sessions, an OAuth 2.1 authorization server for MCP connectors, rights per person and tool with confirmation, and a log to every app of the family. The apps differ:

- **DomusVox** serves everything from plain `node:http` and keeps its data in sealed JSON files. It already has its own OAuth for AI apps (`packages/hub/src/oauth.ts`).
- **Ablago** runs on Fastify with PostgreSQL and has the most complete accounts (scrypt hashes, TOTP, sign-in protection, emergency sheet and RESCUE file, API keys).
- **laserlog** and **CustosHome** are smaller and start fresh.

So the package must not decide the app's framework or database (persona Dana), must be safe by default (Sam, Lea), and must follow the MCP authorization spec so that Claude and other clients connect by address alone (the AI assistant). Costs stay at zero (Mo).

## Decisions

### 0. Source: Ablago's code, taken over and adapted

Thomas decided on 2026-12-12: Ablago's account and sign-in code is the base, because it is further along and tested in use. Module by module it is taken into `@basis-app/server` with its rules, limits and tests, translated to English and freed from Fastify and PostgreSQL by the decisions below. Stored data stays compatible where it matters (Ablago's scrypt password hashes still verify and are rehashed). Ablago itself is only read here; its own coordinator moves it onto the package. DomusVox's OAuth code is the source for the OAuth part where Ablago has none.

### 1. HTTP binding: Web `Request` → `Response`, with a `node:http` adapter

The package's routes are one function `handle(request: Request): Promise<Response | undefined>` on the Web Fetch types that Node ≥ 22 has built in; `undefined` means "not mine", so the app goes on with its own routes. A small adapter `toNodeHandler()` turns it into `(req, res, next)` for `node:http`, Express-like stacks and Fastify (`reply.hijack()` in a catch-all route).

| Option                                | For                                                                                  | Against                                           |
| ------------------------------------- | ------------------------------------------------------------------------------------ | ------------------------------------------------- |
| **Web `Request`/`Response`** (chosen) | standard, no dependency, works in every Node framework and in tests without a server | needs an adapter for `node:http` (about 60 lines) |
| Fastify plugin                        | Ablago uses Fastify                                                                  | DomusVox would have to rebuild its server         |
| Hono / another router                 | neat routing                                                                         | a framework decision for every app                |

Protected routes of the app use `authenticate(request)` and `authorize(...)` directly, without any router.

### 2. Storage: one `Store` interface; SQLite through `node:sqlite` first

Everything the package keeps goes through a `Store` interface (accounts, credentials, sessions, sign-in counters, OAuth clients, codes and tokens, rights, confirmations, log). Two implementations come with the package: in memory (tests) and SQLite using the built-in `node:sqlite` (Node ≥ 22.13: no native build, one file in the data folder). Migrations are numbered SQL files. Every store runs the same test suite. A PostgreSQL store for Ablago can follow behind the same interface.

`better-sqlite3` was weighed and left out: native build per platform (NAS, ARM), while `node:sqlite` comes with Node.

**Does every app need a database?** Not a database server. The package needs a few things that plain files do badly: a unique e-mail address, "use this code only once" when two requests arrive together, counters of failed sign-ins shared by all processes, and a log that only grows. SQLite gives all of that in one file next to the app's other data, with nothing extra to run, and a backup is a copy of that file (with the server key). It carries the load of a household or a small office easily. PostgreSQL is worth it only where an app already runs it (Ablago) or runs several servers on one database; then the app uses a PostgreSQL store behind the same interface. Apps that keep their own data in files (DomusVox) stay with files and add one SQLite file for accounts.

| Storage                     | For                                                    | Against                                                                          |
| --------------------------- | ------------------------------------------------------ | -------------------------------------------------------------------------------- |
| **SQLite file** (default)   | nothing to run, atomic, one file to back up            | one machine only                                                                 |
| PostgreSQL (optional store) | several processes and machines, what Ablago runs today | a second container to run and back up                                            |
| JSON files                  | no dependency                                          | no atomic "only once", no shared counters, every app would build its own locking |

### 3. Passwords: Argon2id

Argon2id with OWASP parameters (m = 19 MiB, t = 2, p = 1), PHC string format (`$argon2id$v=19$m=…,t=…,p=…$salt$hash`), so that parameters can rise later; weaker hashes are rehashed after the next successful sign-in. Implementation: `crypto.argon2` built into Node (from 24.7) when present, otherwise `@node-rs/argon2` (prebuilt binaries, runs off the main thread) as an optional dependency. A pure-WASM build was left out because it blocks the event loop for every check. Like Ablago, at most a few hash runs at a time per process; a full queue answers `503` with `Retry-After`.

### 4. Second factor: TOTP in the package

RFC 6238 is about 40 lines on `node:crypto` (HMAC-SHA1, 6 digits, 30 s, ±1 step, each step used once), tested against the RFC vectors. No dependency. The secret is encrypted with AES-256-GCM using the server key; recovery codes are kept only as hashes. The QR code is rendered on the server as SVG by a small dependency-free encoder or, if that grows too large, by one small, maintained package; the decision is made in that pull request. Passkeys (WebAuthn) are a later issue.

### 5. Tokens: opaque, stored as hashes, no JWT

Session cookies, authorization codes, access and refresh tokens, confirmation tokens and one-time links are random (≥ 256 bit) strings with a readable prefix (`bas_at_`, `bas_rt_` …). Only their SHA-256 hash is stored. The MCP endpoint lives in the same app as the authorization server, so it can look tokens up directly; revocation takes effect at once. JWTs were left out: they would need key rotation and still a lookup for instant revocation.

### 6. OAuth 2.1 following the MCP authorization spec

Following MCP authorization 2025-11-25 and 2026-07-28 and Claude's connector requirements:

- Metadata: RFC 9728 (`/.well-known/oauth-protected-resource[/<path>]`) and RFC 8414 (`/.well-known/oauth-authorization-server`); `401` with `WWW-Authenticate: Bearer resource_metadata="…", scope="…"`, `403 insufficient_scope` for missing rights.
- Authorization code with PKCE `S256` only, `resource` (RFC 8707) bound into the token's audience, `iss` in the response (RFC 9207).
- Client registration: Client ID Metadata Documents (preferred by the 2026 spec), Dynamic Client Registration (RFC 7591, still used by Claude as a fallback) and fixed client ID/secret created by an admin. Redirect URIs must be allowed; presets are `https://claude.ai/api/mcp/auth_callback` and loopback on any port.
- Refresh tokens rotate on every use, reuse ends the connection, revocation per RFC 7009. Token endpoint takes form-encoded bodies.

The package does not implement MCP itself. The demo app uses the official MCP TypeScript SDK and puts `authenticate` and `authorize` in front of it.

### 7. Rights, confirmation and log are general

Rights are levels per tool or action (`none`, `read`, `confirm`, `write`) per role with overrides per person, cut down to what the connection was granted. One function answers allow, confirm or deny, for MCP tools as well as for web routes. A `confirm` answer comes with a preview step and a one-time token bound to account, connection, tool and a hash of the arguments. The log is append-only through the API, chained by hash, and has no delete for ordinary accounts.

### 8. Pages: server-rendered HTML with `@basis-app/ui` styles

Sign-in, second factor, consent, sessions, connected apps and account management are HTML rendered on the server from small template functions, styled with `@basis-app/ui` (`tokens.css`, `parts.css`, `web.css`) and working without script. They must work in a plain browser window that an AI client opens, independent of the app's own front end and of React or Preact. Texts are dictionaries in English and German; the language follows the account, then `Accept-Language`. Later, the Workbench can show the same data with React building blocks through the JSON API.

### 9. Emergency access is local

A command in the container (`basis-server rescue`) or a `RESCUE` file in the data folder makes a one-time link valid for 15 minutes; no password is written to disk, nothing is reachable from the network without that link. Whoever can write into the container already has the data, so no new door opens (as in Ablago).

### 10. Single sign-on later, not blocked

Accounts have stable random IDs, each installation has an issuer URL, and the authorization server is a separate module. Two paths stay open, neither in the first stage:

- **Sign in through an OpenID Connect provider** (#39), as Ablago does today: every app of a home trusts the same provider (Authentik, Keycloak, Entra ID …), accounts are matched by e-mail, an admin group comes from a claim, and password sign-in can be kept for admins as emergency access. This is the cheaper way to one sign-in for several apps, because the provider already exists in many homes.
- **One app as provider for the others**: the authorization server issues ID tokens (OpenID Connect) to the other apps.

The sign-in step is therefore one module with several methods (password + second factor now, provider later), and the account store does not assume that every account has a password.

## Consequences

- Apps add the package without changing their framework; DomusVox and Ablago move over step by step (#31).
- Node ≥ 22.13 is required (`node:sqlite`); Node 24 is recommended (built-in Argon2).
- One optional native dependency (`@node-rs/argon2`) on Node 22; none on Node 24.
- The package carries security-critical code itself (TOTP, OAuth). It is kept small, tested against RFC vectors and reviewed per pull request from the security perspective.
