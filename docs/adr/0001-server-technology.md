# ADR 0001: Technology of @basis-app/server

**English** · [Deutsch](0001-server-technology.de.md)

Sign-in, rights, the connection for AI assistants and the log are built once and fit into every app, whatever server it runs on.

![Browser, AI assistant and script reach your app, your app hands the request to the package, the package keeps its data in one SQLite file](pictures/0001.en.svg)

## Aim

- **An app keeps its own server.** Ablago runs on Fastify, DomusVox on plain `node:http`; the package decides neither framework nor front end.
- **Safe without being an expert.** What is hard to get right (passwords, tokens, second factor) is settled here, with safe defaults.
- **An AI assistant connects by address alone,** after the open specification of MCP.
- **Nothing extra to run and nothing to pay.** No database server, no service on the internet.

## Decisions

### 1. HTTP binding: Web `Request` → `Response`

Every route is a function on the Web types Node brings along; `undefined` means "not mine", so the app goes on with its own routes. `nodeListener` turns it into a listener for `node:http`, Fastify and the like.

**Why:** it is a standard, needs no dependency, works in every framework and in tests without a server. A Fastify plugin would have forced a new server on the others, a router such as Hono a framework on everyone.

### 2. Storage: one `Store` interface, SQLite first

Everything the package keeps goes through `Store`. Two implementations come along: in memory for tests, and one SQLite file through `node:sqlite`, built into Node. Both pass the same tests.

**Why a database at all:** some things plain files do badly: a unique e-mail address, "use this code only once" when two requests arrive together, counters shared by all processes, a log that only grows. **Why SQLite:** it does all of that in one file, with nothing to run, and carries a household or a small office easily.

| Storage                   | For                                         | Against                                                                         |
| ------------------------- | ------------------------------------------- | ------------------------------------------------------------------------------- |
| **SQLite file** (default) | nothing to run, atomic, one file to back up | one machine only                                                                |
| PostgreSQL                | several machines, full-text search          | a second container to run and back up; see [ADR 0007](0007-postgres-package.md) |
| JSON files                | no dependency                               | no atomic "only once", every app would build its own locking                    |

`better-sqlite3` is left out: it needs a native build for every platform.

### 3. Passwords: Argon2id

With the parameters OWASP recommends (19 MiB, two passes, one lane). Each hash carries its parameters, so they can rise later; a weaker one is made anew at the next sign-in. Node's own `crypto.argon2` runs when it is there (from 24.7), otherwise `@node-rs/argon2`. Only two run at a time per process, and a full queue answers 503.

**Why:** Argon2id makes guessing expensive even with graphics cards. The limit keeps many sign-ins at once from using up the memory. A build in pure WebAssembly is left out because it would block the whole server for every check. Ablago's scrypt hashes are accepted, so nobody needs a new password.

### 4. Second factor in the package

Codes from an authenticator app (RFC 6238) are computed with `node:crypto`, each one works once; the secret is encrypted, recovery codes are kept only as hashes. Passkeys stand next to them.

**Why:** the calculation is about 40 lines and tested against the official examples. A dependency would be more risk than help.

### 5. Tokens: random, stored as hashes, no JWT

Sessions, codes, access and refresh tokens are random strings with a readable start (`bas_at_` …). Only their SHA-256 hash is stored.

**Why:** the MCP endpoint lives in the same app and can look a token up. Taking a right away works at once. A JWT stays valid until it runs out, or needs the same lookup after all. And whoever reads the database holds no token.

### 6. OAuth 2.1 following the MCP specification

Discovery (RFC 9728, RFC 8414), code flow with PKCE, tokens bound to their resource (RFC 8707), refresh tokens that change with every use. A client registers itself, brings a metadata document, or is set up by an admin with a fixed ID.

**Why:** Claude and others then find everything from the address. A refresh token used twice ends the connection, because then somebody has a copy.

### 7. One check for rights, confirmation and log

One function answers allow, confirm or deny, for AI assistants, scripts and people alike. A change is confirmed with a preview, bound to exactly this call. The log only grows, and each entry carries the hash of the one before.

**Why:** what is checked in one place cannot be forgotten in another. The chain shows when somebody changed an entry afterwards. How rights are set is in [ADR 0006](0006-one-table-of-rights.md).

### 8. Pages without script

Sign-in, second factor and consent are HTML from the server, in the look of `@basis-app/ui`. Only passkeys need script.

**Why:** an AI assistant opens these pages in a bare browser window. They have to work there, independent of the app's front end.

### 9. Emergency access is local

Whoever can write into the data folder puts a file `RESCUE` there and gets a one-time link for 15 minutes.

**Why:** whoever can write there already has the data, so no new door opens. Over the network there is nothing to find, and no password lies on the disk.

### 10. Sign in once for several apps

Two ways, one per home: every app trusts the same provider (Authentik, Keycloak …), or one app is the provider for the others. The manual explains both ([Sign in once](../manual/sso.md)).

**Why:** many homes have a provider already; the others should not have to run one. Each app still decides itself what a person may do.

## What follows

- An app needs Node 22.13 or newer; from Node 24.7 on without any native package.
- The package holds code that matters for security. It stays small, is tested against the official examples and every change is reviewed for security.
