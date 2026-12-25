import { useEffect, useRef, type HTMLAttributes, type KeyboardEvent, type ReactNode } from "react";

/**
 * Tabs (after Ablago's Reiter, #1210 there): tabs over one content, exactly one is open, its content stands below
 * in `TabPanel`. The open tab looks like the content (surface, border, a line in the accent colour on top).
 *
 * For screen readers a tab list after WAI-ARIA (`role="tablist"`, each tab `role="tab"` with `aria-selected` and
 * `aria-controls`, the content `role="tabpanel"`). Keyboard: Tab reaches only the open tab, the arrow keys (and
 * Home/End) choose the next one. Wider than the room: the row scrolls sideways to the open tab, the page
 * does not move.
 */
export type DataAttributes = { readonly [name: `data-${string}`]: string | undefined };

export interface TabChoice<T extends string> {
  readonly value: T;
  readonly label: ReactNode;
  /** A number behind the tab, such as entries. */
  readonly count?: number;
  /** Errors on this tab, in red so it is found; `errorLabel` says it for screen readers. */
  readonly errors?: number;
  readonly errorLabel?: string;
  /** `data-*` attributes of this tab, such as an anchor for tours. */
  readonly data?: DataAttributes | undefined;
}

export interface TabsProps<T extends string> extends Omit<
  HTMLAttributes<HTMLDivElement>,
  "id" | "role" | "onChange" | "onKeyDown" | "children" | "className"
> {
  /** Id of the row; the ids of the tabs and of the panel come from it. */
  readonly id: string;
  readonly value: T;
  readonly onChange: (value: T) => void;
  readonly choices: ReadonlyArray<TabChoice<T>>;
  /** Name of the row for screen readers, such as "Tabs of the package". */
  readonly label: string;
  /** For the place of the row in its surroundings, never for the look of a tab. */
  readonly className?: string | undefined;
}

export const tabId = (id: string, value: string) => `${id}-tab-${value}`;
export const tabPanelId = (id: string) => `${id}-panel`;

/** Which tab a key leads to, or -1. */
export function tabForKey(key: string, now: number, count: number): number {
  if (count < 1) return -1;
  if (key === "ArrowRight" || key === "ArrowDown") return (now + 1) % count;
  if (key === "ArrowLeft" || key === "ArrowUp") return (now - 1 + count) % count;
  if (key === "Home") return 0;
  if (key === "End") return count - 1;
  return -1;
}

const classes = (...names: Array<string | undefined>) => names.filter(Boolean).join(" ");

export function Tabs<T extends string>({
  id,
  value,
  onChange,
  choices,
  label,
  className,
  ...rest
}: TabsProps<T>) {
  const buttons = useRef<Array<HTMLButtonElement | null>>([]);
  const now = Math.max(
    0,
    choices.findIndex((c) => c.value === value),
  );
  // Only the row scrolls; `scrollIntoView` would move the page as well.
  useEffect(() => {
    const tab = buttons.current[now];
    const row = tab?.parentElement;
    if (!tab || !row || row.scrollWidth <= row.clientWidth) return;
    const room = row.getBoundingClientRect();
    const own = tab.getBoundingClientRect();
    if (own.left < room.left) row.scrollLeft -= room.left - own.left;
    else if (own.right > room.right) row.scrollLeft += own.right - room.right;
  }, [now, choices.length]);
  const key = (e: KeyboardEvent<HTMLDivElement>) => {
    const to = tabForKey(e.key, now, choices.length);
    if (to < 0) return;
    e.preventDefault();
    onChange(choices[to]!.value);
    buttons.current[to]?.focus();
  };
  return (
    <div
      {...rest}
      role="tablist"
      aria-label={label}
      className={classes("ba-tabrow", className)}
      onKeyDown={key}
    >
      {choices.map((c, i) => {
        const open = c.value === value;
        return (
          <button
            {...c.data}
            key={c.value}
            ref={(el) => {
              buttons.current[i] = el;
            }}
            id={tabId(id, c.value)}
            type="button"
            role="tab"
            aria-selected={open}
            aria-controls={tabPanelId(id)}
            tabIndex={open ? 0 : -1}
            className={open ? "ba-tabrow__tab ba-tabrow__tab--open" : "ba-tabrow__tab"}
            onClick={() => {
              if (!open) onChange(c.value);
            }}
          >
            <span>{c.label}</span>
            {!!c.errors && (
              <span className="ba-tabrow__errors" title={c.errorLabel}>
                <span aria-hidden="true">{c.errors}</span>
                {c.errorLabel && <span className="ba-sr">{c.errorLabel}</span>}
              </span>
            )}
            {c.count !== undefined && <span className="ba-tabrow__count">{c.count}</span>}
          </button>
        );
      })}
    </div>
  );
}

/** Content of the open tab, named after it. No tabindex of its own: the content has its own controls. */
export function TabPanel({
  id,
  value,
  className,
  children,
  ...rest
}: Omit<HTMLAttributes<HTMLDivElement>, "id" | "role" | "className"> & {
  readonly id: string;
  readonly value: string;
  readonly className?: string | undefined;
  readonly children: ReactNode;
}) {
  return (
    <div
      {...rest}
      role="tabpanel"
      id={tabPanelId(id)}
      aria-labelledby={tabId(id, value)}
      className={classes("ba-tabrow-panel", className)}
    >
      {children}
    </div>
  );
}
