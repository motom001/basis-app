import {
  useEffect,
  useId,
  useImperativeHandle,
  useLayoutEffect,
  useRef,
  useState,
  type KeyboardEvent,
  type ReactNode,
  type Ref,
} from "react";
import { buttonLook, type ActionKind } from "../parts/ActionButton.js";
import { Icon } from "../parts/Icon.js";
import { ask, tell, type Question } from "../question/ask.js";
import { nextByLetters, placeOf } from "./place.js";

/**
 * Menu (after Ablago's Menü, #619): a button that opens a list of actions, such as "…" at a row.
 *
 * - Entries with an icon, in groups with a title; a locked one says why, right below it.
 * - What is lost stands apart at the end and always asks first (`danger`).
 * - Enter, space and the arrow open it; arrows, Home, End and letters move, Esc closes and gives the focus
 *   back. A click or Tab outside closes.
 * - It opens where there is room. On a phone it is a sheet at the bottom edge.
 */
export interface MenuItem {
  readonly id: string;
  readonly label: string;
  /** Name of an icon of the family. */
  readonly icon?: string | undefined;
  /** What it does. An error of the promise it may return is shown in a window. */
  readonly run?: (() => unknown) | undefined;
  /** A way to another page instead of an action. */
  readonly href?: string | undefined;
  /** Why it is not possible right now. */
  readonly locked?: string | undefined;
  /** Title of the group it belongs to. */
  readonly group?: string | undefined;
  /** Something is lost: the question that comes first. */
  readonly danger?: Omit<Question, "danger"> | undefined;
}

export interface MenuTexts {
  /** Title of the window when an action failed. */
  readonly failed: string;
  /** For an error without a text of its own. */
  readonly error: string;
}

export const MENU_TEXTS_EN: MenuTexts = {
  failed: "That did not work",
  error: "Please try again.",
};
export const MENU_TEXTS_DE: MenuTexts = {
  failed: "Das hat nicht geklappt",
  error: "Bitte noch einmal versuchen.",
};

/** Opens the menu from outside, for example with a right click on the row it belongs to. */
export interface MenuControl {
  open(at?: { readonly x: number; readonly y: number }): void;
}

export interface MenuProps {
  /** The words on the button; with `iconOnly` its name. */
  readonly label: string;
  /** Shows "…" instead of the words. */
  readonly iconOnly?: boolean | undefined;
  readonly items: readonly MenuItem[];
  readonly kind?: Exclude<ActionKind, "danger"> | undefined;
  readonly small?: boolean | undefined;
  /** The edge of the button the list is flush with. Default: end. */
  readonly align?: "start" | "end" | undefined;
  readonly control?: Ref<MenuControl> | undefined;
  readonly texts?: MenuTexts | undefined;
  readonly className?: string | undefined;
}

interface Group {
  readonly title: string;
  readonly items: MenuItem[];
}

/** In groups, in the order they first come up; what is lost comes last. */
function groupsOf(items: readonly MenuItem[]): Group[] {
  const groups: Group[] = [];
  for (const item of items.filter((one) => !one.danger)) {
    const title = item.group ?? "";
    const group = groups.find((one) => one.title === title);
    if (group) group.items.push(item);
    else groups.push({ title, items: [item] });
  }
  const lost = items.filter((one) => one.danger);
  return lost.length > 0 ? [...groups, { title: "", items: lost }] : groups;
}

