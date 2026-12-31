import { readFileSync } from "node:fs";
import { BlockList, isIP } from "node:net";

/**
 * Who the server believes about the client's address behind a reverse proxy (`X-Forwarded-For`, `-Proto`,
 * `-Host`), taken over from Ablago (`server/src/http/proxy.ts`, `gateway.ts`, #234, #1355, #1465).
 *
 * - unset or `auto`: this computer and private networks, **except the gateways of its own networks**. In some
 *   Docker setups (userland proxy, Docker Desktop, rootless Docker) requests from the internet arrive with the
 *   gateway's address, so a gateway is never trusted on its own. A reverse proxy on the host itself is named
 *   explicitly, for example `172.17.0.1`.
 * - `false`: nobody; `true`: everyone.
 * - otherwise a comma-separated list of addresses, networks (`172.18.0.0/16`) or `loopback`, `linklocal`,
 *   `uniquelocal`.
 *
 * An invalid value trusts nobody (the stricter choice), never `auto`.
 */
export type ProxyTrust = boolean | readonly string[] | ((address: string) => boolean);

const NAMED: Readonly<Record<string, readonly string[]>> = {
  loopback: ["127.0.0.0/8", "::1/128"],
  linklocal: ["169.254.0.0/16", "fe80::/10"],
  uniquelocal: ["10.0.0.0/8", "172.16.0.0/12", "192.168.0.0/16", "fc00::/7"],
};

/** Address without the IPv4-in-IPv6 prefix and without a zone (`fe80::1%eth0`). */
export function normalizeAddress(ip: string | null | undefined): string {
  const trimmed = (ip ?? "").trim();
  // The zone is cut at the first "%" without a regular expression, so a long input cannot make it slow.
  const zone = trimmed.indexOf("%");
  return (zone === -1 ? trimmed : trimmed.slice(0, zone)).replace(
    /^::ffff:(\d+\.\d+\.\d+\.\d+)$/iu,
    "$1",
  );
}

function family(ip: string): "ipv4" | "ipv6" | null {
  const f = isIP(ip);
  return f === 4 ? "ipv4" : f === 6 ? "ipv6" : null;
}

function listOf(entries: readonly string[]): BlockList {
  const list = new BlockList();
  for (const entry of entries.flatMap((e) => NAMED[e] ?? [e])) {
    const [ip = "", bits] = entry.split("/");
    const f = family(ip);
    if (!f) continue;
    if (bits === undefined) list.addAddress(ip, f);
    else list.addSubnet(ip, Number(bits), f);
  }
  return list;
}

const PRIVATE = listOf(["loopback", "linklocal", "uniquelocal"]);

/** A private address: loopback, link-local, home networks, IPv6 ULA. */
export function isPrivate(ip: string | null | undefined): boolean {
  const a = normalizeAddress(ip);
  const f = family(a);
  return f !== null && PRIVATE.check(a, f);
}

/** Routes through a gateway (RTF_GATEWAY). */
const RTF_GATEWAY = 0x2;

/** IPv4 gateways from `/proc/net/route` (hex in network byte order, written little endian). */
export function gatewaysIpv4(text: string): string[] {
  const out: string[] = [];
  for (const line of text.split("\n").slice(1)) {
    const f = line.trim().split(/\s+/u);
    if (f.length < 4 || !/^[0-9a-f]{8}$/iu.test(f[2]!)) continue;
    if (!(Number.parseInt(f[3]!, 16) & RTF_GATEWAY)) continue;
    const n = Number.parseInt(f[2]!, 16);
    if (!n) continue;
    out.push([n & 0xff, (n >>> 8) & 0xff, (n >>> 16) & 0xff, (n >>> 24) & 0xff].join("."));
  }
  return out;
}

/** IPv6 gateways from `/proc/net/ipv6_route`. */
export function gatewaysIpv6(text: string): string[] {
  const out: string[] = [];
  for (const line of text.split("\n")) {
    const f = line.trim().split(/\s+/u);
    if (f.length < 10 || !/^[0-9a-f]{32}$/iu.test(f[4]!)) continue;
    if (!(Number.parseInt(f[8]!, 16) & RTF_GATEWAY) || /^0+$/u.test(f[4]!)) continue;
    out.push(f[4]!.match(/.{4}/gu)!.join(":").toLowerCase());
  }
  return out;
}

function readRoutes(): string[] {
  const read = (path: string) => {
    try {
      return readFileSync(path, "utf8");
    } catch {
      return "";
    }
  };
  return [...gatewaysIpv4(read("/proc/net/route")), ...gatewaysIpv6(read("/proc/net/ipv6_route"))];
}

/**
 * The gateways of this computer or container, from its routing table (Linux; elsewhere none). Read again every
 * minute, as a network can be added later. Tests pass a fixed list.
 */
