/**
 * Count (after Ablago's Zahl, #1287): the number after an entry of a navigation. `amount` is quiet
 * grey, `waiting` bold (what waits for you; at 0 just an amount), `warning` a yellow pill. The 0
 * always shows. `label` is what screen readers say instead of the bare number.
 */
export type CountKind = "amount" | "waiting" | "warning";

export function Count({
  value,
  kind = "amount",
  label,
  locale,
}: {
  readonly value: number;
  readonly kind?: CountKind;
  readonly label?: string;
  readonly locale?: string;
}) {
  const shown = kind === "waiting" && value === 0 ? "amount" : kind;
  const text = value.toLocaleString(locale);
  return (
    <span className={`ba-count ba-count--${shown}`} data-count={shown}>
      {label ? (
        <>
          <span aria-hidden="true">{text}</span>
          <span className="ba-sr">{label}</span>
        </>
      ) : (
        text
      )}
    </span>
  );
}
