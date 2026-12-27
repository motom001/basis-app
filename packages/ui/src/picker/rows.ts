import type { ReactNode } from "react";

/**
 * The rows of a picker (#414): what the list shows for a search, worked out without React so that it
 * can be tested on its own and reused by an app that draws its own list.
 */

/** One thing to pick. */
export interface PickerItem {
  readonly id: string;
  readonly label: string;
  /** A quiet addition after the label, e.g. the kind of folder or "Company: Example Ltd". */
  readonly hint?: string;
  /** A small symbol before the label, e.g. the one the navigation shows for this view. */
  readonly icon?: ReactNode;
  /** How deep the entry sits below the one before it, like parts in the navigation: 0, 1, 2 … */
  readonly depth?: number;
  /** Words that also find this entry in the search. */
  readonly keywords?: readonly string[];
  /** Shown, but cannot be picked (e.g. already in use). */
  readonly disabled?: boolean;
}

/** A group of entries under a heading, like the groups of the navigation. */
export interface PickerGroup {
  /** Without a title: entries on top. */
  readonly title?: string;
  readonly items: readonly PickerItem[];
}

export type PickerRow =
  | { readonly kind: "title"; readonly key: string; readonly text: string }
  | {
      readonly kind: "option";
      readonly key: string;
      readonly item: PickerItem;
      /** Under "Suggestions", not in its own group. */
      readonly suggested: boolean;
      /** Shown only because an entry below it fits the search. */
      readonly context: boolean;
      /** One of the app's `actions`: always last, not counted as found. */
      readonly action?: boolean;
    }
  | { readonly kind: "create"; readonly key: string; readonly text: string };

export interface PickerRowsInput {
  readonly groups: readonly PickerGroup[];
  readonly suggestions?: readonly PickerItem[];
  readonly query: string;
  /** Title of the group on top, e.g. "Suggestions". */
  readonly suggestionsTitle: string;
  /** `false` when the app filters itself, e.g. on the server: every entry given is shown. */
  readonly filter?: boolean;
  /** Offer "+ Create …": only when nothing fits the search (default) or always, as the last line. */
  readonly create?: "nothing" | "always";
  /** Lines that always stand last, whatever is typed, e.g. several "+ Create …" for different kinds. */
  readonly actions?: readonly PickerItem[];
  readonly locale?: string;
}

/** Case and accents do not matter: "ubersicht" finds "Übersicht", "strasse" finds "Straße". */
export function simplify(text: string, locale?: string): string {
  return text
    .toLocaleLowerCase(locale)
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/gu, "")
    .replace(/ß/gu, "ss");
}

/** Whether an entry fits the search: every word of it is found in the label, the hint or a keyword. */
export function fits(item: PickerItem, query: string, locale?: string): boolean {
  const words = simplify(query, locale).split(/\s+/u).filter(Boolean);
  if (words.length === 0) return true;
  const text = simplify([item.label, item.hint ?? "", ...(item.keywords ?? [])].join(" "), locale);
  return words.every((word) => text.includes(word));
}

/**
 * The entries of a group that fit the search. A nested entry that fits keeps the entries above it
 * (its parents), so that the person still sees where it belongs; those are marked as context.
 */
function shownItems(
  items: readonly PickerItem[],
  query: string,
  locale: string | undefined,
): { item: PickerItem; context: boolean }[] {
  const fitting = items.map((item) => fits(item, query, locale));
  const keep = new Set<number>();
  fitting.forEach((ok, index) => {
    if (!ok) return;
    keep.add(index);
    let depth = items[index]?.depth ?? 0;
    for (let above = index - 1; above >= 0 && depth > 0; above -= 1) {
      const aboveDepth = items[above]?.depth ?? 0;
      if (aboveDepth < depth) {
        keep.add(above);
        depth = aboveDepth;
      }
    }
  });
  return items.flatMap((item, index) =>
    keep.has(index) ? [{ item, context: fitting[index] !== true }] : [],
  );
}

/**
 * The rows for a search: "Suggestions" on top (only while nothing is typed, so that no entry stands
 * twice), then every group with its heading, then "+ Create …".
 */
export function pickerRows(input: PickerRowsInput): PickerRow[] {
  const query = input.query.trim();
  const filter = input.filter ?? true;
  const rows: PickerRow[] = [];
  const suggestions = query === "" ? (input.suggestions ?? []) : [];
  if (suggestions.length > 0) {
    rows.push({ kind: "title", key: "t-suggestions", text: input.suggestionsTitle });
    for (const item of suggestions) {
      rows.push({ kind: "option", key: `s-${item.id}`, item, suggested: true, context: false });
    }
  }
  input.groups.forEach((group, index) => {
    const items = filter
      ? shownItems(group.items, query, input.locale)
      : group.items.map((item) => ({ item, context: false }));
    if (items.length === 0) return;
    if (group.title) rows.push({ kind: "title", key: `t-${String(index)}`, text: group.title });
    for (const { item, context } of items) {
      rows.push({
        kind: "option",
        key: `${String(index)}-${item.id}`,
        item,
        suggested: false,
        context,
      });
    }
  });
  const found = rows.some((row) => row.kind === "option" && !row.context);
  if (input.create === "always" || (input.create === "nothing" && query !== "" && !found)) {
    rows.push({ kind: "create", key: "create", text: query });
  }
  for (const item of input.actions ?? []) {
    rows.push({
      kind: "option",
      key: `a-${item.id}`,
      item,
      suggested: false,
      context: false,
      action: true,
    });
  }
  return rows;
}

/** Whether a row is an entry the search found: not a parent shown as context, not one of the app's `actions`. */
export function isFound(row: PickerRow): boolean {
  return row.kind === "option" && !row.context && !row.action;
}

/** Whether a row can be picked with Enter or a click. */
export function pickable(row: PickerRow | undefined): boolean {
  return (
    row !== undefined && (row.kind === "create" || (row.kind === "option" && !row.item.disabled))
  );
}

/** The next row that can be picked, from `from` in direction `step`, wrapping around; -1 if none. */
export function nextPickable(rows: readonly PickerRow[], from: number, step: 1 | -1): number {
  const count = rows.length;
  if (count === 0) return -1;
  for (let move = 1; move <= count; move += 1) {
    const index = (((from + step * move) % count) + count) % count;
    if (pickable(rows[index])) return index;
  }
  return -1;
}

/**
 * The row Enter picks right after typing: of the entries that fit themselves (not a parent shown as context) the one
 * called exactly like the search, by its label or a keyword, else one that begins with it, else the first; without any
 * "+ Create …". An app's `actions` wait for the arrow keys.
 */
export function firstFit(rows: readonly PickerRow[], query = "", locale?: string): number {
  const typed = simplify(query.trim(), locale);
  let best = -1;
  let bestRank = Number.POSITIVE_INFINITY;
  rows.forEach((row, index) => {
    if (row.kind !== "option" || row.context || row.action || row.item.disabled) return;
    const names = [row.item.label, ...(row.item.keywords ?? [])].map((n) => simplify(n, locale));
    const rank = names.includes(typed) ? 0 : names.some((n) => n.startsWith(typed)) ? 1 : 2;
    if (rank < bestRank) {
      best = index;
      bestRank = rank;
    }
  });
  return best >= 0 ? best : rows.findIndex((row) => row.kind === "create");
}
