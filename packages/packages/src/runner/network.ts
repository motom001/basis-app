/**
 * Network of packages: only to addresses named in the manifest (HTTPS, public addresses) and to service addresses
 * the admin confirmed (HTTP or HTTPS, may be in the home network), and in a call of a user's instance to the
 * addresses that user entered (#396: HTTPS, public addresses). No credentials in the address, no redirects,
 * size and time limits, answers piece by piece. Only the host goes to the log, never path, query or contents; a
 * traced call also takes its requests raw (#411), masked and cut, for the request log to keep when it is set to.
 * From Ablago (motom001/dms), path server/src/laeufer/prozess.ts (netz, netzWeiter, netzZiel, netzSammler).
 */
import { type Socket, connect as tcpConnect, isIP } from "node:net";
import { type PeerCertificate, type TLSSocket, connect as tlsConnect } from "node:tls";
import {
  AddressBlocked,
  addressAllowed,
  checkingLookup,
  dnsAll,
  type Resolve,
} from "./addresses.js";
import { registrableDomain } from "./public-suffix.js";
import { type NetRaw, RAW_MAX, rawMasker } from "./raw.js";
import type { HostAnswer } from "./worker.js";

const MB = 1048576;
/** Largest answer of one network call. */
export const NET_MAX = 10 * MB;
/** From this body size on, an upload may take as long as the whole call. */
export const NET_LONG_FROM = MB;
/** Longest value of one header that `net_header` hands to the module. */
export const NET_HEADER_MAX = 8192;
/** Time for one network call, or for each piece of a streamed answer. */
export const NET_MS = 30_000;
/** WebSocket snapshot (`net_ws`): default and longest time to listen, and the quiet time that ends it. */
export const WS_MS = 10_000;
export const WS_MAX_MS = 30_000;
export const WS_QUIET_MS = 500;
/** At most so many further messages (`send`) per snapshot. */
export const WS_SEND_MAX = 50;
/** TLS snapshot (`net_tls`): default and longest time to listen, and the quiet time that ends it. */
export const TLS_MS = 5_000;
export const TLS_MAX_MS = 30_000;
export const TLS_QUIET_MS = 300;

/** What a package may reach: from its manifest, and the service addresses the admin confirmed. */
export interface NetworkGrant {
  manifest: readonly string[];
  confirmed?: readonly string[];
  /**
   * Pinned certificates of confirmed HTTPS service addresses (#193): origin (`https://nas.home.example:5001`) →
   * SHA-256 fingerprint the admin confirmed. Only that certificate is accepted there, self-signed or expired or
   * not; any other one refuses the call. Origins without a pin need a certificate a public CA signed.
   */
  pinned?: Readonly<Record<string, string>>;
  /**
   * Certificates the admin trusts for every confirmed HTTPS address whose host they name (#277), e.g. one wildcard
   * certificate for `*.home.example`. They count next to the pin of an address, never for manifest addresses.
   */
  trusted?: readonly TrustedName[];
  /**
   * Addresses a user entered in the settings of their own instance (#396, `scope: "public"`): `https://` only, public
   * targets only, the host with its port or a host of the same registrable domain. `home`: the admin allowed the
   * exact host of this address in the home network.
   */
  user?: ReadonlyArray<{ address: string; home: boolean }>;
}

/** A certificate of the list of trusted ones (#277): its fingerprint and the host names it covers. */
export interface TrustedName {
  fingerprint: string;
  names: readonly string[];
}

/** One line of the network log of a call: method, host, status, counts and bytes; nothing else. */
export interface NetLogEntry {
  from: string;
  until: string;
  method: string;
  host: string;
  status: number | null;
  count: number;
  sent: number;
  received: number;
  refused?: true;
  /** The requests of this line raw (#411), when the call was traced; masked and cut. */
  raw?: NetRaw[];
}

const fail = (status: number, text: string): HostAnswer => ({
  status,
  body: new TextEncoder().encode(text),
});

/**
 * The text of a failed fetch for the module: fetch says only "fetch failed" and keeps the reason in its cause
 * (custoshome#83). The cause's message and code are added, so a package can tell a certificate it does not trust
 * (`DEPTH_ZERO_SELF_SIGNED_CERT`), a refused connection (`ECONNREFUSED`) and a timeout apart.
 */
export function errorText(e: unknown): string {
  const text = e instanceof Error ? e.message : String(e);
  const cause = (e as { cause?: unknown } | null)?.cause as
    { message?: unknown; code?: unknown; errors?: unknown } | undefined;
  if (!cause || typeof cause !== "object") return text;
  const first = Array.isArray(cause.errors)
    ? (cause.errors[0] as typeof cause | undefined)
    : undefined;
  const message = String(cause.message || first?.message || "").trim();
  const code = String(cause.code || first?.code || "").trim();
  const reason = [message, code && !message.includes(code) ? `(${code})` : ""]
    .filter(Boolean)
    .join(" ");
  return reason ? `${text}: ${reason}` : text;
}

/** Host of an address for the log, without path, query and credentials. */
export function netHost(url: string): string {
  try {
    return new URL(url).host || "?";
  } catch {
    return "?";
  }
}

/** Method of a network call (default GET): only `^[A-Z]{1,10}$` after upper-casing, else null (refused). */
export function netMethod(m: unknown): string | null {
  const x = m === undefined || m === null ? "GET" : typeof m === "string" ? m.toUpperCase() : "";
  return /^[A-Z]{1,10}$/.test(x) ? x : null;
}

/** Is url under the address e: same origin, same path or below? */
function under(u: URL, e: string): boolean {
  let x: URL;
  try {
    x = new URL(e);
  } catch {
    return false;
  }
  return (
    x.origin === u.origin &&
    (u.pathname === x.pathname ||
      u.pathname.startsWith(x.pathname.endsWith("/") ? x.pathname : `${x.pathname}/`) ||
      x.pathname === "/")
  );
}

/** Host with port (https: 443 by default), as user addresses are compared. */
const hostPort = (u: URL) => `${u.hostname.toLowerCase()}:${u.port || "443"}`;

