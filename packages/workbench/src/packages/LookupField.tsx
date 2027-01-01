/**
 * A setting that holds one entry per line, where the package knows which entries there are (#805): a button asks the
 * package, then each entry stands there with a check mark. What is entered but not in the list stays visible, so it can
 * be taken out; the text field stays below for typing by hand. The value is the same text as without a list.
 */
import { useId, useState } from "react";
import { Button, Notice, SearchField } from "@basis-app/ui";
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
const isEntry = (e: Entry, line: string) =>
  plain(e.value) === plain(line) || (!!e.also && plain(e.also) === plain(line));

export function LookupField({
  id,
  labelId,
  value,
  all,
  texts,
  load,
  onChange,
  ...field
}: {
  readonly id: string;
  /** The label of the setting; it names the group of check marks. */
  readonly labelId: string;
  readonly value: string;
  /** What an empty value means, when that is everything: the form then offers it as a choice of its own. */
  readonly all?: string | undefined;
  readonly texts: Texts;
  readonly load: () => Promise<LookupResult>;
  readonly onChange: (value: string) => void;
  readonly required?: boolean;
  readonly "aria-describedby"?: string;
  readonly "aria-invalid"?: boolean;
}) {
  const t = texts.t;
  const de = texts.language.startsWith("de");
  const ids = useId();
  const [list, setList] = useState<LookupResult | null>(null);
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const [query, setQuery] = useState("");
  // "Only chosen ones" with nothing chosen yet; the value alone cannot say it. What was chosen comes back after a look
  // at "all".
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
    <span>
      <Button small busy={busy} onClick={() => void ask()}>
        {t(list ? "workbench.packages.lookup.again" : "workbench.packages.lookup.load")}
      </Button>
    </span>
  );
  const failed = problem !== null && (
    <Notice tone="bad">{t("workbench.packages.lookup.failed", { error: problem })}</Notice>
  );
  const some = lines.length > 0 || choosing;
  const choice = all && (
    <div className="ba-pk-lookup__choice" role="radiogroup" aria-labelledby={labelId}>
      <label>
        <input
          type="radio"
          name={`${ids}-all`}
          checked={!some}
          onChange={() => {
            setBefore(value);
            setChoosing(false);
            onChange("");
          }}
        />
        <span>{all}</span>
      </label>
      <label>
        <input
          type="radio"
          name={`${ids}-all`}
          checked={some}
          onChange={() => {
            setChoosing(true);
            if (before) onChange(before);
            if (!list) void ask();
          }}
        />
        <span>{t("workbench.packages.lookup.some")}</span>
      </label>
      {some && lines.length === 0 && (
        <small className="ba-pk__quiet">{t("workbench.packages.lookup.still-all")}</small>
      )}
    </div>
  );
  if (all && !some) return <div className="ba-pk-lookup">{choice}</div>;
  if (!list)
    return (
      <div className="ba-pk-lookup">
        {choice}
        {text}
        {button}
        {failed}
      </div>
    );
  const others = lines.filter((line) => !list.entries.some((e) => isEntry(e, line)));
  const rows: Entry[] = [
    ...others.map((line) => ({ value: line, note: t("workbench.packages.lookup.other") })),
    ...list.entries,
  ];
  const noteOf = (e: Entry) => (de && e.noteDe) || e.note || "";
  const words = query.toLowerCase().split(/\s+/u).filter(Boolean);
  const shown = rows.filter((e) =>
    words.every((w) => `${e.value} ${noteOf(e)}`.toLowerCase().includes(w)),
  );
  const chosen = (e: Entry) => lines.some((line) => isEntry(e, line));
  const full = list.max !== undefined && lines.length >= list.max;
  const free = shown.filter((e) => !chosen(e));
  const fits = list.max === undefined || lines.length + free.length <= list.max;
  const hint = (de && list.hintDe) || list.hint;
  return (
    <div className="ba-pk-lookup">
      {choice}
      {rows.length > 0 && (
        <SearchField
          label={t("workbench.packages.lookup.search")}
          clearText={t("workbench.search.clear")}
          value={query}
          onChange={setQuery}
        />
      )}
      <div className="ba-pk-lookup__head">
        <small role="status">
          {t("workbench.packages.lookup.count", {
            chosen: lines.length.toLocaleString(texts.language),
            count: list.entries.length.toLocaleString(texts.language),
          })}
        </small>
        {free.length > 1 && fits && (
          <Button
            small
            onClick={() => {
              onChange([...lines, ...free.map((e) => e.value)].join("\n"));
            }}
          >
            {t(
              words.length
                ? "workbench.packages.lookup.all-found"
                : "workbench.packages.lookup.all",
            )}
          </Button>
        )}
      </div>
      {shown.length > 0 ? (
        <ul className="ba-pk-lookup__list" aria-labelledby={labelId}>
          {shown.map((e, i) => {
            const on = chosen(e);
            return (
              <li key={e.value}>
                <label htmlFor={`${ids}-${String(i)}`}>
                  <input
                    id={`${ids}-${String(i)}`}
                    type="checkbox"
                    checked={on}
                    disabled={!on && full}
                    onChange={() => {
                      // The last one taken out: the list stays open.
                      setChoosing(true);
                      onChange(
                        (on ? lines.filter((line) => !isEntry(e, line)) : [...lines, e.value]).join(
                          "\n",
                        ),
                      );
                    }}
                  />
                  <span>
                    {e.value}
                    {noteOf(e) && (
                      <>
                        {" "}
                        <small className="ba-pk__quiet">· {noteOf(e)}</small>
                      </>
                    )}
                  </span>
                </label>
              </li>
            );
          })}
        </ul>
      ) : (
        <p className="ba-pk__quiet">
          {t(
            words.length
              ? "workbench.packages.lookup.none-found"
              : "workbench.packages.lookup.none",
          )}
        </p>
      )}
      {full && (
        <small className="ba-pk-bad">
          {t("workbench.packages.lookup.max", { max: String(list.max) })}
        </small>
      )}
      {list.more && <small>{t("workbench.packages.lookup.more")}</small>}
      {hint && <small className="ba-pk__quiet">{hint}</small>}
      {button}
      {failed}
      <details>
        <summary>{t("workbench.packages.lookup.by-hand")}</summary>
        {text}
      </details>
    </div>
  );
}
