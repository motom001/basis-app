// From Ablago (motom001/dms): the header of web/src/App.tsx, the account menu ("Benutzermenue") there,
// web/src/bausteine/suche/KopfSuche.tsx (#1218) and web/src/verwaltungsbalken.tsx (#819, #1252).
import {
  useCallback,
  useEffect,
  useId,
  useLayoutEffect,
  useRef,
  useState,
  type KeyboardEvent,
  type ReactNode,
} from "react";
import { Avatar } from "../parts/Avatar.js";
import { Icon } from "../parts/Icon.js";
import { KEEPS_PAGE } from "../parts/leave.js";
import type { SearchResultsData } from "../search/results.js";
import { SearchResults, useSearchResults } from "../search/SearchResults.js";

/**
 * The app bar: the frame every app of the family puts on top of its work area and the Workbench.
 *
 *   logo and name │ work area · Workbench │      search      │ action · account ▾
 *
 * The app names its work area ("Ablage", "Ansicht", "Räume" …), decides who sees the Workbench,
 * brings its own search and its own primary action. The account menu is optional: an app without
 * sign-in leaves `account` out and the bar has no menu.
 *
 * The bar renders plain links (`href`); the app decides how they open (its router).
 */
export interface AppBarArea {
  readonly id: string;
  /** Named by the app, e.g. "Ablage", "Ansicht", "Rooms"; the Workbench as `texts.workbench`. */
  readonly label: string;
  readonly href: string;
  /** Jump target for tours and tests (`data-anchor`). */
  readonly anchor?: string;
}

export interface AppBarSearch {
  readonly value: string;
  onChange(value: string): void;
  /** Enter in the field, e.g. "open the full search". */
  onEnter?(value: string): void;
  /** Name for screen readers, e.g. "Search your rooms". */
  readonly label: string;
  /** e.g. "Search in your rooms …" */
  readonly placeholder: string;
  /**
   * Results below the field while something is typed: a short list (`items`), or with `groups` the
   * wide window of `SearchResults`. Without it the page filters itself.
   */
  readonly results?: AppBarResults | SearchResultsData;
  /**
   * Where it searches, shown in the field and to change there (#622), such as "Everywhere", "Rooms". The
   * first one is the widest: Backspace in the empty field goes back to it.
   */
  readonly scope?: AppBarScope;
  /** "/" jumps into the field from anywhere (default on). */
  readonly shortcut?: boolean;
}

export interface AppBarScope {
  /** Name of the choice, such as "Search in". */
  readonly label: string;
  readonly value: string;
  onChange(value: string): void;
  readonly choices: readonly { readonly id: string; readonly label: string }[];
}

/** One line of the list below the search field: a link. */
export interface AppBarResult {
  readonly id: string;
  readonly label: string;
  readonly href: string;
  /** Where it belongs, in front of the label, e.g. "Region". */
  readonly path?: string;
  /** A quiet second line. */
  readonly sub?: string;
}

export interface AppBarResults {
  readonly items: readonly AppBarResult[];
  /** What stands there, and is read out, e.g. "3 results" or "Nothing fits". */
  readonly status: string;
}

/** An entry of the account menu: a link or something to do. */
export interface AccountMenuItem {
  readonly id: string;
  readonly label: string;
  /** In front of the label: a name of the family's icon set (Lucide), e.g. "bell". */
  readonly icon?: string;
  readonly href?: string;
  onSelect?(): void;
}

/** What an entry opens that the bar names itself: a link or something to do. */
export type AccountMenuTarget = Pick<AccountMenuItem, "href" | "onSelect">;

