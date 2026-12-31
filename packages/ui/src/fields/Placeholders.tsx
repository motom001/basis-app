import { useEffect, useRef, useState, type PointerEvent as ReactPointerEvent } from "react";
import { startPointerDrag } from "../drag/pointerDrag.js";
import { Button } from "../parts/Button.js";

/**
 * Placeholders to click into a text (after Ablago's Platzhalter, #621), for a template such as
 * "{room}: {temperature}". Each one has a name people understand; the tooltip shows what gets written.
 *
 *   const insert = usePlaceholders();
 *   <textarea {...insert.field("text", text, setText)} value={text} onChange={…} />
 *   <Placeholders label="Insert" groups={…} onInsert={insert.insert} dropAt={insert.dropAt} />
 *
 * With `dropAt` they can also be dragged to their place in the text with mouse or pen. Fingers scroll
 * the page, so on a phone and with the keyboard people click.
 */
export interface Placeholder {
  /** Without braces: "room" writes "{room}". */
  readonly key: string;
  readonly label: string;
  /** Quietly after the label, such as "only for lamps". */
  readonly extra?: string | undefined;
}

export interface PlaceholderGroup {
  readonly title?: string | undefined;
  readonly items: readonly Placeholder[];
}

export function Placeholders({
  label,
  groups,
  onInsert,
  dropAt,
  className,
}: {
  /** What a click does, such as "Insert a placeholder". */
  readonly label: string;
  readonly groups: readonly PlaceholderGroup[];
  readonly onInsert: (key: string) => void;
  /** From `usePlaceholders`: lets people drag a placeholder into the text. */
  readonly dropAt?:
    ((at: { readonly x: number; readonly y: number } | null) => boolean) | undefined;
  readonly className?: string | undefined;
}) {
  const [dragged, setDragged] = useState<string | null>(null);
  const ghost = useRef<HTMLSpanElement>(null);
  const stop = useRef<(() => void) | null>(null);
  const wasDragged = useRef(false);
  useEffect(() => () => stop.current?.(), []);
  // Above everything else, also in an open window.
  useEffect(() => {
    const { current } = ghost;
    if (dragged === null || !current?.showPopover) return;
    current.showPopover();
    return () => {
      current.hidePopover();
    };
  }, [dragged]);

  const start = (event: ReactPointerEvent<HTMLElement>, item: Placeholder) => {
    wasDragged.current = false;
    if (!dropAt || event.button !== 0 || event.pointerType === "touch" || stop.current) return;
    stop.current = startPointerDrag(event, {
      within: event.currentTarget,
      target: (x, y) => {
        const { current } = ghost;
        // Beside the pointer and below its line, so the text stays readable.
        if (current)
          Object.assign(current.style, { left: `${String(x + 12)}px`, top: `${String(y + 16)}px` });
        return dropAt({ x, y }) || null;
      },
      same: (a, b) => a === b,
      onMove: () => {
        wasDragged.current = true;
        setDragged(item.label);
      },
      onEnd: (to) => {
        stop.current = null;
        setDragged(null);
        if (to) onInsert(item.key);
        else if (wasDragged.current) dropAt(null);
      },
    });
  };
  const filled = groups.filter((group) => group.items.length > 0);
  if (filled.length === 0) return null;
  return (
    <div
      role="group"
      aria-label={label}
      data-drag={dropAt ? "" : undefined}
      className={["ba-placeholders", className].filter(Boolean).join(" ")}
    >
      <span aria-hidden="true">{label}</span>
      {filled.map((group, index) => (
        <div
          key={group.title ?? index}
          className="ba-placeholders__group"
          role={group.title ? "group" : undefined}
          aria-label={group.title}
        >
          {group.title && (
            <span className="ba-placeholders__title" aria-hidden="true">
              {group.title}
            </span>
          )}
          {group.items.map((item) => (
            <Button
              key={item.key}
              small
              title={`{${item.key}}`}
              onPointerDown={(event) => {
                start(event, item);
              }}
              onClick={(event) => {
                // Let go over the button again: no click was meant. The keyboard has no `detail`.
                if (!wasDragged.current || event.detail === 0) onInsert(item.key);
              }}
            >
              {item.label}
              {item.extra && <span className="ba-placeholders__extra">{item.extra}</span>}
            </Button>
          ))}
        </div>
      ))}
      {dropAt && (
        <span
          ref={ghost}
          className="ba-placeholders__ghost"
          popover="manual"
          hidden={dragged === null}
          aria-hidden="true"
        >
          {dragged}
        </span>
      )}
    </div>
  );
}

