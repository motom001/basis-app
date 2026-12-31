import type { ReactNode } from "react";
import { PendingDots } from "../parts/Count.js";
import { Icon } from "../parts/Icon.js";

/**
 * Tile (after Ablago's Kachel, #622): a way to somewhere with a number, on a start page or an overview. The
 * whole tile is one link. On a phone the tiles are rows, with the number at the end.
 */
export interface TileProps {
  readonly href: string;
  readonly title: ReactNode;
  /** A number, a short text such as a date, or null while it is counted. */
  readonly value: number | string | null;
  /** Writes the number the way the language does. */
  readonly locale?: string | undefined;
  /** Instead of a 0, such as "Nothing to do". */
  readonly empty?: string | undefined;
  /** Nothing means done, not missing: green with a check mark. */
  readonly emptyIsGood?: boolean | undefined;
  /** A quiet line below, such as "in 4 rooms". */
  readonly sub?: ReactNode;
  /** What needs attention, such as a tag "2 offline". */
  readonly extra?: ReactNode;
  /** Text for screen readers while it is counted. */
  readonly pendingText?: string | undefined;
}

export function Tile({
  href,
  title,
  value,
  locale,
  empty,
  emptyIsGood,
  sub,
  extra,
  pendingText = "…",
}: TileProps) {
  const nothing = value === 0 && empty !== undefined;
  return (
    <a href={href} className="ba-tile">
      <span className="ba-tile__title">{title}</span>
      {nothing ? (
        <span className={`ba-tile__empty${emptyIsGood ? " ba-tile__empty--good" : ""}`}>
          {emptyIsGood && <Icon name="check" />}
          {empty}
        </span>
      ) : (
        <span className="ba-tile__value">
          {value === null ? (
            <PendingDots label={pendingText} />
          ) : typeof value === "number" ? (
            value.toLocaleString(locale)
          ) : (
            value
          )}
        </span>
      )}
      {sub && !nothing && <span className="ba-tile__sub">{sub}</span>}
      {extra && <span className="ba-tile__sub">{extra}</span>}
    </a>
  );
}

export function Tiles({ children }: { readonly children: ReactNode }) {
  return <div className="ba-tiles">{children}</div>;
}
