// From Ablago (motom001/dms), server/src/mail/mailsuche.ts.
import { Resolver } from "node:dns/promises";
import { MailError } from "./mail-error.js";
import {
  domainOf,
  providerForAddress,
  providerForMx,
  providerForServer,
  type MailProviderId,
  type MailSecurity,
} from "./providers.js";

/**
 * Find server and port for sending from the own address, in this order:
 *
 * 1. Built-in list of common providers (`providers.ts`): no network call.
 * 2. Otherwise DNS of the own domain: SRV `_submissions._tcp` and `_submission._tcp` (RFC 8314, RFC 6186) and MX
 *    (own domain at IONOS, Strato, Microsoft 365, Google). The query goes to the device's DNS server and holds
 *    only the domain.
 * 3. Then the autoconfig file of the own provider: `https://autoconfig.<domain>/mail/config-v1.1.xml` and
 *    `https://<domain>/.well-known/autoconfig/mail/config-v1.1.xml`, only to the own domain, without the address.
 * 4. Thunderbird's database (autoconfig.thunderbird.net) only when explicitly asked (button); only the domain
 *    goes out.
 *
 * Every query has a time limit. Password and address never leave the device. `asked` names whom the server
 * asked, so that the page can show it.
 */

export type DiscoverySource = "list" | "dns" | "mx" | "autoconfig" | "thunderbird";

export interface DiscoveredServer {
  host: string;
  port: number;
  security: MailSecurity;
  source: DiscoverySource;
  /** Known provider (for notes and OAuth). */
  provider: MailProviderId | null;
  /** User name according to autoconfig: the whole address (default) or only the part before the @. */
  user: "address" | "localPart";
}

export interface Discovery {
  found: DiscoveredServer | null;
  domain: string;
  /** Hosts asked, for example `DNS (example.org)`, `autoconfig.example.org`; empty = nothing left the device. */
  asked: string[];
}

export interface DiscoveryDeps {
  srv(
    name: string,
  ): Promise<Array<{ name: string; port: number; priority: number; weight: number }>>;
  mx(domain: string): Promise<Array<{ exchange: string; priority: number }>>;
  /** fetch-like; tests replace it. */
  fetch(
    url: string,
    init: {
      signal: AbortSignal;
      redirect: "error" | "follow";
      headers: Record<string, string>;
    },
  ): Promise<{ ok: boolean; status: number; text(): Promise<string> }>;
  /** Time limit per query in milliseconds. */
  timeoutMs?: number;
}

export const DISCOVERY_TIMEOUT_MS = 4000;
/** Largest autoconfig file read. */
export const DISCOVERY_MAX_RESPONSE = 64 * 1024;

/** DNS through `node:dns` and HTTPS through the global `fetch`. */
export function defaultDiscovery(): DiscoveryDeps {
  const r = new Resolver({ timeout: DISCOVERY_TIMEOUT_MS, tries: 1 });
  return {
    srv: (n) => r.resolveSrv(n),
    mx: (d) => r.resolveMx(d),
    fetch: (url, init) => fetch(url, init),
  };
}

const validHost = (h: string) => /^[a-z0-9.-]+$/i.test(h) && h.includes(".") && h.length <= 253;

