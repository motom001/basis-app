import {
  useEffect,
  useId,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type CSSProperties,
  type KeyboardEvent,
  type ReactNode,
} from "react";
import {
  firstFit,
  isFound,
  nextPickable,
  pickable,
  pickerRows,
  type PickerGroup,
  type PickerItem,
  type PickerRow,
} from "./rows.js";

/**
 * Picker (#414): one way to pick from a long list, the same in every app of the family. A search field
 * on top filters while typing; entries stand in groups with headings and are indented like the parts
 * of the navigation, each with an optional symbol; "Suggestions" stand on top while nothing is typed;
 * "+ Create …" is the last line when nothing fits. Arrows, Enter and Esc work as in a combobox
 * (WAI-ARIA), and the rows are large enough for a finger.
 *
 * `inline` shows the list at once (in a dialog or a side panel); without it the list opens below the
 * field when it gets the focus, like a drop-down.
 */
export interface PickerTexts {
  /** Name of the field for screen readers, e.g. "Choose a view". */
  readonly label: string;
  /** Placeholder of the search field, e.g. "Search …". */
  readonly search: string;
  /** Title of the group on top. */
  readonly suggestions: string;
  /** Shown when nothing fits the search. */
  readonly nothing: string;
  /** The line "+ Create …" for the typed text; `{text}` stands for it. */
  readonly create: string;
  /** The line "+ Create …" while nothing is typed. */
  readonly createNew: string;
  /** Said by screen readers after each search; `{count}` stands for the number of entries. */
  readonly count: string;
  /** Said for exactly one entry. */
  readonly one: string;
  /** Shown while the app loads entries (`busy`). */
  readonly loading: string;
}

export const PICKER_TEXTS_EN: PickerTexts = {
  label: "Choose",
  search: "Search …",
  suggestions: "Suggestions",
  nothing: "Nothing found",
  create: "Create “{text}”",
  createNew: "Create new",
  count: "{count} entries",
  one: "1 entry",
  loading: "Loading …",
};

export const PICKER_TEXTS_DE: PickerTexts = {
  label: "Auswählen",
  search: "Suchen …",
  suggestions: "Vorschläge",
  nothing: "Nichts gefunden",
  create: "„{text}“ anlegen",
  createNew: "Neu anlegen",
  count: "{count} Einträge",
  one: "1 Eintrag",
  loading: "Wird geladen …",
};

export interface PickerProps {
  readonly groups: readonly PickerGroup[];
  /** Likely choices, shown on top under "Suggestions" while nothing is typed. */
  readonly suggestions?: readonly PickerItem[] | undefined;
  /** Id of the chosen entry: it carries a tick. */
  readonly value?: string | undefined;
  /**
   * The field shows the chosen entry (`value`) while nobody types, like a drop-down list in a form. The list then
   * opens at that entry, and leaving the field without a choice brings its name back. Not together with `inline`.
   */
  readonly showValue?: boolean;
  readonly onPick: (item: PickerItem) => void;
  /** Offers "+ Create …" and is called with the typed text (may be empty). */
  readonly onCreate?: ((text: string) => void) | undefined;
  /** "nothing" (default): "+ Create …" only when nothing fits; "always": as the last line. */
  readonly create?: "nothing" | "always";
  /**
   * Lines that always stand last, whatever is typed, and are picked through `onPick` like an entry: e.g. one
   * "+ … anlegen" per kind. They do not count as found, so "Nothing found" still shows above them.
   */
  readonly actions?: readonly PickerItem[] | undefined;
  readonly texts: PickerTexts;
  readonly locale?: string | undefined;
  /** Show the list at once, below the search field, instead of opening it on focus. */
  readonly inline?: boolean;
  /** `false` when the app filters itself (e.g. on the server, through `onQueryChange`). */
  readonly filter?: boolean;
  /** The typed text, when the app wants to keep it; otherwise the picker keeps it. */
  readonly query?: string | undefined;
  readonly onQueryChange?: (query: string) => void;
  /** The app is loading entries for the typed text. */
  readonly busy?: boolean;
  /** A quiet line below the list, e.g. "312 in all – type to narrow down". */
  readonly foot?: ReactNode;
  readonly autoFocus?: boolean;
  /** Id of the search field, for a `<label htmlFor>`. */
  readonly id?: string | undefined;
  /**
   * Id of a visible label that names the field and the list, e.g. a form field's `<label>`.
   * Without it, `texts.label` names them.
   */
  readonly labelledBy?: string | undefined;
  /** The list stays open after a choice, to pick several (`MultiPicker`). */
  readonly keepOpen?: boolean | undefined;
  /** What `Field` hands on: label, hint and error of the field around it. */
  readonly "aria-labelledby"?: string | undefined;
  readonly "aria-describedby"?: string | undefined;
  readonly "aria-invalid"?: boolean | undefined;
  readonly className?: string | undefined;
}

