import { useCallback, useRef, useState } from "react";

/**
 * Selecting rows of a list (after Ablago's Wahlhaken, #622): `RowCheck` is the check mark in the row and in
 * the head, `useSelection` knows what is chosen. With Shift a click takes everything from the last one on.
 */
export function RowCheck({
  checked,
  partly,
  onChange,
  label,
  disabled,
}: {
  readonly checked: boolean;
  /** Some, but not all: for the head of a list. */
  readonly partly?: boolean | undefined;
  /** `range`: Shift was held. */
  readonly onChange: (checked: boolean, range: boolean) => void;
  /** Names the entry for screen readers, such as "Select floor lamp". */
  readonly label: string;
  readonly disabled?: boolean | undefined;
}) {
  return (
    <label className="ba-row-check">
      <input
        type="checkbox"
        ref={(input) => {
          if (input) input.indeterminate = partly === true && !checked;
        }}
        aria-label={label}
        checked={checked}
        disabled={disabled}
        // Only the click knows about Shift; the keyboard clicks too.
        onClick={(event) => onChange(event.currentTarget.checked, event.shiftKey)}
        onChange={() => {}}
      />
    </label>
  );
}

export interface Selection {
  /** What is chosen, in the order of the list. */
  readonly chosen: readonly string[];
  readonly has: (id: string) => boolean;
  readonly set: (id: string, on: boolean, range?: boolean) => void;
  /** Everything the list shows right now is chosen. */
  readonly all: boolean;
  /** Something is. */
  readonly some: boolean;
  readonly setAll: (on: boolean) => void;
  readonly clear: () => void;
}

/**
 * `ids`: what the list shows, in this order. Only that counts as chosen: what a search or a filter hides is
 * never part of an action nobody sees.
 */
export function useSelection(ids: readonly string[]): Selection {
  const [kept, setKept] = useState<ReadonlySet<string>>(new Set());
  const last = useRef<string | null>(null);
  const chosen = ids.filter((id) => kept.has(id));
  const set = (id: string, on: boolean, range = false) => {
    const from = range && last.current !== null ? ids.indexOf(last.current) : -1;
    const to = ids.indexOf(id);
    const touched = from < 0 ? [id] : ids.slice(Math.min(from, to), Math.max(from, to) + 1);
    last.current = id;
    const next = new Set(chosen);
    for (const one of touched) {
      if (on) next.add(one);
      else next.delete(one);
    }
    setKept(next);
  };
  const clear = useCallback(() => {
    last.current = null;
    setKept(new Set());
  }, []);
  return {
    chosen,
    has: (id) => kept.has(id),
    set,
    all: ids.length > 0 && chosen.length === ids.length,
    some: chosen.length > 0,
    setAll: (on) => {
      last.current = null;
      setKept(new Set(on ? ids : []));
    },
    clear,
  };
}