/** With a time limit; errors and time-outs count as "nothing found". */
async function withTimeout<T>(p: Promise<T>, ms: number): Promise<T | null> {
  let timer: NodeJS.Timeout | undefined;
  try {
    return await Promise.race([
      p,
      new Promise<null>((resolve) => {
        timer = setTimeout(() => resolve(null), ms);
      }),
    ]);
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

/** Outgoing server from an autoconfig file (config-v1.1.xml); prefers SSL/TLS, then STARTTLS. */
export function fromAutoconfig(xml: string): Omit<DiscoveredServer, "source" | "provider"> | null {
  // Opening tag and its attributes first, then the closing tag by position: one pattern for the whole block took
  // quadratic time on a long file without closing tags (CodeQL js/polynomial-redos).
  const blocks: string[] = [];
  const lower = xml.toLowerCase();
  const open = /<outgoingServer\b([^<>]*)>/gi;
  for (let m = open.exec(xml); m; m = open.exec(xml)) {
    const end = lower.indexOf("</outgoingserver>", open.lastIndex);
    if (end < 0) break;
    if (/\btype\s*=\s*["']smtp["']/i.test(m[1] ?? "")) blocks.push(xml.slice(open.lastIndex, end));
    open.lastIndex = end;
  }
  const field = (b: string, n: string) =>
    (new RegExp(`<${n}>([^<]*)</${n}>`, "i").exec(b)?.[1] ?? "").trim();
  const candidates = blocks
    .map((b) => {
      const type = field(b, "socketType").toUpperCase();
      const security: MailSecurity | null =
        type === "SSL" ? "ssl" : type === "STARTTLS" ? "starttls" : null;
      const host = field(b, "hostname").toLowerCase();
      const port = Number(field(b, "port"));
      const user: DiscoveredServer["user"] = /%EMAILLOCALPART%/i.test(field(b, "username"))
        ? "localPart"
        : "address";
      return security && validHost(host) && Number.isInteger(port) && port > 0 && port < 65536
        ? { host, port, security, user }
        : null;
    })
    .filter((c): c is NonNullable<typeof c> => !!c);
  return candidates.find((c) => c.security === "ssl") ?? candidates[0] ?? null;
}

async function readFile(
  d: DiscoveryDeps,
  url: string,
  redirect: "error" | "follow",
  ms: number,
): Promise<string | null> {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), ms);
  try {
    const r = await d.fetch(url, {
      signal: ctrl.signal,
      redirect,
      headers: { accept: "application/xml, text/xml" },
    });
    if (!r.ok) return null;
    const body = await r.text();
    return body.length > DISCOVERY_MAX_RESPONSE ? null : body;
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

/**
 * Find the server for an address. `thunderbird`: only ask Thunderbird's database (on button press).
 * `log` hears what was found (domain and server, never the address).
 */
export async function discoverMailServer(
  email: unknown,
  options: { thunderbird?: boolean },
  d: DiscoveryDeps,
  log: (action: string, details: Record<string, unknown>) => void = () => {},
): Promise<Discovery> {
  const address = typeof email === "string" ? email.trim() : "";
  const domain = domainOf(address);
  if (!domain) throw new MailError(422, { key: "discovery.invalidAddress" });
  const ms = d.timeoutMs ?? DISCOVERY_TIMEOUT_MS;
  const asked: string[] = [];
  const result = (
    x: Omit<DiscoveredServer, "provider">,
    provider?: MailProviderId | null,
  ): Discovery => ({
    found: { ...x, provider: provider ?? providerForServer(x.host)?.id ?? null },
    domain,
    asked,
  });

  // 1. Built-in list: no network.
  const known = providerForAddress(address);
  if (known)
    return result(
      {
        host: known.host,
        port: known.port,
        security: known.security,
        source: "list",
        user: "address",
      },
      known.id,
    );

  if (options.thunderbird) {
    asked.push("autoconfig.thunderbird.net");
    const xml = await readFile(
      d,
      `https://autoconfig.thunderbird.net/v1.1/${encodeURIComponent(domain)}`,
      "follow",
      ms,
    );
    const a = xml ? fromAutoconfig(xml) : null;
    log("mail.discovery.thunderbird", { domain, found: !!a });
    return a ? result({ ...a, source: "thunderbird" }) : { found: null, domain, asked };
  }

  // 2. DNS of the own domain (SRV, then MX).
  asked.push(`DNS (${domain})`);
  const [ssl, starttls, mx] = await Promise.all([
    withTimeout(d.srv(`_submissions._tcp.${domain}`), ms),
    withTimeout(d.srv(`_submission._tcp.${domain}`), ms),
    withTimeout(d.mx(domain), ms),
  ]);
  const firstSrv = (l: Awaited<ReturnType<DiscoveryDeps["srv"]>> | null) =>
    [...(l ?? [])]
      .sort((a, b) => a.priority - b.priority || b.weight - a.weight)
      .find((s) => s.name && s.name !== "." && validHost(s.name) && s.port > 0);
  const s1 = firstSrv(ssl);
  const s2 = firstSrv(starttls);
  const s = s1 ?? s2;
  if (s) {
    log("mail.discovery.dns", { domain, server: s.name });
    return result({
      host: s.name.toLowerCase().replace(/\.$/, ""),
      port: s.port,
      security: s1 ? "ssl" : "starttls",
      source: "dns",
      user: "address",
    });
  }
  const mxProvider = [...(mx ?? [])]
    .sort((a, b) => a.priority - b.priority)
    .map((m) => providerForMx(m.exchange))
    .find(Boolean);
  if (mxProvider) {
    log("mail.discovery.mx", { domain, provider: mxProvider.id });
    return result(
      {
        host: mxProvider.host,
        port: mxProvider.port,
        security: mxProvider.security,
        source: "mx",
        user: "address",
      },
      mxProvider.id,
    );
  }

  // 3. Autoconfig file of the own provider, without redirects to other addresses.
  for (const url of [
    `https://autoconfig.${domain}/mail/config-v1.1.xml`,
    `https://${domain}/.well-known/autoconfig/mail/config-v1.1.xml`,
  ]) {
    asked.push(new URL(url).host);
    const xml = await readFile(d, url, "error", ms);
    const a = xml ? fromAutoconfig(xml) : null;
    if (a) {
      log("mail.discovery.autoconfig", { domain, server: a.host });
      return result({ ...a, source: "autoconfig" });
    }
  }
  log("mail.discovery.none", { domain });
  return { found: null, domain, asked };
}