type TextInput = HTMLInputElement | HTMLTextAreaElement;
interface Target {
  element: TextInput | null;
  value: string;
  set: (value: string) => void;
  used: boolean;
}

interface Places {
  target: Target;
  used: boolean;
  from: number | null;
  to: number | null;
}

const isLocked = (element: TextInput) => element.disabled || element.readOnly;

/** The place in the text under the pointer; `null` when the browser does not tell. */
function placeUnder(element: TextInput, x: number, y: number): number | null {
  const caret = document.caretPositionFromPoint?.(x, y);
  return caret?.offsetNode === element ? caret.offset : null;
}

/** Not inside another placeholder: before or after it, whatever is nearer. */
export function besidePlaceholders(text: string, place: number): number {
  for (const found of text.matchAll(/\{[^{}\s]+\}/gu)) {
    const end = found.index + found[0].length;
    if (place > found.index && place < end)
      return place - found.index < end - place ? found.index : end;
  }
  return place;
}

/**
 * Writes a placeholder where the cursor stands, in the field people used last; before that at the end of
 * the last field on the page. A marked text is replaced.
 */
export function usePlaceholders() {
  const targets = useRef(new Map<string, Target>());
  const last = useRef("");
  /** Where everything stood before the drag. */
  const before = useRef<{ focus: Element | null; name: string; places: Places[] } | null>(null);

  /** For every field that takes placeholders: `{...field("title", title, setTitle)}`. */
  function field(name: string, value: string, set: (value: string) => void) {
    const known = targets.current.get(name);
    if (known) Object.assign(known, { value, set });
    else targets.current.set(name, { element: null, value, set, used: false });
    return {
      ref: (element: TextInput | null) => {
        const target = targets.current.get(name);
        if (target) target.element = element;
      },
      onFocus: () => {
        const target = targets.current.get(name);
        if (target) target.used = true;
        last.current = name;
      },
    };
  }

  function insert(key: string) {
    const here = [...targets.current].filter(([, one]) => one.element?.isConnected);
    const [name, target] = here.find(([one]) => one === last.current) ?? here.at(-1) ?? [];
    if (!name || !target?.element) return;
    before.current = null;
    const { element, value } = target;
    const from = target.used ? (element.selectionStart ?? value.length) : value.length;
    const to = target.used ? (element.selectionEnd ?? from) : from;
    const text = `{${key}}`;
    target.set(value.slice(0, from) + text + value.slice(to));
    last.current = name;
    // After React has written the new text.
    requestAnimationFrame(() => {
      element.focus();
      element.setSelectionRange(from + text.length, from + text.length);
    });
  }

  /**
   * While something is dragged: puts the cursor where it would land and says whether it may land there.
   * `null` when it was dropped elsewhere; then every cursor goes back.
   */
  function dropAt(at: { readonly x: number; readonly y: number } | null): boolean {
    before.current ??= {
      focus: document.activeElement,
      name: last.current,
      places: [...targets.current.values()].map((target) => ({
        target,
        used: target.used,
        from: target.element?.selectionStart ?? null,
        to: target.element?.selectionEnd ?? null,
      })),
    };
    const under = at && document.elementFromPoint(at.x, at.y);
    const [name, target] = [...targets.current].find(([, one]) => one.element === under) ?? [];
    if (at && name !== undefined && target?.element && !isLocked(target.element)) {
      const { element, value } = target;
      const place =
        placeUnder(element, at.x, at.y) ?? (target.used ? element.selectionStart : null);
      const free = besidePlaceholders(value, place ?? value.length);
      element.focus({ preventScroll: true });
      element.setSelectionRange(free, free);
      return true;
    }
    if (at) return false;
    const { focus, name: used, places } = before.current;
    before.current = null;
    for (const one of places) {
      one.target.used = one.used;
      if (one.from !== null) one.target.element?.setSelectionRange(one.from, one.to);
    }
    if (focus instanceof HTMLElement && focus !== document.body) focus.focus();
    else if (document.activeElement instanceof HTMLElement) document.activeElement.blur();
    last.current = used;
    return false;
  }
  return { field, insert, dropAt };
}
