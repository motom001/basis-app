import * as nodeCrypto from "node:crypto";
import { randomBytes, scrypt, timingSafeEqual } from "node:crypto";

/**
 * Argon2id password hashes in PHC format (ADR 0001, decision 3): `$argon2id$v=19$m=…,t=…,p=…$salt$hash`.
 * Each hash carries its parameters, so they can rise later; a weaker hash is reported as `stale` and rehashed
 * after the next successful sign-in. Node's built-in `crypto.argon2` (from 24.7) runs when present, otherwise
 * the optional dependency `@node-rs/argon2`; both run off the main thread. Passwords are normalised (NFKC)
 * first, as in Ablago, so that the same characters typed on different devices give the same hash.
 *
 * Ablago's scrypt hashes (`scrypt$N$r$p$salt$hash`) are still accepted and reported as `stale`, so an app that
 * moves to this package keeps its passwords and rehashes each one to Argon2id at the next sign-in.
 */
export interface Argon2Parameters {
  /** Memory in KiB. */
  m: number;
  /** Passes. */
  t: number;
  /** Lanes. */
  p: number;
}

/** OWASP Password Storage Cheat Sheet: m = 19 MiB, t = 2, p = 1. */
export const DEFAULT_PARAMETERS: Readonly<Argon2Parameters> = { m: 19456, t: 2, p: 1 };
/** A stored hash that asks for more than this is refused (protection against a planted hash). */
const MAX_MEMORY_KIB = 256 * 1024;

let current: Readonly<Argon2Parameters> = DEFAULT_PARAMETERS;

/** Only for tests: cheaper parameters keep the test suite fast. Null restores the defaults. */
export function setTestParameters(parameters: Readonly<Argon2Parameters> | null): void {
  current = parameters ?? DEFAULT_PARAMETERS;
}

/** At most this many hash runs at a time per process; more wait in order, at most `MAX_WAITING`. */
export const MAX_RUNNING = 2;
export const MAX_WAITING = 50;

/** The queue is full: answer 503 with `Retry-After`, without computing anything (as Ablago does). */
export class HashBusy extends Error {
  readonly retryAfterSeconds = 5;
  constructor() {
    super("Too many password checks at once");
    this.name = "HashBusy";
  }
}

let running = 0;
const waiting: (() => void)[] = [];

async function queued<T>(work: () => Promise<T>): Promise<T> {
  if (running >= MAX_RUNNING) {
    if (waiting.length >= MAX_WAITING) throw new HashBusy();
    await new Promise<void>((resolve) => waiting.push(resolve));
  } else {
    running++;
  }
  try {
    return await work();
  } finally {
    const next = waiting.shift();
    if (next) next();
    else running--;
  }
}

type Argon2Fn = (password: string, salt: Buffer, p: Argon2Parameters) => Promise<Buffer>;

type BuiltInArgon2 = (
  algorithm: "argon2id",
  options: {
    message: string;
    nonce: Buffer;
    parallelism: number;
    tagLength: number;
    memory: number;
    passes: number;
  },
  callback: (error: Error | null, key: ArrayBuffer | Buffer) => void,
) => void;

let backend: Promise<Argon2Fn> | undefined;

/** Built-in `crypto.argon2` if this Node has it, else `@node-rs/argon2`. */
function argon2(): Promise<Argon2Fn> {
  backend ??= (async (): Promise<Argon2Fn> => {
    const builtIn = (nodeCrypto as unknown as { argon2?: BuiltInArgon2 }).argon2;
    if (typeof builtIn === "function") {
      return (password, salt, p) =>
        new Promise((resolve, reject) =>
          builtIn(
            "argon2id",
            {
              message: password,
              nonce: salt,
              parallelism: p.p,
              tagLength: 32,
              memory: p.m,
              passes: p.t,
            },
            (error, key) => (error ? reject(error) : resolve(Buffer.from(key as ArrayBuffer))),
          ),
        );
    }
    try {
      const lib = await import("@node-rs/argon2");
      return (password, salt, p) =>
        lib.hashRaw(password, {
          algorithm: 2, // Algorithm.Argon2id (a const enum, not readable at run time)
          version: 1, // Version.V0x13
          memoryCost: p.m,
          timeCost: p.t,
          parallelism: p.p,
          outputLen: 32,
          salt,
        });
    } catch {
      throw new Error("Argon2id needs Node 24.7 or later, or the optional package @node-rs/argon2");
    }
  })();
  return backend;
}

