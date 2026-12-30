/** Opens the data folder and starts the app with it; for `main.ts` and for `npm run dev`. */
import { randomBytes } from "node:crypto";
import { mkdirSync } from "node:fs";
import { join } from "node:path";
import { loadServerKey, sqliteStore } from "@basis-app/server";
import { createApp } from "./app.ts";
import { adminEmail, dataDir, publicUrl } from "./settings.ts";

export async function startApp(options: { readonly demo: boolean; readonly version?: string }) {
  mkdirSync(dataDir, { recursive: true, mode: 0o700 });
  const store = sqliteStore({ path: join(dataDir, "app.db") });
  const key = loadServerKey(join(dataDir, "server.key"));
  const app = createApp({ store, key, publicUrl, ...options });
  const password = randomBytes(12).toString("base64url");
  const signIn = (await app.firstAccount(adminEmail, password))
    ? `${adminEmail} / ${password} (shown only now)`
    : "with the account from the first start";
  return { app, signIn };
}
