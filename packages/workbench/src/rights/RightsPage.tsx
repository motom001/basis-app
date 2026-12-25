import { useCallback, useEffect, useMemo, useState } from "react";
import {
  Button,
  Notice,
  SAVE_BAR_TEXTS_DE,
  SAVE_BAR_TEXTS_EN,
  SaveBar,
  SearchField,
  useDraft,
} from "@basis-app/ui";
import { PageHead } from "../web/PageHead.js";
import type { AreaDefinition } from "../areas.js";
import type { Texts } from "../texts/texts.js";
import {
  type Changes,
  type Level,
  LEVELS,
  type MatrixColumn,
  type MatrixRow,
  type RightsAnswer,
  changeList,
  effectiveLevel,
  setLevel,
  visibleRows,
} from "./matrix.js";
import { browserFetch } from "../web/fetch.js";

/**
 * Workbench → Rights (#198): the rights matrix of `@basis-app/server` (#197). Columns are the default for new
 * AI assistants, every AI assistant, every API key (#321), roles where an app still shows them and, on request,
 * the people; rows are the systems with their groups and tools as a tree. Each cell is a choice of level or "inherited"; a row or column header sets the whole row or
 * column. Changes are kept until the save bar saves them in one step.
 */
export interface RightsPageProps {
  readonly texts: Texts;
  /** Default `/api/rights`. */
  readonly api?: string;
  readonly help?: string;
  readonly narrow?: boolean;
  /** Where "Confirm it is you" leads; `{next}` is replaced by this page's address. */
  readonly freshSignIn?: string;
  readonly fetcher?: typeof fetch;
}

const INHERIT = "";

/** The area of the rights matrix as the Workbench brings it (group "settings"); an app may place it elsewhere. */
export const RIGHTS_AREA: AreaDefinition = { path: "rights", group: "settings" };

