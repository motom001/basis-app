# @basis-app/server

Accounts, sign-in, OAuth 2.1 for MCP connectors, rights and a log, shared by Ablago, DomusVox, laserlog and CustosHome. Framework-free: an app keeps its own server ([ADR 0001](../../docs/adr/0001-server-technology.md)).

**Status:** in progress, milestone "server: accounts and OAuth for MCP". Not on npm yet.

## Storage

```ts
import { sqliteStore } from "@basis-app/server";

const store = sqliteStore({ path: "/data/accounts.db" });
```

`sqliteStore` keeps everything in one SQLite file through `node:sqlite` (Node ≥ 22.13, no native build) and applies missing migrations on open. `memoryStore()` is for tests. Another database fits behind the `Store` interface.