export interface AppBarAccount {
  /** Shown on the button and on top of the menu. */
  readonly name: string;
  /** Address of the person's picture (`picture` of `GET /api/account`); without one the initials show. */
  readonly picture?: string | null;
  /** The account's id: the initials keep their colour when the name changes. */
  readonly id?: string;
  /** A quiet second line on top of the menu, e.g. the e-mail address. */
  readonly detail?: string;
  /** "My account"; left out when the app has no such page. */
  readonly accountHref?: string;
  /** The admin mode of `@basis-app/server`: offered only to people who may administer. */
  readonly adminMode?: {
    readonly allowed: boolean;
    readonly on: boolean;
    start(): void;
    end(): void;
  };
  /** Entries of the app, below "My account". */
  readonly items?: readonly AccountMenuItem[];
  /**
   * "Report an error", e.g. `{ onSelect: openReport }` for `ReportDialog` of `@basis-app/workbench`. Only
   * together with the area in the Workbench where the reports arrive, otherwise nobody reads them.
   */
  readonly report?: AccountMenuTarget;
  /** "About {app}", e.g. for `AboutDialog` of `@basis-app/workbench`. */
  readonly about?: AccountMenuTarget;
  /** "Sign out"; left out when the app cannot sign out (e.g. a single-user app). */
  signOut?(): void;
  /**
   * An admin is signed in as this person (#347, `signedInAs` of `GET /api/account`): the bar shows
   * "Signed in as ‹name› · Back to my own account" above everything. `back` is the form action of
   * the server's `/signin/back`.
   */
  readonly signedInAs?: { readonly name: string; readonly back: string };
}

export interface AppBarTexts {
  readonly areas: string;
  readonly workbench: string;
  readonly home: string;
  readonly searchOpen: string;
  readonly searchClear: string;
  readonly searchClose: string;
  readonly myAccount: string;
  /** `{app}` stands for the app's name. */
  readonly administer: string;
  readonly endAdmin: string;
  readonly inAdminMode: string;
  readonly reportError: string;
  /** `{app}` stands for the app's name. */
  readonly about: string;
  readonly signOut: string;
  /** Title of the red bar in the work area; `{app}` stands for the app's name. */
  readonly adminTitle: string;
  /** The quiet line in the Workbench. */
  readonly adminLine: string;
  /** `{minutes}` stands for the minutes until the mode ends by itself. */
  readonly adminMinutesLeft: string;
  /** `{name}` stands for the person an admin is signed in as (#347). */
  readonly signedInAs: string;
  readonly backToOwn: string;
}

export const APP_BAR_TEXTS_EN: AppBarTexts = {
  areas: "Areas",
  workbench: "Workbench",
  home: "Go to the start page",
  searchOpen: "Search",
  searchClear: "Clear search",
  searchClose: "Close search",
  myAccount: "My account",
  administer: "Administer {app}",
  endAdmin: "End administration",
  inAdminMode: "in administration mode",
  reportError: "Report an error",
  about: "About {app}",
  signOut: "Sign out",
  adminTitle: "You are administering {app}.",
  adminLine: "Administration",
  adminMinutesLeft: "{minutes} min left",
  signedInAs: "Signed in as {name}",
  backToOwn: "Back to my own account",
};

export const APP_BAR_TEXTS_DE: AppBarTexts = {
  areas: "Bereiche",
  workbench: "Werkbank",
  home: "Zur Startseite",
  searchOpen: "Suchen",
  searchClear: "Suche leeren",
  searchClose: "Suche schließen",
  myAccount: "Mein Konto",
  administer: "{app} verwalten",
  endAdmin: "Verwaltung beenden",
  inAdminMode: "im Verwaltungsmodus",
  reportError: "Fehler melden",
  about: "Über {app}",
  signOut: "Abmelden",
  adminTitle: "Du verwaltest gerade {app}.",
  adminLine: "Verwaltung",
  adminMinutesLeft: "noch {minutes} Min.",
  signedInAs: "Angemeldet als {name}",
  backToOwn: "Zurück zum eigenen Konto",
};

const fill = (text: string, values: Record<string, string | number>) =>
  text.replace(/\{(\w+)\}/g, (all, key: string) => (key in values ? String(values[key]) : all));