/**
 * May a call of a user's instance reach this address (#396)? `exact`: host and port of the address the user entered
 * (CalDAV needs the root, not only the path below). `domain`: another host of the same registrable domain with the
 * same port (iCloud redirects to `p42-caldav.icloud.com`), not for IP addresses and not under a suffix of the private
 * part of the Public Suffix List. `https://` only, no credentials, no encoded slashes.
 * From Ablago (motom001/dms), path server/src/laeufer/benutzer-netz.ts.
 */
export function userTarget(url: string, address: string | null): "exact" | "domain" | null {
  if (!address) return null;
  let u: URL;
  let a: URL;
  try {
    u = new URL(url);
    a = new URL(address);
  } catch {
    return null;
  }
  if (
    u.protocol !== "https:" ||
    a.protocol !== "https:" ||
    u.username ||
    u.password ||
    /%2f|%5c/iu.test(u.pathname)
  )
    return null;
  if (hostPort(u) === hostPort(a)) return "exact";
  const d = registrableDomain(a.hostname);
  if (!d || (u.port || "443") !== (a.port || "443")) return null;
  return registrableDomain(u.hostname) === d ? "domain" : null;
}

/** What an address is allowed for; see {@link netTarget}. */
export type NetTarget = "confirmed" | "manifest" | "user" | "userHome";

/**
 * What the address is allowed for: `confirmed` (a service address the admin entered; may be in the home network),
 * `manifest` (only from the manifest: public addresses only, checked on connect), `user` (an address the user
 * entered, #396: public only, checked on connect), `userHome` (the exact host of such an address that the admin
 * allowed in the home network), or null (not allowed).
 */
export function netTarget(url: string, grant: NetworkGrant): NetTarget | null {
  let u: URL;
  try {
    u = new URL(url);
  } catch {
    return null;
  }
  if (u.username || u.password) return null;
  // Encoded slashes: `/v1/..%2Fadmin` lies under `/v1/` for this check, but a service that decodes `%2F` before
  // resolving the path lands at `/admin`. Only a service address confirmed without a path takes them: there every
  // path is allowed anyway, and some APIs need them (a topic of an MQTT broker as one part of the path).
  const encoded = /%2f|%5c/i.test(u.pathname);
  if (
    (u.protocol === "https:" || u.protocol === "http:") &&
    (grant.confirmed ?? []).some((e) => under(u, e) && (!encoded || new URL(e).pathname === "/"))
  )
    return "confirmed";
  if (encoded) return null;
  if (u.protocol === "https:" && grant.manifest.some((e) => under(u, e))) return "manifest";
  for (const x of grant.user ?? []) {
    const t = userTarget(url, x.address);
    if (t) return t === "exact" && x.home ? "userHome" : "user";
  }
  return null;
}

/** May the target reach the home network: a confirmed service address, or a user's host the admin allowed. */
const homeOf = (t: NetTarget) => t === "confirmed" || t === "userHome";

/** Different entries per call, done and refused each on their own; the rest adds up in one entry. */
export const NET_ENTRIES_MAX = 50;
/** Characters of a host in the log (a DNS name has 253 at most, plus the port). */
const HOST_MAX = 260;

/** Collects the network calls of one call: same method, host, status and refusal add up. */
export function netLog(now: () => string = () => new Date().toISOString()) {
  const m = new Map<string, NetLogEntry>();
  const different = { done: 0, refused: 0 };
  let raws = 0;
  return {
    add(x: {
      method: string;
      url: string;
      status: number | null;
      sent: number;
      received: number;
      refused?: boolean;
      raw?: NetRaw;
    }) {
      const kind = x.refused ? "refused" : "done";
      let method = /^[A-Z]{1,10}$/.test(x.method) ? x.method : "?";
      let host = netHost(x.url).slice(0, HOST_MAX);
      let status = x.status;
      let k = `${method}|${host}|${status}|${kind}`;
      if (!m.has(k) && different[kind]++ >= NET_ENTRIES_MAX) {
        [method, host, status] = ["*", "…", null];
        k = kind;
      }
      const t = now();
      let e = m.get(k);
      if (!e) {
        e = {
          from: t,
          until: t,
          method,
          host,
          status,
          count: 0,
          sent: 0,
          received: 0,
          ...(x.refused ? { refused: true as const } : {}),
        };
        m.set(k, e);
      }
      e.count++;
      e.sent += x.sent;
      e.received += x.received;
      e.until = t;
      if (x.raw && raws < RAW_MAX) {
        raws++;
        (e.raw ??= []).push(x.raw);
      }
      return e;
    },
    list: () => [...m.values()],
  };
}
export type NetLog = ReturnType<typeof netLog>;

/** A header of a plain record, by name in any case. */
function headerOf(h: Record<string, string>, name: string): string | null {
  for (const [k, v] of Object.entries(h)) if (k.toLowerCase() === name) return v;
  return null;
}

/* ---------- Checked connections ---------- */

type AgentClass = new (o: unknown) => unknown;
const DISPATCHER_KEY = /^undici\.globalDispatcher\.(\d+)$/;

/**
 * The `Agent` class of the undici built into Node, taken from the global dispatcher (no dependency). Its key
 * changes with the undici version; the highest one holding an `Agent` is taken. None found: null, and the network
 * stays closed rather than open without a check.
 */
function agentClass(): AgentClass | null {
  const g = globalThis as unknown as Record<symbol, { constructor?: unknown } | undefined>;
  const candidates = Object.getOwnPropertySymbols(g)
    .map((s) => ({ s, n: Number(DISPATCHER_KEY.exec(s.description ?? "")?.[1] ?? Number.NaN) }))
    .filter((k) => Number.isFinite(k.n))
    .sort((x, y) => y.n - x.n);
  for (const { s } of candidates) {
    const k = g[s]?.constructor;
    if (typeof k === "function" && k.name === "Agent") return k as AgentClass;
  }
  return null;
}

const dispatchers = new Map<string, unknown>();

