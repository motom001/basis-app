/**
 * What a search found, in groups, and the lines a window shows of it. No React here.
 */
import type { ReactNode } from "react";

export interface SearchResult {
  /** Unique among all groups. */
  readonly id: string;
  readonly label: string;
  readonly href: string;
  /** Where it belongs, in front of the label, e.g. ["Settings", "Region"]. */
  readonly path?: readonly string[];
  /** What it is, in a word, e.g. "User" or "Manual". */
  readonly kind?: string;
  /** What it is for: an excerpt in the list, whole in the preview. */
  readonly text?: string;
  /** What it is set to now, e.g. "Europe/Berlin". Never a secret. */
  readonly value?: string;
  readonly icon?: ReactNode;
  /** It opens in a new tab, such as a page of the manual; the window stays. */
  readonly external?: boolean;
  /** Called when it is opened here, next to following the link. */
  onOpen?(): void;
}

export interface SearchResultGroup {
  readonly id: string;
  /** e.g. "Settings", "Entries", "Manual". */
  readonly label: string;
  readonly items: readonly SearchResult[];
}

export interface SearchResultsData {
  /** Empty groups are left out. */
  readonly groups: readonly SearchResultGroup[];
  /** The words to mark, as typed or without the small ones ("how do I …"). */
  readonly words: string;
  /** Read out, and shown when nothing was found, e.g. "3 results". */
  readonly status: string;
  /** A quiet line beside the filter, e.g. "searches path, explanation and value". */
  readonly note?: string;
  readonly texts: SearchResultsTexts;
}

export interface SearchResultsTexts {
  /** Name of the filter above the results. */
  readonly filter: string;
  readonly all: string;
  /** `{count}` stands for how many a group has. */
  readonly showAll: string;
  /** `{count}` stands for how many are shown. */
  readonly cut: string;
  /** In front of the value in the preview. */
  readonly value: string;
  readonly open: string;
  readonly openExternal: string;
  readonly newTab: string;
  readonly keyChoose: string;
  readonly keyOpen: string;
  readonly keyClose: string;
}

export const SEARCH_RESULTS_TEXTS_EN: SearchResultsTexts = {
  filter: "Filter the results",
  all: "Everything",
  showAll: "Show all {count}",
  cut: "The first {count} results. Type more to narrow it down.",
  value: "Now",
  open: "Go there",
  openExternal: "Open",
  newTab: "new tab",
  keyChoose: "choose",
  keyOpen: "open",
  keyClose: "close",
};

export const SEARCH_RESULTS_TEXTS_DE: SearchResultsTexts = {
  filter: "Treffer filtern",
  all: "Alles",
  showAll: "Alle {count} zeigen",
  cut: "Die ersten {count} Treffer. Tippe mehr, um einzugrenzen.",
  value: "Jetzt",
  open: "Hinspringen",
  openExternal: "Öffnen",
  newTab: "neuer Tab",
  keyChoose: "wählen",
  keyOpen: "öffnen",
  keyClose: "schließen",
};

/** With everything shown, each group begins with this many. */
const PER_GROUP = 5;
/** A group never draws more: with thousands of results only typing more helps. */
export const ROWS_MAX = 100;

/** A line of the list: a result, or "Show all 12" at the end of a group. */
export type SearchRow =
  | { readonly group: string; readonly item: SearchResult }
  | { readonly group: string; readonly more: number };

export interface SearchRowGroup {
  readonly group: SearchResultGroup;
  readonly rows: readonly SearchRow[];
}

/** The lines of each group: a few of each, or with a filter the whole chosen group. */
export function searchRows(
  groups: readonly SearchResultGroup[],
  filter: string | null,
): SearchRowGroup[] {
  return groups
    .filter((group) => group.items.length > 0 && (filter === null || filter === group.id))
    .map((group) => {
      // A single one left over is shown instead of "Show all 6".
      const short = filter === null && group.items.length > PER_GROUP + 1;
      const rows: SearchRow[] = group.items
        .slice(0, short ? PER_GROUP : ROWS_MAX)
        .map((item) => ({ group: group.id, item }));
      if (short) rows.push({ group: group.id, more: group.items.length });
      return { group, rows };
    });
}
