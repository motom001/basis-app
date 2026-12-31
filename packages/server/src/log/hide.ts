/**
 * Hides secrets in what a tool answers, whatever tool it is: the net below the packages, which leave their secrets out
 * themselves but may not know every name a system uses. Works on structured data and on text: JSON, `name: value`
 * lines with everything indented below them, `NAME=value`, sign-ins in addresses, private keys.
 *
 * Two kinds of names: what always is a secret (`password`, `networkKeys`, `clientSecret`) hides any value, however
 * deep; what may be one (`key`, `tokens`, `s2_legacy_key`) hides only a value that looks like a real key, so that the
 * name of a field or the tokens of a flow stay readable.
 */

/** What stands in place of a secret. Packages say the same, and refuse to send it back to their system. */
export const HIDDEN = "(hidden)";

type Kind = "always" | "maybe" | null;

const ALWAYS =
  /^(?:.* )?(?:password|passwd|passphrase|pwd|psk|dsk|secret|tlvs?|(?:access|auth|refresh|bearer|api|id|session|csrf|webhook|bot) tokens?|(?:network|api|private|(?:pre ?)?shared|wpa|wep|psk|secret|security|encryption|master|bind|link|auth|access|signing|session|app|root|host) ?keys?|apikeys?|privatekeys?|networkkeys?|presharedkeys?|bindkeys?)(?: (?:hash|value|text|plain|hex|raw|old|new|current|s\d|\d+))*$/u;
const MAYBE =
  /(?:^| )(?:pass|passwords|secrets?|tokens?|keys?|credentials?|cookies?|sessions?|auth|authorization|pin|pincode|sig|signature|otp|password|passphrase|psk)(?: |$)/u;
const PUBLIC = /(?:^| )public ?keys?(?: |$)/u;

/** `expandedNetworkKeys`, `NETWORK_KEYS` and `Network keys` read the same. */
const words = (name: string) =>
  name
    .replace(/([a-z0-9])([A-Z])/gu, "$1 $2")
    .replace(/([A-Z]+)([A-Z][a-z])/gu, "$1 $2")
    .toLowerCase()
    .replace(/[^a-z0-9]+/gu, " ")
    .trim();

/** Does a value under this name have to be hidden? */
function secretName(name: string): Kind {
  if (name.length > 100) return null;
  const w = words(name);
  if (PUBLIC.test(w)) return null;
  if (ALWAYS.test(w)) return "always";
  return MAYBE.test(w) ? "maybe" : null;
}

/** Looks like a real key: many hex digits, or a long mix of letters and digits. An id (UUID) and a word do not. */
export function looksLikeKey(value: string): boolean {
  const s = value.trim();
  if (/^(?:0x)?[0-9a-f]{16,}$/iu.test(s) || /^[0-9a-f]{2}(?:[:\- ,]+[0-9a-f]{2}){15,}$/iu.test(s))
    return true;
  return (
    /^[\w+/=.~-]{20,}$/u.test(s) &&
    !/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/iu.test(s) &&
    /\d/u.test(s) &&
    /[a-z]/u.test(s) &&
    /[A-Z]/u.test(s)
  );
}

