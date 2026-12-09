import type { ReactNode } from "react";

/**
 * ListEntry (after Ablago's `.eintrag.werk`): one line of the list in the middle column. The name
 * in bold, an id or kind after " · " quiet, a tag after it (e.g. a new version), and a quiet line
 * below. The chosen entry has a soft accent fill and a bar on the left (`aria-current`).
 */
export function ListEntry({
  title,
  id,
  tag,
  sub,
  current,
  href,
  onSelect,
}: {
  readonly title: ReactNode;
  readonly id?: ReactNode;
  readonly tag?: ReactNode;
  readonly sub?: ReactNode;
  readonly current?: boolean;
  /** A link (keeps the address); otherwise a button calling `onSelect`. */
  readonly href?: string;
  readonly onSelect?: () => void;
}) {
  const content = (
    <>
      <span className="ba-entry__head">
        <span className="ba-entry__title">{title}</span>
        {id !== undefined && <span className="ba-entry__id"> · {id}</span>}
        {tag}
      </span>
      {sub !== undefined && <span className="ba-entry__sub">{sub}</span>}
    </>
  );
  const className = current ? "ba-entry ba-entry--current" : "ba-entry";
  return (
    <li>
      {href ? (
        <a
          className={className}
          href={href}
          aria-current={current ? "page" : undefined}
          onClick={onSelect}
        >
          {content}
        </a>
      ) : (
        <button
          type="button"
          className={className}
          aria-current={current ? "true" : undefined}
          onClick={onSelect}
        >
          {content}
        </button>
      )}
    </li>
  );
}

/** The list around entries: no bullets, entries reach to the column's edges. */
export function EntryList({
  label,
  children,
}: {
  readonly label?: string;
  readonly children: ReactNode;
}) {
  return (
    <ul className="ba-entries" aria-label={label}>
      {children}
    </ul>
  );
}
