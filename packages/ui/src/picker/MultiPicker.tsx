import { useId, useRef, type ReactNode } from "react";
import { FieldGroup, type FieldTexts } from "../fields/Field.js";
import { Tag } from "../parts/Tag.js";
import { PICKER_TEXTS_DE, PICKER_TEXTS_EN, Picker, type PickerProps } from "./Picker.js";
import type { PickerItem } from "./rows.js";

/**
 * Several of many (after Ablago's Mehrfachauswahl, #620): a `Picker` on top, what is chosen below it, each
 * with a ✕. The list stays open, so several can be picked one after the other; what is chosen leaves it.
 */
export interface MultiPickerTexts {
  /** Name of the ✕, with "{item}". */
  readonly remove: string;
  /** Name of the list of what is chosen. */
  readonly chosen: string;
  /** In the list once everything is chosen. */
  readonly all: string;
}

export const MULTI_PICKER_TEXTS_EN: MultiPickerTexts & typeof PICKER_TEXTS_EN = {
  ...PICKER_TEXTS_EN,
  remove: "Remove {item}",
  chosen: "Chosen",
  all: "Everything is chosen",
};
export const MULTI_PICKER_TEXTS_DE: typeof MULTI_PICKER_TEXTS_EN = {
  ...PICKER_TEXTS_DE,
  remove: "{item} entfernen",
  chosen: "Gewählt",
  all: "Alles ist gewählt",
};

export interface MultiPickerProps extends Omit<
  PickerProps,
  "value" | "showValue" | "onPick" | "inline" | "keepOpen" | "texts"
> {
  /** Ids of what is chosen, in this order. */
  readonly value: readonly string[];
  readonly onChange: (value: string[]) => void;
  /** What is chosen but not in `groups`, for example because the server only sends what fits the search. */
  readonly known?: readonly PickerItem[] | undefined;
  readonly texts?: PickerProps["texts"] & MultiPickerTexts;
}

export function MultiPicker({
  value,
  onChange,
  known = [],
  groups,
  suggestions,
  texts = MULTI_PICKER_TEXTS_EN,
  className,
  ...picker
}: MultiPickerProps) {
  const box = useRef<HTMLDivElement>(null);
  const items = [...groups.flatMap((group) => group.items), ...(suggestions ?? []), ...known];
  const nameOf = (id: string) => items.find((item) => item.id === id)?.label ?? id;
  const free = (all: readonly PickerItem[]) => all.filter((item) => !value.includes(item.id));
  const left = groups.map((group) => ({ ...group, items: free(group.items) }));
  const none = picker.filter !== false && left.every((group) => group.items.length === 0);
  return (
    <div ref={box} className={["ba-multi", className].filter(Boolean).join(" ")}>
      <Picker
        {...picker}
        groups={left}
        suggestions={suggestions && free(suggestions)}
        texts={none ? { ...texts, nothing: texts.all } : texts}
        keepOpen
        onPick={(item) => {
          if (!value.includes(item.id)) onChange([...value, item.id]);
        }}
      />
      {value.length > 0 && (
        <ul className="ba-chosen" aria-label={texts.chosen}>
          {value.map((id) => (
            <li key={id}>
              <Tag
                removeLabel={texts.remove.replace("{item}", nameOf(id))}
                onRemove={() => {
                  onChange(value.filter((one) => one !== id));
                  // The ✕ is gone: the focus goes to the search.
                  box.current?.querySelector("input")?.focus();
                }}
              >
                {nameOf(id)}
              </Tag>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

/** Up to this many entries stand as check marks: all of them at a glance, in a few lines. */
const CHECKS = 8;

export interface ChecksProps {
  readonly label: string;
  readonly items: readonly { readonly id: string; readonly label: string }[];
  readonly value: readonly string[];
  readonly onChange: (value: string[]) => void;
  readonly hint?: ReactNode | undefined;
  readonly error?: ReactNode | undefined;
  readonly help?: ReactNode | undefined;
  readonly optional?: boolean | undefined;
  readonly texts?: MultiPickerProps["texts"] & Partial<FieldTexts>;
  readonly className?: string | undefined;
}

/**
 * Several of a fixed list, with its label (after Ablago's HakenWahl): check marks while there are up to
 * eight, beyond that a `MultiPicker`.
 */
export function Checks({
  items,
  value,
  onChange,
  texts = MULTI_PICKER_TEXTS_EN,
  ...frame
}: ChecksProps) {
  const id = useId();
  return (
    <FieldGroup {...frame} texts={{ optional: texts.optional ?? "(optional)" }}>
      {items.length > CHECKS ? (
        <MultiPicker
          className="ba-checks__many"
          groups={[{ items }]}
          value={value}
          onChange={onChange}
          texts={{ ...texts, label: frame.label }}
        />
      ) : (
        items.map((item) => (
          <label key={item.id} className="ba-check" htmlFor={`${id}${item.id}`}>
            <input
              id={`${id}${item.id}`}
              type="checkbox"
              checked={value.includes(item.id)}
              onChange={(event) =>
                onChange(
                  event.target.checked
                    ? [...value, item.id]
                    : value.filter((one) => one !== item.id),
                )
              }
            />
            <span>{item.label}</span>
          </label>
        ))
      )}
    </FieldGroup>
  );
}
