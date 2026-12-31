import { useRef } from "react";
import { Button } from "../parts/Button.js";

/**
 * Placeholders to click into a text (after Ablago's Platzhalter, #621), for a template such as
 * "{room}: {temperature}". Each one has a name people understand; the tooltip shows what gets written.
 *
 *   const insert = usePlaceholders();
 *   <textarea {...insert.field("text", text, setText)} value={text} onChange={…} />
 *   <Placeholders label="Insert" groups={…} onInsert={insert.insert} />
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
  className,
}: {
  /** What a click does, such as "Insert a placeholder". */
  readonly label: string;
  readonly groups: readonly PlaceholderGroup[];
  readonly onInsert: (key: string) => void;
  readonly className?: string | undefined;
}) {
  const filled = groups.filter((group) => group.items.length > 0);
  if (filled.length === 0) return null;
  return (
    <div
      role="group"
      aria-label={label}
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
            <Button key={item.key} small title={`{${item.key}}`} onClick={() => onInsert(item.key)}>
              {item.label}
              {item.extra && <span className="ba-placeholders__extra">{item.extra}</span>}
            </Button>
          ))}
        </div>
      ))}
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

/**
 * Writes a placeholder where the cursor stands, in the field people used last; before that at the end of
 * the last field on the page. A marked text is replaced.
 */
export function usePlaceholders() {
  const targets = useRef(new Map<string, Target>());
  const last = useRef("");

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
  return { field, insert };
}
