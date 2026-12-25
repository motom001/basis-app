import { useEffect, useRef, useState, type ReactNode } from "react";
import { Tag } from "./Tag.js";

/**
 * Sections of a long page (after Ablago's Bereiche, #174, #468): each a framed block with a head
 * that folds it, a quiet summary while folded, and above them a jump bar ("Basics", "Roles and
 * rights", …) with "Collapse all" / "Expand all". A click on a jump chip opens its section, scrolls
 * there and puts the focus on its head, so that Tab goes on inside the section. A folded body stays
 * in the document: what was typed there is not lost.
 */
export interface SectionsState<K extends string> {
  readonly keys: readonly K[];
  /** Few sections (`foldFrom`): all stand open, without a bar and without folding. */
  readonly fixed: boolean;
  /** The open ones, e.g. to remember them for an entry that was just created. */
  readonly openKeys: ReadonlySet<K>;
  isOpen(key: K): boolean;
  toggle(key: K): void;
  /** Opens these and jumps to the first; `focus` also puts the focus on its head. */
  open(keys: readonly K[], jump?: boolean, focus?: boolean): void;
  readonly allOpen: boolean;
  setAll(open: boolean): void;
  /** `id` of the section in the page. */
  idOf(key: K): string;
}

/** Where the open sections of one entry are remembered. */
export interface SectionsMemory {
  /** `null`: nothing remembered yet. */
  read(): readonly string[] | null;
  write(open: readonly string[]): void;
}

export interface SectionsOptions<K extends string> {
  /** Without it nothing is remembered. */
  readonly memory?: SectionsMemory | undefined;
  /** Open whenever the page is shown, whatever is remembered; folding them still works. */
  readonly alwaysOpen?: readonly K[] | undefined;
  /**
   * Follow the anchor of the address: `#<id of a section>` opens it and jumps there, at first and
   * whenever the address changes. An object names further places and the section each stands in.
   */
  readonly address?: boolean | Readonly<Record<string, K>> | undefined;
  /** A section that appears later, e.g. after a choice, starts open. */
  readonly openNew?: boolean | undefined;
  /** Fewer sections than this stand open, without a bar and without folding. */
  readonly foldFrom?: number | undefined;
  /** `id` of a section in the page, `ba-section-<key>` without it. */
  readonly idOf?: ((key: K) => string) | undefined;
}

/**
 * Remembers the open sections on this device, in one place of the browser's storage for all entries
 * of a kind: the `limit` entries used last.
 */
export function sectionsMemory(place: string, entry: string, limit = 200): SectionsMemory {
  const all = (): Map<string, unknown> => {
    const stored: unknown = JSON.parse(localStorage.getItem(place) ?? "{}");
    return new Map(Object.entries(stored && typeof stored === "object" ? stored : {}));
  };
  return {
    read: () => {
      try {
        const open = all().get(entry);
        return Array.isArray(open) ? open.filter((k) => typeof k === "string") : null;
      } catch {
        return null;
      }
    },
    write: (open) => {
      try {
        const entries = all();
        entries.delete(entry);
        entries.set(entry, open);
        localStorage.setItem(place, JSON.stringify(Object.fromEntries([...entries].slice(-limit))));
      } catch {
        // No storage, e.g. in a private window: then nothing is remembered.
      }
    },
  };
}

function addressAnchor(): string {
  if (typeof location === "undefined") return "";
  try {
    return decodeURIComponent(location.hash.slice(1));
  } catch {
    return "";
  }
}

/** After the render that opens it. */
function jumpTo(id: string, focus: boolean) {
  if (typeof document === "undefined") return;
  setTimeout(() => {
    const target = document.getElementById(id);
    if (!target) return;
    // The head goes right below a bar that sticks, however many lines the bar has.
    const bar = document.querySelector<HTMLElement>("[data-section-jumps]");
    if (bar && getComputedStyle(bar).position === "sticky") {
      target.style.scrollMarginTop = `${bar.offsetHeight + 8}px`;
    }
    target.scrollIntoView?.({ behavior: "smooth", block: "start" });
    if (focus) document.getElementById(`${id}-head`)?.focus({ preventScroll: true });
  }, 30);
}

