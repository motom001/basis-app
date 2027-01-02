/**
 * A setting that holds one entry per line, where the package knows which entries there are (#805): a button asks the
 * package, then the entries stand in a table with check marks, to search, sort and filter. What is entered but not in the list stays visible, so it can
 * be taken out; the text field stays below for typing by hand. The value is the same text as without a list.
 */
import { useId, useState, type MouseEvent, type ReactNode } from "react";
import {
  Button,
  FilterCheck,
  ListSearch,
  NoHits,
  Notice,
  RowCheck,
  Segments,
  Switch,
  SWITCH_TEXTS_DE,
  SWITCH_TEXTS_EN,
  LIST_SEARCH_TEXTS_DE,
  LIST_SEARCH_TEXTS_EN,
  Tag,
} from "@basis-app/ui";
import type { Texts } from "../texts/texts.js";
import type { LookupResult } from "./packages.js";

type Entry = LookupResult["entries"][number];

/** The entries of a value: one per line; commas and semicolons part them too. */
export const lookupLines = (value: string): string[] =>
  value
    .split(/[\r\n,;]+/u)
    .map((x) => x.trim())
    .filter(Boolean);

const plain = (x: string) => {
  let end = x.trim().toLowerCase();
  while (end.endsWith("/")) end = end.slice(0, -1);
  return end;
};
type Column = NonNullable<LookupResult["columns"]>[number];

interface Row {
  readonly value: string;
  readonly also?: string | undefined;
  readonly cells: readonly string[];
  /** Entered by hand, and the list does not know it. */
  readonly other?: true;
}

/** Up to so many short values stand side by side as a filter; more go into a select. */
const SEGMENTS_MAX = 3;
const tagsOf = (cell: string) =>
  cell
    .split(",")
    .map((x) => x.trim())
    .filter(Boolean);
const valuesOf = (column: Column, cell: string) =>
  column.tags ? tagsOf(cell) : cell ? [cell] : [];

export function LookupField({
  id,
  labelId,
  value,
  all,
  allValue = "",
  texts,
  load,
  onChange,
  ...field
}: {
  readonly id: string;
  /** The label of the setting; it names the table. */
  readonly labelId: string;
  readonly value: string;
  /** How the package calls "everything", when the setting can say it: a switch above the table. */
  readonly all?: string | undefined;
  /** The line that means everything; empty when the empty value does. */
  readonly allValue?: string | undefined;
  readonly texts: Texts;
  readonly load: () => Promise<LookupResult>;
  readonly onChange: (value: string) => void;
  readonly required?: boolean;
  readonly "aria-describedby"?: string;
  readonly "aria-invalid"?: boolean;
}) {
  const t = texts.t;
  const de = texts.language.startsWith("de");
  const [list, setList] = useState<LookupResult | null>(null);
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  // Switched off with nothing chosen yet; where the empty value means everything, it alone cannot say it. What was
  // chosen comes back when the switch goes off again.
  const [choosing, setChoosing] = useState(false);
  const [before, setBefore] = useState("");
  const ask = async () => {
    setBusy(true);
    setProblem(null);
    try {
      const next = await load();
      if (next.ok) setList(next);
      else setProblem((de && next.errorDe) || next.error || "");
    } catch (e) {
      setProblem((e as Error).message);
    } finally {
      setBusy(false);
    }
  };
  const lines = lookupLines(value);
  const every = !!all && (allValue ? lines.includes(allValue) : lines.length === 0 && !choosing);
  const toggle = all && (
    <div className="ba-pk-lookup__every">
      <Switch
        checked={every}
        label={all}
        texts={de ? SWITCH_TEXTS_DE : SWITCH_TEXTS_EN}
        hint={
          every
            ? list && !list.more
              ? t("workbench.packages.lookup.every-count", {
                  count: list.entries.length.toLocaleString(texts.language),
                })
              : t("workbench.packages.lookup.every")
            : !allValue && lines.length === 0
              ? t("workbench.packages.lookup.still-all")
              : t("workbench.packages.lookup.only")
        }
        onChange={(on) => {
          setChoosing(!on);
          if (on) {
            setBefore(value);
            onChange(allValue);
            return;
          }
          onChange(before || lines.filter((line) => line !== allValue).join("\n"));
          if (!list) void ask();
        }}
      />
    </div>
  );
  if (every) return <div className="ba-pk-lookup">{toggle}</div>;
  const text = (
    <textarea
      {...field}
      id={id}
      rows={4}
      value={value}
      onChange={(e) => {
        setChoosing(true);
        onChange(e.currentTarget.value);
      }}
    />
  );
  const button = (
    <Button small busy={busy} onClick={() => void ask()}>
      {t(list ? "workbench.packages.lookup.again" : "workbench.packages.lookup.load")}
    </Button>
  );
  const failed = problem !== null && (
    <Notice tone="bad">{t("workbench.packages.lookup.failed", { error: problem })}</Notice>
  );
  if (!list)
    return (
      <div className="ba-pk-lookup">
        {toggle}
        {text}
        <span>{button}</span>
        {failed}
      </div>
    );
  const hint = (de && list.hintDe) || list.hint;
  return (
    <div className="ba-pk-lookup">
      {toggle}
      <LookupTable
        labelId={labelId}
        list={list}
        lines={lines}
        texts={texts}
        onChange={(next) => {
          // The last one taken out: the table stays open.
          setChoosing(true);
          onChange(next.join("\n"));
        }}
        button={button}
      />
      {list.more && <small>{t("workbench.packages.lookup.more")}</small>}
      {hint && <small className="ba-pk__quiet">{hint}</small>}
      {failed}
      <details>
        <summary>{t("workbench.packages.lookup.by-hand")}</summary>
        {text}
      </details>
    </div>
  );
}

