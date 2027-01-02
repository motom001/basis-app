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
  /** What stands in each column, in their order, when the answer names `columns`. */
  cells?: string[];
  cellsDe?: string[];
}

/** A column of the table the form shows. */
export interface LookupColumn {
  name: string;
  nameDe?: string;
  /** The form offers its values as a filter. */
  filter?: true;
  /** Short words shown as tags, like the type of a record; a comma parts several. */
  tags?: true;
}

/** What the package answered to the form. */
export interface LookupResult {
  ok: boolean;
  /** Why there is no list, in the words of the package. */
  error?: string;
  errorDe?: string;
  entries: LookupEntry[];
  /** The columns of the table; without them each entry shows its value and its note. */
  columns?: LookupColumn[];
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
const COLUMNS_MAX = 6;
const COLUMN_MAX = 40;
const HINT_MAX = 500;

type Obj = Record<string, unknown>;
const isObj = (v: unknown): v is Obj => !!v && typeof v === "object" && !Array.isArray(v);
const text = (v: unknown, max: number) => (typeof v === "string" ? v.trim().slice(0, max) : "");

/** A column with the German words for its cells, like "private": "privat". */
type ReadColumn = LookupColumn & { words: ReadonlyMap<string, string> };

function readColumns(raw: unknown): ReadColumn[] {
  if (!Array.isArray(raw) || raw.length > COLUMNS_MAX) return [];
  const columns = raw.map((c): ReadColumn => {
    const o = isObj(c) ? c : {};
    const de = isObj(o.de) ? o.de : {};
    const nameDe = text(de.name, COLUMN_MAX);
    const words = isObj(de.words) ? Object.entries(de.words) : [];
    return {
      name: text(o.name, COLUMN_MAX),
      ...(nameDe ? { nameDe } : {}),
      ...(o.filter === true ? { filter: true as const } : {}),
      ...(o.tags === true ? { tags: true as const } : {}),
      words: new Map(words.map(([word, german]) => [word, text(german, COLUMN_MAX) || word])),
    };
  });
  // The cells go by their place, so one column nobody can read drops them all.
  return columns.every((c) => c.name) ? columns : [];
}

/** The cells of an entry; an empty first one stands for its value, so that a long list stays short on the way. */
function readCells(raw: unknown, columns: readonly ReadColumn[], value: string) {
  if (!columns.length || !Array.isArray(raw) || raw.length !== columns.length) return null;
  const cells = raw.map((c, i) => text(c, VALUE_MAX) || (i === 0 ? value : ""));
  const german = (word: string, { words }: ReadColumn) => words.get(word) ?? word;
  const cellsDe = cells.map((cell, i) => {
    const column = columns[i]!;
    return column.tags
      ? cell
          .split(",")
          .map((word) => german(word.trim(), column))
          .join(", ")
      : german(cell, column);
  });
  return { cells, ...(cellsDe.some((c, i) => c !== cells[i]) ? { cellsDe } : {}) };
}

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
  const columns = readColumns(o.columns);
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
      ...readCells(e.cells, columns, value),
    });
  }
  const hint = text(o.hint, HINT_MAX);
  const hintDe = text(de.hint, HINT_MAX);
  return {
    ok: true,
    entries: [...entries.values()],
    ...(columns.length ? { columns: columns.map(({ words: _, ...column }) => column) } : {}),
    ...(more ? { more: true as const } : {}),
    ...(Number.isInteger(o.max) && (o.max as number) > 0 ? { max: o.max as number } : {}),
    ...(hint ? { hint } : {}),
    ...(hintDe ? { hintDe } : {}),
  };
}