const b64 = (b: Buffer) => b.toString("base64").replace(/=+$/, "");

export async function hashPassword(password: string): Promise<string> {
  const p = current;
  const salt = randomBytes(16);
  const fn = await argon2();
  const hash = await queued(() => fn(password.normalize("NFKC"), salt, p));
  return ["", "argon2id", "v=19", `m=${p.m},t=${p.t},p=${p.p}`, b64(salt), b64(hash)].join("$");
}

interface Parsed extends Argon2Parameters {
  salt: Buffer;
  hash: Buffer;
}

const PHC = /^\$argon2id\$v=19\$m=(\d+),t=(\d+),p=(\d+)\$([A-Za-z0-9+/]+)\$([A-Za-z0-9+/]+)$/;

/** Null when the string is not an Argon2id hash this package accepts. */
export function parseHash(stored: string): Parsed | null {
  const match = PHC.exec(stored);
  if (!match) return null;
  const [m, t, p] = [Number(match[1]), Number(match[2]), Number(match[3])];
  if (m < 8 * p || m > MAX_MEMORY_KIB || t < 1 || t > 20 || p < 1 || p > 16) return null;
  const salt = Buffer.from(match[4]!, "base64");
  const hash = Buffer.from(match[5]!, "base64");
  if (salt.length < 8 || hash.length < 16) return null;
  return { m, t, p, salt, hash };
}

/**
 * Checks a password. Without a usable stored hash it still runs one hash with the current parameters, so
 * that the answer takes as long for an unknown e-mail address as for a wrong password.
 */
export async function verifyPassword(
  password: string,
  stored: string | null,
): Promise<{ ok: boolean; stale: boolean }> {
  const normalized = password.normalize("NFKC");
  const legacy = stored?.startsWith("scrypt$") ? parseScrypt(stored) : null;
  if (legacy) {
    const computed = await queued(() =>
      scryptRun(normalized, legacy.salt, legacy.hash.length, legacy),
    );
    const ok = computed.length === legacy.hash.length && timingSafeEqual(computed, legacy.hash);
    return { ok, stale: ok };
  }
  const parsed = stored ? parseHash(stored) : null;
  const fn = await argon2();
  if (!parsed) {
    await queued(() => fn(normalized, randomBytes(16), current));
    return { ok: false, stale: false };
  }
  const computed = await queued(() => fn(normalized, parsed.salt, parsed));
  const ok = computed.length === parsed.hash.length && timingSafeEqual(computed, parsed.hash);
  const stale = ok && (parsed.m < current.m || parsed.t < current.t);
  return { ok, stale };
}

interface Scrypt {
  N: number;
  r: number;
  p: number;
  salt: Buffer;
  hash: Buffer;
}

/** Ablago's format `scrypt$N$r$p$salt$hash` (base64); null for anything else or for greedy parameters. */
export function parseScrypt(stored: string): Scrypt | null {
  const [kind, n, r, p, salt, hash, ...rest] = stored.split("$");
  if (kind !== "scrypt" || !salt || !hash || rest.length) return null;
  const x = { N: Number(n), r: Number(r), p: Number(p) };
  const whole = (v: number, max: number) => Number.isInteger(v) && v >= 1 && v <= max;
  if (
    !whole(x.N, 2 ** 24) ||
    x.N < 2 ||
    (x.N & (x.N - 1)) !== 0 ||
    !whole(x.r, 64) ||
    !whole(x.p, 64)
  )
    return null;
  if (128 * x.N * x.r * x.p > MAX_MEMORY_KIB * 1024) return null;
  const expected = Buffer.from(hash, "base64");
  if (expected.length < 16 || expected.length > 128) return null;
  return { ...x, salt: Buffer.from(salt, "base64"), hash: expected };
}

function scryptRun(password: string, salt: Buffer, length: number, x: Scrypt): Promise<Buffer> {
  const maxmem = 128 * x.N * x.r * x.p + 2 ** 20;
  return new Promise((resolve, reject) =>
    scrypt(password, salt, length, { N: x.N, r: x.r, p: x.p, maxmem }, (error, key) =>
      error ? reject(error) : resolve(key),
    ),
  );
}