/** Says only whether there is one, is hidden already, or points to the secret instead of holding it. */
const harmless = (value: string) => {
  // YAML may say something behind the value.
  const v = value.replace(/\s+#.*$/u, "").trim();
  return (
    // The package hid it itself and says something beside it: `{"text":{}}, now "(hidden)"`.
    v.includes(HIDDEN) ||
    /^(?:|-|…|yes|no|true|false|null|none|on|off|set|not set|unset|empty|[([<{]?(?:hidden|removed|redacted)[)\]>}]?|\*{3,}(?:#.*)?|•+|!secret\s.*|\$\{?\w+\}?)$/iu.test(
      v,
    )
  );
};

const hides = (kind: Kind, value: string) =>
  !harmless(value) && (kind === "always" || (kind === "maybe" && looksLikeKey(value)));

/** The stricter of what a name says and what the names above it say. */
const both = (a: Kind, b: Kind): Kind => (a === "always" || b === "always" ? "always" : (a ?? b));

const DEPTH = 60;

/** A copy of structured data without its secrets, texts inside it included. */
export function hideSecrets<T>(value: T): T {
  return hideValue(value, null, 0) as T;
}

function hideValue(value: unknown, kind: Kind, depth: number): unknown {
  if (typeof value === "string")
    return kind && hides(kind, value) ? HIDDEN : hideSecretsInText(value);
  // Bytes of a key as a list of numbers, or a PIN; `false` and `true` only say whether there is one.
  if (typeof value === "number") return kind === "always" ? HIDDEN : value;
  if (value === null || typeof value !== "object") return value;
  // Nothing legitimate is nested this deep: better nothing than a secret.
  if (depth > DEPTH) return HIDDEN;
  if (Array.isArray(value)) return value.map((v) => hideValue(v, kind, depth + 1));
  const o = value as Record<string, unknown>;
  // In a pair such as { name: "password", value: "…" } the name says what the value is.
  const pair = ["key", "name", "label", "id"].reduce<Kind>(
    (k, n) => (typeof o[n] === "string" ? both(k, secretName(o[n])) : k),
    null,
  );
  return Object.fromEntries(
    Object.entries(o).map(([k, v]) => {
      const own = both(kind, secretName(k));
      return [k, hideValue(v, k === "value" ? both(own, pair) : own, depth + 1)];
    }),
  );
}

/** A text without its secrets. */
export function hideSecretsInText(text: string): string {
  if (text.length < 4) return text;
  const trimmed = text.trim();
  if (/^[[{]/u.test(trimmed)) {
    try {
      const before = JSON.parse(trimmed) as unknown;
      const after = JSON.stringify(hideValue(before, null, 0));
      // Written anew only when something was hidden, so that every other answer stays as it is.
      return after === JSON.stringify(before)
        ? text
        : /\n/u.test(trimmed)
          ? JSON.stringify(JSON.parse(after), null, 2)
          : after;
    } catch {
      // No whole JSON: read as text.
    }
  }
  return hideInline(hideLines(hideJsonPairs(text)));
}

/** `"name": value` in a text that is no whole JSON (a line before it, cut at the end). */
function hideJsonPairs(text: string): string {
  const name = /"((?:[^"\\\n]|\\.){1,100})"\s*:\s*/gu;
  let out = "";
  let from = 0;
  for (let m = name.exec(text); m; m = name.exec(text)) {
    const kind = secretName(m[1]!);
    if (!kind) continue;
    const start = name.lastIndex;
    const end = jsonEnd(text, start);
    const raw = text.slice(start, end);
    let hidden: string;
    if (/^[[{]/u.test(raw)) {
      // A container: hidden whole below a sure name; below another one its names are read on their own.
      if (kind !== "always" || /^[[{]\s*[\]}]?$/u.test(raw)) {
        const strings = raw.replace(/"((?:[^"\\]|\\.)*)"(?!\s*:)/gu, (all, v: string) =>
          kind === "maybe" && hides(kind, v) ? `"${HIDDEN}"` : all,
        );
        if (strings === raw) continue;
        hidden = strings;
      } else hidden = `"${HIDDEN}"`;
    } else {
      const v = raw.startsWith('"') ? raw.slice(1).replace(/"$/u, "") : raw.trim();
      if (!hides(kind, v)) continue;
      hidden = `"${HIDDEN}"`;
    }
    out += text.slice(from, start) + hidden;
    from = end;
    name.lastIndex = end;
  }
  return out + text.slice(from);
}

/** Where the JSON value that starts at `at` ends; the end of the text when it was cut. */
function jsonEnd(text: string, at: number): number {
  let depth = 0;
  for (let i = at; i < text.length; i++) {
    const c = text[i]!;
    if (c === '"') {
      for (i++; i < text.length && text[i] !== '"'; i++) if (text[i] === "\\") i++;
      if (depth === 0) return Math.min(i + 1, text.length);
    } else if (c === "[" || c === "{") depth++;
    else if (c === "]" || c === "}") {
      if (depth === 0) return i;
      if (--depth === 0) return i + 1;
    } else if (depth === 0 && /[,\s]/u.test(c)) return i;
  }
  return text.length;
}

const LINE =
  /^(\s*(?:[-*+•]\s+)?)(["']?)([\p{L}\w][\p{L}\w .\-/]{0,79}?)\2(\s*:)(?:(\s+)(.*)|\s*)$/u;
/** Source code, not a value: `password: form.password.value,`. */
const CODE = /^[\w$.]+(?:\(.*|(?:\.[\w$]+)+)?[,;]$/u;

/** `name: value` lines, as packages and YAML write them; below a name without a value everything indented is its own. */
function hideLines(text: string): string {
  if (!text.includes(":")) return text;
  /** The names that are open above this line: how far they are indented, and what they say. */
  const open: { indent: number; kind: Kind }[] = [];
  return text
    .split("\n")
    .map((line) => {
      if (!line.trim()) return line;
      const indent = /^\s*/u.exec(line)![0].length;
      const item = /^\s*[-*+•]\s/u.test(line);
      // The items of a list may stand as far left as the name of the list.
      while (
        open.length &&
        !(indent > open.at(-1)!.indent || (item && indent === open.at(-1)!.indent))
      )
        open.pop();
      const above = open.at(-1)?.kind ?? null;
      const m = LINE.exec(line);
      if (!m) {
        if (!above) return line;
        const [, lead, value] = /^(\s*(?:[-*+•]\s+)?)(.*)$/u.exec(line)!;
        return hides(above, value!) ? `${lead}${HIDDEN}` : line;
      }
      const [, lead, quote, name, colon, space, rest] = m as unknown as string[];
      // A sentence that happens to hold a colon is no name.
      const own = name!.trim().split(/\s+/u).length <= 4 ? secretName(name!) : null;
      const kind = both(own, above);
      const value = (rest ?? "").trim();
      if (!value || /^[|>][+-]?$/u.test(value)) {
        // The names inside a list item stand further right than its dash.
        open.push({ indent: lead!.length, kind });
        return line;
      }
      if (!kind || CODE.test(value)) return line;
      const before = `${lead}${quote}${name}${quote}${colon}${space}`;
      if (hides(kind, value.replace(/^(["'])(.*)\1$/u, "$2"))) return `${before}${HIDDEN}`;
      if (kind !== "maybe") return line;
      return before + rest!.replace(/[^\s,;"']+/gu, (w) => (looksLikeKey(w) ? HIDDEN : w));
    })
    .join("\n");
}

function hideInline(text: string): string {
  let out = text;
  if (out.includes("PRIVATE KEY"))
    out = out.replace(
      /-----BEGIN [A-Z ]*PRIVATE KEY-----[\s\S]*?(?:-----END [A-Z ]*PRIVATE KEY-----|$)/gu,
      HIDDEN,
    );
  if (out.includes("://"))
    // Templates such as rtsp://<user>:<password>@… hold none.
    out = out.replace(
      /(:\/\/[^\s/:@"'<>{}]*:)([^\s/@"'<>{}]+)(?=@)/gu,
      (all, before: string, v: string) => (harmless(v) ? all : `${before}${HIDDEN}`),
    );
  if (/bearer/iu.test(out))
    out = out.replace(
      /\b(Bearer\s+)([\w+/=.~-]{16,})/giu,
      (_all, before: string) => before + HIDDEN,
    );
  if (out.includes("="))
    out = out.replace(
      /(^|[\s?&;,"'])([A-Za-z_][\w.-]{0,79})=("[^"\n]*"|'[^'\n]*'|[^\s&;,"'<>]+)/gmu,
      (all, before: string, name: string, raw: string) => {
        const v = raw.replace(/^(["'])(.*)\1$/u, "$2");
        return !/[()]/u.test(v) && hides(secretName(name), v) ? `${before}${name}=${HIDDEN}` : all;
      },
    );
  // One line of several parts: "Guests, password: abc, 5 GHz".
  return out.replace(
    /([,;(]\s*)([\p{L}\w][\w -]{0,39}?)(:\s+)([^,;)\n]+)/gu,
    (all, before: string, name: string, colon: string, v: string) =>
      hides(secretName(name), v) ? `${before}${name}${colon}${HIDDEN}` : all,
  );
}
