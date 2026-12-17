/**
 * Address ranges of the home network, for the setting type `ranges` (a list like `192.168.1.0/24, fd00::/8`): what
 * each entry means (first and last host, how many, the range written plainly) and why one is not taken. Only private
 * ranges count (RFC 1918, link-local, ULA), each no wider than the private block it lies in: `192.168.0.0/8` would
 * reach 192.0.0.0 to 192.255.255.255, public addresses among them, so it is refused with what was likely meant,
 * `192.168.0.0/16`. Plain code without Node, so the form in the browser shows the same as the server checks.
 */

export interface RangeInfo {
  /** The entry as written. */
  entry: string;
  /** The range written plainly, host bits cleared: `192.168.1.7/24` → `192.168.1.0/24`. */
  cidr: string;
  /** The first and last address a host can have (IPv4 without network and broadcast address). */
  first: string;
  last: string;
  /** How many hosts, as text (IPv6 ranges are larger than a number holds). */
  hosts: string;
  /** Netmask, for IPv4. */
  mask?: string;
}

export type RangeProblem =
  | { entry: string; problem: "syntax" }
  | { entry: string; problem: "public" }
  | { entry: string; problem: "wide"; block: string; meant: string };

export type RangeCheck = ({ ok: true } & RangeInfo) | ({ ok: false } & RangeProblem);

/** The private blocks: [first address, prefix length]. */
const BLOCKS_V4: Array<[string, number]> = [
  ["10.0.0.0", 8],
  ["172.16.0.0", 12],
  ["192.168.0.0", 16],
  ["169.254.0.0", 16],
];
const BLOCKS_V6: Array<[string, number]> = [
  ["fc00::", 7],
  ["fe80::", 10],
];

function v4(text: string): bigint | null {
  const parts = text.split(".");
  if (parts.length !== 4) return null;
  let n = 0n;
  for (const p of parts) {
    if (!/^\d{1,3}$/u.test(p) || Number(p) > 255) return null;
    n = (n << 8n) + BigInt(p);
  }
  return n;
}

function v6(text: string): bigint | null {
  if (!/^[0-9a-f:]+$/iu.test(text) || text.split("::").length > 2) return null;
  const [head, tail] = text.includes("::") ? text.split("::") : [text, undefined];
  const a = head ? head.split(":") : [];
  const b = tail ? tail.split(":") : [];
  if (a.concat(b).some((g) => !/^[0-9a-f]{1,4}$/iu.test(g))) return null;
  const missing = 8 - a.length - b.length;
  if (tail === undefined ? missing !== 0 : missing < 1) return null;
  const groups = [...a, ...Array<string>(missing).fill("0"), ...b];
  return groups.reduce((n, g) => (n << 16n) + BigInt(parseInt(g, 16)), 0n);
}

const showV4 = (n: bigint) => [24n, 16n, 8n, 0n].map((s) => String((n >> s) & 255n)).join(".");

function showV6(n: bigint): string {
  const groups = [...Array(8).keys()].map((i) =>
    ((n >> BigInt(112 - 16 * i)) & 0xffffn).toString(16),
  );
  // The longest run of zero groups (two or more) becomes "::".
  let best = -1;
  let len = 0;
  for (let i = 0; i < 8;) {
    let j = i;
    while (j < 8 && groups[j] === "0") j++;
    if (j - i > len && j - i > 1) [best, len] = [i, j - i];
    i = j === i ? i + 1 : j;
  }
  if (best < 0) return groups.join(":");
  return `${groups.slice(0, best).join(":")}::${groups.slice(best + len).join(":")}`;
}

const maskOf = (bits: number, width: number) =>
  bits === 0 ? 0n : ((1n << BigInt(width)) - 1n) ^ ((1n << BigInt(width - bits)) - 1n);

/** What one entry means, or why it is not taken. */
export function checkRange(entry: string): RangeCheck {
  const e = entry.trim();
  const m = /^([0-9a-fA-F:.]+)\/(\d{1,3})$/u.exec(e);
  const syntax = { ok: false as const, entry: e, problem: "syntax" as const };
  if (!m) return syntax;
  const isV4 = m[1]!.includes(".");
  const width = isV4 ? 32 : 128;
  const n = isV4 ? v4(m[1]!) : v6(m[1]!.toLowerCase());
  const bits = Number(m[2]);
  if (n === null || bits > width) return syntax;
  const show = isV4 ? showV4 : showV6;
  const blocks = (isV4 ? BLOCKS_V4 : BLOCKS_V6).map(([net, b]) => ({
    base: (isV4 ? v4(net) : v6(net))!,
    bits: b,
  }));
  const block = blocks.find((b) => (n & maskOf(b.bits, width)) === b.base);
  if (!block) return { ok: false, entry: e, problem: "public" };
  if (bits < block.bits) {
    const blockText = `${show(block.base)}/${block.bits}`;
    return { ok: false, entry: e, problem: "wide", block: blockText, meant: blockText };
  }
  const base = n & maskOf(bits, width);
  const size = 1n << BigInt(width - bits);
  const last = base + size - 1n;
  // IPv4: network and broadcast address are no hosts, except in /31 and /32.
  const edge = isV4 && bits <= 30 ? 1n : 0n;
  return {
    ok: true,
    entry: e,
    cidr: `${show(base)}/${bits}`,
    first: show(base + edge),
    last: show(last - edge),
    hosts: String(size - 2n * edge),
    ...(isV4 ? { mask: showV4(maskOf(bits, 32)) } : {}),
  };
}

/** The entries of a setting: commas, semicolons, spaces or new lines between them. */
export const rangeEntries = (text: string): string[] =>
  text
    .split(/[\s,;]+/u)
    .map((s) => s.trim())
    .filter(Boolean);

/** Every entry of a setting, checked. */
export const checkRanges = (text: string): RangeCheck[] => rangeEntries(text).map(checkRange);
