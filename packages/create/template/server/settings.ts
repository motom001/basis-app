/** Settings from the environment. None is required; each starts with the app's prefix. */
import { APP } from "../shared/app.ts";

export const setting = (key: string): string | undefined =>
  process.env[`${APP.prefix}_${key}`]?.trim() || undefined;

/** PORT: default 3000. */
export const port = Number(setting("PORT") ?? 3000);
/** DATA_DIR: the database and the server key; default `./.data`. */
export const dataDir = setting("DATA_DIR") ?? ".data";
/** PUBLIC_URL: the address people use, for example your reverse proxy's. */
export const publicUrl = (setting("PUBLIC_URL") ?? `http://localhost:${port}`).replace(/\/+$/u, "");
/** DEMO=1: start with made-up notes (`npm run dev` always does). */
export const demo = setting("DEMO") === "1";
/** LOG_LEVEL: how much the log tells, until an admin chooses it in the Workbench; `debug` for 24 hours. */
export const logLevel = setting("LOG_LEVEL");
/** TRUST_PROXY: whose X-Forwarded-For counts; default `auto`. */
export const trustProxy = setting("TRUST_PROXY");