export interface AppBarProps {
  /** Logo and name of the app (e.g. `BrandMark` of `@basis-app/workbench`). */
  readonly brand: ReactNode;
  /** Where the logo leads. */
  readonly home: string;
  /** The app's name, for "Administer {app}". */
  readonly appName: string;
  /** The work area(s) of the app and, where the person may, the Workbench. */
  readonly areas: readonly AppBarArea[];
  /** Id of the area the person is in. */
  readonly current?: string;
  /** The large field in the middle; left out where an area has no search (e.g. the Workbench). */
  readonly search?: AppBarSearch;
  /** The primary action on the right, e.g. a "+ New" button; only where it fits. */
  readonly action?: ReactNode;
  /** The account menu; left out in apps without sign-in. */
  readonly account?: AppBarAccount;
  readonly texts: AppBarTexts;
}

export function AppBar({
  brand,
  home,
  appName,
  areas,
  current,
  search,
  action,
  account,
  texts,
}: AppBarProps) {
  const header = (
    <header className="ba-appbar" data-anchor="appbar">
      <a className="ba-appbar__brand" href={home} title={texts.home} data-anchor="appbar.home">
        {brand}
      </a>
      {areas.length > 0 && (
        <nav className="ba-appbar__areas" aria-label={texts.areas} data-anchor="appbar.areas">
          {areas.map((a) => (
            <a
              key={a.id}
              href={a.href}
              className="ba-appbar__area"
              aria-current={a.id === current ? "page" : undefined}
              {...(a.anchor ? { "data-anchor": a.anchor } : {})}
            >
              {a.label}
            </a>
          ))}
        </nav>
      )}
      {search ? <SearchField search={search} texts={texts} /> : <span className="ba-appbar__gap" />}
      {(action || account) && (
        <div className="ba-appbar__end">
          {action}
          {account && <AccountMenu account={account} appName={appName} texts={texts} />}
        </div>
      )}
    </header>
  );
  if (!account?.signedInAs) return header;
  return (
    <>
      <SignedInAsBar name={account.signedInAs.name} back={account.signedInAs.back} texts={texts} />
      {header}
    </>
  );
}

/**
 * "Signed in as ‹name› · Back to my own account" (#347): on every page while an admin is signed in
 * as another person. The app bar shows it by itself with `account.signedInAs`; a page without the
 * app bar puts it on top. "Back" is a real form, so the server can set the cookies.
 */
export function SignedInAsBar({
  name,
  back,
  texts,
}: {
  readonly name: string;
  /** Form action of the server's `/signin/back`. */
  readonly back: string;
  readonly texts: Pick<AppBarTexts, "signedInAs" | "backToOwn">;
}) {
  return (
    <section className="ba-asbar" aria-label={fill(texts.signedInAs, { name })} data-anchor="asbar">
      <p role="status">
        <strong>{fill(texts.signedInAs, { name })}</strong>
      </p>
      <form method="post" action={back}>
        <button type="submit" className="ba-button ba-button--small">
          {texts.backToOwn}
        </button>
      </form>
    </section>
  );
}

/** Is the person typing somewhere? Then "/" belongs there. */
function typing(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false;
  return (
    target.isContentEditable ||
    !!target.closest(
      'input, textarea, select, [contenteditable="true"], [role="textbox"], [role="combobox"]',
    )
  );
}

/** The window ends above the lower edge of the screen, also while a phone shows its keyboard. */
function useRoomBelow(shown: boolean) {
  const ref = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    if (!shown) return;
    const measure = () => {
      const element = ref.current;
      if (!element) return;
      const room =
        (window.visualViewport?.height ?? innerHeight) - element.getBoundingClientRect().top - 12;
      element.style.setProperty("--ba-results-room", `${String(Math.max(240, room))}px`);
    };
    measure();
    addEventListener("resize", measure);
    window.visualViewport?.addEventListener("resize", measure);
    return () => {
      removeEventListener("resize", measure);
      window.visualViewport?.removeEventListener("resize", measure);
    };
  }, [shown]);
  return ref;
}

