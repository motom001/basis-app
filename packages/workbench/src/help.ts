/**
 * The manual and "Support the project" at the foot of the Workbench. From Ablago (motom001/dms),
 * paths shared/src/hilfe.ts, server/src/oberflaeche/hilfe.ts and the foot of
 * web/src/werkbank/Werkbank.tsx.
 *
 * Help opens online (the manual of the matching version on the web) or offline (the copy the app
 * serves itself); the installation chooses. Each area's `help` is a page of the admin manual,
 * relative to its start, with an optional anchor: "backup/" or "backup/#restore".
 */

export type HelpMode = "online" | "offline";

/** What the browser needs to build help links; part of the frame answer. */
export interface HelpInfo {
  readonly mode: HelpMode;
  /** Admin manual on the web; `{version}` is filled in. */
  readonly online?: string;
  /** Admin manual served by the app itself, e.g. "/help/admin/". */
  readonly offline?: string;
  /** "Support the project"; without it no support link. */
  readonly sponsor?: string;
  readonly version: string;
}

const page = (base: string, path: string) => {
  const start = base.endsWith("/") ? base : `${base}/`;
  return `${start}${path.replace(/^\/+/u, "")}`;
};

/**
 * Link into the admin manual for a page ("" = its start), or `null` without any manual. Offline
 * falls back to online and the other way round when only one exists.
 */
export function manualHref(info: HelpInfo | null | undefined, path = ""): string | null {
  if (!info) return null;
  const online = info.online?.replaceAll("{version}", encodeURIComponent(info.version));
  const offline = info.offline;
  const base = info.mode === "offline" ? (offline ?? online) : (online ?? offline);
  return base ? page(base, path) : null;
}

/** Only http(s) links and paths of the app itself: a stored value never becomes `javascript:`. */
export function safeLink(value: string | undefined): string | undefined {
  if (!value) return undefined;
  if (value.startsWith("/") && !value.startsWith("//")) return value;
  try {
    const url = new URL(value);
    return url.protocol === "https:" || url.protocol === "http:" ? value : undefined;
  } catch {
    return undefined;
  }
}
