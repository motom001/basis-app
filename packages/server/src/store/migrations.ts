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
  // 4: passwords and sessions
  `CREATE TABLE passwords (
     account_id TEXT PRIMARY KEY REFERENCES accounts (id) ON DELETE CASCADE,
     hash TEXT NOT NULL,
     updated_at INTEGER NOT NULL
   ) STRICT;
   CREATE TABLE sessions (
     id TEXT PRIMARY KEY,
     token_hash TEXT NOT NULL UNIQUE,
     account_id TEXT NOT NULL REFERENCES accounts (id) ON DELETE CASCADE,
     created_at INTEGER NOT NULL,
     last_used_at INTEGER NOT NULL,
     expires_at INTEGER NOT NULL,
     user_agent TEXT NOT NULL,
     address TEXT NOT NULL,
     fresh_until INTEGER
   ) STRICT;
   CREATE INDEX sessions_account ON sessions (account_id);`,
  // 5: second factor, pending sign-ins, settings
  `CREATE TABLE totp (
     account_id TEXT PRIMARY KEY REFERENCES accounts (id) ON DELETE CASCADE,
     sealed_secret TEXT,
     confirmed_at INTEGER,
     last_step INTEGER,
     draft_secret TEXT,
     draft_expires_at INTEGER
   ) STRICT;
   CREATE TABLE recovery_codes (
     account_id TEXT NOT NULL REFERENCES accounts (id) ON DELETE CASCADE,
     code_hash TEXT NOT NULL,
     created_at INTEGER NOT NULL,
     PRIMARY KEY (account_id, code_hash)
   ) STRICT;
   CREATE TABLE pending_signins (
     token_hash TEXT PRIMARY KEY,
     account_id TEXT NOT NULL REFERENCES accounts (id) ON DELETE CASCADE,
     expires_at INTEGER NOT NULL,
     failures INTEGER NOT NULL DEFAULT 0
   ) STRICT;
   CREATE TABLE settings (
     key TEXT PRIMARY KEY,
     value TEXT NOT NULL
   ) STRICT;`,
  // 6: short-lived state (counters, claims, expiring entries)
  `CREATE TABLE short_state (
     kind TEXT NOT NULL,
     key TEXT NOT NULL,
     count INTEGER NOT NULL DEFAULT 0,
     value TEXT,
     until INTEGER,
     PRIMARY KEY (kind, key)
   ) STRICT;
   CREATE INDEX short_state_until ON short_state (until);`,
  // 7: OAuth apps and connections
  `CREATE TABLE oauth_clients (
     id TEXT PRIMARY KEY,
     name TEXT NOT NULL,
     redirect_uris TEXT NOT NULL,
     auth TEXT NOT NULL,
     secret_hash TEXT,
     source TEXT NOT NULL,
     created_at INTEGER NOT NULL,
     fetched_at INTEGER
   ) STRICT;
   CREATE TABLE oauth_grants (
     id TEXT PRIMARY KEY,
     client_id TEXT NOT NULL REFERENCES oauth_clients (id) ON DELETE CASCADE,
     account_id TEXT NOT NULL REFERENCES accounts (id) ON DELETE CASCADE,
     scopes TEXT NOT NULL,
     resource TEXT NOT NULL,
     created_at INTEGER NOT NULL,
     last_used_at INTEGER,
     access_hash TEXT NOT NULL UNIQUE,
     access_until INTEGER NOT NULL,
     refresh_hash TEXT NOT NULL UNIQUE,
     refresh_until INTEGER NOT NULL,
     previous_refresh_hash TEXT,
     UNIQUE (client_id, account_id)
   ) STRICT;
   CREATE INDEX oauth_grants_account ON oauth_grants (account_id);
   CREATE INDEX oauth_grants_previous ON oauth_grants (previous_refresh_hash);`,
  // 8: recycle bin (#34); an entry goes when its account goes, the app empties that person's bin first
  `CREATE TABLE recycle_bin (
     id TEXT PRIMARY KEY,
     batch_id TEXT NOT NULL,
     kind TEXT NOT NULL,
     item_id TEXT NOT NULL,
     deleted_by TEXT REFERENCES accounts (id) ON DELETE CASCADE,
     deleted_at INTEGER NOT NULL,
     expires_at INTEGER NOT NULL,
     UNIQUE (kind, item_id)
   ) STRICT;
   CREATE INDEX recycle_bin_batch ON recycle_bin (batch_id);
   CREATE INDEX recycle_bin_deleted_by ON recycle_bin (deleted_by);
   CREATE INDEX recycle_bin_expires ON recycle_bin (expires_at);`,
  // 9: API keys (#45); only the SHA-256 hash of a key is kept, a key goes with its account
  `CREATE TABLE api_keys (
     id TEXT PRIMARY KEY,
     account_id TEXT NOT NULL REFERENCES accounts (id) ON DELETE CASCADE,
     name TEXT NOT NULL,
     prefix TEXT NOT NULL,
     hash TEXT NOT NULL UNIQUE,
     level TEXT NOT NULL,
     tool TEXT,
     expires_at INTEGER,
     created_at INTEGER NOT NULL,
     last_used_at INTEGER
   ) STRICT;
   CREATE INDEX api_keys_account ON api_keys (account_id);`,
  // 10: passkeys (#44); only public keys, an entry goes when its account goes
  `CREATE TABLE passkeys (
     id TEXT PRIMARY KEY,
     account_id TEXT NOT NULL REFERENCES accounts (id) ON DELETE CASCADE,
     credential_id TEXT NOT NULL UNIQUE,
     public_key TEXT NOT NULL,
     counter INTEGER NOT NULL,
     name TEXT NOT NULL,
     rp_id TEXT NOT NULL,
     transports TEXT NOT NULL,
     multi_device INTEGER NOT NULL,
     created_at INTEGER NOT NULL,
     last_used_at INTEGER
   ) STRICT;
   CREATE INDEX passkeys_account ON passkeys (account_id, created_at);`,
  // 11: service accounts (#72)
  `CREATE TABLE service_accounts (
     id TEXT PRIMARY KEY,
     owner TEXT NOT NULL,
     owner_id TEXT NOT NULL,
     name TEXT NOT NULL,
     rights TEXT NOT NULL,
     paused INTEGER NOT NULL DEFAULT 0,
     paused_at INTEGER,
     paused_by TEXT,
     created_at INTEGER NOT NULL,
     updated_at INTEGER NOT NULL,
     last_active_at INTEGER,
     UNIQUE (owner, owner_id)
   ) STRICT;`,
  // 12: details of the request log (#338): steps, raw input and answer beside a line of the log
  `CREATE TABLE request_details (
     seq INTEGER PRIMARY KEY,
     at INTEGER NOT NULL,
     size INTEGER NOT NULL,
     body TEXT NOT NULL
   ) STRICT;`,
  // 13: extra rights of an API key that the app defines (#349), a JSON list of ids
  `ALTER TABLE api_keys ADD COLUMN extras TEXT NOT NULL DEFAULT '[]';`,
  // 14: versions of the app's entries (#625); states as JSON, never secrets
  `CREATE TABLE versions (
     kind TEXT NOT NULL,
     item TEXT NOT NULL,
     number INTEGER NOT NULL,
     name TEXT NOT NULL,
     data TEXT NOT NULL,
     author TEXT NOT NULL,
     operation TEXT,
     restored_from INTEGER,
     started_at INTEGER NOT NULL,
     ended_at INTEGER NOT NULL,
     deleted TEXT,
     PRIMARY KEY (kind, item, number)
   ) STRICT;`,
];
