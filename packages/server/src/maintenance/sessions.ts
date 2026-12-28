import type { Store } from "../store/types.js";
import type { MaintenanceSession } from "./routes.js";

/**
 * Maintenance mode on the accounts of this package (#557): `endOtherSessions` for `Maintenance` and `sessions` for
 * `maintenanceRoutes`, straight from the app's `Store`.
 */
export function maintenanceSessions(store: Pick<Store, "accounts" | "sessions">): {
  endOtherSessions(exceptSessionId: string | null): Promise<number>;
  sessions(currentSessionId: string | null): Promise<MaintenanceSession[]>;
} {
  return {
    async endOtherSessions(except) {
      let ended = 0;
      for (const account of await store.accounts.list())
        ended += await store.sessions.deleteByAccount(account.id, except ?? undefined);
      return ended;
    },
    async sessions(current) {
      const lines: (MaintenanceSession & { at: number })[] = [];
      for (const account of await store.accounts.list())
        for (const s of await store.sessions.listByAccount(account.id))
          lines.push({
            id: s.id,
            name: account.name || account.email,
            admin: account.role === "admin",
            current: s.id === current,
            userAgent: s.userAgent,
            address: s.address,
            lastUsed: new Date(s.lastUsedAt).toISOString(),
            at: s.lastUsedAt,
          });
      return lines.sort((a, b) => b.at - a.at).map(({ at: _, ...line }) => line);
    },
  };
}