export function Menu({
  label,
  iconOnly,
  items,
  kind = "secondary",
  small,
  align = "end",
  control,
  texts = MENU_TEXTS_EN,
  className,
}: MenuProps) {
  const id = useId();
  const button = useRef<HTMLButtonElement>(null);
  const [open, setOpen] = useState<{ readonly x: number; readonly y: number } | boolean>(false);
  useImperativeHandle(control, () => ({ open: (at) => setOpen(at ?? true) }), []);

  const close = (back: boolean) => {
    setOpen(false);
    if (back) button.current?.focus();
  };
  const pick = async (item: MenuItem) => {
    close(true);
    try {
      if (item.danger && !(await ask({ ...item.danger, danger: true }))) return;
      await item.run?.();
    } catch (failed) {
      const text = (failed instanceof Error && failed.message) || texts.error;
      await tell({ title: texts.failed, text });
    }
  };

  return (
    <span className={["ba-menu", className].filter(Boolean).join(" ")}>
      <button
        ref={button}
        type="button"
        {...buttonLook({ kind, small, className: iconOnly ? "ba-action--icon" : undefined })}
        aria-haspopup="menu"
        aria-expanded={open !== false}
        aria-controls={open ? `${id}m` : undefined}
        aria-label={iconOnly ? label : undefined}
        title={iconOnly ? label : undefined}
        onClick={() => setOpen(open === false)}
        onKeyDown={(event) => {
          if (event.key !== "ArrowDown" || open) return;
          event.preventDefault();
          setOpen(true);
        }}
      >
        {iconOnly ? (
          <Icon name="ellipsis" />
        ) : (
          <>
            {label}
            {kind !== "create" && <Icon name="chevron-down" className="ba-menu__arrow" />}
          </>
        )}
      </button>
      {open !== false && (
        <MenuList
          id={`${id}m`}
          label={label}
          items={items}
          align={align}
          at={typeof open === "object" ? open : undefined}
          button={() => button.current}
          onPick={(item) => void pick(item)}
          onClose={close}
        />
      )}
    </span>
  );
}

/** Letters typed within this time belong together. */
const TYPING_MS = 700;