/** A dispatcher whose lookup checks every address on connect; null if Node offers none. */
export async function checkedDispatcher(
  home: boolean,
  resolve: Resolve = dnsAll,
): Promise<unknown> {
  const key = String(home);
  if (resolve === dnsAll && dispatchers.has(key)) return dispatchers.get(key);
  // The global dispatcher appears with the first fetch.
  if (!agentClass()) await fetch("data:,").catch(() => undefined);
  const Agent = agentClass();
  if (!Agent) return null;
  const d = new Agent({ connect: { lookup: checkingLookup(home, resolve) } });
  if (resolve === dnsAll) dispatchers.set(key, d);
  return d;
}

/**
 * The certificates accepted at a confirmed HTTPS address besides one a public CA signed: its pin (#193) and the
 * trusted certificates that name its host (#277). Empty: only a public CA counts. `authority`: may a certificate a
 * public CA signed still count (not when the address has a pin of its own)?
 */
function acceptedAt(url: string, grant: NetworkGrant): { pins: string[]; authority: boolean } {
  const u = new URL(url);
  if (u.protocol !== "https:") return { pins: [], authority: true };
  const pin = normalFingerprint(grant.pinned?.[u.origin]);
  const host = u.hostname.replace(/^\[|\]$/g, "");
  const pins = new Set(pin ? [pin] : []);
  for (const t of grant.trusted ?? []) {
    const fp = normalFingerprint(t.fingerprint);
    if (fp && namesCover(t.names, host)) pins.add(fp);
  }
  return { pins: [...pins].sort(), authority: !pin };
}

/** An IP right in the host has nothing to resolve; it is checked here. */
export function hostIpBlocked(url: string, home: boolean): boolean {
  const host = new URL(url).hostname.replace(/^\[|\]$/g, "");
  return isIP(host) !== 0 && !addressAllowed(host, home);
}

/* ---------- Pinned certificates (#193) ---------- */

/** A fingerprint as `AB:CD:…` (64 hex digits, upper case); null if it is none. */
export function normalFingerprint(f: unknown): string | null {
  if (typeof f !== "string") return null;
  const hex = f.replace(/[:\s]/g, "").toUpperCase();
  return /^[0-9A-F]{64}$/.test(hex) ? hex.match(/../g)!.join(":") : null;
}

/**
 * The host names a certificate covers (#277): its DNS and IP names, or its common name when it has none. Lower
 * case, as they stand (`*.home.example` stays a wildcard).
 */
export function certificateNames(c: Pick<PeerCertificate, "subject" | "subjectaltname">): string[] {
  const names = new Set<string>();
  for (const part of (c.subjectaltname ?? "").split(/,\s*/)) {
    const m = /^(DNS|IP Address):(.+)$/i.exec(part.trim());
    if (m?.[2]) names.add(m[2].trim().toLowerCase());
  }
  const cn = c.subject?.CN;
  if (!names.size && typeof cn === "string" && cn) names.add(cn.toLowerCase());
  return [...names];
}

/**
 * Does one of these names cover the host (#277)? Exact, or a wildcard for exactly one label at the left
 * (`*.home.example` covers `nas.home.example`, not `home.example` and not `a.nas.home.example`).
 */
export function namesCover(names: readonly string[], host: string): boolean {
  const h = host
    .replace(/^\[|\]$/g, "")
    .replace(/\.$/, "")
    .toLowerCase();
  if (!h) return false;
  return names.some((raw) => {
    const n = raw.replace(/\.$/, "").toLowerCase();
    if (n === h) return true;
    if (!n.startsWith("*.") || isIP(h)) return false;
    const rest = n.slice(2);
    const dot = h.indexOf(".");
    return rest.includes(".") && dot > 0 && h.slice(dot + 1) === rest;
  });
}

/** The certificate of a pinned address is not the confirmed one. */
export class CertificateChanged extends Error {
  constructor(
    readonly host: string,
    readonly seen: string,
  ) {
    super(`the certificate of ${host} is not the confirmed one (now ${seen})`);
  }
}

interface ConnectOptions {
  hostname: string;
  port: string | number;
  servername?: string;
}

/**
 * A dispatcher for a pinned address (#193) or one a trusted certificate names (#277): TLS without the usual chain
 * and host name check, but the certificate must be one of `fingerprints`, or, with `authority`, one a public CA
 * signed for the host. The checking lookup still decides which addresses are reachable.
 */
export async function pinnedDispatcher(
  fingerprints: string | readonly string[],
  home: boolean,
  resolve: Resolve = dnsAll,
  authority = false,
): Promise<unknown> {
  const pins = new Set(
    (typeof fingerprints === "string" ? [fingerprints] : fingerprints)
      .map(normalFingerprint)
      .filter((f): f is string => f !== null),
  );
  if (!pins.size) return null;
  const key = `pin|${[...pins].sort().join(",")}|${home}|${authority}`;
  if (resolve === dnsAll && dispatchers.has(key)) return dispatchers.get(key);
  if (!agentClass()) await fetch("data:,").catch(() => undefined);
  const Agent = agentClass();
  if (!Agent) return null;
  const lookup = checkingLookup(home, resolve);
  const connect = (o: ConnectOptions, done: (e: Error | null, s?: TLSSocket) => void) => {
    const host = o.hostname.replace(/^\[|\]$/g, "");
    const socket = tlsConnect({
      host,
      port: Number(o.port) || 443,
      ...(isIP(host) ? {} : { servername: o.servername || host }),
      rejectUnauthorized: false,
      ALPNProtocols: ["http/1.1"],
      lookup: lookup as never,
    });
    let answered = false;
    const answer = (e: Error | null, s?: TLSSocket) => {
      if (answered) return;
      answered = true;
      done(e, s);
    };
    socket.once("secureConnect", () => {
      const seen = normalFingerprint(socket.getPeerCertificate().fingerprint256) ?? "?";
      if (!pins.has(seen) && !(authority && socket.authorized)) {
        socket.destroy();
        answer(new CertificateChanged(host, seen));
        return;
      }
      answer(null, socket);
    });
    socket.once("error", (e) => answer(e));
  };
  const d = new Agent({ connect });
  if (resolve === dnsAll) dispatchers.set(key, d);
  return d;
}

