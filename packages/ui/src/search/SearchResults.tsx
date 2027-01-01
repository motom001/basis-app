// From Ablago (motom001/dms): web/src/werkbank/suche/Detailsuche.tsx, Detailteile.tsx and Vorschau.tsx.
import { useId, useState, type KeyboardEvent, type MouseEvent } from "react";
import { Marked } from "../lists/ListSearch.js";
import { markExcerpt, markWords } from "../lists/search.js";
import {
  ROWS_MAX,
  searchRows,
  type SearchResult,
  type SearchResultsData,
  type SearchRow,
  type SearchRowGroup,
} from "./results.js";

/** What is filtered and chosen in a `SearchResults`, and what the keys of its field do. */
export interface SearchResultsControl {
  readonly listId: string;
  /** `aria-activedescendant` of the field; undefined while there is nothing to choose. */
  readonly activeId: string | undefined;
  readonly rowGroups: readonly SearchRowGroup[];
  readonly filter: string | null;
  readonly chosen: number;
  readonly optionId: (index: number) => string;
  setFilter(filter: string | null): void;
  choose(index: number): void;
  /** Filter and choice from the start; call it when the query changes. */
  reset(): void;
  /** Arrow keys and Enter; `true` when the key was for the results. */
  onKeyDown(event: KeyboardEvent): boolean;
}

/** Keeps filter and choice for a field of your own; `AppBar` does it by itself. */
export function useSearchResults(data: SearchResultsData | undefined): SearchResultsControl {
  const listId = useId();
  const [filter, setFilter] = useState<string | null>(null);
  const [at, setAt] = useState(0);
  const groups = data?.groups ?? [];
  // A filter whose group has nothing any more would show an empty window.
  const active = groups.some((g) => g.id === filter && g.items.length > 0) ? filter : null;
  const rowGroups = searchRows(groups, active);
  const count = rowGroups.reduce((sum, g) => sum + g.rows.length, 0);
  const chosen = Math.max(0, Math.min(at, count - 1));
  const optionId = (index: number) => `${listId}-${String(index)}`;
  return {
    listId,
    activeId: count > 0 ? optionId(chosen) : undefined,
    rowGroups,
    filter: active,
    chosen,
    optionId,
    setFilter: (next) => {
      setFilter(next);
      setAt(0);
    },
    choose: setAt,
    reset: () => {
      setFilter(null);
      setAt(0);
    },
    onKeyDown: (event) => {
      // Enter on a filter button or a link of the window is theirs.
      if (!(event.target instanceof HTMLInputElement)) return false;
      if (count === 0 || event.nativeEvent.isComposing) return false;
      if (event.key === "Enter") {
        // A real click on the link, so the app's router opens it.
        event.preventDefault();
        document.getElementById(optionId(chosen))?.click();
        return true;
      }
      if (event.key !== "ArrowDown" && event.key !== "ArrowUp") return false;
      event.preventDefault();
      const next = (chosen + (event.key === "ArrowDown" ? 1 : -1) + count) % count;
      setAt(next);
      document.getElementById(optionId(next))?.scrollIntoView?.({ block: "nearest" });
      return true;
    },
  };
}

const fill = (text: string, count: number) => text.replace("{count}", String(count));

/** A click that stays on this page: not one for a new tab or window. */
const here = (e: MouseEvent) =>
  e.button === 0 && !e.metaKey && !e.ctrlKey && !e.shiftKey && !e.altKey;

const linkOf = (item: SearchResult) =>
  item.external ? { href: item.href, target: "_blank", rel: "noreferrer" } : { href: item.href };

/**
 * The window with what a search found: a filter over the groups, the results with the words marked,
 * a preview of the chosen one beside them, and the keys below. The focus stays in the field, which
 * belongs to the caller; on a narrow screen the preview is left out.
 */
