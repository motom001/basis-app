import type { HTMLAttributes, ReactNode } from "react";

/**
 * Tag (after Ablago's Etikett, #1289): a plain mark such as a kind, a state or a new version.
 * Small type, at most a soft fill, never a border and never clickable: a border means "button".
 * A chosen entry brings `onRemove`: a small ✕ inside, the only part that can be pressed.
 */
export type Tone = "muted" | "info" | "good" | "warn" | "bad";

export interface TagProps extends Omit<HTMLAttributes<HTMLSpanElement>, "children" | "className"> {
  readonly tone?: Tone;
  /** A coloured dot before the text (a traffic light). */
  readonly dot?: boolean | undefined;
  readonly small?: boolean | undefined;
  /** For spacing and wrapping in the surroundings, never for colour or a border. */
  readonly className?: string | undefined;
  readonly onRemove?: (() => void) | undefined;
  /** Name of the ✕ for screen readers and as its tooltip, e.g. "Remove Car". */
  readonly removeLabel?: string | undefined;
  readonly children?: ReactNode;
}

export function Tag({
  tone = "muted",
  dot,
  small,
  className,
  onRemove,
  removeLabel,
  children,
  ...rest
}: TagProps) {
  const classes = [
    "ba-tag",
    `ba-tag--${tone}`,
    dot ? "ba-tag--dot" : "",
    small ? "ba-tag--small" : "",
    onRemove ? "ba-tag--removable" : "",
    className,
  ]
    .filter(Boolean)
    .join(" ");
  return (
    <span {...rest} className={classes} data-tag={tone}>
      {onRemove ? <span className="ba-tag__text">{children}</span> : children}
      {onRemove && (
        <button
          type="button"
          className="ba-tag__remove"
          aria-label={removeLabel}
          title={removeLabel}
          onClick={onRemove}
        >
          <svg viewBox="0 0 24 24" width="1em" height="1em" aria-hidden="true" focusable="false">
            <path
              d="M18 6 6 18M6 6l12 12"
              stroke="currentColor"
              strokeWidth="2"
              strokeLinecap="round"
            />
          </svg>
        </button>
      )}
    </span>
  );
}