/**
 * The search field (#1218 in Ablago): magnifier, placeholder, × to clear; Esc clears, Enter calls
 * `onEnter`; "/" jumps in from anywhere, not from a field and not while a dialog is open. On a
 * phone (up to 600 px) only the magnifier stands in the bar and opens the field over the whole bar.
 */
function SearchField({ search, texts }: { search: AppBarSearch; texts: AppBarTexts }) {
  const { value, onChange, onEnter, label, placeholder, shortcut = true, results, scope } = search;
  const widest = scope?.choices[0]?.id;
  const narrowed = scope !== undefined && scope.value !== widest;
  const listId = useId();
  const items = results && "items" in results ? results.items : [];
  const wide = results && "groups" in results ? results : undefined;
  const found = useSearchResults(wide);
  // The first result is chosen until the arrow keys say otherwise; typing starts from the top again.
  const [chosen, setChosen] = useState(0);
  const at = Math.min(chosen, items.length - 1);
  // A click beside the list or Tab puts it away; typing or coming back shows it again.
  const [away, setAway] = useState(false);
  const listed = results !== undefined && value.trim() !== "" && !away;
  const room = useRoomBelow(listed && wide !== undefined);
  const some = wide ? found.activeId !== undefined : items.length > 0;
  const frame = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!listed) return;
    const beside = (e: Event) => {
      if (!frame.current?.contains(e.target as Node)) setAway(true);
    };
    addEventListener("pointerdown", beside);
    return () => removeEventListener("pointerdown", beside);
  }, [listed]);
  const optionId = (index: number) => `${listId}-${String(index)}`;
  const move = (to: number) => {
    const next = (to + items.length) % items.length;
    setChosen(next);
    document.getElementById(optionId(next))?.scrollIntoView?.({ block: "nearest" });
  };
  /** After a result was opened: the field is empty and, on a phone, folded away. */
  const opened = () => {
    onChange("");
    setChosen(0);
    found.reset();
    setUnfolded(false);
    // What was opened takes over; typing would otherwise go on in the search.
    field.current?.blur();
  };
  const field = useRef<HTMLInputElement>(null);
  const magnifier = useRef<HTMLButtonElement>(null);
  const id = useId();
  const [unfolded, setUnfolded] = useState(false);
  // With text the field stays open on a phone, or one would not see that the list is filtered.
  const open = unfolded || value !== "";
  const jump = useRef(false);
  const openField = useCallback(() => {
    jump.current = true;
    setUnfolded(true);
    field.current?.focus();
  }, []);
  useEffect(() => {
    // Only once it is unfolded: a render in between would find it still hidden on a phone.
    if (!jump.current || !unfolded) return;
    jump.current = false;
    field.current?.focus();
  });
  useEffect(() => {
    if (!shortcut) return;
    const key = (e: globalThis.KeyboardEvent) => {
      if (e.key !== "/" || e.ctrlKey || e.metaKey || e.altKey || e.defaultPrevented) return;
      if (typing(e.target) || document.querySelector("dialog[open]")) return;
      e.preventDefault();
      openField();
    };
    addEventListener("keydown", key);
    return () => removeEventListener("keydown", key);
  }, [shortcut, openField]);

  const close = () => {
    onChange("");
    setUnfolded(false);
    requestAnimationFrame(() => magnifier.current?.focus());
  };
  const onKey = (e: KeyboardEvent<HTMLInputElement>) => {
    if (listed && wide && found.onKeyDown(e)) return;
    if (listed && items.length > 0 && !e.nativeEvent.isComposing) {
      if (e.key === "ArrowDown" || e.key === "ArrowUp") {
        e.preventDefault();
        move(at + (e.key === "ArrowDown" ? 1 : -1));
        return;
      }
      if (e.key === "Enter") {
        // A real click on the link, so the app's router opens it.
        e.preventDefault();
        document.getElementById(optionId(at))?.click();
        return;
      }
    }
    // The wide window has a filter and a preview to reach with Tab; leaving it puts it away.
    if (e.key === "Tab" && !wide) setAway(true);
    if (e.key === "Backspace" && value === "" && narrowed && widest !== undefined) {
      e.preventDefault();
      scope.onChange(widest);
      return;
    }
    if (e.key === "Escape") {
      if (value) {
        e.preventDefault();
        e.stopPropagation();
        onChange("");
      } else if (unfolded && !!magnifier.current?.getClientRects().length) {
        // Only on a phone (the magnifier shows) Esc folds the empty field away again.
        e.preventDefault();
        close();
      }
    } else if (e.key === "Enter" && !e.nativeEvent.isComposing) {
      onEnter?.(value);
    }
  };

  return (
    <div
      className={`ba-appbar__search${open ? " ba-appbar__search--open" : ""}`}
      role="search"
      aria-label={label}
      data-anchor="appbar.search"
      ref={frame}
      onBlur={(e) => {
        if (wide && e.relatedTarget && !e.currentTarget.contains(e.relatedTarget)) setAway(true);
      }}
    >
      <button
        ref={magnifier}
        type="button"
        className="ba-appbar__magnifier"
        aria-label={texts.searchOpen}
        aria-expanded={open}
        aria-controls={id}
        onClick={openField}
      >
        <Glyph name="search" />
      </button>
      <div className="ba-appbar__field">
        <Glyph name="search" />
        {scope && (
          <select
            className="ba-appbar__scope"
            aria-label={scope.label}
            title={scope.label}
            data-narrowed={narrowed ? "" : undefined}
            value={scope.value}
            onChange={(e) => {
              scope.onChange(e.target.value);
              setChosen(0);
              setAway(false);
              field.current?.focus();
            }}
          >
            {scope.choices.map((choice) => (
              <option key={choice.id} value={choice.id}>
                {choice.label}
              </option>
            ))}
          </select>
        )}
        <label htmlFor={id} className="ba-sr">
          {label}
        </label>
        <input
          ref={field}
          id={id}
          type="search"
          enterKeyHint="search"
          autoComplete="off"
          spellCheck={false}
          value={value}
          placeholder={placeholder}
          aria-keyshortcuts={shortcut ? "/" : undefined}
          {...(results
            ? {
                role: "combobox",
                "aria-expanded": listed && some,
                "aria-controls": wide ? found.listId : listId,
                "aria-autocomplete": "list" as const,
                "aria-activedescendant":
                  listed && some ? (wide ? found.activeId : optionId(at)) : undefined,
              }
            : {})}
          onFocus={() => setAway(false)}
          onChange={(e) => {
            setChosen(0);
            found.reset();
            setAway(false);
            onChange(e.target.value);
          }}
          onKeyDown={onKey}
        />
        {shortcut && !value && (
          <kbd className="ba-appbar__key" aria-hidden="true">
            /
          </kbd>
        )}
        {value && (
          <button
            type="button"
            className="ba-appbar__clear"
            aria-label={texts.searchClear}
            onClick={() => {
              onChange("");
              field.current?.focus();
            }}
          >
            <Glyph name="close" />
          </button>
        )}
        <button
          type="button"
          className="ba-appbar__close"
          aria-label={texts.searchClose}
          onClick={close}
        >
          <Glyph name="close" />
        </button>
        {listed && !wide && (
          <div className="ba-appbar__results" data-anchor="appbar.results">
            <p role="status" className={items.length > 0 ? "ba-sr" : "ba-appbar__nothing"}>
              {results.status}
            </p>
            <div id={listId} role="listbox" aria-label={label}>
              {items.map((r, index) => (
                <a
                  key={r.id}
                  id={optionId(index)}
                  role="option"
                  aria-selected={index === at}
                  tabIndex={-1}
                  className="ba-appbar__result"
                  href={r.href}
                  onClick={opened}
                >
                  <span>
                    {r.path && <span className="ba-appbar__path">{r.path} › </span>}
                    <strong>{r.label}</strong>
                  </span>
                  {r.sub && <span className="ba-appbar__sub">{r.sub}</span>}
                </a>
              ))}
            </div>
          </div>
        )}
      </div>
      {listed && wide && (
        <div
          ref={room}
          className="ba-appbar__window"
          data-anchor="appbar.results"
          onKeyDown={(e) => {
            if (e.key !== "Escape") return;
            e.stopPropagation();
            field.current?.focus();
            setAway(true);
          }}
        >
          <SearchResults data={wide} control={found} label={label} onOpened={opened} />
        </div>
      )}
    </div>
  );
}