interface Section {
  readonly key: string;
  readonly title?: string;
  readonly rows: { readonly row: PickerRow; readonly index: number }[];
}

/** The flat rows as groups for the listbox: each title starts one. */
function sections(rows: readonly PickerRow[]): Section[] {
  const out: { key: string; title?: string; rows: Section["rows"] }[] = [];
  rows.forEach((row, index) => {
    if (row.kind === "title") {
      out.push({ key: row.key, title: row.text, rows: [] });
      return;
    }
    const last = out.at(-1);
    const own = row.kind === "create" || (row.kind === "option" && row.action === true);
    // "+ Create …" and the app's actions stand apart from the last group, not under its title.
    if (!last || (own && last.title !== undefined)) {
      out.push({ key: `plain-${String(index)}`, rows: [{ row, index }] });
    } else {
      last.rows.push({ row, index });
    }
  });
  return out;
}

interface Edge {
  readonly top: number;
  readonly bottom: number;
}

/** Gap between field and list, and kept free at the edge of the visible area. */
const GAP = 4;
const MARGIN = 8;

/** The visible part of the window around `element`: cut by every ancestor that scrolls or clips its content. */
function visibleAround(element: HTMLElement): Edge {
  let top = 0;
  let bottom = window.innerHeight;
  for (
    let node = element.parentElement;
    node && node !== document.body;
    node = node.parentElement
  ) {
    if (!["auto", "scroll", "hidden", "clip"].includes(getComputedStyle(node).overflowY)) continue;
    const rect = node.getBoundingClientRect();
    top = Math.max(top, rect.top);
    bottom = Math.min(bottom, rect.bottom);
  }
  return { top, bottom };
}

/**
 * Below the field when the list fits there, else on the side with more room; the list is cut to the room left (it
 * scrolls) and never taller than its CSS allows. `data-side` on the panel says where it is.
 */
export function placeAt(
  field: Edge,
  visible: Edge,
  want: { readonly list: number; readonly frame: number; readonly cap: number },
): { side: "above" | "below"; listHeight: number } {
  const below = visible.bottom - field.bottom - GAP - MARGIN;
  const above = field.top - visible.top - GAP - MARGIN;
  const full = Math.min(want.list, want.cap) + want.frame;
  const side = full <= below || below >= above ? "below" : "above";
  const room = side === "below" ? below : above;
  return { side, listHeight: Math.max(0, Math.min(want.cap, room - want.frame)) };
}

function place(panel: HTMLElement | null, list: HTMLElement | null) {
  const field = panel?.previousElementSibling;
  if (!panel || !list || !(field instanceof HTMLElement)) return;
  list.style.maxHeight = "";
  const cap = Number.parseFloat(getComputedStyle(list).maxHeight);
  const { side, listHeight } = placeAt(field.getBoundingClientRect(), visibleAround(panel), {
    list: list.scrollHeight,
    frame: panel.offsetHeight - list.clientHeight,
    cap: Number.isFinite(cap) ? cap : Number.POSITIVE_INFINITY,
  });
  panel.dataset.side = side;
  list.style.maxHeight = `${String(listHeight)}px`;
}

