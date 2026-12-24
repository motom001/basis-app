import type { HTMLAttributes } from "react";

/**
 * Count (after Ablago's Zahl, #1287): the number after an entry of a navigation. `amount` is quiet
 * grey, `waiting` bold (what waits for you; at 0 just an amount), `warning` a yellow pill, `dot`
 * a small accent dot without the number (something new, e.g. a newer version). The 0 always shows.
 * `label` is what screen readers say instead of the bare number; a dot should always bring one.
 */
export type CountKind = "amount" | "waiting" | "warning" | "dot";

type Surroundings = Omit<HTMLAttributes<HTMLSpanElement>, "children" | "className">;

export interface CountProps extends Surroundings {
  /** A number, or a short text such as "!". */
  readonly value: number | string;
  readonly kind?: CountKind;
  readonly label?: string | undefined;
  readonly locale?: string | undefined;
}

export function Count({ value, kind = "amount", label, locale, ...rest }: CountProps) {
  const shown = kind === "waiting" && value === 0 ? "amount" : kind;
  const written = typeof value === "number" ? value.toLocaleString(locale) : value;
  const text = shown === "dot" ? "" : written;
  return (
    <span {...rest} className={`ba-count ba-count--${shown}`} data-count={shown}>
      {label ? (
        <>
          {text && <span aria-hidden="true">{text}</span>}
          <span className="ba-sr">{label}</span>
        </>
      ) : (
        text
      )}
    </span>
  );
}

/**
 * Instead of a number that is still being counted (Ablago #512, #1878): "…", quiet like an amount,
 * never the old number. The dots stand still for the first second, then grow one after the other;
 * with "reduce motion" they never move. Nothing is announced; `label` is read with the entry.
 */
export function CountPending({ label, ...rest }: Surroundings & { readonly label: string }) {
  return (
    <span {...rest} className="ba-count ba-count--amount ba-count--pending" data-count="pending">
      <PendingDots label={label} />
    </span>
  );
}

/** Only the dots with their text for screen readers, for a larger number elsewhere (a tile). */
export function PendingDots({ label }: { readonly label: string }) {
  return (
    <>
      <span aria-hidden="true">
        <span className="ba-pending-dot">.</span>
        <span className="ba-pending-dot">.</span>
        <span className="ba-pending-dot">.</span>
      </span>
      <span className="ba-sr">{label}</span>
    </>
  );
}
