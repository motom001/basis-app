/**
 * The raw requests of a package to its device (#411): what was sent and what came back, for the request log of the
 * app. Taken only while a call is traced, masked here already (the secrets of the connection, secret-looking
 * headers, query parameters and JSON values, the user part of an address) and cut, so that no secret and no
 * endless body ever leaves the runner. The request log masks once more and keeps it only when it is set to.
 */

/** One request of a package and the answer of the device, as the log may keep it. */
export interface NetRaw {
  /** Start of the request (ISO). */
  at: string;
  /** Time until the answer was read, or until it failed. */
  ms: number;
  request: {
    method: string;
    url: string;
    headers: Record<string, string>;
    body?: RawBody;
  };
  /** Missing when no answer came (network error, time limit). */
  answer?: {
    status: number;
    headers: Record<string, string>;
    body?: RawBody;
  };
  /** Why there is no answer. */
  error?: string;
}

/** A body: its text (masked, maybe cut), or only its size when it is not text. */
export interface RawBody {
  bytes: number;
  text?: string;
  /** Longer than the runner keeps; `text` holds the beginning. */
  cut?: true;
  /** Not text (or read as a stream): only the size. */
  binary?: true;
  stream?: true;
}

/** At most this much of a body is kept by the runner; the request log may cut further. */
export const RAW_BODY_MAX = 256 * 1024;
/** At most this many requests of one call are kept raw. */
export const RAW_MAX = 20;
/** Secret settings shorter than this are not searched for (they would mask common words). */
const SECRET_MIN = 4;
export const RAW_MASK = "•••";

/** Names whose values never leave the runner; the same as the request log of `@basis-app/server` uses. */
const SECRET_NAME =
  /pass(word|phrase)?|secret|token|api[-_]?key|^key$|private|authori[sz]ation|cookie|credential|session|^pin$|otp|signature|^sig$|psk|passwd|^pwd$|^dsk$|tlvs?$|network[-_ ]?key|(?<!public[-_ ]?)keys?$/iu;

