# ADR 0007: PostgreSQL in a package of its own

**English** · [Deutsch](0007-postgres-package.de.md)

- **Status:** accepted
- **Date:** 2026-12-26
- **Issue:** #510 (part of #275, A8)
- **Extends:** [ADR 0002](0002-workbench-from-ablago.md), section 6

## Context

ADR 0002 settled that SQLite is the default and PostgreSQL stays where it already pays off: in Ablago, with full-text search, several processes and several servers on one database. It left open where the code around PostgreSQL lives. In Ablago it grew over months, and most of it says nothing about documents: the connection and its settings file, locks between processes, a health check, migrations. Ablago's backup now moves to basis-app as well and needs parts of it there.

## Decision

1. **A package of its own, `@basis-app/postgres`.** `@basis-app/server` does not depend on it and SQLite apps install nothing. The driver `postgres` is a peer dependency, so an app has exactly one copy of it and chooses its version.
2. **The code moves, as ADR 0002 says:** the same logic with its tests, English names.
3. **No log and no texts.** The package reports through callbacks and short words such as `no-database` or `hanging`. The app writes its log and speaks to people in its own languages.
4. **An app keeps what it has.** Name and columns of the migration table, the number of the migration lock and the names of the fields in the settings file can be set, so that Ablago takes the package over without touching a single installation.
5. **Tests need a real PostgreSQL.** They start one themselves on the runners. In CI a missing one is an error, never a skipped test.

What stays in Ablago: its tables and migrations, tenants, the search extensions, the environment variables and the measurement of its own data access.

## Consequences

- An app that outgrows SQLite finds the lessons of Ablago ready: a pool that cannot block itself, "hanging" told apart from "refused", no start on the database of a newer version.
- Two storage technologies in the family mean two sets of tests. The package stays small for that reason: no query builder, no abstraction over both.
- A new package needs its first release with a token (`docs/guides/ci.md`, "Releases").

## Not now

- A `Store` of `@basis-app/server` on PostgreSQL. It comes when Ablago's accounts move.
- Moving an app from SQLite to PostgreSQL or back.
