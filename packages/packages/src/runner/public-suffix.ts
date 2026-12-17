/**
 * Registrable domain of a host (#396) after the Public Suffix List (built-in copy, `public-suffix-list.ts`):
 * `p42-caldav.icloud.com` → `icloud.com`, `cloud.example.co.uk` → `example.co.uk`. With it the runner lets a call of
 * a user's instance reach hosts of the same domain as the address the user entered (redirects at the provider).
 * From Ablago (motom001/dms), path server/src/grundlagen/public-suffix.ts.
 *
 * Rules as on publicsuffix.org: the longest matching rule wins, an exception (`!www.ck`) before all, without a
 * matching rule `*` (the last label). A domain under a suffix of the private part of the list (`*.github.io`,
 * `*.duckdns.org`) often belongs to someone else there: it gets no registrable domain (null).
 */
import { isIP } from "node:net";
import { PSL_ICANN, PSL_PRIVATE } from "./public-suffix-list.js";

type Kind = "icann" | "private";
let rules: Map<string, Kind> | null = null;

function load(): Map<string, Kind> {
  if (rules) return rules;
  const m = new Map<string, Kind>();
  for (const [text, kind] of [
    [PSL_ICANN, "icann"],
    [PSL_PRIVATE, "private"],
  ] as const)
    for (const r of text.split("\n")) if (r) m.set(r, kind);
  rules = m;
  return m;
}

/** Public suffix of a host in lower case and ASCII, with the kind of its rule. */
export function publicSuffix(host: string): { suffix: string; kind: Kind } | null {
  const h = host.toLowerCase().replace(/\.$/u, "");
  if (!h || isIP(h.replace(/^\[|\]$/gu, "")) || h.split(".").some((l) => !l)) return null;
  const r = load();
  const labels = h.split(".");
  // Exceptions first: `!city.kawasaki.jp` makes `kawasaki.jp` the suffix, not `city.kawasaki.jp`.
  for (let i = 0; i < labels.length; i++) {
    const kind = r.get(`!${labels.slice(i).join(".")}`);
    if (kind) return { suffix: labels.slice(i + 1).join("."), kind };
  }
  for (let i = 0; i < labels.length; i++) {
    const rest = labels.slice(i).join(".");
    const exact = r.get(rest);
    if (exact) return { suffix: rest, kind: exact };
    const star = i + 1 < labels.length ? r.get(`*.${labels.slice(i + 1).join(".")}`) : undefined;
    if (star) return { suffix: rest, kind: star };
  }
  return { suffix: labels[labels.length - 1]!, kind: "icann" };
}

/**
 * Registrable domain (suffix and one label before it); null for IP addresses, when the host is a suffix itself or
 * the suffix comes from the private part of the list.
 */
export function registrableDomain(host: string): string | null {
  const e = publicSuffix(host);
  if (!e || e.kind === "private") return null;
  const h = host.toLowerCase().replace(/\.$/u, "");
  if (h === e.suffix) return null;
  const front = h.slice(0, h.length - e.suffix.length - 1).split(".");
  return `${front[front.length - 1]}.${e.suffix}`;
}
