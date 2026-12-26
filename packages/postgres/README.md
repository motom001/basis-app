# @basis-app/postgres

PostgreSQL for apps that need a database server, taken over from Ablago ([ADR 0007](../../docs/adr/0007-postgres-package.md)). Most apps do not: SQLite from `@basis-app/server` is the default and needs none of this. The driver [`postgres`](https://www.npmjs.com/package/postgres) is a peer dependency, so the app decides its version.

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
| `LockConnection`                                       | Locks between processes over one connection outside the pool: for one piece of work (`take`), for as long as the app runs (`standing`), and a sign of life that tells whether a process is alone (`alive`) |
| `HealthCheck`                                          | `SELECT 1` over the pool of the requests, so that a full pool shows too                                                                                                                                    |
| `WaitProbe`, `PoolMeter`, `sessionCounts`              | How long requests wait for a connection; the meter runs only while someone asks                                                                                                                            |
| `connectionCount`, `shareConnections`, `poolSize`      | How many connections, and how several processes share them                                                                                                                                                 |
| `retryOnDeadlock`                                      | Runs a transaction again after a deadlock                                                                                                                                                                  |
| `authMethod`, `serverMajorVersion`, `judgeVersion`     | How PostgreSQL wants the app to sign in (MD5 is deprecated), and whether its version is supported                                                                                                          |

**Why locks have a connection of their own:** a lock that borrows a connection from the pool holds it while its work waits for another one. With enough locks at once the pool blocks itself for ever. PostgreSQL ties these locks to the session and allows any number of them in one.

## Tests

The tests run against a real PostgreSQL: the one in `TEST_DATABASE_URL` (its user may create databases), or a fresh one in a temporary folder when the programs are installed under `/usr/lib/postgresql`. Without either, those tests are skipped on your computer and fail in CI.