/** What the admin sees before confirming a certificate. */
export interface CertificateInfo {
  fingerprint: string;
  subject: string;
  issuer: string;
  validFrom: string;
  validTo: string;
  selfSigned: boolean;
  /** Would a public CA's chain and the host name be accepted without a pin? */
  trusted: boolean;
  /** The host names it covers (#277): DNS and IP names, else its common name. */
  names?: string[];
}

const nameOf = (n: PeerCertificate["subject"] | undefined) =>
  n
    ? Object.entries(n)
        .map(([k, v]) => `${k}=${String(v)}`)
        .join(", ")
    : "";

/**
 * Fetches the certificate a confirmed HTTPS service address shows, for the admin to confirm on first contact (or
 * after a change). Sends nothing but the TLS handshake. Home network addresses allowed, never-addresses not.
 * With `authorities` (PEM, #563), `trusted` says whether one of them signed it, whatever host it names: a device at
 * home carries its number, not its address.
 */
export function probeCertificate(
  url: string,
  options: { resolve?: Resolve; ms?: number; authorities?: string } = {},
): Promise<CertificateInfo> {
  const u = new URL(url);
  if (u.protocol !== "https:")
    return Promise.reject(new Error("only https addresses have a certificate"));
  const host = u.hostname.replace(/^\[|\]$/g, "");
  if (isIP(host) && !addressAllowed(host, true)) return Promise.reject(new AddressBlocked(host));
  return new Promise((ok, no) => {
    const socket = tlsConnect({
      host,
      port: Number(u.port) || 443,
      ...(isIP(host) ? {} : { servername: host }),
      rejectUnauthorized: false,
      ...(options.authorities
        ? { ca: options.authorities, checkServerIdentity: () => undefined }
        : {}),
      lookup: checkingLookup(true, options.resolve ?? dnsAll) as never,
    });
    socket.setTimeout(options.ms ?? NET_MS, () => socket.destroy(new Error("time limit reached")));
    socket.once("secureConnect", () => {
      const c = socket.getPeerCertificate();
      const subject = nameOf(c.subject);
      const issuer = nameOf(c.issuer);
      ok({
        fingerprint: normalFingerprint(c.fingerprint256) ?? "?",
        subject,
        issuer,
        validFrom: new Date(c.valid_from).toISOString(),
        validTo: new Date(c.valid_to).toISOString(),
        selfSigned: subject === issuer,
        trusted: socket.authorized,
        names: certificateNames(c),
      });
      socket.end();
    });
    socket.once("error", no);
  });
}

/** Reads an answer up to `max` bytes, piece by piece; too large: null, and the connection is aborted. */
export async function readLimited(
  r: Response,
  max: number,
  abort: () => void,
  piece?: (b: Uint8Array) => void,
): Promise<Uint8Array | null> {
  const length = Number(r.headers.get("content-length"));
  if (Number.isFinite(length) && length > max) {
    abort();
    return null;
  }
  if (!r.body) return new Uint8Array(0);
  const reader = r.body.getReader();
  const pieces: Uint8Array[] = [];
  let read = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    read += value.length;
    if (read > max) {
      abort();
      return null;
    }
    piece?.(value);
    pieces.push(value);
  }
  const out = new Uint8Array(read);
  let at = 0;
  for (const p of pieces) {
    out.set(p, at);
    at += p.length;
  }
  return out;
}

/* ---------- Network calls of one package call ---------- */

/**
 * Cookies of one package call, by origin: what a service sets with `Set-Cookie` goes back to the same origin on
 * the following requests of the same call, as a browser would keep a session. Only name and value are kept;
 * `Max-Age=0` or an `Expires` in the past removes a cookie. The module never sees them: a package can neither read
 * a cookie nor set the `Cookie` header itself, and the jar ends with the call.
 */
