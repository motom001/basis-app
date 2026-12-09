import { useId, useState, type ReactNode } from "react";
import { Count, type CountKind } from "./Count.js";

/**
 * SideNav (after Ablago's Werkbank bar, #354, #1287): the views of an area in the left column. A
 * search field on top filters the entries by name; entries stand in groups with small capitals as
 * titles, each with an optional count; the chosen one has a soft accent fill. Below the groups an
 * app can put a note (e.g. "27 areas hidden · Customise the Workbench") and a foot.
 */
export interface SideNavItem {
  readonly id: string;
  readonly label: string;
  readonly href: string;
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
}

export interface SideNavGroup {
  /** Without a title: entries on top, like "Overview". */
  readonly title?: string;
  readonly items: readonly SideNavItem[];
}

export interface SideNavTexts {
  /** Name of the navigation, e.g. "Views". */
  readonly label: string;
  /** Placeholder and label of the search field, e.g. "Search areas …". */
  readonly search: string;
  /** Shown when nothing fits the search. */
  readonly nothing: string;
}

export function SideNav({
  groups,
  current,
  texts,
  note,
  foot,
  locale,
}: {
  readonly groups: readonly SideNavGroup[];
  /** Id of the chosen entry. */
  readonly current?: string;
  readonly texts: SideNavTexts;
  readonly note?: ReactNode;
  readonly foot?: ReactNode;
  readonly locale?: string;
}) {
  const [query, setQuery] = useState("");
  const searchId = useId();
  const words = query.trim().toLocaleLowerCase(locale);
  const fits = (item: SideNavItem) =>
    !words ||
    [item.label, item.hint ?? "", ...(item.keywords ?? [])].some((text) =>
      text.toLocaleLowerCase(locale).includes(words),
    );
  const shown = groups
    .map((group) => ({ ...group, items: group.items.filter(fits) }))
    .filter((group) => group.items.length > 0);
  return (
    <nav className="ba-sidenav" aria-label={texts.label}>
      <label className="ba-sidenav__search" htmlFor={searchId}>
        <svg viewBox="0 0 16 16" width="16" height="16" aria-hidden="true" focusable="false">
          <circle cx="7" cy="7" r="4.75" fill="none" stroke="currentColor" strokeWidth="1.5" />
          <path
            d="M10.5 10.5 14 14"
            stroke="currentColor"
            strokeWidth="1.5"
            strokeLinecap="round"
          />
        </svg>
        <span className="ba-sr">{texts.search}</span>
        <input
          id={searchId}
          type="search"
          placeholder={texts.search}
          value={query}
          onChange={(event) => {
            setQuery(event.currentTarget.value);
          }}
        />
      </label>
      {shown.length === 0 && <p className="ba-sidenav__nothing">{texts.nothing}</p>}
      {shown.map((group, index) => (
        <div className="ba-sidenav__group" key={group.title ?? `top-${String(index)}`}>
          {group.title && <h2 className="ba-sidenav__title">{group.title}</h2>}
          <ul>
            {group.items.map((item) => (
              <li key={item.id}>
                <a
                  className={
                    item.id === current
                      ? "ba-sidenav__item ba-sidenav__item--current"
                      : "ba-sidenav__item"
                  }
                  href={item.href}
                  aria-current={item.id === current ? "page" : undefined}
                >
                  {item.step !== undefined && (
                    <span className="ba-sidenav__step" aria-hidden="true">
                      {item.step}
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
              </li>
            ))}
          </ul>
        </div>
      ))}
      {note && <div className="ba-sidenav__note">{note}</div>}
      {foot && <div className="ba-sidenav__foot">{foot}</div>}
    </nav>
  );
}