/**
 * The menu under the person's name (#69, #1331 in Ablago): My account, administer / end the admin
 * mode, the app's own entries, report an error, about the app, sign out. A disclosure with links and buttons, no ARIA menu.
 */
function AccountMenu({
  account,
  appName,
  texts,
}: {
  account: AppBarAccount;
  appName: string;
  texts: AppBarTexts;
}) {
  const [open, setOpen] = useState(false);
  const frame = useRef<HTMLDivElement>(null);
  const button = useRef<HTMLButtonElement>(null);
  const menuId = useId();
  useEffect(() => {
    if (!open) return;
    const away = (e: Event) => {
      if (!frame.current?.contains(e.target as Node)) setOpen(false);
    };
    const key = (e: globalThis.KeyboardEvent) => {
      if (e.key !== "Escape") return;
      setOpen(false);
      button.current?.focus();
    };
    const back = () => setOpen(false);
    addEventListener("pointerdown", away);
    addEventListener("keydown", key);
    addEventListener("popstate", back);
    return () => {
      removeEventListener("pointerdown", away);
      removeEventListener("keydown", key);
      removeEventListener("popstate", back);
    };
  }, [open]);

  const admin = account.adminMode;
  const then = (run?: () => void) => () => {
    setOpen(false);
    run?.();
  };
  const label = (item: AccountMenuItem) => (
    <>
      <span className="ba-appbar__entryicon">{item.icon && <Icon name={item.icon} />}</span>
      {item.label}
    </>
  );
  const entry = (item: AccountMenuItem) =>
    item.href ? (
      <a
        key={item.id}
        className="ba-appbar__entry"
        href={item.href}
        onClick={then(item.onSelect)}
        // "My account" opens as a window over the page.
        {...(item.id === "account" ? { [KEEPS_PAGE]: "" } : {})}
      >
        {label(item)}
      </a>
    ) : (
      <button
        key={item.id}
        type="button"
        className="ba-appbar__entry"
        onClick={then(item.onSelect)}
      >
        {label(item)}
      </button>
    );

  return (
    <div className="ba-appbar__account" ref={frame}>
      <button
        ref={button}
        type="button"
        className="ba-appbar__who"
        aria-expanded={open}
        aria-controls={open ? menuId : undefined}
        data-anchor="appbar.account"
        onClick={() => setOpen(!open)}
      >
        <Avatar name={account.name} picture={account.picture} id={account.id} />
        <span className="ba-appbar__name">{account.name}</span>
        <Glyph name="down" />
      </button>
      {open && (
        <div className="ba-appbar__menu" id={menuId}>
          <div className="ba-appbar__menuhead">
            <strong>{account.name}</strong>
            {(account.detail || admin?.on) && (
              <span>
                {[account.detail, admin?.on ? texts.inAdminMode : undefined]
                  .filter(Boolean)
                  .join(" · ")}
              </span>
            )}
          </div>
          {account.accountHref !== undefined &&
            entry({
              id: "account",
              icon: "user",
              label: texts.myAccount,
              href: account.accountHref,
            })}
          {admin?.allowed &&
            (admin.on
              ? entry({
                  id: "admin-end",
                  icon: "lock-open",
                  label: texts.endAdmin,
                  onSelect: admin.end,
                })
              : entry({
                  id: "admin-start",
                  icon: "lock",
                  label: fill(texts.administer, { app: appName }),
                  onSelect: admin.start,
                }))}
          {account.items?.map(entry)}
          {account.report &&
            entry({ ...account.report, id: "report", icon: "flag", label: texts.reportError })}
          {account.about &&
            entry({
              ...account.about,
              id: "about",
              icon: "info",
              label: fill(texts.about, { app: appName }),
            })}
          {account.signOut &&
            entry({
              id: "sign-out",
              icon: "log-out",
              label: texts.signOut,
              onSelect: account.signOut,
            })}
        </div>
      )}
    </div>
  );
}

