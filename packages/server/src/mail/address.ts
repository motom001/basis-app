// From Ablago (motom001/dms), server/src/einstellungen/betrieb.ts (pruefeAdresse).
import { MailError } from "./mail-error.js";
import { withoutSlash } from "../trim.js";

/**
 * Normalises the public address of the installation: `nas:8080` becomes `http://nas:8080`, a trailing slash goes,
 * query and anchor are refused. Empty = not maintained.
 */
export function checkPublicUrl(value: unknown): string {
  const raw = typeof value === "string" ? value.trim() : "";
  if (!raw) return "";
  const withScheme = /^[a-z][a-z0-9+.-]*:\/\//i.test(raw) ? raw : `http://${raw}`;
  let u: URL;
  try {
    u = new URL(withScheme);
  } catch {
    throw new MailError(422, { key: "address.invalid" });
  }
  if (u.protocol !== "http:" && u.protocol !== "https:")
    throw new MailError(422, { key: "address.scheme" });
  if (u.search || u.hash || withScheme.includes("?") || withScheme.includes("#"))
    throw new MailError(422, { key: "address.queryOrHash" });
  if (u.username || u.password) throw new MailError(422, { key: "address.invalid" });
  return `${u.protocol}//${u.host}${withoutSlash(u.pathname)}`;
}

/** True for `localhost`, `*.localhost` and loopback addresses: links with it work only on this device. */
export function isLocalhost(url: string): boolean {
  let host: string;
  try {
    host = new URL(url).hostname.toLowerCase();
  } catch {
    return false;
  }
  return (
    host === "localhost" ||
    host.endsWith(".localhost") ||
    /^127\.\d+\.\d+\.\d+$/.test(host) ||
    host === "[::1]" ||
    host === "0.0.0.0"
  );
}
