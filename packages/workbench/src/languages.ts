/**
 * Languages of an installation: which languages people may choose, the language of the
 * installation, and language packs (texts per key, a content kind of `@basis-app/packages`).
 * German and English are built in; German is the source language and always allowed. From Ablago
 * (motom001/dms), paths shared/src/sprache.ts, sprachpaket.ts, sprachwahl.ts and
 * server/src/sprache/.
 */
import type { AreaDefinition } from "./areas.js";
import type { Dictionary } from "./texts/texts.js";

/** The Workbench area for languages; the app adds it to its areas. */
export const LANGUAGES = "languages";
export const LANGUAGES_AREA: AreaDefinition = {
  path: LANGUAGES,
  icon: "languages",
  group: "settings",
  from: "household",
  help: "languages/",
};

export const SOURCE_LANGUAGE = "de";
export const BUILT_IN_LANGUAGES = ["de", "en"] as const;
/** Locales of the built-in languages: English writes dates the British way (04/03/2026). */
export const BUILT_IN_LOCALES: Readonly<Record<string, string>> = { de: "de-DE", en: "en-GB" };
/** A language code like "fr" or "pt-BR". */
export const LANGUAGE_CODE = /^[a-z]{2,3}(-[A-Z]{2})?$/u;

/** What the installation allows; stored as one setting. */
export interface LanguageSetting {
  /** For everyone without an own choice, the sign-in page and e-mails to them. */
  readonly installation: string;
  /** People choose from these; German and the installation language are always in. */
  readonly allowed: readonly string[];
}

export const DEFAULT_LANGUAGES: LanguageSetting = { installation: "de", allowed: ["de", "en"] };

/**
 * Reads a stored setting against the languages there are (`available`); unknown languages drop
 * out, German and the installation language are always allowed.
 */
export function readLanguageSetting(
  value: unknown,
  available: readonly string[] = BUILT_IN_LANGUAGES,
): LanguageSetting {
  const o = (value && typeof value === "object" ? value : {}) as Record<string, unknown>;
  const known = (v: unknown): v is string => typeof v === "string" && available.includes(v);
  const installation = known(o.installation) ? o.installation : DEFAULT_LANGUAGES.installation;
  const allowed = Array.isArray(o.allowed) ? o.allowed.filter(known) : DEFAULT_LANGUAGES.allowed;
  const all = new Set([SOURCE_LANGUAGE, installation, ...allowed]);
  return { installation, allowed: available.filter((l) => all.has(l)) };
}

/**
 * The language that holds for a person: their choice when allowed, else the first allowed language
 * the browser asks for (sign-in page), else the installation language.
 */
export function languageFor(
  setting: LanguageSetting,
  choice: string | null | undefined,
  acceptLanguage?: string | null,
): string {
  if (choice && setting.allowed.includes(choice)) return choice;
  for (const part of (acceptLanguage ?? "").split(",")) {
    const tag = part.split(";")[0]?.trim() ?? "";
    const found = setting.allowed.find(
      (l) => l.toLowerCase() === tag.toLowerCase() || l === tag.split("-")[0]?.toLowerCase(),
    );
    if (found) return found;
  }
  return setting.installation;
}

/** The name of a language in another language ("Französisch"), or the code. */
export function languageName(code: string, inLanguage: string): string {
  try {
    return new Intl.DisplayNames([inLanguage], { type: "language" }).of(code) ?? code;
  } catch {
    return code;
  }
}

/* ---------- Language packs ---------- */

/** What a language pack brings: texts only, no code, no HTML. */
export interface LanguagePack {
  /** Language code, e.g. "fr"; German and English are built in. */
  readonly language: string;
  /** For dates, numbers and amounts, e.g. "fr-FR". */
  readonly locale: string;
  /** The app version the texts are made for. */
  readonly madeFor: string;
  readonly machine: boolean;
  readonly reviewedBy?: string;
  /** The package that brings it, for the list. */
  readonly pack?: { readonly id: string; readonly name: string; readonly version: string };
  /** Key → text, flat like the built-in dictionaries. */
  readonly texts: Dictionary;
}