function LookupTable({
  labelId,
  list,
  lines,
  texts,
  onChange,
  button,
}: {
  readonly labelId: string;
  readonly list: LookupResult;
  readonly lines: readonly string[];
  readonly texts: Texts;
  readonly onChange: (lines: string[]) => void;
  readonly button: ReactNode;
}) {
  const t = texts.t;
  const de = texts.language.startsWith("de");
  const ids = useId();
  const searchTexts = de ? LIST_SEARCH_TEXTS_DE : LIST_SEARCH_TEXTS_EN;
  const noteOf = (e: Entry) => (de && e.noteDe) || e.note || "";
  const columns: readonly Column[] = list.columns ?? [
    { name: t("workbench.packages.lookup.entry") },
    ...(list.entries.some(noteOf) ? [{ name: t("workbench.packages.lookup.note") }] : []),
  ];
  const nameOf = (c: Column) => (de && c.nameDe) || c.name;
  const [query, setQuery] = useState("");
  const [filters, setFilters] = useState<Readonly<Record<number, string>>>({});
  const [onlyChosen, setOnlyChosen] = useState(false);
  // At first by what belongs together, such as the domain of a record.
  const [sort, setSort] = useState(() => ({
    by: Math.max(
      0,
      columns.findIndex((c) => c.filter && !c.tags),
    ),
    down: false,
  }));

  const entries: readonly Row[] = list.entries.map((e) => ({
    value: e.value,
    also: e.also,
    cells: list.columns
      ? (de && e.cellsDe) || e.cells || [e.value, ...columns.slice(1).map(() => "")]
      : [e.value, noteOf(e)].slice(0, columns.length),
  }));
  const known = new Set(
    entries.flatMap((e) => [plain(e.value), ...(e.also ? [plain(e.also)] : [])]),
  );
  const entered = new Set(lines.map(plain));
  const isChosen = (row: Row) =>
    entered.has(plain(row.value)) || (!!row.also && entered.has(plain(row.also)));
  const others: readonly Row[] = [...new Set(lines.filter((line) => !known.has(plain(line))))].map(
    (line) => ({
      value: line,
      cells: [line, ...columns.slice(1).map(() => "")],
      other: true,
    }),
  );

  const words = query.toLowerCase().split(/\s+/u).filter(Boolean);
  const active = words.length > 0 || onlyChosen || Object.values(filters).some(Boolean);
  const fits = (row: Row) => {
    const all = [row.value, ...row.cells].join(" ").toLowerCase();
    return (
      words.every((w) => all.includes(w)) &&
      (!onlyChosen || isChosen(row)) &&
      columns.every((c, i) => !filters[i] || valuesOf(c, row.cells[i] ?? "").includes(filters[i]))
    );
  };
  const compare = new Intl.Collator(texts.language, { numeric: true }).compare;
  // What the list does not know stands on top, whatever it is sorted by: it is there to be looked at.
  const shown = [
    ...others.filter(fits),
    ...entries
      .filter(fits)
      .sort(
        (a, b) => (sort.down ? -1 : 1) * compare(a.cells[sort.by] ?? "", b.cells[sort.by] ?? ""),
      ),
  ];
  const ticked = shown.filter(isChosen).length;
  const free = shown.filter((row) => !isChosen(row));
  const full = list.max !== undefined && lines.length >= list.max;
  const roomForAll = list.max === undefined || lines.length + free.length <= list.max;
  const without = (rows: readonly Row[]) => {
    const gone = new Set(rows.flatMap((r) => [plain(r.value), ...(r.also ? [plain(r.also)] : [])]));
    return lines.filter((line) => !gone.has(plain(line)));
  };
  const flip = (row: Row) => {
    if (isChosen(row)) onChange(without([row]));
    else if (!full) onChange([...lines, row.value]);
  };
  const onRow = (event: MouseEvent, row: Row) => {
    // The check mark counts for itself, and marking text is no click.
    if ((event.target as Element).closest("label, button, a")) return;
    if (window.getSelection()?.toString()) return;
    flip(row);
  };
  const number = (n: number) => n.toLocaleString(texts.language);

  if (entries.length === 0 && others.length === 0)
    return (
      <>
        <p className="ba-pk__quiet">{t("workbench.packages.lookup.none")}</p>
        <span>{button}</span>
      </>
    );
  return (
    <>
      <ListSearch
        label={t("workbench.packages.lookup.search")}
        value={query}
        onChange={setQuery}
        count={shown.length}
        active={active}
        total={t("workbench.packages.lookup.total", { count: number(entries.length) })}
        texts={searchTexts}
        filters={
          <>
            {columns.map((c, i) => {
              if (!c.filter) return null;
              const values = [
                ...new Set(entries.flatMap((row) => valuesOf(c, row.cells[i] ?? ""))),
              ].sort(compare);
              if (values.length < 2) return null;
              const now = filters[i] ?? "";
              const choose = (next: string) => setFilters({ ...filters, [i]: next });
              return c.tags && values.length <= SEGMENTS_MAX ? (
                <Segments
                  // oxlint-disable-next-line react/no-array-index-key -- a column is its place
                  key={i}
                  label={nameOf(c)}
                  value={now || "*"}
                  onChange={(v: string) => choose(v === "*" ? "" : v)}
                  choices={[
                    { value: "*", label: t("workbench.packages.lookup.filter-all") },
                    ...values.map((v) => ({ value: v, label: v })),
                  ]}
                />
              ) : (
                <select
                  // oxlint-disable-next-line react/no-array-index-key -- a column is its place
                  key={i}
                  aria-label={nameOf(c)}
                  value={now}
                  onChange={(e) => choose(e.currentTarget.value)}
                >
                  <option value="">
                    {t("workbench.packages.lookup.filter-any", { name: nameOf(c) })}
                  </option>
                  {values.map((v) => (
                    <option key={v}>{v}</option>
                  ))}
                </select>
              );
            })}
            <FilterCheck checked={onlyChosen} onChange={setOnlyChosen}>
              {t("workbench.packages.lookup.only-chosen")}
            </FilterCheck>
          </>
        }
      />
      {shown.length === 0 ? (
        <NoHits
          texts={searchTexts}
          onReset={() => {
            setQuery("");
            setFilters({});
            setOnlyChosen(false);
          }}
        />
      ) : (
        <div className="ba-table ba-pk-lookup__table">
          <table role="table" aria-labelledby={labelId}>
            <thead role="rowgroup">
              <tr role="row">
                <th role="columnheader" scope="col" className="ba-table__check">
                  <RowCheck
                    label={t("workbench.packages.lookup.tick-shown")}
                    checked={free.length === 0}
                    partly={ticked > 0}
                    disabled={free.length > 0 && !roomForAll}
                    onChange={() =>
                      onChange(
                        free.length > 0 ? [...lines, ...free.map((r) => r.value)] : without(shown),
                      )
                    }
                  />
                </th>
                <th className="ba-pk-lookup__sort-small">
                  <select
                    id={`${ids}-sort`}
                    aria-label={t("workbench.packages.lookup.sort")}
                    value={sort.by}
                    onChange={(e) => setSort({ by: Number(e.currentTarget.value), down: false })}
                  >
                    {columns.map((c, i) => (
                      // oxlint-disable-next-line react/no-array-index-key -- a column is its place
                      <option key={i} value={i}>
                        {t("workbench.packages.lookup.sorted-by", { name: nameOf(c) })}
                      </option>
                    ))}
                  </select>
                </th>
                {columns.map((c, i) => {
                  const on = sort.by === i;
                  return (
                    <th
                      // oxlint-disable-next-line react/no-array-index-key -- a column is its place
                      key={i}
                      role="columnheader"
                      scope="col"
                      aria-sort={on ? (sort.down ? "descending" : "ascending") : undefined}
                    >
                      <button
                        type="button"
                        className="ba-pk-lookup__sort"
                        onClick={() => setSort({ by: i, down: on && !sort.down })}
                      >
                        {nameOf(c)}{" "}
                        <span aria-hidden="true">{on ? (sort.down ? "↓" : "↑") : "↕"}</span>
                      </button>
                    </th>
                  );
                })}
              </tr>
            </thead>
            <tbody role="rowgroup">
              {shown.map((row) => {
                const on = isChosen(row);
                return (
                  // oxlint-disable-next-line jsx-a11y/click-events-have-key-events, jsx-a11y/no-noninteractive-element-interactions -- the keyboard uses the check mark in the row
                  <tr
                    key={row.value}
                    role="row"
                    data-chosen={on ? "" : undefined}
                    onClick={(event) => onRow(event, row)}
                  >
                    <td role="cell" className="ba-table__check">
                      <RowCheck
                        label={t("workbench.packages.lookup.tick", { name: row.value })}
                        checked={on}
                        disabled={!on && full}
                        onChange={() => flip(row)}
                      />
                    </td>
                    {columns.map((c, i) => {
                      const cell = row.cells[i] ?? "";
                      const part =
                        i === 0 ? "name" : c.tags ? "tags" : c.filter ? "filter" : "more";
                      return (
                        // oxlint-disable-next-line react/no-array-index-key -- a column is its place
                        <td key={i} role="cell" data-part={part}>
                          {c.tags && cell ? (
                            <span className="ba-pk-lookup__tags">
                              {tagsOf(cell).map((tag) => (
                                <Tag key={tag}>{tag}</Tag>
                              ))}
                            </span>
                          ) : (
                            cell
                          )}
                          {i === 0 && row.other && (
                            <>
                              {" "}
                              <Tag tone="warn">{t("workbench.packages.lookup.other")}</Tag>
                            </>
                          )}
                        </td>
                      );
                    })}
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
      <div className="ba-pk-lookup__foot">
        <strong role="status">
          {t("workbench.packages.lookup.chosen", { count: number(lines.length) })}
        </strong>
        <Button small disabled={lines.length === 0} onClick={() => onChange([])}>
          {t("workbench.packages.lookup.clear")}
        </Button>
        {button}
      </div>
      {full && (
        <small className="ba-pk-bad">
          {t("workbench.packages.lookup.max", { max: String(list.max) })}
        </small>
      )}
    </>
  );
}
