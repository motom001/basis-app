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
];
