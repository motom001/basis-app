import type { ButtonHTMLAttributes, ReactNode } from "react";

/**
 * Disclosure (after Ablago's Aufklapper, #1270): the head of a section that opens and closes it,
 * e.g. "Expert mode". Arrow, `aria-expanded` and `aria-controls` come with it; the content stands
 * below, at the caller. `framed` draws the quiet frame Ablago uses for the expert mode.
 * `shape="row"` is a quiet row of a list instead of a head, e.g. an entry of a log.
 */
export interface DisclosureProps extends Omit<
  ButtonHTMLAttributes<HTMLButtonElement>,
  "type" | "onClick" | "aria-expanded" | "aria-controls" | "className" | "children"
> {
  readonly open: boolean;
  readonly onToggle: () => void;
  /** Id of the content it shows. */
  readonly controls?: string | undefined;
  /** Quiet text after the title, e.g. "More sources, upload a package". */
  readonly hint?: ReactNode;
  readonly shape?: "head" | "row" | undefined;
  readonly framed?: boolean | undefined;
  /** For the place in its surroundings, never for colour or a border. */
  readonly className?: string | undefined;
  readonly children: ReactNode;
}

export function Disclosure({
  open,
  onToggle,
  controls,
  hint,
  shape = "head",
  framed,
  className,
  children,
  ...rest
}: DisclosureProps) {
  const classes = [
    "ba-disclosure",
    shape === "row" ? "ba-disclosure--row" : "",
    framed ? "ba-disclosure--framed" : "",
    className,
  ]
    .filter(Boolean)
    .join(" ");
  return (
    <button
      {...rest}
      type="button"
      className={classes}
      aria-expanded={open}
      aria-controls={controls}
      onClick={onToggle}
    >
      <svg
        className="ba-disclosure__arrow"
        viewBox="0 0 16 16"
        aria-hidden="true"
        focusable="false"
      >
        <path
          d={open ? "M3.5 6 8 10.5 12.5 6" : "M6 3.5 10.5 8 6 12.5"}
          fill="none"
          stroke="currentColor"
          strokeWidth="1.75"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      </svg>
      <span className="ba-disclosure__title">{children}</span>
      {hint && <span className="ba-disclosure__hint">{hint}</span>}
    </button>
  );
}