export function cookieJar() {
  const jar = new Map<string, Map<string, string>>();
  return {
    take(url: string, r: Response) {
      const lines =
        typeof r.headers.getSetCookie === "function"
          ? r.headers.getSetCookie()
          : (r.headers.get("set-cookie") ?? "").split(/,(?=\s*[^;=\s]+=)/).filter(Boolean);
      if (!lines.length) return;
      const origin = new URL(url).origin;
      const cookies = jar.get(origin) ?? new Map<string, string>();
      for (const line of lines) {
        const [pair = "", ...attributes] = line.split(";");
        const eq = pair.indexOf("=");
        if (eq < 1) continue;
        const name = pair.slice(0, eq).trim();
        const value = pair.slice(eq + 1).trim();
        if (!/^[!#$%&'*+.^_`|~0-9A-Za-z-]+$/.test(name) || /[\s",;\\]/.test(value)) continue;
        const gone = attributes.some((a) => {
          const [k = "", v = ""] = a.split("=").map((x) => x.trim());
          if (/^max-age$/i.test(k)) return Number(v) <= 0;
          if (/^expires$/i.test(k)) return Date.parse(v) < Date.now();
          return false;
        });
        if (gone) cookies.delete(name);
        else cookies.set(name, value);
      }
      jar.set(origin, cookies);
    },
    header(url: string): string | undefined {
      const cookies = jar.get(new URL(url).origin);
      if (!cookies?.size) return undefined;
      return [...cookies].map(([k, v]) => `${k}=${v}`).join("; ");
    },
  };
}

interface Stream {
  reader: ReadableStreamDefaultReader<Uint8Array>;
  read: number;
  end: AbortController;
  entry: NetLogEntry;
  raw?: NetRaw;
}

/** The open connection of a call (`net_open`). */
interface Connection {
  socket: Socket;
  entry: NetLogEntry;
  /** What came and was not read yet, and how many bytes that is. */
  pieces: Buffer[];
  waiting: number;
  /** Bytes received in all. */
  read: number;
  /** Why it is over; null while it stands. */
  ended: HostAnswer | null;
  wake: (() => void) | null;
}

export interface NetworkOptions {
  grant: NetworkGrant;
  /** Paused packages get no network at all (a second safeguard). */
  paused?: boolean;
  /** Time of the whole call, for streamed answers and large uploads. */
  callMs: number;
  log?: NetLog;
  /** For tests: fetch, WebSocket and name resolution. */
  fetch?: typeof globalThis.fetch;
  webSocket?: typeof globalThis.WebSocket;
  resolve?: Resolve;
  /**
   * Take the requests raw (#411): the secret settings of the connection are masked wherever they appear. Only for
   * a traced call; the request log decides whether anything of it is kept.
   */
  raw?: { secrets: readonly string[] };
}

/**
 * The network of one package call: `net` (whole answer or opened as a stream), `next` (next piece) and `header`
 * (one header of the last answer, #225).
 * Error statuses for the module: -1 bad request, -2 refused, -3 too large, -4 network error.
 */
export function packageNetwork(o: NetworkOptions) {
  const log = o.log ?? netLog();
  const doFetch = o.fetch ?? globalThis.fetch;
  const cookies = cookieJar();
  const masker = o.raw ? rawMasker(o.raw.secrets) : null;
  let stream: Stream | null = null;
  let connection: Connection | null = null;
  /** Headers of the last answer; a new call or a failed one forgets them. */
  let lastHeaders: Headers | null = null;

  const refused = (method: string, url: string, why: string) => {
    log.add({ method, url, status: null, sent: 0, received: 0, refused: true });
    return fail(-2, why);
  };

  async function net(
    json: string,
    body: Uint8Array | undefined,
    streamed: boolean,
  ): Promise<HostAnswer> {
    let a: {
      method?: unknown;
      methode?: unknown;
      url?: unknown;
      headers?: unknown;
      kopf?: unknown;
    };
    try {
      a = JSON.parse(json) as typeof a;
    } catch {
      return fail(-1, "request is not JSON");
    }
    lastHeaders = null;
    const url = String(a.url ?? "");
    // Ablago's packages write methode and kopf.
    const method = netMethod(a.method ?? a.methode);
    const sent = body?.length ?? 0;
    if (!method) return refused("?", url, "method not allowed");
    const target = o.paused ? null : netTarget(url, o.grant);
    if (!target)
      return refused(
        method,
        url,
        `network refused: ${netHost(url)} is neither in the manifest nor confirmed`,
      );
    const home = homeOf(target);
    const accepted =
      target === "confirmed" ? acceptedAt(url, o.grant) : { pins: [], authority: true };
    const dispatcher = hostIpBlocked(url, home)
      ? null
      : accepted.pins.length
        ? await pinnedDispatcher(accepted.pins, home, o.resolve, accepted.authority)
        : await checkedDispatcher(home, o.resolve);
    if (!dispatcher)
      return refused(method, url, `network refused: ${netHost(url)} is not a public address`);
    const headers: Record<string, string> = {};
    const given = a.headers ?? a.kopf;
    if (given && typeof given === "object")
      for (const [k, v] of Object.entries(given as Record<string, unknown>))
        if (!/^(host|cookie|content-length|transfer-encoding|connection)$/i.test(k))
          headers[k] = String(v);
    const cookie = cookies.header(url);
    if (cookie) headers.Cookie = cookie;
    const started = Date.now();
    const raw: NetRaw | undefined = masker
      ? {
          at: new Date(started).toISOString(),
          ms: 0,
          request: {
            method,
            url: masker.url(url),
            headers: masker.headers(Object.entries(headers)),
            ...(sent
              ? { body: masker.body(body, headerOf(headers, "content-type")) ?? { bytes: sent } }
              : {}),
          },
        }
      : undefined;
    const took = () => {
      if (raw) raw.ms = Date.now() - started;
    };
    const end = new AbortController();
    const clock = setTimeout(
      () => end.abort(new Error("time limit reached")),
      streamed || sent > NET_LONG_FROM ? o.callMs : NET_MS,
    );
    clock.unref?.();
    if (stream) {
      stream.end.abort();
      stream = null;
    }
    let r: Response;
    try {
      r = await doFetch(url, {
        method,
        headers,
        ...(body && body.length ? { body: body as Uint8Array<ArrayBuffer> } : {}),
        redirect: "manual",
        signal: end.signal,
        dispatcher,
      } as RequestInit);
    } catch (e) {
      clearTimeout(clock);
      if ((e as { cause?: unknown }).cause instanceof AddressBlocked)
        return refused(method, url, `network refused: ${netHost(url)} is not a public address`);
      const cause = (e as { cause?: unknown }).cause;
      if (cause instanceof CertificateChanged)
        return refused(
          method,
          url,
          `network refused: the certificate of ${netHost(url)} changed (now ${cause.seen}); an admin must confirm it`,
        );
      if (raw) {
        took();
        raw.error = masker!.text(errorText(e));
      }
      log.add({ method, url, status: null, sent, received: 0, ...(raw ? { raw } : {}) });
      return fail(-4, `network error: ${errorText(e)}`);
    }
    if (raw && masker)
      raw.answer = { status: r.status, headers: masker.headers(r.headers.entries()) };
    const entry = log.add({
      method,
      url,
      status: r.status,
      sent,
      received: 0,
      ...(raw ? { raw } : {}),
    });
    lastHeaders = r.headers;
    cookies.take(url, r);
    if (streamed && r.body) {
      took();
      if (raw?.answer) raw.answer.body = { bytes: 0, stream: true };
      stream = { reader: r.body.getReader(), read: 0, end, entry, ...(raw ? { raw } : {}) };
      return { status: r.status, body: new Uint8Array(0) };
    }
    try {
      const buf = await readLimited(
        r,
        NET_MAX,
        () => end.abort(),
        (b) => (entry.received += b.length),
      );
      clearTimeout(clock);
      took();
      if (raw?.answer && masker) {
        const b = buf ? masker.body(buf, r.headers.get("content-type")) : undefined;
        if (b) raw.answer.body = b;
        if (!buf) raw.error = "answer too large";
      }
      return buf ? { status: r.status, body: buf } : fail(-3, "answer too large");
    } catch (e) {
      clearTimeout(clock);
      if (raw) {
        took();
        raw.error = masker!.text(errorText(e));
      }
      return fail(-4, `network error: ${errorText(e)}`);
    }
  }

  async function next(): Promise<HostAnswer> {
    const s = stream;
    if (!s) return fail(-1, "no answer opened; call net_stream first");
    let clock: ReturnType<typeof setTimeout> | undefined;
    try {
      const r = await Promise.race([
        s.reader.read(),
        new Promise<never>((_, no) => {
          clock = setTimeout(() => no(new Error(`no piece within ${NET_MS / 1000} s`)), NET_MS);
        }),
      ]);
      if (r.done) {
        stream = null;
        return { status: 0, body: new Uint8Array(0) };
      }
      s.read += r.value.length;
      s.entry.received += r.value.length;
      if (s.raw?.answer?.body) s.raw.answer.body.bytes = s.read;
      if (s.read > NET_MAX) {
        s.end.abort();
        stream = null;
        return fail(-3, "answer too large");
      }
      return { status: 200, body: r.value };
    } catch (e) {
      s.end.abort();
      stream = null;
      return fail(-4, `network error: ${errorText(e)}`);
    } finally {
      clearTimeout(clock);
    }
  }

  /** One header of the last answer, by name (any case); 404 when there is none. Cookies stay with the jar. */
  function header(name: string): HostAnswer {
    const v =
      lastHeaders &&
      /^[A-Za-z0-9!#$%&'*+.^_`|~-]{1,100}$/.test(name) &&
      !/^set-cookie2?$/i.test(name)
        ? lastHeaders.get(name)
        : null;
    if (v === null) return { status: 404, body: new Uint8Array(0) };
    return { status: 200, body: new TextEncoder().encode(v).subarray(0, NET_HEADER_MAX) };
  }

  /**
   * A WebSocket snapshot: opens `ws://` or `wss://` (checked like `http://` and `https://`), sends the body once as
   * a text message if there is one, then each text message of `send` in order, collects the text messages the server
   * sends until it is quiet for `quiet_ms`, `replies` messages have come, `max_ms` have passed or it closes, then
   * closes. Status 101 when it was open; the answer is JSON
   * `{"messages": ["…"], "close": code | null, "reason": "…"}`. Binary messages are counted, not kept.
   */
  async function ws(json: string, body: Uint8Array | undefined): Promise<HostAnswer> {
    let a: {
      url?: unknown;
      headers?: unknown;
      quiet_ms?: unknown;
      max_ms?: unknown;
      send?: unknown;
      replies?: unknown;
    };
    try {
      a = JSON.parse(json) as typeof a;
    } catch {
      return fail(-1, "request is not JSON");
    }
    const url = String(a.url ?? "");
    // Further messages after the body, for services that want a sign-in message before a request.
    if (
      a.send !== undefined &&
      (!Array.isArray(a.send) ||
        a.send.length > WS_SEND_MAX ||
        a.send.some((m) => typeof m !== "string"))
    )
      return fail(-1, `send must be a list of at most ${WS_SEND_MAX} texts`);
    const send = (a.send ?? []) as string[];
    const sent = (body?.length ?? 0) + send.reduce((n, m) => n + Buffer.byteLength(m), 0);
    // The grant names http and https addresses; ws and wss are the same services.
    const asHttp = url.replace(/^ws(s?):\/\//i, "http$1://");
    if (asHttp === url || !/^https?:\/\//i.test(asHttp))
      return refused("WS", url, "not a ws or wss address");
    const target = o.paused ? null : netTarget(asHttp, o.grant);
    if (!target)
      return refused(
        "WS",
        url,
        `network refused: ${netHost(url)} is neither in the manifest nor confirmed`,
      );
    const home = homeOf(target);
    const accepted =
      target === "confirmed" ? acceptedAt(asHttp, o.grant) : { pins: [], authority: true };
    const dispatcher = hostIpBlocked(asHttp, home)
      ? null
      : accepted.pins.length
        ? await pinnedDispatcher(accepted.pins, home, o.resolve, accepted.authority)
        : await checkedDispatcher(home, o.resolve);
    if (!dispatcher)
      return refused("WS", url, `network refused: ${netHost(url)} is not a public address`);
    const headers: Record<string, string> = {};
    if (a.headers && typeof a.headers === "object")
      for (const [k, v] of Object.entries(a.headers as Record<string, unknown>))
        if (
          !/^(host|cookie|content-length|transfer-encoding|connection|upgrade|sec-websocket-.*)$/i.test(
            k,
          )
        )
          headers[k] = String(v);
    const ms = (v: unknown, d: number, lo: number, hi: number) =>
      typeof v === "number" && Number.isFinite(v) ? Math.min(hi, Math.max(lo, v)) : d;
    const maxMs = ms(a.max_ms, WS_MS, 100, Math.min(WS_MAX_MS, o.callMs));
    const quietMs = ms(a.quiet_ms, WS_QUIET_MS, 50, maxMs);
    const replies =
      typeof a.replies === "number" && Number.isInteger(a.replies) && a.replies > 0
        ? a.replies
        : Infinity;
    const Socket = o.webSocket ?? globalThis.WebSocket;
    return new Promise<HostAnswer>((done) => {
      const messages: string[] = [];
      let received = 0;
      let opened = false;
      let finished = false;
      let quiet: ReturnType<typeof setTimeout> | undefined;
      let socket: WebSocket;
      const finish = (r: HostAnswer) => {
        if (finished) return;
        finished = true;
        log.add({
          method: "WS",
          url,
          status: r.status === 101 ? 101 : null,
          sent: opened ? sent : 0,
          received,
        });
        clearTimeout(quiet);
        clearTimeout(whole);
        try {
          socket?.close(1000);
        } catch {
          /* already closed */
        }
        done(r);
      };
      const snapshot = (close: number | null, reason: string) => {
        finish({
          status: 101,
          body: new TextEncoder().encode(JSON.stringify({ messages, close, reason })),
        });
      };
      const wait = () => {
        clearTimeout(quiet);
        quiet = setTimeout(() => snapshot(null, ""), quietMs);
      };
      // The whole snapshot, the handshake included, ends after max_ms.
      const whole = setTimeout(
        () => (opened ? snapshot(null, "") : finish(fail(-4, "network error: time limit reached"))),
        maxMs,
      );
      try {
        socket = new Socket(url, { dispatcher, headers } as unknown as string[]);
      } catch (e) {
        finish(fail(-1, `not a valid WebSocket address: ${(e as Error).message}`));
        return;
      }
      socket.binaryType = "arraybuffer";
      socket.onopen = () => {
        opened = true;
        if (body?.length) socket.send(new TextDecoder().decode(body));
        for (const m of send) socket.send(m);
        wait();
      };
      socket.onmessage = (e: MessageEvent) => {
        const size =
          typeof e.data === "string"
            ? Buffer.byteLength(e.data)
            : (e.data as ArrayBuffer).byteLength;
        received += size;
        if (received > NET_MAX) return finish(fail(-3, "answer too large"));
        if (typeof e.data === "string") messages.push(e.data);
        if (messages.length >= replies) return snapshot(null, "");
        wait();
      };
      socket.onclose = (e: CloseEvent) => {
        if (opened) snapshot(e.code, e.reason);
        else finish(fail(-4, "network error: the WebSocket did not open"));
      };
      socket.onerror = () => {
        if (!opened)
          finish(
            fail(
              -4,
              accepted.pins.length
                ? "network error: the WebSocket did not open (a changed certificate must be confirmed by an admin)"
                : "network error: the WebSocket did not open",
            ),
          );
      };
    });
  }

  const within = (v: unknown, d: number, lo: number, hi: number) =>
    typeof v === "number" && Number.isFinite(v) ? Math.min(hi, Math.max(lo, v)) : d;

  function socketRequest(json: string): (Record<string, unknown> & { url: string }) | null {
    try {
      const a = JSON.parse(json) as Record<string, unknown> | null;
      return a && typeof a === "object" ? { ...a, url: String(a.url ?? "") } : null;
    } catch {
      return null;
    }
  }

  /**
   * Checks the address of a socket and says how to open it. `tls://host:port` is checked like `https://host:port`,
   * `tcp://host:port` like `http://host:port`: the same host and port without HTTP, so plain TCP reaches only
   * addresses the admin confirmed. `open` calls `ready` once the connection stands and its certificate is accepted,
   * and `ended` when it did not open, broke or was closed.
   */
  function socketTarget(method: "TCP" | "TLS", url: string, certificate: unknown) {
    const scheme = method.toLowerCase();
    const no = (answer: HostAnswer) => ({ no: answer });
    if (!new RegExp(`^${scheme}://[^/?#]+:\\d+/?$`, "i").test(url))
      return no(refused(method, url, `not a ${scheme}://host:port address`));
    const asHttps = url.replace(/^[a-z]+/i, method === "TLS" ? "https" : "http");
    const target = o.paused ? null : netTarget(asHttps, o.grant);
    if (!target)
      return no(
        refused(
          method,
          url,
          `network refused: ${netHost(asHttps)} is neither in the manifest nor confirmed`,
        ),
      );
    const home = homeOf(target);
    if (certificate !== undefined && certificate !== "any")
      return no(fail(-1, 'certificate is "any" or not given'));
    const any = certificate === "any";
    if (any && target !== "confirmed")
      return no(
        refused(method, url, "network refused: any certificate only for confirmed addresses"),
      );
    const blocked = `network refused: ${netHost(asHttps)} is not a public address`;
    if (hostIpBlocked(asHttps, home)) return no(refused(method, url, blocked));
    const accepted =
      target === "confirmed" ? acceptedAt(asHttps, o.grant) : { pins: [], authority: true };
    const pinned = accepted.pins.length ? new Set(accepted.pins) : null;
    const u = new URL(asHttps);
    // URL leaves out the usual port of http and https.
    const port = Number(u.port || (method === "TLS" ? 443 : 80));
    if (port < 1) return no(fail(-1, "not a valid port"));
    const host = u.hostname.replace(/^\[|\]$/g, "");
    const lookup = checkingLookup(home, o.resolve ?? dnsAll) as never;
    const open = (ready: () => void, ended: (r: HostAnswer, refusal?: boolean) => void): Socket => {
      if (method === "TCP") {
        const plain = tcpConnect({ host, port, lookup });
        plain.once("connect", ready);
        return watch(plain, ended);
      }
      const socket = tlsConnect({
        host,
        port,
        ...(isIP(host) ? {} : { servername: host }),
        rejectUnauthorized: !any && !pinned,
        lookup,
      });
      socket.once("secureConnect", () => {
        if (pinned) {
          const seen = normalFingerprint(socket.getPeerCertificate().fingerprint256) ?? "?";
          if (!pinned.has(seen) && !(accepted.authority && socket.authorized))
            return ended(
              fail(
                -2,
                `network refused: the certificate of ${netHost(asHttps)} changed (now ${seen}); an admin must confirm it`,
              ),
              true,
            );
        }
        ready();
      });
      return watch(socket, ended);
    };
    const watch = <S extends Socket>(
      socket: S,
      ended: (r: HostAnswer, refusal?: boolean) => void,
    ): S => {
      socket.once("close", () => ended(fail(-4, "network error: the connection is closed")));
      // Stays on: an error after the first one must not end the process.
      socket.on("error", (e: Error) =>
        e instanceof AddressBlocked
          ? ended(fail(-2, blocked), true)
          : ended(fail(-4, `network error: ${errorText(e)}`)),
      );
      return socket;
    };
    return { asHttps, open };
  }

  /**
   * Opens the one connection of a call (`net_open`) for a protocol in which both sides take turns: `send` writes,
   * `receive` waits for what comes. A new one closes the one before; the end of the call closes it, too.
   */
  async function open(json: string): Promise<HostAnswer> {
    const a = socketRequest(json);
    if (!a) return fail(-1, "request is not JSON");
    closeConnection();
    const method = /^tls:/i.test(a.url) ? "TLS" : "TCP";
    const t = socketTarget(method, a.url, a.certificate);
    if ("no" in t) return t.no;
    const maxMs = within(a.max_ms, TLS_MS, 100, Math.min(TLS_MAX_MS, o.callMs));
    return new Promise<HostAnswer>((done) => {
      let c: Connection | null = null;
      let answered = false;
      const answer = (r: HostAnswer, refusal = false) => {
        if (answered) return;
        answered = true;
        clearTimeout(clock);
        if (!c) {
          socket.destroy();
          log.add({
            method,
            url: t.asHttps,
            status: null,
            sent: 0,
            received: 0,
            ...(refusal ? { refused: true as const } : {}),
          });
        }
        done(r);
      };
      const clock = setTimeout(() => answer(fail(-4, "network error: time limit reached")), maxMs);
      const socket = t.open(
        () => {
          if (answered) return;
          const entry = log.add({ method, url: t.asHttps, status: 200, sent: 0, received: 0 });
          const now: Connection = {
            socket,
            entry,
            pieces: [],
            waiting: 0,
            read: 0,
            ended: null,
            wake: null,
          };
          c = connection = now;
          socket.on("data", (d: Buffer) => {
            now.read += d.length;
            entry.received += d.length;
            if (now.read > NET_MAX) {
              now.ended ??= fail(-3, "answer too large");
              socket.destroy();
            } else {
              now.pieces.push(d);
              now.waiting += d.length;
            }
            now.wake?.();
          });
          answer({ status: 200, body: new Uint8Array(0) });
        },
        (r, refusal) => {
          if (c) {
            c.ended ??= r;
            c.wake?.();
          } else answer(r, refusal);
        },
      );
    });
  }

  /** Sends bytes over the open connection (`net_send`); 200 once they have left for the network. */
  async function send(body: Uint8Array): Promise<HostAnswer> {
    const c = connection;
    if (!c) return fail(-1, "no connection; call net_open first");
    if (c.ended) return c.ended;
    if (!body.length) return { status: 200, body: new Uint8Array(0) };
    return new Promise<HostAnswer>((done) => {
      const clock = setTimeout(() => {
        c.ended ??= fail(-4, "network error: time limit reached");
        c.socket.destroy();
        done(c.ended);
      }, NET_MS);
      c.socket.write(body, (e) => {
        clearTimeout(clock);
        if (e) return done(c.ended ?? fail(-4, `network error: ${errorText(e)}`));
        c.entry.sent += body.length;
        done({ status: 200, body: new Uint8Array(0) });
      });
    });
  }

  /**
   * What has come since the last call (`net_receive`), or the first bytes that come within `ms`: 200 with the bytes,
   * 0 when nothing came. After the end of the connection: first what is left, then -4.
   */
  async function receive(ms: number): Promise<HostAnswer> {
    const c = connection;
    if (!c) return fail(-1, "no connection; call net_open first");
    if (!c.waiting && !c.ended && ms > 0)
      await new Promise<void>((done) => {
        const clock = setTimeout(done, Math.min(ms, NET_MS));
        c.wake = () => {
          clearTimeout(clock);
          done();
        };
      });
    c.wake = null;
    if (c.waiting && c.ended?.status !== -3) {
      const body = new Uint8Array(Buffer.concat(c.pieces));
      c.pieces = [];
      c.waiting = 0;
      return { status: 200, body };
    }
    return c.ended ?? { status: 0, body: new Uint8Array(0) };
  }

  /** Ends the connection: what was sent still goes out, then it is gone within a second. */
  function closeConnection() {
    const c = connection;
    connection = null;
    if (!c || c.socket.destroyed) return;
    c.socket.end();
    setTimeout(() => c.socket.destroy(), 1000).unref();
  }

  /**
   * A TLS snapshot for home services that speak a binary protocol over TLS (Google Cast on port 8009, for
   * example): opens `tls://host:port` (checked like `https://host:port`), sends the body once, collects the bytes
   * the service sends until it is quiet for `quiet_ms`, `max_ms` have passed or it closes, then closes. Status 200
   * when it was open; the answer is the bytes as they came. The certificate must be the pinned one, or one a public
   * CA signed; `"certificate": "any"` accepts any certificate, only for addresses the admin confirmed (devices
   * whose self-signed certificate changes by itself, such as Cast devices).
   */
  async function tls(json: string, body: Uint8Array | undefined): Promise<HostAnswer> {
    const a = socketRequest(json);
    if (!a) return fail(-1, "request is not JSON");
    const t = socketTarget("TLS", a.url, a.certificate);
    if ("no" in t) return t.no;
    const { asHttps, open } = t;
    const maxMs = within(a.max_ms, TLS_MS, 100, Math.min(TLS_MAX_MS, o.callMs));
    const quietMs = within(a.quiet_ms, TLS_QUIET_MS, 50, maxMs);
    return new Promise<HostAnswer>((done) => {
      const pieces: Buffer[] = [];
      let received = 0;
      let opened = false;
      let finished = false;
      let quiet: ReturnType<typeof setTimeout> | undefined;
      const finish = (r: HostAnswer, refusal = false) => {
        if (finished) return;
        finished = true;
        log.add({
          method: "TLS",
          url: asHttps,
          status: r.status === 200 ? 200 : null,
          sent: opened ? (body?.length ?? 0) : 0,
          received,
          ...(refusal ? { refused: true as const } : {}),
        });
        clearTimeout(quiet);
        clearTimeout(whole);
        socket.destroy();
        done(r);
      };
      const snapshot = () => finish({ status: 200, body: new Uint8Array(Buffer.concat(pieces)) });
      const wait = () => {
        clearTimeout(quiet);
        quiet = setTimeout(snapshot, quietMs);
      };
      // The whole snapshot, the handshake included, ends after max_ms.
      const whole = setTimeout(
        () => (opened ? snapshot() : finish(fail(-4, "network error: time limit reached"))),
        maxMs,
      );
      const socket = open(
        () => {
          opened = true;
          if (body?.length) socket.write(body);
          wait();
        },
        (r, refusal) => (opened ? snapshot() : finish(r, refusal)),
      );
      socket.on("data", (d: Buffer) => {
        if (!opened) return;
        received += d.length;
        if (received > NET_MAX) return finish(fail(-3, "answer too large"));
        pieces.push(d);
        wait();
      });
      socket.once("end", () => (opened ? snapshot() : undefined));
    });
  }

  return {
    net,
    next,
    header,
    log,
    ws,
    tls,
    open,
    send,
    receive,
    /** Ends an open stream and an open connection at the end of the call. */
    close() {
      stream?.end.abort();
      stream = null;
      closeConnection();
    },
  };
}