/** Places the open drop-down (`place`) when it opens, when its rows change, and on every scroll and resize. */
function usePlacement(
  on: boolean,
  panel: { readonly current: HTMLDivElement | null },
  list: { readonly current: HTMLDivElement | null },
  changes: readonly unknown[],
) {
  useLayoutEffect(() => {
    if (!on) return;
    place(panel.current, list.current);
    // oxlint-disable-next-line react-hooks/exhaustive-deps -- `changes` are what moves the list: rows, loading, foot
  }, [on, ...changes]);
  useLayoutEffect(() => {
    if (!on) return;
    const again = () => {
      place(panel.current, list.current);
    };
    window.addEventListener("resize", again);
    document.addEventListener("scroll", again, true);
    return () => {
      window.removeEventListener("resize", again);
      document.removeEventListener("scroll", again, true);
    };
  }, [on, panel, list]);
}

const Tick = () => (
  <svg
    className="ba-picker__tick"
    viewBox="0 0 16 16"
    width="16"
    height="16"
    aria-hidden="true"
    focusable="false"
  >
    <path
      d="M3 8.5 6.5 12 13 4.5"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.75"
      strokeLinecap="round"
      strokeLinejoin="round"
    />
  </svg>
);

export function Picker({
  groups,
  suggestions,
  value,
  showValue = false,
  onPick,
  onCreate,
  create = "nothing",
  actions,
  texts,
  locale,
  inline = false,
  filter = true,
  query: givenQuery,
  onQueryChange,
  busy = false,
  foot,
  autoFocus,
  id: givenId,
  "aria-labelledby": ariaLabelledBy,
  labelledBy = ariaLabelledBy,
  "aria-describedby": describedBy,
  "aria-invalid": invalid,
  keepOpen = false,
  className,
}: PickerProps) {
  const baseId = useId();
  const inputId = givenId ?? `${baseId}-search`;
  const listId = `${baseId}-list`;
  const [ownQuery, setOwnQuery] = useState("");
  const query = givenQuery ?? ownQuery;
  const [open, setOpen] = useState(inline);
  const [active, setActive] = useState(-1);
  const listRef = useRef<HTMLDivElement>(null);
  const panelRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const shown = inline || open;
  const chosenName = useMemo(
    () =>
      showValue && !inline
        ? groups.flatMap((group) => group.items).find((item) => item.id === value)?.label
        : undefined,
    [showValue, inline, groups, value],
  );
  // Whether the field holds typed text (maybe none any more) or the name of the chosen entry.
  const [typing, setTyping] = useState(false);
  const resting = chosenName !== undefined && !typing && query === "";
  const openAtValue = resting && open;

  const rows = useMemo(
    () =>
      pickerRows({
        groups,
        query,
        suggestionsTitle: texts.suggestions,
        filter,
        ...(suggestions ? { suggestions } : {}),
        ...(onCreate ? { create } : {}),
        ...(actions ? { actions } : {}),
        ...(locale ? { locale } : {}),
      }),
    [groups, suggestions, query, texts.suggestions, filter, onCreate, create, actions, locale],
  );
  usePlacement(!inline && open, panelRef, listRef, [rows, busy, foot]);
  const found = rows.filter(isFound).length;
  // Nothing to show but the app's own actions (or nothing at all): say so, above them.
  const empty = rows.every((row) => row.kind === "option" && row.action);

  // While typing, the entry that fits best is ready for Enter; without a search only the one the field shows.
  useEffect(() => {
    if (query.trim() !== "") setActive(firstFit(rows, query, locale));
    else if (openAtValue)
      setActive(rows.findIndex((row) => row.kind === "option" && row.item.id === value));
    else setActive(-1);
  }, [rows, query, locale, openAtValue, value]);

  useEffect(() => {
    if (active < 0) return;
    const element = listRef.current?.querySelector(`[data-row="${String(active)}"]`);
    // jsdom and old browsers have no scrollIntoView.
    (element as HTMLElement | null)?.scrollIntoView?.({ block: "nearest" });
  }, [active]);

  const setQuery = (next: string) => {
    if (givenQuery === undefined) setOwnQuery(next);
    onQueryChange?.(next);
  };

  // After Esc or a choice the cursor is still in the field: the next letter replaces the name, it does not extend it.
  useLayoutEffect(() => {
    const field = inputRef.current;
    if (resting && field && field === document.activeElement) field.select();
  }, [resting, chosenName]);

  /** Closes the list; a field that shows the chosen entry shows it again. */
  const close = () => {
    setOpen(false);
    setTyping(false);
    if (chosenName !== undefined && query !== "") setQuery("");
  };

  const pick = (row: PickerRow | undefined) => {
    if (!pickable(row) || !row) return;
    if (row.kind === "option") onPick(row.item);
    else if (row.kind === "create") onCreate?.(row.text.trim());
    setQuery("");
    setTyping(false);
    if (!inline && !keepOpen) setOpen(false);
  };

  const keys = (event: KeyboardEvent<HTMLInputElement>) => {
    switch (event.key) {
      case "ArrowDown":
      case "ArrowUp": {
        event.preventDefault();
        if (!shown) setOpen(true);
        setActive(nextPickable(rows, active, event.key === "ArrowDown" ? 1 : -1));
        return;
      }
      case "Enter": {
        if (shown && active >= 0) {
          event.preventDefault();
          pick(rows[active]);
        }
        return;
      }
      case "Escape": {
        // Esc that closes the list or clears the search stops here, so a dialog or form around it does not react too.
        if (!inline && open) {
          event.preventDefault();
          event.stopPropagation();
          close();
        } else if (query !== "") {
          event.preventDefault();
          event.stopPropagation();
          setQuery("");
        }
        return;
      }
      case "Tab": {
        if (!inline) close();
        return;
      }
      default:
    }
  };

  const optionId = (index: number) => `${baseId}-row-${String(index)}`;
  const status = busy
    ? texts.loading
    : found === 0
      ? texts.nothing
      : found === 1
        ? texts.one
        : texts.count.replace("{count}", found.toLocaleString(locale));

  const option = ({ row, index }: { row: PickerRow; index: number }) => {
    if (row.kind === "title") return null;
    if (row.kind === "create") {
      return (
        <div
          key={row.key}
          id={optionId(index)}
          data-row={index}
          role="option"
          aria-selected={false}
          className={[
            "ba-picker__option",
            "ba-picker__create",
            index === active && "ba-picker__option--active",
          ]
            .filter(Boolean)
            .join(" ")}
          onMouseDown={(event) => {
            event.preventDefault();
          }}
          onMouseEnter={() => {
            setActive(index);
          }}
          onClick={() => {
            pick(row);
          }}
        >
          <span className="ba-picker__plus" aria-hidden="true">
            +
          </span>
          <span className="ba-picker__label">
            {row.text.trim() ? texts.create.replace("{text}", row.text.trim()) : texts.createNew}
          </span>
        </div>
      );
    }
    const { item } = row;
    const chosen = item.id === value;
    return (
      <div
        key={row.key}
        id={optionId(index)}
        data-row={index}
        role="option"
        aria-selected={chosen}
        aria-disabled={item.disabled ? true : undefined}
        className={[
          "ba-picker__option",
          index === active && "ba-picker__option--active",
          chosen && "ba-picker__option--chosen",
          row.context && "ba-picker__option--context",
          item.disabled && "ba-picker__option--disabled",
        ]
          .filter(Boolean)
          .join(" ")}
        style={item.depth ? ({ "--ba-picker-depth": item.depth } as CSSProperties) : undefined}
        onMouseDown={(event) => {
          event.preventDefault();
        }}
        onMouseEnter={() => {
          if (!item.disabled) setActive(index);
        }}
        onClick={() => {
          pick(row);
        }}
      >
        {item.icon !== undefined && (
          <span className="ba-picker__icon" aria-hidden="true">
            {item.icon}
          </span>
        )}
        <span className="ba-picker__text">
          <span className="ba-picker__label">{item.label}</span>
          {item.hint && <span className="ba-picker__hint">{item.hint}</span>}
        </span>
        {chosen && <Tick />}
      </div>
    );
  };

  return (
    <div
      className={["ba-picker", inline && "ba-picker--inline", className].filter(Boolean).join(" ")}
      onBlur={(event) => {
        if (!inline && !event.currentTarget.contains(event.relatedTarget as Node | null)) {
          close();
        }
      }}
    >
      <div className="ba-picker__search">
        <svg viewBox="0 0 16 16" width="16" height="16" aria-hidden="true" focusable="false">
          <circle cx="7" cy="7" r="4.75" fill="none" stroke="currentColor" strokeWidth="1.5" />
          <path
            d="M10.5 10.5 14 14"
            stroke="currentColor"
            strokeWidth="1.5"
            strokeLinecap="round"
          />
        </svg>
        <input
          ref={inputRef}
          id={inputId}
          type="text"
          role="combobox"
          autoComplete="off"
          spellCheck={false}
          // oxlint-disable-next-line jsx-a11y/no-autofocus -- only where the app asks for it, e.g. in a dialog opened for this choice
          autoFocus={autoFocus}
          aria-label={labelledBy ? undefined : texts.label}
          aria-labelledby={labelledBy}
          aria-describedby={describedBy}
          aria-invalid={invalid}
          aria-autocomplete="list"
          aria-expanded={shown}
          aria-controls={listId}
          aria-activedescendant={shown && active >= 0 ? optionId(active) : undefined}
          placeholder={texts.search}
          value={resting ? chosenName : query}
          onChange={(event) => {
            setTyping(true);
            setQuery(event.currentTarget.value);
            if (!inline) setOpen(true);
          }}
          onMouseUp={(event) => {
            // The browser would unmark the name after the click (`onClick` marks it), once it was marked before.
            if (resting) event.preventDefault();
          }}
          onFocus={(event) => {
            if (!inline) setOpen(true);
            if (resting) event.currentTarget.select();
          }}
          onClick={(event) => {
            if (!inline) setOpen(true);
            // The click that brings the focus sets the cursor; typing should replace the name all the same.
            if (resting) event.currentTarget.select();
          }}
          onKeyDown={keys}
        />
      </div>
      <div ref={panelRef} className="ba-picker__panel" hidden={!shown}>
        {(busy || empty) && (
          <p className="ba-picker__nothing">{busy ? texts.loading : texts.nothing}</p>
        )}
        <div
          ref={listRef}
          id={listId}
          role="listbox"
          aria-label={labelledBy ? undefined : texts.label}
          aria-labelledby={labelledBy}
          aria-busy={busy || undefined}
          className="ba-picker__list"
        >
          {(shown ? sections(rows) : []).map((section) =>
            section.title ? (
              <div
                key={section.key}
                role="group"
                aria-labelledby={`${baseId}-${section.key}`}
                className="ba-picker__group"
              >
                <div id={`${baseId}-${section.key}`} className="ba-picker__title">
                  {section.title}
                </div>
                {section.rows.map(option)}
              </div>
            ) : (
              <div key={section.key} role="presentation" className="ba-picker__group">
                {section.rows.map(option)}
              </div>
            ),
          )}
        </div>
        {foot && <div className="ba-picker__foot">{foot}</div>}
        <span className="ba-picker__sr" role="status" aria-live="polite">
          {shown && query.trim() !== "" ? status : ""}
        </span>
      </div>
    </div>
  );
}
