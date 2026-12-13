/**
 * The backup page on the server (#200): the overview's notices and card, and the rule that binds
 * the backup routes to the area. The routes themselves are `backupRoutes` of `@basis-app/server`
 * (#33); this part only reads the backup's state through a port, so the Workbench does not depend
 * on the server package. From Ablago (motom001/dms), path web/src/werkbank/sicherung/hinweise.tsx
 * (the notices the overview showed).
 *
 * The app passes `state` (usually `async () => ({ status: await backups.status(), storage: await
 * backups.storage() })`), adds `overview` to the Workbench's `overview` sources and `rules` to its
 * route rules.
 */
import type { OverviewSource } from "../ports.js";
import { rule, type RouteRule } from "../server/routes.js";
import {
  backupCard,
  backupNotices,
  type BackupNoticeOptions,
  type BackupStatus,
  type BackupStorage,
} from "./backup.js";
import { offsiteNotices, type OffsiteStatus } from "./offsite.js";

export interface BackupOverviewOptions extends BackupNoticeOptions {
  /** The backup's state: `status()` and, for the space notice, `storage()` of the backup part. */
  state(): Promise<{ readonly status: BackupStatus; readonly storage: BackupStorage | null }>;
  /** Start of the backup routes; default "/api/backup". */
  readonly api?: string;
  /** The off-site copy's state (`offsite.status()` of the server, #201); its notices join. */
  offsite?(): Promise<OffsiteStatus | null>;
}

export interface BackupServer {
  /** Binds the backup routes to the area (`createWorkbenchServer`'s `rules`). */
  readonly rules: readonly RouteRule[];
  /** Notices and the test restore card for the overview (#51). */
  readonly overview: OverviewSource;
}

export function createBackupServer(options: BackupOverviewOptions): BackupServer {
  const area = options.area ?? "backup";
  const api = (options.api ?? "/api/backup").replace(/\/$/u, "");
  const notices = { ...options, area };
  return {
    rules: [rule("*", api, area), rule("*", `${api}/*`, area)],
    overview: {
      area,
      async notices() {
        const { status, storage } = await options.state();
        const away = await options.offsite?.().catch(() => null);
        return [
          ...backupNotices(status, storage, notices),
          ...(away ? offsiteNotices(away, notices) : []),
        ];
      },
      async cards() {
        const { status } = await options.state();
        return [backupCard(status, notices)];
      },
    },
  };
}
