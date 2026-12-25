import { useId, useState, type ReactNode } from "react";
import { Count, type CountKind } from "./Count.js";
import { SearchField } from "./SearchField.js";

/**
 * SideNav (after Ablago's Werkbank bar, #354, #1287): the views of an area in the left column. A
 * search field on top filters the entries by name; entries stand in groups with small capitals as
 * titles, each with an optional count; the chosen one has a soft accent fill. Below the groups an
 * app can put a note (e.g. "27 areas hidden · Customise the Workbench") and a foot. The search
 * ignores case and accents and also finds entries kept only for it (`searchOnly`). Groups and entries
 * may carry an icon (#415, e.g. `<Icon name="users" />`) in front of their name; the name stays the
 * label, the icon helps to find a place by its look.
 */
export interface SideNavItem {
  readonly id: string;
  readonly label: string;
  readonly href: string;
  /** An icon in front of the name (#415), hidden from screen readers. */
  readonly icon?: ReactNode;
  /** A tooltip, e.g. "Hidden" for a muted entry. */
  readonly title?: string;
  readonly count?: number;
  readonly countKind?: CountKind;
  /** What screen readers say for the count. */
  readonly countLabel?: string;
  /** A quiet second line, e.g. "Address, building, plot". */
  readonly hint?: string;
  /** A step number in a circle, for areas that are set up in order. */
  readonly step?: number;
  /** Words that also find this entry in the search. */
  readonly keywords?: readonly string[];
  /** Only shown while the search finds it (e.g. an area hidden from the navigation). */
  readonly searchOnly?: boolean;
  /** A quiet look for an entry that is hidden but shown anyway (open, or with a warning). */
  readonly muted?: boolean;
  /** Parts of this view, shown below it and folded away by a small arrow. */
  readonly children?: readonly SideNavChild[];
}

/** A part of a view: a place on its page, or a part still to come (no `href`). */
export interface SideNavChild {
  readonly id: string;
  readonly label: string;
  /** Without a link the part is still to come and shows as quiet text. */
  readonly href?: string;
  /** A quiet addition after a dot, e.g. a count or a state. */
  readonly note?: string;
  /** The part the person is looking at. */
  readonly current?: boolean;
}

export interface SideNavGroup {
  /** Without a title: entries on top, like "Overview". */
  readonly title?: string;
  /** An icon in front of the title (#415). */
  readonly icon?: ReactNode;
  readonly items: readonly SideNavItem[];
}

export interface SideNavTexts {
  /** Name of the navigation, e.g. "Views". */
  readonly label: string;
  /** Placeholder and label of the search field, e.g. "Search areas …". */
  readonly search: string;
  /** Shown when nothing fits the search. */
  readonly nothing: string;
  /** Name of the arrow that folds the parts of a view; `{view}` stands for its name. */
  readonly parts?: string;
  /** Said after a part that is still to come, e.g. "later". */
  readonly later?: string;
  /** Name of the "×" in the search field; without it there is none. */
  readonly clearSearch?: string;
}

