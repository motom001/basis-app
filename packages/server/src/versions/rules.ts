// From Ablago (motom001/dms), shared/src/fassungen.ts (the rules) and fassungsvergleich.ts (the idea of sentences).
import { text } from "./texts.js";
import type { StoredVersion, VersionAuthor } from "./types.js";

/** Saving again within this time goes on with the version instead of starting a new one. */
export const MERGE_MS = 10 * 60_000;

/** JSON with sorted keys: databases may put keys in another order, and equal states must be equal. */
function canonical(value: unknown): string {
  const sorted = (v: unknown): unknown =>
    Array.isArray(v)
      ? v.map(sorted)
      : v && typeof v === "object"
        ? Object.fromEntries(
            Object.entries(v)
              .sort(([a], [b]) => (a < b ? -1 : 1))
              .map(([k, x]) => [k, sorted(x)]),
          )
        : v;
  return JSON.stringify(sorted(value ?? null));
}
export const sameState = (a: unknown, b: unknown): boolean => canonical(a) === canonical(b);

const authorKey = (a: VersionAuthor): string =>
  a.kind === "system"
    ? a.kind
    : a.kind === "update"
      ? `update:${a.version}`
      : `${a.kind}:${a.id}@${a.kind === "package" ? (a.version ?? "") : ""}`;

/**
 * Does `next` go on with the version `last`? The same author within ten minutes of its **beginning** (so long work
 * still leaves a version every ten minutes), and always the steps of one operation. Never after a deletion, and a
 * restored version stands for itself.
 */
export function goesOn(
  last: StoredVersion,
  next: Pick<StoredVersion, "author" | "operation" | "restoredFrom" | "startedAt">,
): boolean {
  if (last.deleted) return false;
  if (next.operation !== null && next.operation === last.operation) return true;
  if (last.restoredFrom !== null || next.restoredFrom !== null) return false;
  if (authorKey(last.author) !== authorKey(next.author)) return false;
  const ms = next.startedAt - last.startedAt;
  return ms >= 0 && ms < MERGE_MS;
}

export interface DescribedField {
  /** Key in the state; `a.b` looks into `a`. */
  key: string;
  /** What people call it, in the language asked for. */
  label: (locale: string) => string;
  /** How a value is shown; default: text, number, yes/no, lists. Anything else only counts as "changed". */
  show?: (value: unknown, locale: string) => string;
}

const MAX_SHOWN = 60;

function shown(value: unknown, locale: string): string | null {
  if (value === undefined || value === null || value === "") return text(locale, "nothing");
  if (typeof value === "boolean") return text(locale, value ? "yes" : "no");
  if (typeof value === "number") return value.toLocaleString(locale);
  if (typeof value === "string")
    return `“${value.length > MAX_SHOWN ? `${value.slice(0, MAX_SHOWN)}…` : value}”`;
  if (Array.isArray(value) && value.every((x) => typeof x === "string" || typeof x === "number"))
    return value.length ? shown(value.join(", "), locale) : text(locale, "nothing");
  return null;
}

const at = (state: unknown, key: string): unknown =>
  key
    .split(".")
    .reduce<unknown>(
      (v, k) =>
        v && typeof v === "object" && Object.hasOwn(v, k)
          ? (v as Record<string, unknown>)[k]
          : null,
      state,
    );

/** `describe` for items with plain fields: "Name: “Hall” → “Entrance”". Fields that are not named are left out. */
export const describeFields =
  (fields: readonly DescribedField[]) =>
  (before: unknown, after: unknown, locale: string): string[] =>
    fields.flatMap((field) => {
      const [a, b] = [at(before, field.key), at(after, field.key)];
      if (sameState(a, b)) return [];
      const show = field.show ?? shown;
      const [from, to] = [show(a, locale), show(b, locale)];
      const label = field.label(locale);
      return [
        from === null || to === null
          ? text(locale, "changed", { label })
          : text(locale, "change", { label, before: from, after: to }),
      ];
    });
