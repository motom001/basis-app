import type { ReactNode } from "react";

/**
 * Facts: the label–value table at the top of a chosen item (Ablago: Installed, Updated, Source,
 * Licence, Author, More). Labels quiet on the left, values beside them; rows without a value are
 * left out. Narrow, the value goes under its label.
 */
export interface Fact {
  readonly label: string;
  readonly value: ReactNode;
}

export function Facts({
  rows,
  framed = true,
}: {
  readonly rows: readonly Fact[];
  readonly framed?: boolean;
}) {
  const shown = rows.filter(
    (row) => row.value !== undefined && row.value !== null && row.value !== "",
  );
  return (
    <dl className={framed ? "ba-facts ba-facts--framed" : "ba-facts"}>
      {shown.map((row) => (
        <div className="ba-facts__row" key={row.label}>
          <dt>{row.label}</dt>
          <dd>{row.value}</dd>
        </div>
      ))}
    </dl>
  );
}