export function SearchResults({
  data,
  control,
  label,
  onOpened,
}: {
  readonly data: SearchResultsData;
  readonly control: SearchResultsControl;
  /** Name of the list for screen readers. */
  readonly label: string;
  /** A result was opened on this page: empty the field and close the window. */
  onOpened?(): void;
}) {
  const { words, texts } = data;
  const { rowGroups, chosen, filter } = control;
  const filled = data.groups.filter((group) => group.items.length > 0);
  const total = filled.reduce((sum, group) => sum + group.items.length, 0);
  const row = rowGroups.flatMap((group) => group.rows)[chosen];
  const item = row && "item" in row ? row.item : undefined;
  const opened = (result: SearchResult) => (e: MouseEvent) => {
    if (!here(e) || result.external) return;
    result.onOpen?.();
    onOpened?.();
  };
  const choice = (id: string | null, name: string, count: number) => (
    <button
      key={id ?? ""}
      type="button"
      className="ba-results__choice"
      aria-pressed={filter === id}
      // The focus stays in the field, so that the arrow keys go on working.
      onPointerDown={(e) => e.preventDefault()}
      onClick={() => control.setFilter(id)}
    >
      {name} {count}
    </button>
  );
  /** How many lines stand above a group: the arrow keys count through all of them. */
  const above = (group: number) =>
    rowGroups.slice(0, group).reduce((sum, one) => sum + one.rows.length, 0);
  const line = (one: SearchRow, at: number) => {
    const option = {
      id: control.optionId(at),
      role: "option",
      tabIndex: -1,
      "aria-selected": at === chosen,
      onPointerMove: () => {
        if (at !== chosen) control.choose(at);
      },
    };
    if (!("item" in one))
      return (
        <div
          key="more"
          {...option}
          className="ba-results__more"
          onPointerDown={(e) => e.preventDefault()}
          onClick={() => control.setFilter(one.group)}
        >
          {fill(texts.showAll, one.more)}
        </div>
      );
    return (
      <a
        key={one.item.id}
        {...option}
        {...linkOf(one.item)}
        className="ba-results__row"
        onClick={opened(one.item)}
      >
        <Row item={one.item} words={words} />
      </a>
    );
  };
  return (
    <div className="ba-results">
      <p role="status" className={total > 0 ? "ba-sr" : "ba-results__nothing"}>
        {data.status}
      </p>
      {total > 0 && (
        <>
          <div className="ba-results__head">
            <div className="ba-results__filter" role="group" aria-label={texts.filter}>
              {choice(null, texts.all, total)}
              {filled.map((group) => choice(group.id, group.label, group.items.length))}
            </div>
            {data.note && <span className="ba-results__note">{data.note}</span>}
          </div>
          <div className="ba-results__middle">
            <div className="ba-results__list">
              <div id={control.listId} role="listbox" aria-label={label}>
                {rowGroups.map(({ group, rows }, n) => (
                  <div key={group.id} role="group" aria-label={group.label}>
                    <div className="ba-results__group" aria-hidden="true">
                      {group.label} <span>{group.items.length}</span>
                    </div>
                    {rows.map((one, i) => line(one, above(n) + i))}
                  </div>
                ))}
              </div>
              {filter !== null &&
                total > 0 &&
                (rowGroups[0]?.group.items.length ?? 0) > ROWS_MAX && (
                  <p className="ba-results__note">{fill(texts.cut, ROWS_MAX)}</p>
                )}
            </div>
            {item && (
              <div className="ba-results__preview">
                <p className="ba-results__quiet">
                  {item.path?.length ? item.path.join(" › ") : item.kind}
                </p>
                <h2 className="ba-results__title">{item.label}</h2>
                {item.text && (
                  <p>
                    <Marked parts={markWords(item.text, words)} />
                  </p>
                )}
                {item.value !== undefined && (
                  <dl className="ba-results__facts">
                    <dt>{texts.value}</dt>
                    <dd>{item.value}</dd>
                  </dl>
                )}
                <a
                  {...linkOf(item)}
                  className="ba-button ba-button--primary ba-results__open"
                  onClick={opened(item)}
                >
                  {item.external ? texts.openExternal : texts.open}{" "}
                  <span aria-hidden="true">{item.external ? "↗" : "↵"}</span>
                  {item.external && <span className="ba-sr"> ({texts.newTab})</span>}
                </a>
              </div>
            )}
          </div>
          <p className="ba-results__keys" aria-hidden="true">
            <span>
              <kbd>↑</kbd> <kbd>↓</kbd> {texts.keyChoose}
            </span>
            <span>
              <kbd>↵</kbd> {texts.keyOpen}
            </span>
            <span>
              <kbd>Esc</kbd> {texts.keyClose}
            </span>
          </p>
        </>
      )}
    </div>
  );
}

function Row({ item, words }: { readonly item: SearchResult; readonly words: string }) {
  return (
    <>
      <span className="ba-results__icon">{item.icon}</span>
      <span className="ba-results__text">
        <span className="ba-results__path">
          {item.path?.map((step, i) => (
            // oxlint-disable-next-line react/no-array-index-key -- the steps of one path have no other name
            <span key={i}>
              <Marked parts={markWords(step, words)} />
              {" › "}
            </span>
          ))}
          <strong>
            <Marked parts={markWords(item.label, words)} />
          </strong>
        </span>
        {(item.kind || item.text) && (
          <span className="ba-results__sub">
            {item.kind}
            {item.kind && item.text && " · "}
            {item.text && <Marked parts={markExcerpt(item.text, words)} />}
          </span>
        )}
      </span>
      {item.value !== undefined && (
        <span className="ba-results__value" title={item.value}>
          {item.value}
        </span>
      )}
    </>
  );
}
