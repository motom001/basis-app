import { useRef, type KeyboardEvent, type ReactNode } from "react";
import { tabForKey } from "../parts/Tabs.js";

/**
 * Segments (after Ablago's Umschalter, #620): two to four equal choices side by side, exactly one is on, such
 * as "List · Month · Year". It changes how the same thing is shown or entered; for several contents take
 * `Tabs`.
 *
 * For screen readers a group of radio buttons: Tab reaches the chosen one, the arrows choose the next.
 */
export interface Segment<T extends string> {
  readonly value: T;
  readonly label: ReactNode;
  /** After the label, such as a tag "Recommended". */
  readonly extra?: ReactNode | undefined;
  /** Cannot be chosen; the arrows skip it. Say why next to it. */
  readonly disabled?: boolean | undefined;
}

export interface SegmentsProps<T extends string> {
  /** Empty while nothing is chosen. */
  readonly value: T | "";
  readonly onChange: (value: NoInfer<T>) => void;
  readonly choices: readonly Segment<NoInfer<T>>[];
  /** Name of the group for screen readers. Not needed inside a `Field`. */
  readonly label?: string | undefined;
  /** The main question of a page: as tall as a field, long choices wrap. */
  readonly large?: boolean | undefined;
  /** Long choices: below each other on a phone. */
  readonly stack?: boolean | undefined;
  readonly id?: string | undefined;
  readonly "aria-labelledby"?: string | undefined;
  readonly "aria-describedby"?: string | undefined;
  readonly "aria-invalid"?: boolean | undefined;
  readonly className?: string | undefined;
}

export function Segments<T extends string>({
  value,
  onChange,
  choices,
  label,
  large,
  stack,
  className,
  ...link
}: SegmentsProps<T>) {
  const box = useRef<HTMLDivElement>(null);
  const chosen = choices.findIndex((choice) => choice.value === value);
  // Without a choice the first one that can be chosen takes the focus.
  const stop = chosen >= 0 ? chosen : choices.findIndex((choice) => !choice.disabled);

  const keys = (event: KeyboardEvent) => {
    const free = choices.flatMap(({ disabled }, index) =>
      disabled && index !== stop ? [] : [index],
    );
    const to = free[tabForKey(event.key, free.indexOf(stop), free.length)] ?? -1;
    const next = choices[to];
    if (!next) return;
    event.preventDefault();
    onChange(next.value);
    box.current?.querySelectorAll<HTMLElement>("[role=radio]")[to]?.focus();
  };

  return (
    <div
      {...link}
      ref={box}
      role="radiogroup"
      aria-label={link["aria-labelledby"] ? undefined : label}
      className={[
        "ba-segments",
        large && "ba-segments--large",
        stack && "ba-segments--stack",
        className,
      ]
        .filter(Boolean)
        .join(" ")}
      onKeyDown={keys}
    >
      {choices.map((choice, index) => (
        <button
          key={choice.value}
          type="button"
          role="radio"
          className="ba-segments__one"
          aria-checked={index === chosen}
          disabled={choice.disabled && index !== chosen}
          tabIndex={index === stop ? 0 : -1}
          onClick={() => {
            if (index !== chosen) onChange(choice.value);
          }}
        >
          <span
            className="ba-segments__text"
            data-text={typeof choice.label === "string" ? choice.label : undefined}
          >
            {choice.label}
          </span>
          {choice.extra && <> {choice.extra}</>}
        </button>
      ))}
    </div>
  );
}
