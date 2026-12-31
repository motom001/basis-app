import { useMemo, useState, type ReactNode } from "react";
import { Button } from "../parts/Button.js";
import { SearchField } from "../parts/SearchField.js";
import {
  searchList,
  searchWords,
  type FoundPlace,
  type SearchHit,
  type SearchSource,
  type TextPart,
} from "./search.js";

/**
 * Search above a list (after Ablago's ListenSuche, #622): the field on top, filters below it, then how many
 * fit. `useListSearch` keeps what is typed and finds the entries, `Marked` and `FoundIn` show where, and
 * `NoHits` offers the way back.
 */
export interface ListSearchTexts {
  readonly clear: string;
  readonly filters: string;
  /** Said and shown while something is searched or filtered, with "{count}". */
  readonly hits: string;
  readonly oneHit: string;
  readonly none: string;
  readonly reset: string;
  /** After the first places, with "{count}". */
  readonly more: string;
}

export const LIST_SEARCH_TEXTS_EN: ListSearchTexts = {
  clear: "Clear search",
  filters: "Filters",
  hits: "{count} hits",
  oneHit: "1 hit",
  none: "Nothing fits.",
  reset: "Clear search and filters",
  more: "and {count} more",
};
export const LIST_SEARCH_TEXTS_DE: ListSearchTexts = {
  clear: "Suche leeren",
  filters: "Filter",
  hits: "{count} Treffer",
  oneHit: "1 Treffer",
  none: "Nichts passt dazu.",
  reset: "Suche und Filter zurücksetzen",
  more: "und {count} weitere",
};

export interface ListSearchProps {
  readonly value: string;
  readonly onChange: (value: string) => void;
  /** Name of the search, such as "Search the devices". */
  readonly label: string;
  /** What is searched, such as "Name, room, note …". */
  readonly placeholder?: string | undefined;
  /** Below the field: `FilterCheck`, a `<select>`, `Segments` … */
  readonly filters?: ReactNode;
  /** How many fit; null while it loads. */
  readonly count: number | null;
  /** Something is searched or filtered: then "12 hits" stands there, else `total`. */
  readonly active: boolean;
  /** Without a search, such as "12 devices". */
  readonly total?: string | undefined;
  readonly texts?: ListSearchTexts | undefined;
  readonly className?: string | undefined;
}

export function ListSearch({
  value,
  onChange,
  label,
  placeholder,
  filters,
  count,
  active,
  total,
  texts = LIST_SEARCH_TEXTS_EN,
  className,
}: ListSearchProps) {
  const hits = count === 1 ? texts.oneHit : texts.hits.replace("{count}", String(count));
  return (
    <div
      role="search"
      aria-label={label}
      className={["ba-list-search", className].filter(Boolean).join(" ")}
    >
      <SearchField
        label={label}
        placeholder={placeholder}
        value={value}
        onChange={onChange}
        clearText={texts.clear}
      />
      {filters && (
        <div role="group" aria-label={texts.filters} className="ba-list-search__filters">
          {filters}
        </div>
      )}
      <p className="ba-list-search__count" aria-live="polite">
        {count !== null && (active ? hits : total)}
      </p>
    </div>
  );
}

/** A check mark below the search, such as "Only what is offline". */
export function FilterCheck({
  checked,
  onChange,
  children,
}: {
  readonly checked: boolean;
  readonly onChange: (checked: boolean) => void;
  readonly children: ReactNode;
}) {
  return (
    <label className="ba-check">
      <input
        type="checkbox"
        checked={checked}
        onChange={(event) => onChange(event.target.checked)}
      />
      <span>{children}</span>
    </label>
  );
}

/** Instead of the list when search or filters hide everything: with the way back. */
export function NoHits({
  onReset,
  texts = LIST_SEARCH_TEXTS_EN,
  children,
}: {
  readonly onReset: () => void;
  readonly texts?: ListSearchTexts | undefined;
  /** Instead of "Nothing fits." */
  readonly children?: ReactNode;
}) {
  return (
    <p className="ba-no-hits">
      <span>{children ?? texts.none}</span>
      <Button small onClick={onReset}>
        {texts.reset}
      </Button>
    </p>
  );
}

/** A text with what was found in it marked; without `parts` the text itself. */
export function Marked({
  parts,
  text = "",
}: {
  readonly parts: readonly TextPart[] | undefined;
  readonly text?: string | undefined;
}) {
  if (!parts) return <>{text}</>;
  return (
    <>
      {parts.map((part, index) =>
        part.hit ? (
          // oxlint-disable-next-line react/no-array-index-key -- the pieces of one text have no other name
          <mark key={index} className="ba-mark">
            {part.text}
          </mark>
        ) : (
          part.text
        ),
      )}
    </>
  );
}

/** Where it was found: the first places, then "and 3 more". */
export function FoundIn({
  places,
  max = 2,
  texts = LIST_SEARCH_TEXTS_EN,
}: {
  readonly places: readonly FoundPlace[];
  readonly max?: number | undefined;
  readonly texts?: ListSearchTexts | undefined;
}) {
  if (places.length === 0) return null;
  const rest = places.length - max;
  return (
    <span className="ba-found">
      {places.slice(0, max).map((place, index) => (
        // oxlint-disable-next-line react/no-array-index-key -- the same place can be found twice
        <span key={index}>
          <strong>{place.where}</strong>: <Marked parts={place.parts} />
        </span>
      ))}
      {rest > 0 && <span>{texts.more.replace("{count}", String(rest))}</span>}
    </span>
  );
}

/** What is typed, and the entries that fit, with the places it was found. */
export function useListSearch<T>(
  items: readonly T[],
  /** What is searched in an entry; its name with `title: true`. */
  sources: (item: T) => readonly SearchSource[],
): {
  readonly query: string;
  readonly setQuery: (query: string) => void;
  readonly hits: readonly SearchHit<T>[];
  /** At least one word is typed. */
  readonly searching: boolean;
} {
  const [query, setQuery] = useState("");
  const hits = useMemo(() => searchList(items, sources, query), [items, sources, query]);
  return { query, setQuery, hits, searching: searchWords(query).length > 0 };
}
