/**
 * Which network addresses a package may reach. Public addresses always; loopback, private networks, link-local,
 * CGNAT and documentation networks only for an address the admin confirmed (a service in the home network);
 * metadata services of cloud providers, `0.0.0.0/8`, multicast and broadcast never. Checked on connect through
 * our own `lookup`, with no second lookup afterwards, so DNS rebinding does not work.
 * Apps use it for their own calls through `@basis-app/packages/addresses`.
 * From Ablago (motom001/dms), path server/src/grundlagen/netzadressen.ts.
 */
import { lookup as dnsLookup, type LookupAddress } from "node:dns";
import { BlockList, isIP } from "node:net";

const NEVER = new BlockList();
for (const a of ["169.254.169.254", "169.254.170.2", "169.254.169.123", "100.100.100.200"])
  NEVER.addAddress(a, "ipv4");
// Azure's own service address (DNS, health probes, agent), the same in every region and never a public service.
NEVER.addAddress("168.63.129.16", "ipv4");
NEVER.addAddress("fd00:ec2::254", "ipv6");
NEVER.addSubnet("0.0.0.0", 8, "ipv4");
NEVER.addSubnet("224.0.0.0", 4, "ipv4");
NEVER.addSubnet("240.0.0.0", 4, "ipv4");
NEVER.addAddress("::", "ipv6");
NEVER.addSubnet("ff00::", 8, "ipv6");

const HOME = new BlockList();
for (const [n, l] of [
  ["127.0.0.0", 8],
  ["10.0.0.0", 8],
  ["172.16.0.0", 12],
  ["192.168.0.0", 16],
  ["169.254.0.0", 16],
  ["100.64.0.0", 10],
  ["192.0.0.0", 24],
  ["192.0.2.0", 24],
  ["198.18.0.0", 15],
  ["198.51.100.0", 24],
  ["203.0.113.0", 24],
] as const)
  HOME.addSubnet(n, l, "ipv4");
HOME.addAddress("::1", "ipv6");
HOME.addSubnet("fc00::", 7, "ipv6");
HOME.addSubnet("fe80::", 10, "ipv6");
HOME.addSubnet("2001:db8::", 32, "ipv6");
// Local NAT64 (RFC 8215) and the old site-local addresses (deprecated by RFC 3879): never on the internet.
HOME.addSubnet("64:ff9b:1::", 48, "ipv6");
HOME.addSubnet("fec0::", 10, "ipv6");

/** IPv4 out of IPv4-in-IPv6 (`::ffff:a.b.c.d`, also hex) and NAT64 (`64:ff9b::a.b.c.d`); else unchanged. */
function asIpv4(ip: string): string {
  const a = ip.toLowerCase().replace(/^\[|\]$/g, "");
  const m = /^(?:::ffff:|64:ff9b::)(?:0{1,4}:)?(\d+\.\d+\.\d+\.\d+)$/.exec(a);
  if (m) return m[1]!;
  const h = /^(?:::ffff:|64:ff9b::)([0-9a-f]{1,4}):([0-9a-f]{1,4})$/.exec(a);
  if (h) {
    const x = parseInt(h[1]!, 16);
    const y = parseInt(h[2]!, 16);
    return `${x >> 8}.${x & 255}.${y >> 8}.${y & 255}`;
  }
  return a;
}

export type AddressKind = "public" | "home" | "never";

/** Where an IP address belongs; invalid ones count as "never". */
export function addressKind(ip: string): AddressKind {
  const a = asIpv4(ip);
  const v = isIP(a);
  if (!v) return "never";
  const fam = v === 4 ? "ipv4" : "ipv6";
  if (NEVER.check(a, fam)) return "never";
  if (HOME.check(a, fam)) return "home";
  // Other IPv4-in-IPv6 forms (::a.b.c.d, 6to4, Teredo) are not guessed: home network only.
  if (fam === "ipv6" && (a.startsWith("::") || a.startsWith("2002:") || /^2001:0?:/.test(a)))
    return "home";
  return "public";
}

/** May a package reach this address? Public always, home network only for a confirmed address, never never. */
export const addressAllowed = (ip: string, home: boolean): boolean => {
  const k = addressKind(ip);
  return k === "public" || (k === "home" && home);
};

/** "Address blocked": permanent, never retried. `host` lets an app word its own message. */
export class AddressBlocked extends Error {
  constructor(readonly host: string) {
    super(`address of ${host} not allowed`);
  }
}

export type Resolve = (
  host: string,
  cb: (error: Error | null, addresses: LookupAddress[]) => void,
) => void;
export const dnsAll: Resolve = (host, cb) =>
  dnsLookup(host, { all: true, verbatim: true }, (e, a) => cb(e, a ?? []));

/**
 * `lookup` for the connection: resolve, check every address, pass on only allowed ones. IPv4 first, so a network
 * without an IPv6 route does not fail on the first address.
 */
export function checkingLookup(home: boolean, resolve: Resolve = dnsAll) {
  return (
    host: string,
    opt: { all?: boolean; family?: number },
    cb: (e: Error | null, a: string | LookupAddress[], f?: number) => void,
  ) => {
    resolve(host, (e, addresses) => {
      if (e) {
        cb(e, "");
        return;
      }
      const fitting = addresses
        .filter((x) => !opt.family || x.family === opt.family)
        .sort((a, b) => (a.family === 4 ? 0 : 1) - (b.family === 4 ? 0 : 1));
      const first = fitting[0];
      if (!first) {
        cb(new Error(`${host}: no address`), "");
        return;
      }
      if (fitting.some((x) => !addressAllowed(x.address, home))) {
        cb(new AddressBlocked(host), "");
        return;
      }
      if (opt.all) cb(null, fitting);
      else cb(null, first.address, first.family);
    });
  };
}