/** Masks secrets in texts: the given secret values (and their URL encoding), wherever they appear. */
export function rawMasker(secrets: readonly string[]) {
  const words = [
    ...new Set(
      secrets
        .filter((s) => typeof s === "string" && s.length >= SECRET_MIN)
        .flatMap((s) => [
          s,
          encodeURIComponent(s),
          // As forms and strict encoders write it.
          encodeURIComponent(s).replace(
            /[!'()*]/g,
            (c) => `%${c.charCodeAt(0).toString(16).toUpperCase()}`,
          ),
          Buffer.from(s).toString("base64"),
        ]),
    ),
  ].sort((a, b) => b.length - a.length);
  const text = (x: string) => {
    let out = x;
    for (const w of words) if (out.includes(w)) out = out.split(w).join(RAW_MASK);
    return out;
  };
  const url = (x: string) => {
    let u: URL;
    try {
      u = new URL(x);
    } catch {
      return text(x);
    }
    if (u.username) u.username = RAW_MASK;
    if (u.password) u.password = RAW_MASK;
    // The query as the module wrote it, only the values of secret-looking names masked.
    if (u.search.length > 1)
      u.search = u.search
        .slice(1)
        .split("&")
        .map((pair) => {
          const at = pair.indexOf("=");
          if (at <= 0 || at === pair.length - 1) return pair;
          const k = pair.slice(0, at);
          return SECRET_NAME.test(safeDecode(k)) ? `${k}=${RAW_MASK}` : pair;
        })
        .join("&");
    return text(u.toString().split(encodeURIComponent(RAW_MASK)).join(RAW_MASK));
  };
  const headers = (h: Iterable<[string, string]>) => {
    const out: Record<string, string> = {};
    for (const [k, v] of h) {
      const name = k.toLowerCase();
      out[name] = SECRET_NAME.test(name)
        ? /^authorization$/i.test(name) && /^\w+\s/.test(v)
          ? `${v.split(/\s/)[0]} ${RAW_MASK}`
          : RAW_MASK
        : text(v);
    }
    return out;
  };
  const body = (b: Uint8Array | undefined, type: string | null): RawBody | undefined => {
    if (!b || b.length === 0) return undefined;
    const bytes = b.length;
    let s: string;
    try {
      s = new TextDecoder("utf-8", { fatal: true }).decode(
        // Cutting may split a character: decode a little less until it reads.
        b.subarray(0, Math.min(bytes, RAW_BODY_MAX)),
      );
    } catch {
      const tail = trimmed(b.subarray(0, Math.min(bytes, RAW_BODY_MAX)));
      if (tail === null) return { bytes, binary: true };
      s = tail;
    }
    // oxlint-disable-next-line no-control-regex -- control characters are what tells a binary body
    if (!textual(type) || /[\0-\x08\x0e-\x1f]/.test(s.slice(0, 512)))
      return { bytes, binary: true };
    const json = bytes <= RAW_BODY_MAX ? maskJson(s) : null;
    return {
      bytes,
      // A body that is no whole JSON (cut, a form, XML) is masked by its pairs.
      text: text(json ?? maskPairs(s)),
      ...(bytes > RAW_BODY_MAX ? { cut: true as const } : {}),
    };
  };
  return { text, url, headers, body };
}

function safeDecode(x: string): string {
  try {
    return decodeURIComponent(x);
  } catch {
    return x;
  }
}

/** Is a content type text (JSON, XML, forms included)? Unknown counts as text when it decodes. */
function textual(type: string | null): boolean {
  if (!type) return true;
  return (
    /^text\//i.test(type) ||
    /json|xml|javascript|x-www-form-urlencoded|yaml|csv|graphql/i.test(type)
  );
}

/** UTF-8 cut inside a character: up to three bytes less. */
function trimmed(b: Uint8Array): string | null {
  for (let less = 1; less <= 3 && less < b.length; less++) {
    try {
      return new TextDecoder("utf-8", { fatal: true }).decode(b.subarray(0, b.length - less));
    } catch {
      /* try one byte less */
    }
  }
  return null;
}

/** Values under secret-looking names in a text that is no whole JSON: `"name": "…"` and `name=…`. */
function maskPairs(s: string): string {
  return s
    .replace(
      /"([^"\\]{1,64})"(\s*:\s*)"((?:[^"\\]|\\.)*)("?)/g,
      (all, k: string, colon: string, v: string, end: string) =>
        SECRET_NAME.test(k) && v ? `"${k}"${colon}"${RAW_MASK}${end}` : all,
    )
    .replace(
      /(^|[?&\s;])([A-Za-z0-9_.\-[\]]{1,64})=([^&\s;]*)/g,
      (all, pre: string, k: string, v: string) =>
        SECRET_NAME.test(k) && v ? `${pre}${k}=${RAW_MASK}` : all,
    )
    .replace(/<([A-Za-z0-9_:-]{1,64})>([^<]*)<\/\1>/g, (all, k: string, v: string) =>
      SECRET_NAME.test(k) && v ? `<${k}>${RAW_MASK}</${k}>` : all,
    );
}

/** A JSON text with every value under a secret-looking name masked, formatted; null when it is not JSON. */
function maskJson(s: string): string | null {
  let v: unknown;
  try {
    v = JSON.parse(s);
  } catch {
    return null;
  }
  const mask = (x: unknown, depth: number): unknown => {
    if (x === null || typeof x !== "object") return x;
    // Deeper than anything a device answers: better nothing than a secret.
    if (depth > 60) return RAW_MASK;
    if (Array.isArray(x)) return x.map((y) => mask(y, depth + 1));
    return Object.fromEntries(
      Object.entries(x as Record<string, unknown>).map(([k, y]) => [
        k,
        SECRET_NAME.test(k) && y !== null && y !== undefined && y !== ""
          ? RAW_MASK
          : mask(y, depth + 1),
      ]),
    );
  };
  return JSON.stringify(mask(v, 0), null, 2);
}
