// From Ablago (motom001/dms), server/src/anmeldung/oidc.ts (ID token, identity, issuer check) and
// shared/src/heimnetz.ts (home network rule for http).
import { type KeyObject, constants, createPublicKey, verify } from "node:crypto";
import type { TextKey } from "./texts.js";

/** A public key in JWK form (RFC 7517). */
export interface JsonWebKey {
  kty?: string;
  kid?: string;
  use?: string;
  alg?: string;
  [k: string]: unknown;
}

/**
 * Why a sign-in through the provider failed, as a fixed code. The page shows only the fixed sentence for the
 * code, never the provider's text, so that no link can put a foreign sentence on the real sign-in page.
 */
export type FailureCode =
  | "not-set-up"
  | "unreachable"
  | "expired"
  | "other-browser"
  | "refused"
  | "token-invalid"
  | "email-missing"
  | "no-account"
  | "locked"
  | "unknown";

/**
 * A refusal of the provider sign-in: HTTP status, the text key (with values) for the admin and the log, and the
 * fixed code for the sign-in page.
 */
export class OidcError extends Error {
  constructor(
    readonly status: number,
    readonly key: TextKey,
    readonly values: Record<string, string | number> = {},
    readonly code: FailureCode = status === 502 ? "unreachable" : "unknown",
  ) {
    super(key);
    this.name = "OidcError";
  }
}

/** No key of the provider matches: the provider may have rolled its keys, fetch them once more. */
export class KeyMissing extends OidcError {
  constructor() {
    super(401, "tokenNoKey", {}, "token-invalid");
  }
}

export const withoutSlash = (s: string): string => s.replace(/\/+$/u, "");

const HOME_ENDINGS = ["local", "lan", "internal", "home.arpa"];
const IPV4 = /^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/u;

/**
 * May the server talk to this host without TLS? Only addresses that cannot be reached from the internet:
 * localhost, private IPv4 networks, private and local IPv6 addresses, names without a dot and the endings
 * `.local`, `.lan`, `.internal`, `.home.arpa` (as a whole ending, not as text).
 */
export function inHomeNetwork(url: URL): boolean {
  const h = url.hostname.toLowerCase().replace(/^\[|\]$/gu, "");
  if (!h) return false;
  if (h === "localhost") return true;
  const v4 = IPV4.exec(h);
  if (v4) {
    const [a, b] = [Number(v4[1]), Number(v4[2])];
    return a === 127 || a === 10 || (a === 172 && b >= 16 && b <= 31) || (a === 192 && b === 168);
  }
  if (h.includes(":")) return h === "::1" || /^f[cd]/u.test(h) || /^fe[89ab]/u.test(h);
  if (!h.includes(".")) return true;
  return HOME_ENDINGS.some((e) => h.endsWith(`.${e}`));
}

/** Checks the issuer address: https; http only for localhost and home networks (Keycloak in the LAN). */
export function checkIssuer(value: unknown): string {
  const s = withoutSlash(String(value ?? "").trim());
  let u: URL;
  try {
    u = new URL(s);
  } catch {
    throw new OidcError(422, "issuerInvalid");
  }
  if (u.protocol !== "https:" && !(u.protocol === "http:" && inHomeNetwork(u)))
    throw new OidcError(422, "issuerHttps");
  if (u.search || u.hash) throw new OidcError(422, "issuerQuery");
  return s;
}

const ALGORITHMS: Record<string, { hash: string | null; kind: "rsa" | "pss" | "ec" | "ed" }> = {
  RS256: { hash: "sha256", kind: "rsa" },
  RS384: { hash: "sha384", kind: "rsa" },
  RS512: { hash: "sha512", kind: "rsa" },
  PS256: { hash: "sha256", kind: "pss" },
  PS384: { hash: "sha384", kind: "pss" },
  PS512: { hash: "sha512", kind: "pss" },
  ES256: { hash: "sha256", kind: "ec" },
  ES384: { hash: "sha384", kind: "ec" },
  ES512: { hash: "sha512", kind: "ec" },
  EdDSA: { hash: null, kind: "ed" },
};
const KEY_TYPE = { rsa: "RSA", pss: "RSA", ec: "EC", ed: "OKP" } as const;

export interface TokenCheck {
  issuer: string;
  clientId: string;
  nonce: string;
  /** Milliseconds since 1970. */
  now: number;
}

const bad = (key: TextKey, values: Record<string, string | number> = {}) =>
  new OidcError(401, key, values, "token-invalid");

/**
 * Checks signature and content of an ID token and returns its claims: signature with a key from the JWKS
 * (RS, PS, ES and EdDSA; never `none` or HMAC), `iss`, `aud` (and `azp` with several audiences), `exp` with one
 * minute of skew, `iat` at most five minutes ahead, `nonce` and `sub`.
 */