function MenuList({
  id,
  label,
  items,
  align,
  at,
  button,
  onPick,
  onClose,
}: {
  readonly id: string;
  readonly label: string;
  readonly items: readonly MenuItem[];
  readonly align: "start" | "end";
  readonly at: { readonly x: number; readonly y: number } | undefined;
  readonly button: () => HTMLElement | null;
  readonly onPick: (item: MenuItem) => void;
  readonly onClose: (back: boolean) => void;
}) {
  const layer = useRef<HTMLDivElement>(null);
  const typed = useRef({ text: "", time: 0 });
  const latest = useRef({ button, onClose });
  latest.current = { button, onClose };
  const entries = () => [
    ...(layer.current?.querySelectorAll<HTMLElement>('[role="menuitem"]') ?? []),
  ];

  // Over everything, whatever box it stands in: the browser's top layer, where it has one.
  useLayoutEffect(() => {
    const own = layer.current;
    if (!own) return;
    if (typeof own.showPopover === "function") {
      own.setAttribute("popover", "manual");
      own.showPopover();
    }
    const list = own.firstElementChild as HTMLElement;
    const place = () => {
      const anchor = latest.current.button();
      // On a phone the stylesheet makes it a sheet at the bottom edge.
      if (!anchor || window.matchMedia?.("(max-width: 600px)").matches) {
        list.removeAttribute("style");
        return;
      }
      const scrolled = list.scrollTop;
      Object.assign(list.style, { top: "0", left: "0", maxHeight: "none" });
      const free = list.getBoundingClientRect();
      const spot = placeOf(
        at ? { top: at.y, bottom: at.y, left: at.x, right: at.x } : anchor.getBoundingClientRect(),
        free,
        { width: document.documentElement.clientWidth, height: window.innerHeight },
        at ? "start" : align,
      );
      list.style.top = `${String(spot.top - free.top)}px`;
      list.style.left = `${String(spot.left - free.left)}px`;
      list.style.maxHeight = `${String(spot.maxHeight)}px`;
      list.scrollTop = scrolled;
    };
    place();
    const scroll = (event: Event) => {
      if (!(event.target instanceof Node && own.contains(event.target))) place();
    };
    window.addEventListener("resize", place);
    document.addEventListener("scroll", scroll, true);
    return () => {
      window.removeEventListener("resize", place);
      document.removeEventListener("scroll", scroll, true);
      if (own.isConnected && own.hasAttribute("popover")) own.hidePopover();
    };
  }, [align, at]);

  useEffect(() => {
    const all = [...(layer.current?.querySelectorAll<HTMLElement>('[role="menuitem"]') ?? [])];
    const first = all.find((one) => one.getAttribute("aria-disabled") !== "true") ?? all[0];
    first?.focus({ preventScroll: true });
    const outside = (event: PointerEvent) => {
      const target = event.target as Node;
      // The button closes by itself.
      if (latest.current.button()?.contains(target)) return;
      if (!layer.current?.firstElementChild?.contains(target)) latest.current.onClose(false);
    };
    document.addEventListener("pointerdown", outside, true);
    return () => document.removeEventListener("pointerdown", outside, true);
  }, []);

  const byLetter = (event: KeyboardEvent, now: number) => {
    if ([...event.key].length !== 1 || event.key === " " || event.ctrlKey || event.metaKey)
      return -1;
    const { text, time } = typed.current;
    typed.current = {
      text: (event.timeStamp - time < TYPING_MS ? text : "") + event.key.toLocaleLowerCase(),
      time: event.timeStamp,
    };
    const labels = entries().map((one) => one.querySelector(".ba-menu__text")?.textContent ?? "");
    return nextByLetters(labels, now, typed.current.text);
  };
  const keys = (event: KeyboardEvent) => {
    if (event.key === "Escape" || event.key === "Tab") {
      if (event.key === "Escape") event.preventDefault();
      event.stopPropagation();
      onClose(true);
      return;
    }
    const all = entries();
    const now = all.indexOf(document.activeElement as HTMLElement);
    const to =
      {
        ArrowDown: (now + 1) % all.length,
        ArrowUp: (Math.max(now, 0) - 1 + all.length) % all.length,
        Home: 0,
        End: all.length - 1,
      }[event.key] ?? byLetter(event, now);
    if (to < 0) return;
    event.preventDefault();
    all[to]?.focus();
  };

  return (
    <div ref={layer} className="ba-menu__layer">
      <div
        id={id}
        role="menu"
        tabIndex={-1}
        aria-label={label}
        className="ba-menu__list"
        onKeyDown={keys}
      >
        {groupsOf(items).map((group, index) => (
          <div
            key={`${group.title}${String(index)}`}
            role={group.title ? "group" : "presentation"}
            aria-label={group.title || undefined}
            className="ba-menu__group"
          >
            {group.title && (
              <div className="ba-menu__title" aria-hidden="true">
                {group.title}
              </div>
            )}
            {group.items.map((item) => (
              <Entry key={item.id} item={item} onPick={onPick} />
            ))}
          </div>
        ))}
      </div>
    </div>
  );
}

function Entry({
  item,
  onPick,
}: {
  readonly item: MenuItem;
  readonly onPick: (item: MenuItem) => void;
}) {
  const why = useId();
  const inside: ReactNode = (
    <>
      <span className="ba-menu__icon">{item.icon && <Icon name={item.icon} />}</span>
      <span className="ba-menu__text">{item.label}</span>
      {item.locked && (
        <span id={why} className="ba-menu__why">
          {item.locked}
        </span>
      )}
    </>
  );
  const props = {
    role: "menuitem",
    tabIndex: -1,
    className: `ba-menu__item${item.danger ? " ba-menu__item--danger" : ""}`,
  };
  if (item.href && !item.locked)
    return (
      <a {...props} href={item.href} onClick={() => onPick(item)}>
        {inside}
      </a>
    );
  return (
    <button
      {...props}
      type="button"
      aria-label={item.locked ? item.label : undefined}
      aria-describedby={item.locked ? why : undefined}
      aria-disabled={item.locked ? true : undefined}
      aria-haspopup={item.danger ? "dialog" : undefined}
      onClick={() => {
        if (!item.locked) onPick(item);
      }}
    >
      {inside}
    </button>
  );
}
