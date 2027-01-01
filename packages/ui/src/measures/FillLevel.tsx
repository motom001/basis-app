import type { ReactNode } from "react";

/**
 * Fill level (after Ablago's Platzbalken in System health, #723): how full something is, as a bar with marks
 * for the warning and the limit. A folder, a water tank, a monthly budget: the app says what it is.
 *
 * Colour never stands alone: `state` says the same in a word, and the numbers stand below the bar.
 */
export interface FillMark {
  /** Where on the bar, from 0 to 1. */
  readonly at: number;
  readonly tone: "warn" | "bad";
  /** What it means: "Warning from 90 %". */
  readonly label: string;
}

export interface FillLevelProps {
  readonly name: string;
  /** Beside the name, quieter: a path, a place. */
  readonly detail?: ReactNode;
  /** How full, from 0 to 1; `null` when it cannot be measured. */
  readonly share: number | null;
  /** How full in words, for screen readers: "49 % used". */
  readonly shareText: string;
  /** Colour of the filled part; without it the accent colour, which judges nothing. */
  readonly tone?: "good" | "warn" | "bad" | undefined;
  /** The state as a word, usually a `Tag`. */
  readonly state?: ReactNode;
  readonly marks?: readonly FillMark[] | undefined;
  /** Below the bar: the numbers, or why there are none. */
  readonly children?: ReactNode;
  readonly className?: string | undefined;
}

const percent = (share: number) => Math.min(100, Math.max(0, share * 100));

export function FillLevel({
  name,
  detail,
  share,
  shareText,
  tone,
  state,
  marks = [],
  children,
  className,
}: FillLevelProps) {
  return (
    <div className={["ba-fill", className].filter(Boolean).join(" ")}>
      <div className="ba-fill__head">
        <span className="ba-fill__name">
          <strong>{name}</strong>
          {detail && <span> {detail}</span>}
        </span>
        {state && <span className="ba-fill__state">{state}</span>}
      </div>
      {share !== null && (
        <div
          className="ba-fill__bar"
          data-tone={tone}
          role="meter"
          aria-label={name}
          aria-valuemin={0}
          aria-valuemax={100}
          aria-valuenow={Math.round(percent(share))}
          aria-valuetext={[shareText, ...marks.map((mark) => mark.label)].join(", ")}
        >
          <span style={{ width: `${String(percent(share))}%` }} />
          {marks.map((mark) => (
            <i
              key={mark.label}
              data-tone={mark.tone}
              style={{ insetInlineStart: `${String(percent(mark.at))}%` }}
              title={mark.label}
            />
          ))}
        </div>
      )}
      {children && <div className="ba-fill__more">{children}</div>}
    </div>
  );
}
