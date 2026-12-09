import type { ReactNode } from "react";

/**
 * Disclosure (after Ablago's Aufklapper, #1270): the head of a section that opens and closes it,
 * e.g. "Expert mode". Arrow, `aria-expanded` and `aria-controls` come with it; the content stands
 * below, at the caller. `framed` draws the quiet frame Ablago uses for the expert mode.
 */
export function Disclosure({
  open,
  onToggle,
  controls,
  hint,
  framed,
  children,
}: {
  readonly open: boolean;
  readonly onToggle: () => void;
  /** Id of the content it shows. */
  readonly controls?: string;
  /** Quiet text after the title, e.g. "More sources, upload a package". */
  readonly hint?: ReactNode;
  readonly framed?: boolean;
  readonly children: ReactNode;
}) {
  return (
    <button
      type="button"
      className={framed ? "ba-disclosure ba-disclosure--framed" : "ba-disclosure"}
      aria-expanded={open}
      aria-controls={controls}
      onClick={onToggle}
    >
      <svg
        className="ba-disclosure__arrow"
        viewBox="0 0 16 16"
        width="12"
        height="12"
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
