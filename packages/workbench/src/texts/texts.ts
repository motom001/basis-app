/**
 * Texts (port of ADR 0002, after Ablago's `shared/src/sprache.ts`): `t(key, values)` in the person's
 * language, falling back to English, then German. The Workbench brings its own dictionaries; an app
 * adds its own (names of its areas and groups) and may pass its own `Texts` instead.
 *
 * Plurals follow Ablago: a key `x` with a number in `count` looks for `x_one`, `x_other` … first.
 */
import { de } from "./de.js";
import { en } from "./en.js";

export type Dictionary = Readonly<Record<string, string>>;
export type TextValues = Readonly<Record<string, string | number>>;

export interface Texts {
  /** BCP 47 language of the person, e.g. "de" or "en-GB". */
  readonly language: string;
  t(key: string, values?: TextValues): string;
  has(key: string): boolean;
  /** Is the text there in the person's language itself, not only in one that stands in for it? */
  hasOwn?(key: string): boolean;
}

/** The Workbench's own dictionaries, built in. */
export const WORKBENCH_TEXTS: Readonly<Record<"de" | "en", Dictionary>> = { de, en };

const FALLBACK = ["en", "de"] as const;

function fill(text: string, values: TextValues | undefined): string {
  if (!values) return text;
  return text.replace(/\{(\w+)\}/gu, (whole, name: string) => {
    const value = values[name];
    return value === undefined ? whole : String(value);
  });
}

/**
 * Texts for one language. `dictionaries` are the app's own, per language; they win over the
 * Workbench's built-in ones for the same key.
 */
export function createTexts(
  language: string,
  dictionaries: Readonly<Record<string, Dictionary>> = {},
): Texts {
  const base = language.split("-")[0]?.toLowerCase() ?? "en";
  const layersOf = (languages: readonly string[]) =>
    [...new Set(languages)].flatMap((lang) => {
      const own = dictionaries[lang];
      const builtIn = (WORKBENCH_TEXTS as Readonly<Record<string, Dictionary>>)[lang];
      return [own, builtIn].filter((d): d is Dictionary => d !== undefined);
    });
  const layers = layersOf([language, base, ...FALLBACK]);
  const ownLayers = layersOf([language, base]);
  const plurals = new Intl.PluralRules(language);
  const find = (key: string): string | undefined => {
    for (const layer of layers) if (Object.hasOwn(layer, key)) return layer[key];
    return undefined;
  };
  return {
    language,
    hasOwn: (key) =>
      ownLayers.some((layer) => Object.hasOwn(layer, key) || Object.hasOwn(layer, `${key}_other`)),
    has: (key) => find(key) !== undefined || find(`${key}_other`) !== undefined,
    t(key, values) {
      const count = values?.count;
      if (typeof count === "number") {
        const text = find(`${key}_${plurals.select(count)}`) ?? find(`${key}_other`);
        if (text !== undefined) return fill(text, values);
      }
      return fill(find(key) ?? key, values);
    },
  };
}