export function RightsPage({
  texts,
  api = "/api/rights",
  help,
  narrow = false,
  freshSignIn = "/signin/fresh?next={next}",
  fetcher = browserFetch,
}: RightsPageProps) {
  const t = texts.t;
  const de = texts.language.startsWith("de");
  const [answer, setAnswer] = useState<RightsAnswer | null>(null);
  const [failed, setFailed] = useState(false);
  const [people, setPeople] = useState(false);
  const [changes, setChanges] = useState<Changes>({});
  const [open, setOpen] = useState<Set<string>>(new Set());
  const [search, setSearch] = useState("");
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<{ tone: "good" | "bad"; text: string }>();
  const [notFresh, setNotFresh] = useState(false);

  const load = useCallback(async () => {
    try {
      const response = await fetcher(`${api}${people ? "?people=1" : ""}`, {
        credentials: "same-origin",
        headers: { accept: "application/json" },
      });
      if (!response.ok) throw new Error(String(response.status));
      setAnswer((await response.json()) as RightsAnswer);
      setFailed(false);
    } catch {
      setFailed(true);
    }
  }, [api, fetcher, people]);
  useEffect(() => {
    void load();
  }, [load]);

  const list = useMemo(() => (answer ? changeList(answer, changes) : []), [answer, changes]);
  const saveTexts = de ? SAVE_BAR_TEXTS_DE : SAVE_BAR_TEXTS_EN;
  const draft = useDraft([], list, {
    texts: saveTexts,
    off: !answer,
    reset: () => {
      setChanges({});
      setMessage(undefined);
      setNotFresh(false);
    },
  });

  const levelName = (level: Level | null) =>
    level === null ? t("workbench.rights.level.default") : t(`workbench.rights.level.${level}`);
  const rowTitle = (row: MatrixRow) => (de ? row.title.de : row.title.en);
  const columnTitle = (c: MatrixColumn) => {
    if (c.kind === "connection-default") return t("workbench.rights.column.connection-default");
    if (c.kind === "role")
      return texts.has(`workbench.rights.column.role.${c.title}`)
        ? t(`workbench.rights.column.role.${c.title}`)
        : t("workbench.rights.column.role", { role: c.title });
    return c.title;
  };
  const when = (ms: number) =>
    new Date(ms).toLocaleString(texts.language, { dateStyle: "short", timeStyle: "short" });

  const change = (cells: { column: string; row: string; level: Level | null }[]) => {
    setMessage(undefined);
    setChanges((before) => {
      const next: Changes = { ...before };
      for (const c of cells) next[c.column] = { ...next[c.column], [c.row]: c.level };
      return next;
    });
  };

  async function save(): Promise<void> {
    if (!answer || list.length === 0) return;
    setBusy(true);
    setMessage(undefined);
    setNotFresh(false);
    try {
      const response = await fetcher(api, {
        method: "PUT",
        credentials: "same-origin",
        headers: { "content-type": "application/json", accept: "application/json" },
        body: JSON.stringify({ changes: list }),
      });
      if (!response.ok) {
        const body = (await response.json().catch(() => ({}))) as { code?: string };
        if (body.code === "not-fresh") {
          setNotFresh(true);
          return;
        }
        throw new Error(String(response.status));
      }
      setChanges({});
      await load();
      setMessage({ tone: "good", text: t("workbench.rights.saved") });
    } catch {
      setMessage({ tone: "bad", text: t("workbench.rights.save-failed") });
    } finally {
      setBusy(false);
    }
  }

  const head = (
    <PageHead
      title={t("workbench.rights.title")}
      {...(help ? { help } : {})}
      narrow={narrow}
      texts={texts}
    >
      <p>{t("workbench.rights.lead")}</p>
    </PageHead>
  );
  if (!answer)
    return (
      <div className="ba-wb-page ba-rights">
        {head}
        {failed ? (
          <Notice tone="bad">{t("workbench.rights.failed")}</Notice>
        ) : (
          <p className="ba-wb-quiet">{t("workbench.rights.loading")}</p>
        )}
      </div>
    );

  const rows = visibleRows(answer.rows, open, search, texts.language);
  const groups = answer.rows.filter((r) => r.kind === "group").map((r) => r.name);
  const systems = answer.rows.filter((r) => r.depth === 0);
  const hasChildren = new Set(answer.rows.map((r) => r.parent).filter((p): p is string => !!p));
  const toggle = (name: string) =>
    setOpen((before) => {
      const next = new Set(before);
      if (next.has(name)) next.delete(name);
      else next.add(name);
      return next;
    });
  const here = typeof location === "undefined" ? "/" : location.pathname + location.search;

  return (
    <form
      className="ba-wb-page ba-rights"
      onKeyDown={draft.onKeyDown}
      onSubmit={(e) => {
        e.preventDefault();
        void save();
      }}
    >
      {head}
      <p className="ba-wb-quiet">{t("workbench.rights.cap")}</p>
      <div className="ba-rights__tools">
        <SearchField
          label={t("workbench.rights.search")}
          clearText={t("workbench.search.clear")}
          value={search}
          onChange={setSearch}
        />
        <Button small onClick={() => setOpen(new Set(groups))}>
          {t("workbench.rights.open-all")}
        </Button>
        <Button small onClick={() => setOpen(new Set())}>
          {t("workbench.rights.close-all")}
        </Button>
        <label className="ba-wb-choice">
          <input
            type="checkbox"
            checked={people}
            onChange={(e) => setPeople(e.currentTarget.checked)}
          />
          <span>{t("workbench.rights.people")}</span>
        </label>
      </div>
      {notFresh && (
        <Notice tone="bad">
          {t("workbench.rights.not-fresh")}{" "}
          <a href={freshSignIn.replace("{next}", encodeURIComponent(here))}>
            {t("workbench.rights.not-fresh.link")}
          </a>
        </Notice>
      )}
      {answer.rows.length === 0 ? (
        <p>{t("workbench.rights.empty")}</p>
      ) : (
        <div className="ba-rights__scroll">
          <table className="ba-rights__table">
            <thead>
              <tr>
                <th scope="col" className="ba-rights__corner">
                  {t("workbench.rights.corner")}
                </th>
                {answer.columns.map((c) => (
                  <th
                    key={c.key}
                    scope="col"
                    className={`ba-rights__col ba-rights__col--${c.kind}`}
                  >
                    <span className="ba-rights__col-title">{columnTitle(c)}</span>
                    {c.kind === "connection-default" && (
                      <span className="ba-rights__col-note">
                        {t("workbench.rights.column.connection-default.help")}
                      </span>
                    )}
                    {c.host && <span className="ba-rights__col-note">{c.host}</span>}
                    {c.kind === "key" && c.keyLevel && (
                      <span className="ba-rights__col-note">
                        {t(`workbench.rights.column.key.${c.keyLevel}`, { tool: c.tool ?? "" })}
                      </span>
                    )}
                    {(c.kind === "connection" || c.kind === "key") && c.account && (
                      <span className="ba-rights__col-note">
                        {t("workbench.rights.column.of", { name: c.account.name })}
                      </span>
                    )}
                    {(c.kind === "connection" || c.kind === "key") && (
                      <span className="ba-rights__col-note">
                        {c.lastUsedAt
                          ? t("workbench.rights.column.used", { when: when(c.lastUsedAt) })
                          : t("workbench.rights.column.never")}
                      </span>
                    )}
                    {c.kind === "connection" && c.scopes && !c.scopes.includes("mcp:write") && (
                      <span className="ba-rights__col-note">
                        {t("workbench.rights.column.read-only")}
                      </span>
                    )}
                    <LevelChoice
                      label={t("workbench.rights.set-column", { column: columnTitle(c) })}
                      placeholder={t("workbench.rights.set-all")}
                      clear={t("workbench.rights.clear")}
                      levelName={levelName}
                      levels={levelsOf(answer, c)}
                      onPick={(level) =>
                        change(systems.map((r) => ({ column: c.key, row: r.name, level })))
                      }
                    />
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {rows.map((row) => {
                const isOpen = open.has(row.name) || search.trim() !== "";
                return (
                  <tr key={row.name} className={`ba-rights__row ba-rights__row--${row.kind}`}>
                    <th scope="row" className="ba-rights__rowhead">
                      <span
                        className="ba-rights__name"
                        style={{ paddingInlineStart: `${row.depth * 1.25}rem` }}
                      >
                        {hasChildren.has(row.name) ? (
                          <button
                            type="button"
                            className="ba-rights__toggle"
                            aria-expanded={isOpen}
                            aria-label={t(
                              isOpen ? "workbench.rights.close" : "workbench.rights.open",
                              { name: rowTitle(row) },
                            )}
                            onClick={() => toggle(row.name)}
                          >
                            {isOpen ? "▾" : "▸"}
                          </button>
                        ) : (
                          <span className="ba-rights__toggle" aria-hidden="true" />
                        )}
                        <span>
                          {rowTitle(row)}
                          {row.toolKind && (
                            <span className={`ba-rights__kind ba-rights__kind--${row.toolKind}`}>
                              {t(`workbench.rights.kind.${row.toolKind}`)}
                            </span>
                          )}
                          {row.assistant && (
                            <span
                              className="ba-rights__kind ba-rights__kind--locked"
                              title={t("workbench.rights.locked.title")}
                            >
                              {t("workbench.rights.locked")}
                            </span>
                          )}
                        </span>
                      </span>
                      {row.kind === "group" && (
                        <LevelChoice
                          label={t("workbench.rights.set-row", { row: rowTitle(row) })}
                          placeholder={t("workbench.rights.set-all")}
                          clear={t("workbench.rights.clear")}
                          levelName={levelName}
                          levels={LEVELS}
                          onPick={(level) =>
                            change(
                              answer.columns
                                .filter(
                                  (c) => level === null || levelsOf(answer, c).includes(level),
                                )
                                .map((c) => ({ column: c.key, row: row.name, level })),
                            )
                          }
                        />
                      )}
                    </th>
                    {answer.columns.map((c) => {
                      const set = setLevel(answer, changes, c.key, row.name);
                      const effective = effectiveLevel(answer, changes, c, row);
                      const changed = c.key in changes && row.name in (changes[c.key] ?? {});
                      return (
                        <td
                          key={c.key}
                          className={[
                            "ba-rights__cell",
                            set ? "ba-rights__cell--set" : "ba-rights__cell--inherited",
                            effective ? `ba-rights__cell--${effective}` : "",
                            changed ? "ba-rights__cell--changed" : "",
                          ].join(" ")}
                        >
                          <select
                            aria-label={t("workbench.rights.cell", {
                              row: rowTitle(row),
                              column: columnTitle(c),
                            })}
                            value={set ?? INHERIT}
                            onChange={(e) =>
                              change([
                                {
                                  column: c.key,
                                  row: row.name,
                                  level:
                                    e.currentTarget.value === INHERIT
                                      ? null
                                      : (e.currentTarget.value as Level),
                                },
                              ])
                            }
                          >
                            <option value={INHERIT}>
                              {t("workbench.rights.inherit", { level: levelName(effective) })}
                            </option>
                            {levelsOf(answer, c).map((l) => (
                              <option key={l} value={l}>
                                {levelName(l)}
                              </option>
                            ))}
                          </select>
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
      <SaveBar
        draft={draft}
        item={t("workbench.rights.item")}
        texts={saveTexts}
        busy={busy}
        {...(message ? { message } : {})}
      />
    </form>
  );
}

/**
 * The levels a column offers. AI assistants and API keys lack "None" where read rules hide tools from them
 * (`connectionLevels`, ADR 0003 section 6): there the Read rules page decides what they see.
 */
function levelsOf(answer: RightsAnswer, column: { readonly kind: string }): readonly Level[] {
  return column.kind === "connection" ||
    column.kind === "connection-default" ||
    column.kind === "key"
    ? (answer.connectionLevels ?? LEVELS)
    : LEVELS;
}

/** A choice that sets many cells at once and goes back to its placeholder. */
function LevelChoice({
  label,
  placeholder,
  clear,
  levelName,
  levels,
  onPick,
}: {
  readonly label: string;
  readonly levels: readonly Level[];
  readonly placeholder: string;
  readonly clear: string;
  readonly levelName: (level: Level | null) => string;
  readonly onPick: (level: Level | null) => void;
}) {
  return (
    <select
      className="ba-rights__bulk"
      aria-label={label}
      title={label}
      value=""
      onChange={(e) => {
        const v = e.currentTarget.value;
        if (v === "") return;
        onPick(v === "inherit" ? null : (v as Level));
      }}
    >
      <option value="">{placeholder}</option>
      <option value="inherit">{clear}</option>
      {levels.map((l) => (
        <option key={l} value={l}>
          {levelName(l)}
        </option>
      ))}
    </select>
  );
}