export function useSections<K extends string>(
  keys: readonly K[],
  /** Open at first, as long as nothing is remembered. */
  initiallyOpen: readonly K[] = keys,
  { memory, alwaysOpen, address, openNew, foldFrom = 0, idOf }: SectionsOptions<K> = {},
): SectionsState<K> {
  const id = idOf ?? ((key: K) => `ba-section-${key}`);
  /** The section an anchor belongs to. */
  const sectionOf = (anchor: string): K | undefined => {
    if (!address || !anchor) return undefined;
    const place =
      typeof address === "object" && Object.hasOwn(address, anchor) ? address[anchor] : undefined;
    return keys.find((k) => k === place || id(k) === anchor);
  };
  const [open, setOpen] = useState<ReadonlySet<K>>(() => {
    const remembered = memory?.read();
    // Also those that are not there right now: they may come back.
    const start = new Set((remembered as readonly K[] | null | undefined) ?? initiallyOpen);
    for (const k of alwaysOpen ?? []) start.add(k);
    const target = sectionOf(addressAnchor());
    if (target) start.add(target);
    return start;
  });
  const change = (next: (now: ReadonlySet<K>) => ReadonlySet<K>) => {
    setOpen((now) => {
      const then = next(now);
      memory?.write([...then]);
      return then;
    });
  };

  const seen = useRef(new Set(keys));
  const added = keys.filter((k) => !seen.current.has(k));
  useEffect(() => {
    if (added.length === 0) return;
    for (const k of added) seen.current.add(k);
    if (openNew) setOpen((now) => new Set([...now, ...added]));
  }, [added.join(" ")]); // oxlint-disable-line react-hooks/exhaustive-deps -- only when a section was added

  const follow = useRef<(first: boolean) => void>(() => undefined);
  follow.current = (first) => {
    const anchor = addressAnchor();
    const target = sectionOf(anchor);
    if (!target) return;
    if (!first) change((now) => new Set([...now, target]));
    jumpTo(anchor, false);
  };
  const follows = Boolean(address);
  useEffect(() => {
    if (!follows) return;
    follow.current(true);
    const moved = () => {
      follow.current(false);
    };
    addEventListener("popstate", moved);
    return () => {
      removeEventListener("popstate", moved);
    };
  }, [follows]);

  const fixed = keys.length < foldFrom;
  return {
    keys,
    fixed,
    openKeys: open,
    idOf: id,
    isOpen: (key) => fixed || open.has(key),
    toggle: (key) => {
      if (fixed) return;
      change((now) => {
        const next = new Set(now);
        if (next.has(key)) next.delete(key);
        else next.add(key);
        return next;
      });
    },
    open: (list, andJump = true, focus = false) => {
      if (list.length === 0) return;
      change((now) => new Set([...now, ...list]));
      if (andJump) jumpTo(id(list[0]!), focus);
    },
    allOpen: fixed || keys.every((k) => open.has(k)),
    setAll: (all) => {
      change(() => new Set(all ? keys : []));
    },
  };
}

type DataAttributes = Readonly<Record<`data-${string}`, string | undefined>>;