export const PACK_TEXT_MAX = 4000;
export const PACK_TEXTS_MAX = 4 * 1024 * 1024;
const PLURAL = /_(zero|one|two|few|many|other)$/u;
/** A key without its plural ending: "items_one" → "items". */
export const withoutPlural = (key: string) => key.replace(PLURAL, "");
/** The placeholders of a text, sorted: "{count} of {name}" → ["count", "name"]. */
export const placeholders = (text: string) =>
  [...new Set([...text.matchAll(/\{([A-Za-z0-9_]+)\}/gu)].map((m) => m[1] as string))].sort();
// eslint-disable-next-line no-control-regex -- control characters are what this looks for
const CONTROL = /[\u0000-\u0008\u000b-\u001f\u007f\u2028\u2029]/u;
const ANGLE = /[<>]/u;

/**
 * Checks a pack's texts against the German texts of this version (`source`). `problems` stop an
 * install (no text, control characters, HTML, too long, too big); `dropped` no longer fit this
 * version (unknown key, other placeholders) and fall away, so a pack for an older version still
 * works and the missing texts appear in English.
 */
export function checkPackTexts(
  source: Dictionary,
  raw: unknown,
): {
  readonly texts: Dictionary;
  readonly dropped: readonly string[];
  readonly problems: readonly string[];
} {
  const texts: Record<string, string> = {};
  const dropped: string[] = [];
  const problems: string[] = [];
  if (!raw || typeof raw !== "object" || Array.isArray(raw))
    return { texts, dropped, problems: ["texts: not an object"] };
  const forms = (base: string) =>
    Object.entries(source)
      .filter(([k]) => k === base || withoutPlural(k) === base)
      .map(([, v]) => v);
  let bytes = 0;
  const encoder = new TextEncoder();
  for (const [key, value] of Object.entries(raw)) {
    if (typeof value !== "string") {
      problems.push(`${key}: not a text`);
      continue;
    }
    if (!value.trim()) continue;
    if (value.length > PACK_TEXT_MAX) {
      problems.push(`${key}: longer than ${String(PACK_TEXT_MAX)} characters`);
      continue;
    }
    if (CONTROL.test(value)) {
      problems.push(`${key}: control characters`);
      continue;
    }
    const base = withoutPlural(key);
    const own = Object.hasOwn(source, key)
      ? [source[key] as string]
      : base !== key
        ? forms(base)
        : [];
    // A plural form German does not have (e.g. "_few") belongs to the same base key.
    if (!own.length || (base !== key && !Object.hasOwn(source, `${base}_other`))) {
      dropped.push(key);
      continue;
    }
    const all = base !== key ? forms(base) : own;
    // No HTML: angle brackets only where the German text has them too.
    if (ANGLE.test(value) && !all.some((x) => ANGLE.test(x))) {
      problems.push(`${key}: angle brackets (HTML)`);
      continue;
    }
    // Placeholders only those German has (a form may leave one out).
    const allowed = new Set(all.flatMap(placeholders));
    if (placeholders(value).some((p) => !allowed.has(p))) {
      dropped.push(key);
      continue;
    }
    bytes += encoder.encode(key).length + encoder.encode(value).length;
    texts[key] = value;
  }
  if (bytes > PACK_TEXTS_MAX)
    problems.push(`texts: more than ${String(PACK_TEXTS_MAX / 1048576)} MB`);
  return { texts, dropped, problems };
}

export interface Coverage {
  readonly present: number;
  readonly total: number;
  /** Rounded down: 100 means really complete. */
  readonly percent: number;
}

/** How many base keys of German a language has (plural forms count once). */
export function coverage(source: Dictionary, texts: Dictionary): Coverage {
  const present = new Set(
    Object.entries(texts)
      .filter(([, v]) => v.trim() !== "")
      .map(([k]) => withoutPlural(k)),
  );
  const bases = new Set(Object.keys(source).map(withoutPlural));
  let found = 0;
  for (const b of bases) if (present.has(b)) found += 1;
  return {
    present: found,
    total: bases.size,
    percent: bases.size ? Math.floor((found / bases.size) * 100) : 0,
  };
}