export function verifyIdToken(
  token: string,
  keys: JsonWebKey[],
  check: TokenCheck,
): Record<string, unknown> {
  const parts = token.split(".");
  if (parts.length !== 3) throw bad("tokenInvalid");
  let header: { alg?: string; kid?: string };
  let claims: Record<string, unknown>;
  try {
    header = JSON.parse(Buffer.from(parts[0]!, "base64url").toString("utf8")) as typeof header;
    claims = JSON.parse(Buffer.from(parts[1]!, "base64url").toString("utf8")) as typeof claims;
  } catch {
    throw bad("tokenInvalid");
  }
  if (!header || typeof header !== "object" || !claims || typeof claims !== "object")
    throw bad("tokenInvalid");
  const alg = Object.hasOwn(ALGORITHMS, header.alg ?? "") ? ALGORITHMS[header.alg!] : undefined;
  if (!alg) throw bad("tokenAlgorithm", { alg: String(header.alg ?? "(none)").slice(0, 20) });
  const fitting = keys.filter(
    (k) =>
      (!header.kid || k.kid === header.kid) &&
      (!k.use || k.use === "sig") &&
      (!k.alg || k.alg === header.alg) &&
      KEY_TYPE[alg.kind] === k.kty,
  );
  if (!fitting.length) throw new KeyMissing();
  const data = Buffer.from(`${parts[0]}.${parts[1]}`);
  const signature = Buffer.from(parts[2]!, "base64url");
  const genuine = fitting.some((jwk) => {
    let key: KeyObject;
    try {
      key = createPublicKey({ key: jwk as never, format: "jwk" });
    } catch {
      return false;
    }
    try {
      if (alg.kind === "ed") return verify(null, data, key, signature);
      if (alg.kind === "ec")
        return verify(alg.hash, data, { key, dsaEncoding: "ieee-p1363" }, signature);
      if (alg.kind === "pss")
        return verify(
          alg.hash,
          data,
          {
            key,
            padding: constants.RSA_PKCS1_PSS_PADDING,
            saltLength: constants.RSA_PSS_SALTLEN_DIGEST,
          },
          signature,
        );
      return verify(alg.hash, data, key, signature);
    } catch {
      return false;
    }
  });
  if (!genuine) throw bad("tokenSignature");
  if (withoutSlash(String(claims.iss ?? "")) !== withoutSlash(check.issuer))
    throw bad("tokenIssuer");
  const aud = Array.isArray(claims.aud) ? claims.aud.map(String) : [String(claims.aud ?? "")];
  if (!aud.includes(check.clientId)) throw bad("tokenAudience");
  if (aud.length > 1 && claims.azp !== undefined && claims.azp !== check.clientId)
    throw bad("tokenAudience");
  const s = Math.floor(check.now / 1000);
  if (typeof claims.exp !== "number" || claims.exp < s - 60) throw bad("tokenExpired");
  if (typeof claims.iat === "number" && claims.iat > s + 300) throw bad("tokenFuture");
  if (claims.nonce !== check.nonce) throw bad("tokenNonce");
  if (typeof claims.sub !== "string" || !claims.sub) throw bad("tokenSubject");
  return claims;
}

/** Who signed in, as the provider says. */
export interface ProviderIdentity {
  sub: string;
  /** Lower case. */
  email: string;
  name: string;
  groups: string[];
}

const EMAIL = /^[^@\s]+@[^@\s]+\.[^@\s]+$/u;

/**
 * E-mail, name and groups from the claims. Only a verified e-mail counts: `email` with `email_verified: true`.
 * Microsoft Entra ID sends no `email_verified`; with `signInName` on (the Entra preset turns it on) the sign-in
 * name (`preferred_username`, `upn`), which the tenant itself owns, counts when `email_verified` is missing.
 * `email_verified: false` is always refused.
 */
export function identityFrom(
  claims: Record<string, unknown>,
  groupsClaim: string,
  options: { signInName?: boolean } = {},
): ProviderIdentity {
  const flag = claims.email_verified;
  if (flag === false || flag === "false")
    throw new OidcError(403, "emailUnverified", {}, "email-missing");
  const verified = flag === true || flag === "true";
  const candidates = verified
    ? [claims.email]
    : flag === undefined && options.signInName
      ? [claims.preferred_username, claims.upn]
      : [];
  const found = candidates.find((x) => typeof x === "string" && EMAIL.test(x));
  if (!found) {
    if (!verified && typeof claims.email === "string")
      throw new OidcError(403, "emailUnverified", {}, "email-missing");
    throw new OidcError(403, "emailMissing", {}, "email-missing");
  }
  const raw = claims[groupsClaim || "groups"];
  const groups = Array.isArray(raw) ? raw.map(String) : typeof raw === "string" ? [raw] : [];
  const name = [
    claims.name,
    [claims.given_name, claims.family_name].filter((x) => typeof x === "string" && x).join(" "),
  ].find((x) => typeof x === "string" && x.trim()) as string | undefined;
  return {
    sub: String(claims.sub),
    email: String(found).toLowerCase(),
    name: name?.trim() ?? "",
    groups,
  };
}

/**
 * The provider's error for the log: the code only in a fixed form (letters, digits, `_ . -`), the description
 * shortened and printable only (no control characters, line breaks or direction changes). Nothing of it reaches
 * the sign-in page.
 */
export function providerMessage(code: unknown, description?: unknown): string {
  const c = typeof code === "string" && /^[A-Za-z0-9_.-]{1,64}$/u.test(code) ? code : "unknown";
  const d =
    typeof description === "string"
      ? description
          .replace(/[^\p{L}\p{N}\p{P}\p{S}\p{Zs}]/gu, " ")
          .replace(/\s+/gu, " ")
          .trim()
          .slice(0, 120)
      : "";
  return d ? `${c} (${d})` : c;
}
