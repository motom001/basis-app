import {
  type KeyObject,
  createHash,
  createPrivateKey,
  generateKeyPairSync,
  sign,
} from "node:crypto";
import type { SecretKind } from "../encryption/kinds.js";
import {
  type EventLog,
  SIGNING_KEY_PURPOSE,
  SSO_KEYS,
  type SecretsPort,
  type SettingsPort,
} from "./ports.js";
import { texts } from "./texts.js";

/** A public key as published at `jwks_uri` (RFC 7517). */
export interface PublicJwk {
  kty: "EC";
  crv: "P-256";
  x: string;
  y: string;
  kid: string;
  use: "sig";
  alg: "ES256";
}

/** One signing key as stored: the private part (PKCS #8, PEM) sealed with the server key. */
export interface StoredSigningKey {
  kid: string;
  createdAt: number;
  sealed: string;
  publicJwk: PublicJwk;
}

/** The current key signs; the previous one stays published, so tokens signed just before a rotation still verify. */
export interface KeyRing {
  current: StoredSigningKey;
  previous: StoredSigningKey | null;
}

/** Keys of another process (a rotation there) are read again after this long. */
const RELOAD_MS = 5 * 60_000;

const b64 = (value: string | Buffer) => Buffer.from(value).toString("base64url");

/** RFC 7638 thumbprint of a P-256 key, used as `kid`. */
export function thumbprint(jwk: { crv: string; kty: string; x: string; y: string }): string {
  const canonical = JSON.stringify({ crv: jwk.crv, kty: jwk.kty, x: jwk.x, y: jwk.y });
  return createHash("sha256").update(canonical).digest("base64url");
}

/**
 * The ES256 keys the identity provider signs ID tokens with (node:crypto, P-256). Made on first use, kept in the
 * settings (`sso.keys`) with the private part sealed; `rotate` makes a new key and keeps the last one published.
 */
export class SigningKeys {
  private cache: { ring: KeyRing; key: KeyObject; until: number } | null = null;

  constructor(
    private readonly settings: SettingsPort,
    private readonly secrets: SecretsPort,
    private readonly clock: () => number,
    private readonly log?: EventLog,
  ) {}

  private make(): StoredSigningKey {
    const { privateKey, publicKey } = generateKeyPairSync("ec", { namedCurve: "P-256" });
    const jwk = publicKey.export({ format: "jwk" }) as {
      crv: "P-256";
      kty: "EC";
      x: string;
      y: string;
    };
    const kid = thumbprint(jwk);
    const pem = privateKey.export({ format: "pem", type: "pkcs8" }).toString();
    return {
      kid,
      createdAt: this.clock(),
      sealed: this.secrets.seal(pem),
      publicJwk: { kty: "EC", crv: "P-256", x: jwk.x, y: jwk.y, kid, use: "sig", alg: "ES256" },
    };
  }

  private open(stored: StoredSigningKey): KeyObject | null {
    let pem: string | null;
    try {
      pem = this.secrets.unseal(stored.sealed);
    } catch {
      pem = null;
    }
    if (!pem) return null;
    try {
      return createPrivateKey(pem);
    } catch {
      return null;
    }
  }

  /** The stored keys; makes the first one when there is none. */
  async ring(): Promise<KeyRing> {
    const stored = await this.settings.get<KeyRing>(SSO_KEYS.keys);
    if (stored?.current) return stored;
    await this.settings.set(SSO_KEYS.keys, { current: this.make(), previous: null });
    await this.log?.record({ action: "sso.key.create" });
    // Read back: when two processes started at once, both use what was stored last.
    return (await this.settings.get<KeyRing>(SSO_KEYS.keys))!;
  }

  /** The key that signs now. A key that cannot be opened (another server key) is replaced by a new one. */
  private async signing(): Promise<{ kid: string; key: KeyObject }> {
    const now = this.clock();
    if (this.cache && this.cache.until > now)
      return { kid: this.cache.ring.current.kid, key: this.cache.key };
    let ring = await this.ring();
    let key = this.open(ring.current);
    if (!key) {
      ring = { current: this.make(), previous: ring.current };
      await this.settings.set(SSO_KEYS.keys, ring);
      await this.log?.record({ action: "sso.key.renew", details: { reason: "unreadable" } });
      key = this.open(ring.current);
      if (!key) throw new Error("The new signing key cannot be read back");
    }
    this.cache = { ring, key, until: now + RELOAD_MS };
    return { kid: ring.current.kid, key };
  }

  /** A compact JWS (ES256) of `claims`. */
  async sign(claims: Record<string, unknown>): Promise<string> {
    const { kid, key } = await this.signing();
    const input = `${b64(JSON.stringify({ alg: "ES256", typ: "JWT", kid }))}.${b64(JSON.stringify(claims))}`;
    const signature = sign("sha256", Buffer.from(input), { key, dsaEncoding: "ieee-p1363" });
    return `${input}.${signature.toString("base64url")}`;
  }

  /** The JWKS: the current key and, after a rotation, the previous one. */
  async jwks(): Promise<{ keys: PublicJwk[] }> {
    const ring = await this.ring();
    return { keys: [ring.current.publicJwk, ...(ring.previous ? [ring.previous.publicJwk] : [])] };
  }

  /** A new current key; the current one becomes the previous one, the one before goes. */
  async rotate(): Promise<KeyRing> {
    const before = await this.ring();
    const ring: KeyRing = { current: this.make(), previous: before.current };
    await this.settings.set(SSO_KEYS.keys, ring);
    this.cache = null;
    return ring;
  }

  /** Forgets the key kept in memory, for example after the server key changed. */
  forget(): void {
    this.cache = null;
  }
}

/**
 * The signing keys as a kind of encrypted value for Workbench → Encryption: counted there and sealed again at a
 * key change. Pass `() => keys.forget()` (or `idp.forget()`) as `afterChange`.
 */
export function signingKeyKind(
  settings: SettingsPort,
  afterChange?: () => Promise<void> | void,
): SecretKind {
  return {
    id: "sso.signing-key",
    label: { en: texts.en.kindSigningKey, de: texts.de.kindSigningKey },
    where: { en: texts.en.kindSigningKeyWhere, de: texts.de.kindSigningKeyWhere },
    purpose: SIGNING_KEY_PURPOSE,
    async list() {
      const ring = await settings.get<KeyRing>(SSO_KEYS.keys);
      if (!ring?.current) return [];
      return [
        { ref: "current", value: ring.current.sealed },
        ...(ring.previous ? [{ ref: "previous", value: ring.previous.sealed }] : []),
      ];
    },
    async replace(values) {
      const ring = await settings.get<KeyRing>(SSO_KEYS.keys);
      if (!ring?.current) return;
      for (const v of values) {
        const entry = v.ref === "current" ? ring.current : ring.previous;
        if (entry && entry.sealed === v.before) entry.sealed = v.value;
      }
      await settings.set(SSO_KEYS.keys, ring);
    },
    ...(afterChange ? { afterChange: async () => void (await afterChange()) } : {}),
  };
}