export function SectionJumps<K extends string>({
  state,
  names,
  label,
  texts,
  marked,
  className,
  attributes,
}: {
  readonly state: SectionsState<K>;
  readonly names: Readonly<Record<K, string>>;
  /** Name of the bar for screen readers, e.g. "Sections". */
  readonly label: string;
  readonly texts: {
    readonly collapseAll: string;
    readonly expandAll: string;
    /** Says what the red of `marked` means, e.g. "has a problem": a "!" on the chip with this name. */
    readonly problem?: string | undefined;
  };
  /** Sections with a problem (e.g. after a failed save) show red. */
  readonly marked?: ((key: K) => boolean) | undefined;
  readonly className?: string | undefined;
  /** `data-…` on the bar, for tours and tests. */
  readonly attributes?: DataAttributes | undefined;
}) {
  if (state.fixed) return null;
  return (
    <nav
      {...attributes}
      className={["ba-jumps", className].filter(Boolean).join(" ")}
      aria-label={label}
      data-section-jumps=""
    >
      {state.keys.map((k) => (
        <button
          key={k}
          type="button"
          className={[
            "ba-jumps__chip",
            state.isOpen(k) && "ba-jumps__chip--open",
            marked?.(k) && "ba-jumps__chip--bad",
          ]
            .filter(Boolean)
            .join(" ")}
          onClick={() => {
            state.open([k], true, true);
          }}
        >
          {names[k]}
          {texts.problem && marked?.(k) && (
            <span className="ba-jumps__problem" role="img" aria-label={texts.problem}>
              !
            </span>
          )}
        </button>
      ))}
      <button
        type="button"
        className="ba-jumps__all"
        onClick={() => {
          state.setAll(!state.allOpen);
        }}
      >
        {state.allOpen ? texts.collapseAll : texts.expandAll}
      </button>
    </nav>
  );
}

export function Section<K extends string>({
  id,
  state,
  title,
  help,
  summary,
  description,
  marked,
  problem,
  className,
  attributes,
  children,
}: {
  readonly id: K;
  readonly state: Pick<SectionsState<K>, "isOpen" | "toggle" | "idOf" | "fixed">;
  readonly title: ReactNode;
  /** Beside the title, e.g. "?" into the manual; not part of the button. */
  readonly help?: ReactNode;
  /** Shown while folded, e.g. "Thomas · thomas@demo.invalid". */
  readonly summary?: ReactNode;
  /** First line of the open section. */
  readonly description?: ReactNode;
  /** It has a problem: red border. */
  readonly marked?: boolean | undefined;
  /** Says so in words while `marked`, e.g. "Please check". */
  readonly problem?: string | undefined;
  readonly className?: string | undefined;
  /** `data-…` on the section, for tours and tests. */
  readonly attributes?: DataAttributes | undefined;
  readonly children: ReactNode;
}) {
  const open = state.isOpen(id);
  const place = state.idOf(id);
  const name = (
    <>
      {title}
      {marked && problem && <Tag tone="bad">{problem}</Tag>}
    </>
  );
  return (
    <section
      {...attributes}
      id={place}
      className={[
        "ba-section",
        !open && "ba-section--closed",
        marked && "ba-section--bad",
        className,
      ]
        .filter(Boolean)
        .join(" ")}
      aria-labelledby={`${place}-head`}
    >
      <h2 className="ba-section__head">
        {state.fixed ? (
          <span id={`${place}-head`} className="ba-section__title">
            {name}
          </span>
        ) : (
          <button
            type="button"
            id={`${place}-head`}
            aria-expanded={open}
            aria-controls={`${place}-body`}
            onClick={() => {
              state.toggle(id);
            }}
          >
            <svg viewBox="0 0 16 16" width="12" height="12" aria-hidden="true" focusable="false">
              <path
                d={open ? "M3.5 6 8 10.5 12.5 6" : "M6 3.5 10.5 8 6 12.5"}
                fill="none"
                stroke="currentColor"
                strokeWidth="1.75"
                strokeLinecap="round"
                strokeLinejoin="round"
              />
            </svg>
            {name}
          </button>
        )}
        {help}
      </h2>
      {!open && summary !== undefined && <p className="ba-section__summary">{summary}</p>}
      <div id={`${place}-body`} className="ba-section__body" hidden={!open}>
        {description !== undefined && <p className="ba-section__description">{description}</p>}
        {children}
      </div>
    </section>
  );
}
