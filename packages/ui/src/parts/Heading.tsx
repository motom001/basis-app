import type { ReactNode } from "react";

/** The head of a column: an over-line in small capitals (e.g. "PACKAGE"), the title, a lead text. */
export function ColumnHead({
  over,
  title,
  aside,
  lead,
  id,
}: {
  readonly over?: ReactNode;
  readonly title: ReactNode;
  /** Quiet text after the title, e.g. the id "· app.ablago". */
  readonly aside?: ReactNode;
  readonly lead?: ReactNode;
  readonly id?: string;
}) {
  return (
    <header className="ba-head">
      {over && <p className="ba-head__over">{over}</p>}
      <h1 id={id}>
        {title}
        {aside !== undefined && <span className="ba-head__aside"> · {aside}</span>}
      </h1>
      {lead && <p className="ba-head__lead">{lead}</p>}
    </header>
  );
}

/**
 * The head of a list column, as in Ablago's "Users" (#172): the title with a compact action on the
 * same line ("+ User"), a short lead below. Search and filters follow under it.
 */
export function ListHead({
  title,
  action,
  lead,
  id,
}: {
  readonly title: ReactNode;
  readonly action?: ReactNode;
  readonly lead?: ReactNode;
  readonly id?: string;
}) {
  return (
    <header className="ba-list-head">
      <div className="ba-list-head__row">
        <h2 id={id}>{title}</h2>
        {action}
      </div>
      {lead && <p className="ba-list-head__lead">{lead}</p>}
    </header>
  );
}

/** A section title in small capitals ("INSTALLED") with an action on the right ("Update all (5)"). */
export function SectionTitle({
  id,
  children,
  action,
}: {
  readonly id?: string;
  readonly children: ReactNode;
  readonly action?: ReactNode;
}) {
  return (
    <div className="ba-section-title">
      <h2 id={id}>{children}</h2>
      {action}
    </div>
  );
}

/** A row of buttons that wraps. */
export function ButtonRow({ children }: { readonly children: ReactNode }) {
  return <div className="ba-button-row">{children}</div>;
}

/** A quiet card with a frame around a group of things on the right (Facts, "What comes with it"). */
export function Card({
  children,
  label,
}: {
  readonly children: ReactNode;
  readonly label?: string;
}) {
  return (
    <section className="ba-card" aria-label={label}>
      {children}
    </section>
  );
}
