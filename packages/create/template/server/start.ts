/** Opens the data folder and starts the app with it; for `main.ts` and for `npm run dev`. */
import { mkdirSync } from "node:fs";
import { join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { loadServerKey, sqliteStore } from "@basis-app/server";
import { sqliteErrorStore, sqliteReportStore, startLog } from "@basis-app/workbench/server";
import { createApp } from "./app.ts";
import { dataDir, logLevel, publicUrl } from "./settings.ts";

export async function startApp(options: { readonly demo: boolean; readonly version?: string }) {
  mkdirSync(dataDir, { recursive: true, mode: 0o700 });
  const store = sqliteStore({ path: join(dataDir, "app.db") });
  const key = loadServerKey(join(dataDir, "server.key"));
  // Reports may carry pictures, so they have a file of their own.
  const kept = new DatabaseSync(join(dataDir, "errors.db"));
  const app = createApp({
    store,
    key,
    publicUrl,
    logFolder: join(dataDir, "log"),
    ...(logLevel ? { logLevel } : {}),
    dataDir,
    errorStore: sqliteErrorStore(kept),
    reportStore: sqliteReportStore(kept),
    ...options,
  });
  // Keeps the log as an admin chose it, and writes start and stop.
  await startLog({
    log: app.log,
    store: store.settings,
    logLevel,
    ...(options.version ? { version: options.version } : {}),
  });
  await app.start();
  // No account and no password here: whoever opens the fresh app sets it up in the browser.
  const hint = (await app.waiting())
    ? "Open it in the browser now and set it up."
    : "Set up already.";
  return { app, hint };
}
