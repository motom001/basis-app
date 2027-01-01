import type { MouseEvent, ReactNode } from "react";
import { RowCheck, type Selection } from "./selection.js";

/**
 * Table (after Ablago's Tabelle, #622): each row leads to a page. Where it has little room, on a phone or in
 * a narrow column, it is a list with the first two columns.
 *
 * Rows without `href` are only to read, such as measured values. A table of them has no page behind it
 * that could show the rest, so with little room it keeps every column, each with its title.
 *
 * The link stands in the first column, for keyboard and screen readers; a click anywhere in the row follows
 * it. No sorting, no sums and no editing in the row: that is up to the page behind it.
 */
export interface TableColumn {
  readonly key: string;
  readonly title: string;
  /** Numbers and amounts stand at the end. */
  readonly end?: boolean | undefined;
}

export interface TableRow {
  readonly key: string;
  /** Where the row leads; left out when it is only to read. */
  readonly href?: string | undefined;
  /** What the row is about, for its check mark: "Floor lamp". */
  readonly name: string;
  /** What stands in each column (`TableColumn.key`); the first shows `name` when it is left out. */
  readonly cells: Readonly<Record<string, ReactNode>>;
}

export interface TableTexts {
  /** With "{name}". */
  readonly select: string;
  readonly selectAll: string;
}
export const TABLE_TEXTS_EN: TableTexts = { select: "Select {name}", selectAll: "Select all" };
export const TABLE_TEXTS_DE: TableTexts = {
  select: "{name} auswählen",
  selectAll: "Alle auswählen",
};

export interface TableProps {
  /** Name of the table for screen readers. */
  readonly label: string;
  readonly columns: readonly TableColumn[];
  readonly rows: readonly TableRow[];
  /** Instead of an empty table, such as "No devices yet". */
  readonly empty: ReactNode;
  /** Check marks to select rows: `useSelection` with the keys of the rows. */
  readonly selection?: Selection | undefined;
  /** Below the rows, such as "Show more". */
  readonly foot?: ReactNode;
  readonly texts?: TableTexts | undefined;
  readonly className?: string | undefined;
}

/** A click beside the link counts for it, with Ctrl or the like as it was. Marking text is no click. */
function follow(event: MouseEvent<HTMLElement>) {
  if ((event.target as Element).closest("a, button, input, label")) return;
  if (window.getSelection()?.toString()) return;
  const { ctrlKey, metaKey, shiftKey } = event;
  event.currentTarget.querySelector("a")?.dispatchEvent(
    new window.MouseEvent("click", {
      bubbles: true,
      cancelable: true,
      ctrlKey,
      metaKey,
      shiftKey,
    }),
  );
}

export function Table({
  label,
  columns,
  rows,
  empty,
  selection,
  foot,
  texts = TABLE_TEXTS_EN,
  className,
}: TableProps) {
  const plain = rows.every((row) => row.href === undefined);
  const look = (column: TableColumn) => (column.end ? "ba-table__end" : undefined);
  // The roles stay, also where the stylesheet turns the table into a list.
  return (
    <div className={["ba-table", className].filter(Boolean).join(" ")}>
      {rows.length === 0 ? (
        <p className="ba-table__empty">{empty}</p>
      ) : (
        <table
          role="table"
          aria-label={label}
          data-wide={columns.length > 4 ? "" : undefined}
          data-plain={plain ? "" : undefined}
        >
          <thead role="rowgroup">
            <tr role="row">
              {selection && (
                <th role="columnheader" scope="col" className="ba-table__check">
                  <RowCheck
                    label={texts.selectAll}
                    checked={selection.all}
                    partly={selection.some}
                    onChange={selection.setAll}
                  />
                </th>
              )}
              {columns.map((column) => (
                <th key={column.key} role="columnheader" scope="col" className={look(column)}>
                  {column.title}
                </th>
              ))}
            </tr>
          </thead>
          <tbody role="rowgroup">
            {rows.map((row) => (
              // oxlint-disable-next-line jsx-a11y/click-events-have-key-events, jsx-a11y/no-noninteractive-element-interactions -- the keyboard uses the link in the row
              <tr
                key={row.key}
                role="row"
                data-chosen={selection?.has(row.key) ? "" : undefined}
                data-leads={row.href === undefined ? undefined : ""}
                onClick={row.href === undefined ? undefined : follow}
              >
                {selection && (
                  <td role="cell" className="ba-table__check">
                    <RowCheck
                      label={texts.select.replace("{name}", row.name)}
                      checked={selection.has(row.key)}
                      onChange={(on, range) => selection.set(row.key, on, range)}
                    />
                  </td>
                )}
                {columns.map((column, index) => (
                  <td
                    key={column.key}
                    role="cell"
                    className={look(column)}
                    data-title={plain && index > 0 ? column.title : undefined}
                  >
                    {index === 0 && row.href !== undefined ? (
                      <a href={row.href}>{row.cells[column.key] ?? row.name}</a>
                    ) : index === 0 ? (
                      (row.cells[column.key] ?? row.name)
                    ) : (
                      row.cells[column.key]
                    )}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      )}
      {foot && <div className="ba-table__foot">{foot}</div>}
    </div>
  );
}