/**
 * The admin mode on top of every page (#819, #1252 in Ablago), above the app bar:
 *
 * - **In the work area** a red bar: who administers and, from the app, why it is delicate there.
 * - **In the Workbench and My account** (`quiet`) a narrow quiet line, "Administration · 14 min
 *   left": one gets into the Workbench only in the mode, so the bar says nothing new there.
 *
 * Both with "End administration". The red bar's sentence stands in a status that is always there
 * and only carries text in the work area: read out once when moving from the Workbench into the
 * work area, not on every page.
 */
export function AdminModeBar({
  quiet,
  appName,
  reason,
  until,
  end,
  texts,
}: {
  readonly quiet: boolean;
  readonly appName: string;
  /** Why it is delicate in the work area, e.g. "You also see locked folders …". */
  readonly reason?: string;
  /** When the mode ends without activity (ISO time), for the minutes in the quiet line. */
  readonly until?: string | null;
  end(): void;
  readonly texts: AppBarTexts;
}) {
  const minutes = useMinutesLeft(until ?? null);
  return (
    <section
      className={`ba-adminbar${quiet ? " ba-adminbar--quiet" : ""}`}
      aria-label={fill(texts.adminTitle, { app: appName })}
      data-anchor="adminbar"
    >
      <p role="status" className="ba-adminbar__sentence">
        {!quiet && (
          <>
            <strong>{fill(texts.adminTitle, { app: appName })}</strong>
            {reason ? ` ${reason}` : ""}
          </>
        )}
      </p>
      {quiet && (
        <p className="ba-adminbar__line">
          {texts.adminLine}
          {minutes !== null && (
            <>
              {" · "}
              <span className="ba-adminbar__rest">{fill(texts.adminMinutesLeft, { minutes })}</span>
            </>
          )}
        </p>
      )}
      <button type="button" className="ba-button ba-button--small" onClick={end}>
        {texts.endAdmin}
      </button>
    </section>
  );
}