export function SideNav({
  groups,
  current,
  texts,
  note,
  foot,
  locale,
  closed: closedAtStart,
  onFold,
}: {
  readonly groups: readonly SideNavGroup[];
  /** Id of the chosen entry. */
  readonly current?: string;
  readonly texts: SideNavTexts;
  readonly note?: ReactNode;
  readonly foot?: ReactNode;
  readonly locale?: string;
  /** Ids of views whose parts start folded away, e.g. as the person left them. */
  readonly closed?: readonly string[];
  /** Called when the person folds or unfolds the parts of a view, to keep the choice. */
  readonly onFold?: (closed: readonly string[]) => void;
}) {
  const [query, setQuery] = useState("");
  const [closed, setClosed] = useState<readonly string[]>(closedAtStart ?? []);
  const fold = (id: string) => {
    const next = closed.includes(id) ? closed.filter((c) => c !== id) : [...closed, id];
    setClosed(next);
    onFold?.(next);
  };
  const navId = useId();
  const simple = (text: string) =>
    text
      .toLocaleLowerCase(locale)
      .normalize("NFKD")
      .replace(/[\u0300-\u036f]/gu, "")
      .replace(/ß/gu, "ss");
  const words = simple(query.trim());
  // Case and accents do not matter: "ubersicht" finds "Übersicht".
  const fits = (item: SideNavItem) =>
    words
      ? [
          item.label,
          item.hint ?? "",
          ...(item.keywords ?? []),
          ...(item.children ?? []).map((child) => child.label),
        ].some((text) => simple(text).includes(words))
      : item.searchOnly !== true;
  const shown = groups
    .map((group) => ({ ...group, items: group.items.filter(fits) }))
    .filter((group) => group.items.length > 0);
  return (
    <nav className="ba-sidenav" aria-label={texts.label}>
      <SearchField
        className="ba-sidenav__search"
        label={texts.search}
        clearText={texts.clearSearch}
        value={query}
        onChange={setQuery}
      />
      {shown.length === 0 && <p className="ba-sidenav__nothing">{texts.nothing}</p>}
      {shown.map((group, index) => (
        <div className="ba-sidenav__group" key={group.title ?? `top-${String(index)}`}>
          {group.title && (
            <h2 className="ba-sidenav__title">
              {group.icon && (
                <span className="ba-sidenav__icon" aria-hidden="true">
                  {group.icon}
                </span>
              )}
              {group.title}
            </h2>
          )}
          <ul>
            {group.items.map((item, _index, items) => {
              const kids = item.children ?? [];
              const open = words !== "" || !closed.includes(item.id);
              const within = item.id === current && kids.some((kid) => kid.current);
              const partsId = `${navId}-${item.id}`;
              return (
                <li key={item.id} className={kids.length > 0 ? "ba-sidenav__parent" : undefined}>
                  <div className="ba-sidenav__row">
                    {kids.length === 0 &&
                      item.step === undefined &&
                      items.some((other) => (other.children ?? []).length > 0) && (
                        <span className="ba-sidenav__spacer" aria-hidden="true" />
                      )}
                    {kids.length > 0 && (
                      <button
                        type="button"
                        className="ba-sidenav__fold"
                        aria-expanded={open}
                        aria-controls={partsId}
                        aria-label={(texts.parts ?? "Parts of {view}").replace(
                          "{view}",
                          item.label,
                        )}
                        onClick={() => {
                          fold(item.id);
                        }}
                      />
                    )}
                    <a
                      className={[
                        "ba-sidenav__item",
                        item.id === current && "ba-sidenav__item--current",
                        item.muted && "ba-sidenav__item--muted",
                        within && "ba-sidenav__item--within",
                      ]
                        .filter(Boolean)
                        .join(" ")}
                      href={item.href}
                      title={item.title}
                      aria-current={item.id === current ? "page" : undefined}
                      onClick={(event) => {
                        // The page already open is not loaded again: a reload would throw away
                        // what is on it and ask the browser's "leave this page?" question.
                        if (item.id === current && !within) event.preventDefault();
                      }}
                    >
                      {item.step !== undefined && (
                        <span className="ba-sidenav__step" aria-hidden="true">
                          {item.step}
                        </span>
                      )}
                      {item.icon && (
                        <span className="ba-sidenav__icon" aria-hidden="true">
                          {item.icon}
                        </span>
                      )}
                      <span className="ba-sidenav__text">
                        <span className="ba-sidenav__label">{item.label}</span>
                        {item.hint && <span className="ba-sidenav__hint">{item.hint}</span>}
                      </span>
                      {item.count !== undefined && (
                        <Count
                          value={item.count}
                          {...(item.countKind ? { kind: item.countKind } : {})}
                          {...(item.countLabel ? { label: item.countLabel } : {})}
                          {...(locale ? { locale } : {})}
                        />
                      )}
                    </a>
                  </div>
                  {kids.length > 0 && (
                    <ul id={partsId} className="ba-sidenav__parts" hidden={!open}>
                      {kids.map((kid) => (
                        <li key={kid.id}>
                          {kid.href ? (
                            <a
                              className="ba-sidenav__part"
                              href={kid.href}
                              aria-current={kid.current ? "location" : undefined}
                            >
                              {kid.label}
                              {kid.note && (
                                <span className="ba-sidenav__note-text"> · {kid.note}</span>
                              )}
                            </a>
                          ) : (
                            <span className="ba-sidenav__part ba-sidenav__part--later">
                              {kid.label}
                              {texts.later && <span className="ba-sr"> ({texts.later})</span>}
                            </span>
                          )}
                        </li>
                      ))}
                    </ul>
                  )}
                </li>
              );
            })}
          </ul>
        </div>
      ))}
      {note && <div className="ba-sidenav__note">{note}</div>}
      {foot && <div className="ba-sidenav__foot">{foot}</div>}
    </nav>
  );
}
