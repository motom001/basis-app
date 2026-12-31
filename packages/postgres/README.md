# @basis-app/postgres

**English** · [Deutsch](README.de.md)

PostgreSQL for apps that need a database server.

## What is in it

- **The connection:** try settings, say in one word why it fails, keep them safe in a file.
- **Migrations:** bring the tables to the newest state, all or nothing.
- **Backup and restore** for the backup of `@basis-app/server`, without `pg_dump`.
- **For running it:** locks between processes, a health check, the size of the pool.

## What it is for

A database server can be away, full or too old, and several processes can get in each other's way. The package brings what helps against that in everyday use, so that your app does not hang and says what is wrong.

## When you need it

- **When your app already uses PostgreSQL,** or several processes write to the same data.
- **When you need what only PostgreSQL has,** such as its extensions.
- **Not** for most apps: SQLite from [`@basis-app/server`](../server/README.md) needs no database server, and there is nothing to set up.

## Build it in

Why it is a package of its own: [ADR 0007](../../docs/adr/0007-postgres-package.md). The driver [`postgres`](https://www.npmjs.com/package/postgres) is a peer dependency, so the app decides its version.

```sh
npm install @basis-app/postgres postgres
```

```ts
import {
  checkConnection,
  connect,
  ConnectionFile,
  HealthCheck,
  LockConnection,
  migrate,
  ownLockSession,
  urlFromSettings,
  WAIT_FOR_CONNECTION_S,
} from "@basis-app/postgres";

const file = new ConnectionFile({ path: "/data/secret/database.json" });
const stored = await file.read(); // null before the first start
const check = await checkConnection(stored.settings, async (sql) => null);
if (!check.ok) console.warn(check.problem, check.technical); // "password", "no-answer", "no-database" …

const url = urlFromSettings(stored.settings);
const sql = connect(url, { max: 9, waitSeconds: WAIT_FOR_CONNECTION_S });
await migrate(sql, { folder: "/app/migrations" });

const health = new HealthCheck(sql);
await health.check(); // { state: "ok" | "hanging" | "refused", since, forSeconds }

const locks = new LockConnection(ownLockSession(url, "Pantry locks"));
const lock = await locks.take({ space: 1, name: "nightly" }, "nightly");
if (lock) {
  // … work that only one process may do
  await lock.release();
}
```

The package writes no log and has no texts for people. It reports through callbacks (`onLost`, `onSlow`, `onWait` …) and short words (`problem`, `state`), and the app says it in its own languages.

## Parts

| Part                                                   | What it does                                                                                                                                                                                               |
| ------------------------------------------------------ | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `connect`, `isWaitTimeout`, `poolUsage`, `atMost`      | A pool whose queries give up after a while instead of hanging for ever                                                                                                                                     |
| `ConnectionFile`, `settingsFromUrl`, `urlFromSettings` | Where the database is, in a file only its owner can read. `fields` and `extra` fit a file an app already has                                                                                               |
| `checkConnection`, `explainError`, `createDatabase`    | Tries settings and says in one word why it fails; whether the user may create a missing database                                                                                                           |
| `migrate`, `NewerDatabaseError`                        | Runs the `.sql` files of a folder in order, all or nothing, one process at a time. Refuses a database that a newer version has migrated. `table` fits a table an app already has                           |
| `postgresSource`                                       | The database as a source of the backup of `@basis-app/server`, without pg_dump, see below                                                                                                                  |
| `LockConnection`                                       | Locks between processes over one connection outside the pool: for one piece of work (`take`), for as long as the app runs (`standing`), and a sign of life that tells whether a process is alone (`alive`) |
| `HealthCheck`                                          | `SELECT 1` over the pool of the requests, so that a full pool shows too                                                                                                                                    |
| `WaitProbe`, `PoolMeter`, `sessionCounts`              | How long requests wait for a connection; the meter runs only while someone asks                                                                                                                            |
| `connectionCount`, `shareConnections`, `poolSize`      | How many connections, and how several processes share them                                                                                                                                                 |
| `retryOnDeadlock`                                      | Runs a transaction again after a deadlock                                                                                                                                                                  |
| `authMethod`, `serverMajorVersion`, `judgeVersion`     | How PostgreSQL wants the app to sign in (MD5 is deprecated), and whether its version is supported                                                                                                          |

**Why locks have a connection of their own:** a lock that borrows a connection from the pool holds it while its work waits for another one. With enough locks at once the pool blocks itself for ever. PostgreSQL ties these locks to the session and allows any number of them in one.

## Backup

```ts
import { Backups, folderSource } from "@basis-app/server";
import { postgresSource } from "@basis-app/postgres";

const backups = new Backups({
  sources: [
    postgresSource({
      sql,
      url,
      migrations: { folder: "/app/migrations" },
      withoutRows: ["sessions"],
      countTables: ["jars", "users"],
    }),
    folderSource({ path: "/data/files" }),
  ],
  // … folder, settings, backupKey
});
```

The app reads its own tables, all at one point in time, while others keep writing. The backup holds rows and the list of migrations, no tables or indexes. So it does not depend on the version of PostgreSQL and also serves a move to a new one.

- **What stays out:** `withoutRows` (sessions, an index that triggers fill again), `withoutColumns` (what the database computes) and `onlyRows` (only some rows, as an SQL condition).
- **Restore:** a second schema is built next to the current one, with the migrations the backup knew, its rows (straight from the backup, never readable on disk), and then today's migrations. `check` can look at it or adjust it. Only when every source is checked do the two schemas swap their names. If anything fails before, the current data was never touched.
- **Previous state:** dropped when it was backed up first, otherwise kept for `keepPreviousDays` (7) as `restore_previous_…`.
- **Test restore:** the same up to the swap, then the schema is dropped.

A restore replaces the whole schema (`public`). Extensions such as `pg_trgm` therefore belong in a schema of their own, or they go with the previous one, and rights given to other database users have to be given again. The app's connections find the new tables by themselves; what the app remembers in memory it has to read again, most simply by a restart. Tables that refer to each other in a circle do not work: whichever is filled first refers to rows that are not there yet, and the test restore says so.

## Tests

The tests run against a real PostgreSQL: the one in `TEST_DATABASE_URL` (its user may create databases), or a fresh one in a temporary folder when the programs are installed under `/usr/lib/postgresql`. Without either, those tests are skipped on your computer and fail in CI.
