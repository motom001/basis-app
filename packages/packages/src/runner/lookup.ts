/**
 * Choosing from a list (#805): a setting of type `multiline` with `lookup: true` holds one entry per line, and the
 * package can say which entries there are (the repositories a token reaches, the shares of a NAS …). The form asks
 * with its values as they stand, also before the first save; the module answers the action `lookup`.
 */

/** One entry a person may choose. */
export interface LookupEntry {
  /** The line as the setting holds it. */
  value: string;
  /** A few words behind it, like "private". */
  note?: string;
  noteDe?: string;
  /** Another way the same entry may be written by hand, like its web address. */
  also?: string;
}

/** What the package answered to the form. */
export interface LookupResult {
  ok: boolean;
  /** Why there is no list, in the words of the package. */
  error?: string;
  errorDe?: string;
  entries: LookupEntry[];
  /** There are more entries than the list holds. */
  more?: true;
  /** At most so many may be chosen. */
  max?: number;
  /** A sentence under the list, like what it cannot show. */
  hint?: string;
  hintDe?: string;
}

/** At most this many entries are offered. */
export const LOOKUP_MAX = 2000;
const VALUE_MAX = 300;
const NOTE_MAX = 80;
const HINT_MAX = 500;

type Obj = Record<string, unknown>;
const isObj = (v: unknown): v is Obj => !!v && typeof v === "object" && !Array.isArray(v);
const text = (v: unknown, max: number) => (typeof v === "string" ? v.trim().slice(0, max) : "");

/** Reads the answer of the module. Entries that are empty, too long, twice or more than one line are left out. */
export function readLookup(result: string): LookupResult {
  let x: unknown;
  try {
    x = JSON.parse(result);
  } catch {
    x = null;
  }
  const o = isObj(x) ? x : {};
  const de = isObj(o.de) ? o.de : {};
  if (o.failed === true || !Array.isArray(o.entries)) {
    const errorDe = text(de.text, HINT_MAX);
    return {
      ok: false,
      error: text(o.text, HINT_MAX) || "the package gave no list",
      ...(errorDe ? { errorDe } : {}),
      entries: [],
    };
  }
  const entries = new Map<string, LookupEntry>();
  let more = o.more === true;
  for (const e of o.entries) {
    if (!isObj(e) || typeof e.value !== "string") continue;
    const value = e.value.trim();
    // A comma or a line break parts entries in the setting, so an entry holds none.
    if (!value || value.length > VALUE_MAX || /[\r\n,;]/u.test(value) || entries.has(value))
      continue;
    if (entries.size >= LOOKUP_MAX) {
      more = true;
      break;
    }
    const note = text(e.note, NOTE_MAX);
    const noteDe = isObj(e.de) ? text(e.de.note, NOTE_MAX) : "";
    const also = text(e.also, VALUE_MAX);
    entries.set(value, {
      value,
      ...(note ? { note } : {}),
      ...(noteDe ? { noteDe } : {}),
      ...(also ? { also } : {}),
    });
  }
  const hint = text(o.hint, HINT_MAX);
  const hintDe = text(de.hint, HINT_MAX);
  return {
    ok: true,
    entries: [...entries.values()],
    ...(more ? { more: true as const } : {}),
    ...(Number.isInteger(o.max) && (o.max as number) > 0 ? { max: o.max as number } : {}),
    ...(hint ? { hint } : {}),
    ...(hintDe ? { hintDe } : {}),
  };
}
