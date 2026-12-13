import { useCallback, useState, type ReactNode } from "react";

/**
 * Sections of a long page (after Ablago's Bereiche, #174): each a framed block with a head that
 * folds it, a quiet summary while folded, and above them a jump bar ("Basics", "Roles and rights",
 * …) with "Collapse all" / "Expand all". A click on a jump chip opens its section and scrolls there.
 */
export interface SectionsState<K extends string> {
  readonly keys: readonly K[];
  isOpen(key: K): boolean;
  toggle(key: K): void;
  /** Opens these and jumps to the first. */
  open(keys: readonly K[], jump?: boolean): void;
  readonly allOpen: boolean;
  setAll(open: boolean): void;
}

export function useSections<K extends string>(
  keys: readonly K[],
  initiallyOpen: readonly K[] = keys,
): SectionsState<K> {
  const [open, setOpen] = useState<ReadonlySet<K>>(() => new Set(initiallyOpen));
  const jump = useCallback((key: K) => {
    if (typeof document === "undefined") return;
    // After the render that opens it.
    setTimeout(() => {
      document
        .getElementById(`ba-section-${key}`)
        ?.scrollIntoView?.({ behavior: "smooth", block: "start" });
    }, 0);
  }, []);
  return {
    keys,
    isOpen: (key) => open.has(key),
    toggle: (key) => {
      setOpen((now) => {
        const next = new Set(now);
        if (next.has(key)) next.delete(key);
        else next.add(key);
        return next;
      });
    },
    open: (list, andJump = true) => {
      if (list.length === 0) return;
      setOpen((now) => new Set([...now, ...list]));
      if (andJump) jump(list[0]!);
    },
    allOpen: keys.every((k) => open.has(k)),
    setAll: (all) => {
      setOpen(new Set(all ? keys : []));
    },
  };
}

export function SectionJumps<K extends string>({
  state,
  names,
  label,
  texts,
  marked,
}: {
  readonly state: SectionsState<K>;
  readonly names: Readonly<Record<K, string>>;
  /** Name of the bar for screen readers, e.g. "Sections". */
  readonly label: string;
  readonly texts: { readonly collapseAll: string; readonly expandAll: string };
  /** Sections with a problem (e.g. after a failed save) show red. */
  readonly marked?: (key: K) => boolean;
}) {
  return (
    <nav className="ba-jumps" aria-label={label}>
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
            state.open([k]);
          }}
        >
          {names[k]}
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
  summary,
  marked,
  children,
}: {
  readonly id: K;
  readonly state: SectionsState<K>;
  readonly title: ReactNode;
  /** Shown while folded, e.g. "Thomas · thomas@demo.invalid". */
  readonly summary?: ReactNode;
  readonly marked?: boolean;
  readonly children: ReactNode;
}) {
  const open = state.isOpen(id);
  return (
    <section
      id={`ba-section-${id}`}
      className={["ba-section", !open && "ba-section--closed", marked && "ba-section--bad"]
        .filter(Boolean)
        .join(" ")}
      aria-labelledby={`ba-section-${id}-head`}
    >
      <h2 className="ba-section__head">
        <button
          type="button"
          id={`ba-section-${id}-head`}
          aria-expanded={open}
          aria-controls={`ba-section-${id}-body`}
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
          {title}
        </button>
      </h2>
      {!open && summary !== undefined && <p className="ba-section__summary">{summary}</p>}
      <div id={`ba-section-${id}-body`} className="ba-section__body" hidden={!open}>
        {children}
      </div>
    </section>
  );
}