/** Minutes until `until`, rounded up, never below 0; `null` without an end. */
export function minutesLeft(until: string | null, now: number): number | null {
  if (!until) return null;
  const end = Date.parse(until);
  if (Number.isNaN(end)) return null;
  return Math.max(0, Math.ceil((end - now) / 60_000));
}

function useMinutesLeft(until: string | null): number | null {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (!until) return;
    setNow(Date.now());
    const tick = setInterval(() => setNow(Date.now()), 15_000);
    return () => clearInterval(tick);
  }, [until]);
  return minutesLeft(until, now);
}

/** The three small signs of the bar, drawn in the text colour. */
function Glyph({ name }: { name: "search" | "close" | "down" }) {
  const path =
    name === "search"
      ? "M10.5 3a7.5 7.5 0 0 1 5.9 12.1l4.3 4.3-1.4 1.4-4.3-4.3A7.5 7.5 0 1 1 10.5 3Zm0 2a5.5 5.5 0 1 0 0 11 5.5 5.5 0 0 0 0-11Z"
      : name === "close"
        ? "m6.4 5 5.6 5.6L17.6 5 19 6.4 13.4 12l5.6 5.6-1.4 1.4-5.6-5.6L6.4 19 5 17.6 10.6 12 5 6.4Z"
        : "m7 9.5 5 5 5-5 1.4 1.4-6.4 6.4-6.4-6.4Z";
  return (
    <svg className="ba-appbar__glyph" viewBox="0 0 24 24" width="16" height="16" aria-hidden="true">
      <path d={path} fill="currentColor" />
    </svg>
  );
}