export class Gateways {
  private list = new BlockList();
  private readAt = -Infinity;

  constructor(
    private readonly read: () => string[] = readRoutes,
    private readonly now: () => number = Date.now,
  ) {}

  has(ip: string | null | undefined): boolean {
    const a = normalizeAddress(ip);
    const f = family(a);
    if (!f) return false;
    if (this.now() - this.readAt >= 60_000) {
      this.readAt = this.now();
      this.list = new BlockList();
      let found: string[] = [];
      try {
        found = this.read();
      } catch {
        found = [];
      }
      for (const g of found.map(normalizeAddress)) {
        const gf = family(g);
        if (gf) this.list.addAddress(g, gf);
      }
    }
    return this.list.check(a, f);
  }
}

export const ownGateways = new Gateways();

function validEntry(x: string): boolean {
  if (x in NAMED) return true;
  const [ip = "", bits, ...rest] = x.split("/");
  const f = family(ip);
  if (rest.length || !f) return false;
  return (
    bits === undefined || (/^\d{1,3}$/u.test(bits) && Number(bits) <= (f === "ipv4" ? 32 : 128))
  );
}

/** Reads a `TRUST_PROXY` value. `error` is set for an invalid value, which then trusts nobody. */
export function parseTrust(
  value: string | undefined,
  gateways: Gateways = ownGateways,
): { trust: ProxyTrust; error?: string } {
  const v = (value ?? "").trim();
  if (!v || v.toLowerCase() === "auto") {
    return { trust: (a: string) => isPrivate(a) && !gateways.has(a) };
  }
  if (["false", "0", "no", "off"].includes(v.toLowerCase())) return { trust: false };
  if (v.toLowerCase() === "true") return { trust: true };
  const entries = v
    .split(",")
    .map((x) => x.trim())
    .filter(Boolean);
  const wrong = entries.filter((x) => !validEntry(x));
  if (wrong.length || !entries.length) {
    return { trust: false, error: `TRUST_PROXY is not valid: ${wrong.join(", ") || v}` };
  }
  return { trust: entries };
}

function trusts(trust: ProxyTrust, address: string): boolean {
  if (typeof trust === "boolean") return trust;
  if (typeof trust === "function") return trust(address);
  const f = family(address);
  return f !== null && listOf(trust).check(address, f);
}

/**
 * The client's address: from the connection's address, walk `X-Forwarded-For` from the right while the hop is a
 * trusted proxy (like proxy-addr). The first untrusted hop is the client.
 */
export function clientAddress(
  remote: string | null | undefined,
  forwardedFor: string | null | undefined,
  trust: ProxyTrust,
): string {
  let address = normalizeAddress(remote);
  const hops = (forwardedFor ?? "")
    .split(",")
    .map((x) => normalizeAddress(x))
    .filter((x) => isIP(x) !== 0);
  while (hops.length && trusts(trust, address)) address = hops.pop()!;
  return address;
}

/**
 * Does the address the server believes look like one of the home network: private, and not a gateway of the
 * server's own networks? A hint only, never a protection: no app can tell for sure where a request comes from
 * (AGENTS.md, "No network counts as safe").
 */
export function isLocalClient(address: string, gateways: Gateways = ownGateways): boolean {
  const a = normalizeAddress(address);
  return isPrivate(a) && !gateways.has(a);
}

const first = (value: string | null | undefined) => value?.split(",")[0]?.trim() || undefined;
const HOST = /^[a-z0-9.-]+(:\d{1,5})?$|^\[[0-9a-f:.]+\](:\d{1,5})?$/iu;

/**
 * Scheme and host the request came in with, for links, `Secure` cookies and the OAuth issuer when no public address
 * is set. `X-Forwarded-Proto` and `-Host` count when the connection comes from a trusted proxy, and with `auto` also
 * from a gateway (a reverse proxy on the same host talks through it). This gives a sender no more than the `Host`
 * header already does; the client address and the "home network" never depend on it.
 */
export function requestOrigin(
  input: { secure: boolean; host: string | null; remote: string | null | undefined },
  headers: { get(name: string): string | null },
  trust: ProxyTrust,
  gateways: Gateways = ownGateways,
): { https: boolean; origin: string } {
  let scheme = input.secure ? "https" : "http";
  let host = input.host && HOST.test(input.host) ? input.host : "localhost";
  const remote = normalizeAddress(input.remote);
  if (trusts(trust, remote) || (typeof trust === "function" && gateways.has(remote))) {
    const p = first(headers.get("x-forwarded-proto"))?.toLowerCase();
    if (p === "https" || p === "http") scheme = p;
    const h = first(headers.get("x-forwarded-host"));
    if (h && HOST.test(h)) host = h;
  }
  return { https: scheme === "https", origin: `${scheme}://${host}` };
}
