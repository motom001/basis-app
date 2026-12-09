import type { ReactNode } from "react";

/**
 * Tag (after Ablago's Etikett, #1289): a plain mark such as a kind, a state or a new version.
 * Small type, at most a soft fill, never a border and never clickable: a border means "button".
 */
export type Tone = "muted" | "info" | "good" | "warn" | "bad";

export function Tag({
  tone = "muted",
  dot,
  small,
  title,
  children,
}: {
  readonly tone?: Tone;
  /** A coloured dot before the text (a traffic light). */
  readonly dot?: boolean;
  readonly small?: boolean;
  readonly title?: string;
  readonly children: ReactNode;
}) {
  const classes = [
    "ba-tag",
    `ba-tag--${tone}`,
    dot ? "ba-tag--dot" : "",
    small ? "ba-tag--small" : "",
  ]
    .filter(Boolean)
    .join(" ");
  return (
    <span className={classes} title={title} data-tag={tone}>
      {children}
    </span>
  );
}
