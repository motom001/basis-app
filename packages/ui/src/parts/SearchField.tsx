import { useRef, type RefObject } from "react";

/**
 * A search field with a magnifier (#172, after Ablago's Suchfeld). Esc clears it and stays in it;
 * only an empty field passes Esc on, e.g. to the dialog around it. With `clearText` an "×" does the
 * same. The browser neither suggests nor checks the spelling: people look for names and numbers.
 */
export function SearchField({
  label,
  value,
  onChange,
  placeholder = label,
  clearText,
  onEnter,
  onTab,
  className,
  anchor,
  inputRef,
}: {
  /** Name of the field for screen readers, e.g. "Search users". */
  readonly label: string;
  readonly value: string;
  readonly onChange: (value: string) => void;
  /** Seen in the empty field, e.g. "Search in name and role …"; the label without it. */
  readonly placeholder?: string | undefined;
  /** Name of the "×", e.g. "Clear search"; without it only the browser's own shows, if it has one. */
  readonly clearText?: string | undefined;
  readonly onEnter?: ((value: string) => void) | undefined;
  /** Tab without Shift, e.g. to complete a word: `true` keeps the focus in the field. */
  readonly onTab?: (() => boolean) | undefined;
  readonly className?: string | undefined;
  /** Target for tours (`data-anchor`). */
  readonly anchor?: string | undefined;
  readonly inputRef?: RefObject<HTMLInputElement | null> | undefined;
}) {
  const own = useRef<HTMLInputElement>(null);
  const input = inputRef ?? own;
  const clear = () => {
    onChange("");
    input.current?.focus();
  };
  return (
    <div
      className={["ba-search", clearText && "ba-search--clears", className]
        .filter(Boolean)
        .join(" ")}
      data-anchor={anchor}
    >
      <label className="ba-search__field">
        <svg viewBox="0 0 16 16" width="16" height="16" aria-hidden="true" focusable="false">
          <circle cx="7" cy="7" r="4.75" fill="none" stroke="currentColor" strokeWidth="1.5" />
          <path
            d="M10.5 10.5 14 14"
            stroke="currentColor"
            strokeWidth="1.5"
            strokeLinecap="round"
          />
        </svg>
        <span className="ba-sr">{label}</span>
        <input
          ref={input}
          type="search"
          enterKeyHint="search"
          autoComplete="off"
          spellCheck={false}
          placeholder={placeholder}
          value={value}
          onChange={(event) => {
            onChange(event.currentTarget.value);
          }}
          onKeyDown={(event) => {
            // Esc and Enter that choose a word of an input method belong to it.
            if (event.nativeEvent.isComposing) return;
            if (event.key === "Escape" && value) {
              event.preventDefault();
              event.stopPropagation();
              onChange("");
            } else if (event.key === "Enter") onEnter?.(value);
            else if (event.key === "Tab" && !event.shiftKey && onTab?.()) event.preventDefault();
          }}
        />
      </label>
      {clearText && value && (
        <button
          type="button"
          className="ba-search__clear"
          aria-label={clearText}
          title={clearText}
          onClick={clear}
          onKeyDown={(event) => {
            if (event.key !== "Escape") return;
            event.preventDefault();
            event.stopPropagation();
            clear();
          }}
        >
          <svg viewBox="0 0 16 16" width="16" height="16" aria-hidden="true" focusable="false">
            <path
              d="M4 4l8 8M12 4l-8 8"
              stroke="currentColor"
              strokeWidth="1.5"
              strokeLinecap="round"
            />
          </svg>
        </button>
      )}
    </div>
  );
}
