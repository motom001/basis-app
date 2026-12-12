/**
 * Schema of the SQLite store, one numbered step per entry. A step is never changed after it was released;
 * changes come as a new step. `PRAGMA user_version` holds the number of the last step applied.
 */
export const MIGRATIONS: readonly string[] = [
  // 1: accounts
  `CREATE TABLE accounts (
     id TEXT PRIMARY KEY,
     email TEXT NOT NULL UNIQUE,
     name TEXT NOT NULL,
     role TEXT NOT NULL,
     locked INTEGER NOT NULL DEFAULT 0,
     locale TEXT,
     created_at INTEGER NOT NULL,
     updated_at INTEGER NOT NULL
   ) STRICT;`,
  // 2: log, chained by hash
  `CREATE TABLE log (
     seq INTEGER PRIMARY KEY,
     at INTEGER NOT NULL,
     actor TEXT,
     via TEXT NOT NULL,
     via_id TEXT,
     action TEXT NOT NULL,
     target TEXT,
     result TEXT NOT NULL,
     details TEXT NOT NULL,
     prev_hash TEXT NOT NULL,
     hash TEXT NOT NULL
   ) STRICT;
   CREATE INDEX log_actor ON log (actor, seq);
   CREATE INDEX log_at ON log (at);`,
  // 3: last sign-in, to tell used accounts from invitations
  `ALTER TABLE accounts ADD COLUMN last_signin_at INTEGER;`,
];
