import { type CSSProperties, useCallback, useEffect, useRef, useState } from "react";
import {
  ConfirmLink,
  Button,
  Dialog,
  DIALOG_TEXTS_DE,
  DIALOG_TEXTS_EN,
  Notice,
  SearchField,
  SectionTitle,
} from "@basis-app/ui";
import type { AreaDefinition } from "../areas.js";
import type { Texts } from "../texts/texts.js";
import { browserFetch } from "../web/fetch.js";
import { PageHead } from "../web/PageHead.js";
import {
  type Click,
  type Grant,
  type Mark,
  type MatrixColumn,
  type MatrixRow,
  type Right,
  type RightsAnswer,
  RIGHTS,
  type TableChange,
  markOf,
  rowPath,
  rowType,
  shortTitles,
  updateOf,
  visibleRows,
} from "./matrix.js";

/**
 * Workbench → Rights (ADR 0006, #481): one table of who may do what. Rows are the packages with their connections,
 * groups and tools, all folded at first; columns are the AI assistants, the API keys, the start of new ones and, on
 * request, the people. Every cell has five marks: create, read, update, delete, execute. A click is in effect
 * at once and for everything below the row. Taking away needs no question; allowing asks once how: after asking for
 * each call, or without. Every change is listed below and can be taken back.
 */
export interface RightsPageProps {
  readonly texts: Texts;
  /** Default `/api/rights`. */
  readonly api?: string;
  readonly help?: string;
  readonly narrow?: boolean;
  /** Where "Confirm it is you" leads; `{next}` is replaced by this page's address. */
  readonly freshSignIn?: string;
  /** Where a package is shown; an open package then links there. */
  readonly packageHref?: (name: string) => string | null;
  readonly fetcher?: typeof fetch;
}

/** The area of the rights as the Workbench brings it (group "settings"); an app may place it elsewhere. */
export const RIGHTS_AREA: AreaDefinition = { path: "rights", group: "settings" };

/** How many changes show before "Show all". */
const CHANGES_SHOWN = 5;

interface Asked {
  readonly column: MatrixColumn;
  readonly row: MatrixRow;
  readonly right: Right;
  readonly click: Exclude<Click, { kind: "take" }>;
}

type Message =
  | { readonly kind: "changed"; readonly change: TableChange }
  | { readonly kind: "undone" }
  | { readonly kind: "accepted" }
  | { readonly kind: "not-fresh" }
  | { readonly kind: "bad"; readonly text: string };

export function RightsPage({
  texts,
  api = "/api/rights",
  help,
  narrow = false,
  freshSignIn = "/signin/fresh?next={next}",
  packageHref,
  fetcher = browserFetch,
}: RightsPageProps) {
  const t = texts.t;
  const de = texts.language.startsWith("de");
  const [answer, setAnswer] = useState<RightsAnswer | null>(null);
  const [failed, setFailed] = useState(false);
  const [people, setPeople] = useState(false);
  const [open, setOpen] = useState<ReadonlySet<string>>(new Set());
  const [search, setSearch] = useState("");
  const [asked, setAsked] = useState<Asked | null>(null);
  const [message, setMessage] = useState<Message | null>(null);
  const [allChanges, setAllChanges] = useState(false);
  const busy = useRef(false);

  const load = useCallback(async () => {
    try {
      const response = await fetcher(`${api}${people ? "?people=1" : ""}`, {
        credentials: "same-origin",
        headers: { accept: "application/json" },
      });
      if (!response.ok) throw new Error(String(response.status));
      const body = (await response.json()) as RightsAnswer;
      if (!body.table) throw new Error("no table");
      setAnswer({ ...body, rows: shortTitles(body.rows) });
      setFailed(false);
    } catch {
      setFailed(true);
    }
  }, [api, fetcher, people]);
  useEffect(() => {
    void load();
  }, [load]);

  /** Sends a change and shows what holds then; one after the other. */
  async function send(
    method: "PUT" | "POST",
    path: string,
    body: unknown,
    done: Message = { kind: "undone" },
  ): Promise<void> {
    if (busy.current) return;
    busy.current = true;
    setMessage(null);
    try {
      const response = await fetcher(`${api}${path}`, {
        method,
        credentials: "same-origin",
        headers: { "content-type": "application/json", accept: "application/json" },
        body: JSON.stringify(body),
      });
      if (!response.ok) {
        const { code } = (await response.json().catch(() => ({}))) as { code?: string };
        if (code === "not-fresh") setMessage({ kind: "not-fresh" });
        else
          setMessage({
            kind: "bad",
            text: t(
              code === "self"
                ? "workbench.rights.self"
                : code === "conflict"
                  ? "workbench.rights.conflict"
                  : code === "needs-changed"
                    ? "workbench.rights.reclassified.changed"
                    : "workbench.rights.save-failed",
            ),
          });
        if (code === "conflict" || code === "needs-changed") await load();
        return;
      }
      if (method === "PUT") {
        const { change } = (await response.json()) as { change: TableChange | null };
        await load();
        if (change) setMessage({ kind: "changed", change });
      } else {
        await load();
        setMessage(done);
      }
    } catch {
      setMessage({ kind: "bad", text: t("workbench.rights.save-failed") });
    } finally {
      busy.current = false;
    }
  }
  const change = (column: string, row: string, rights: readonly Right[], grant: Grant) =>
    send("PUT", "", { change: { column, row, rights, grant } });
  // What was shown goes along: the server refuses when the package says something else by now.
  const accept = (row: MatrixRow) =>
    send("POST", "/accept", { row: row.name, needs: row.update?.now }, { kind: "accepted" });
  const undo = (id: string) => send("POST", "/undo", { id });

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

  const byName = new Map(answer.rows.map((r) => [r.name, r]));
  const rowTitle = (row: MatrixRow) => (de ? row.title.de : row.title.en);
  const columnTitle = (c: MatrixColumn) => {
    if (c.kind === "connection-default" || c.kind === "key-default")
      return t(`workbench.rights.column.${c.kind}`);
    if (c.kind === "role")
      return texts.has(`workbench.rights.column.role.${c.title}`)
        ? t(`workbench.rights.column.role.${c.title}`)
        : t("workbench.rights.column.role", { role: c.title });
    return c.title;
  };
  const rightNames = (rights: readonly Right[]) =>
    new Intl.ListFormat(texts.language, { type: "conjunction" }).format(
      rights.map((r) => t(`workbench.rights.right.${r}`)),
    );
  /** Where a row is, without the steps that only repeat: "Docker › Containers › Read logs". */
  const pathOf = (name: string) =>
    rowPath(name)
      .reverse()
      .map((n) => {
        const row = byName.get(n);
        return row ? rowTitle(row) : n.split(".").pop()!;
      })
      .join(" › ");
  const when = (ms: number) =>
    new Date(ms).toLocaleString(texts.language, { dateStyle: "short", timeStyle: "short" });
  const changeText = (c: TableChange) => {
    const column = answer.columns.find((x) => x.key === c.column);
    const kind =
      c.grant === "no"
        ? "no"
        : c.grant === "ask" && c.rights.every((r) => r === "R")
          ? "ask"
          : c.grant === "yes" && c.rights.some((r) => r !== "R")
            ? "free"
            : "yes";
    return t(`workbench.rights.change.${kind}`, {
      count: c.tools,
      path: pathOf(c.row),
      right: rightNames(c.rights),
      column: column ? columnTitle(column) : t("workbench.rights.column.gone"),
    });
  };

  const press = (column: MatrixColumn, row: MatrixRow, right: Right, mark: Mark) => {
    const { click } = mark;
    if (click.kind === "take") void change(column.key, row.name, click.rights, "no");
    else setAsked({ column, row, right, click });
  };

  const groups = answer.rows.filter((r) => r.kind === "group").map((r) => r.name);
  const searching = search.trim() !== "";
  const toggle = (name: string) => {
    const next = new Set(open);
    if (!next.delete(name)) next.add(name);
    setOpen(next);
  };
  const here = typeof location === "undefined" ? "/" : location.pathname + location.search;
  const { changes, moved } = answer.table;

  return (
    <div className="ba-wb-page ba-rights">
      {head}
      <ul className="ba-rights__legend" aria-label={t("workbench.rights.legend")}>
        {RIGHTS.map((r) => (
          <li key={r}>
            <strong>{r}</strong>{" "}
            {t(r === "X" ? "workbench.rights.legend.X" : `workbench.rights.right.${r}`)}
          </li>
        ))}
      </ul>
      <ul className="ba-rights__legend" aria-label={t("workbench.rights.legend")}>
        <li>
          <Sign state="on" right="C" /> {t("workbench.rights.legend.on")}
        </li>
        <li>
          <Sign state="free" right="C" /> {t("workbench.rights.legend.free")}
        </li>
        <li>
          <Sign state="on" right="R" asked /> {t("workbench.rights.legend.asked")}
        </li>
        <li>
          <Sign state="part" right="C" number="1/2" /> {t("workbench.rights.legend.part")}
        </li>
        <li>
          <Sign state="off" right="C" /> {t("workbench.rights.legend.off")}
        </li>
        <li>
          <span className="ba-rights__press--limited">
            <Sign state="on" right="C" />
          </span>{" "}
          {t("workbench.rights.legend.limited")}
        </li>
      </ul>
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
      {failed && <Notice tone="bad">{t("workbench.rights.failed")}</Notice>}
      {!!answer.table.closed?.length && (
        <Notice tone="warn">
          {t("workbench.rights.closed")}
          <ul>
            {answer.table.closed.map((c) => {
              const column = answer.columns.find((x) => x.key === c.column);
              return (
                <li key={`${c.column} ${c.row}`}>
                  {pathOf(c.row)}
                  {column && ` (${columnTitle(column)})`}
                </li>
              );
            })}
          </ul>
        </Notice>
      )}
      {answer.rows.length === 0 ? (
        <p>{t("workbench.rights.empty")}</p>
      ) : (
        <div className="ba-rights__scroll">
          <table className="ba-rights__table">
            <thead>
              <tr>
                <th scope="col" className="ba-rights__where">
                  {t("workbench.rights.corner")}
                </th>
                {answer.columns.map((c) => (
                  <th key={c.key} scope="col">
                    <ColumnHead column={c} title={columnTitle(c)} texts={texts} when={when} />
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {visibleRows(answer.rows, open, search, texts.language).map((row) => {
                const type = rowType(row);
                const isOpen = searching || open.has(row.name);
                const link = type === "package" && isOpen ? packageHref?.(row.name) : null;
                return (
                  <tr key={row.name} className={`ba-rights__row ba-rights__row--${type}`}>
                    <th
                      scope="row"
                      className="ba-rights__where"
                      style={{ "--ba-rights-depth": row.depth } as CSSProperties}
                    >
                      {type === "tool" ? (
                        <span className="ba-rights__name">{rowTitle(row)}</span>
                      ) : (
                        <button
                          type="button"
                          className="ba-rights__fold"
                          aria-expanded={isOpen}
                          disabled={searching}
                          onClick={() => toggle(row.name)}
                        >
                          <span className="ba-rights__caret" aria-hidden="true">
                            {isOpen ? "▾" : "▸"}
                          </span>
                          <span>
                            <span className="ba-rights__type">
                              {t(`workbench.rights.type.${type}`)}
                            </span>{" "}
                            <span className="ba-rights__name">{rowTitle(row)}</span>
                          </span>
                        </button>
                      )}
                      {link && (
                        <a className="ba-rights__note" href={link}>
                          {t("workbench.rights.package-link")}
                        </a>
                      )}
                      {row.assistant && (
                        <span className="ba-rights__note">
                          {t(
                            row.opensWithGroup
                              ? "workbench.rights.locked.group"
                              : "workbench.rights.locked",
                          )}
                        </span>
                      )}
                      {row.reclassified && (
                        <span className="ba-rights__note">
                          {t("workbench.rights.reclassified")}
                          <span className="ba-rights__update">
                            {updateOf(row).map(({ value, before, now }) => (
                              <span key={value}>
                                {value && <b>{`${value}: `}</b>}
                                {t("workbench.rights.reclassified.change", {
                                  before: rightNames(before),
                                  now: rightNames(now),
                                })}
                              </span>
                            ))}
                          </span>
                          <Button small onClick={() => void accept(row)}>
                            {t("workbench.rights.reclassified.accept")}
                          </Button>
                        </span>
                      )}
                      {!row.reclassified &&
                        row.by &&
                        Object.entries(row.by.values)
                          .filter(([, rights]) => rights.length > 1)
                          .map(([value, rights]) => (
                            <span key={value} className="ba-rights__note">
                              {`${value}: `}
                              {t("workbench.rights.together", { rights: rightNames(rights) })}
                            </span>
                          ))}
                      {!row.reclassified && !row.by && row.needs && row.needs.length > 1 && (
                        <span className="ba-rights__note">
                          {t("workbench.rights.together", { rights: rightNames(row.needs) })}
                        </span>
                      )}
                    </th>
                    {answer.columns.map((c) => (
                      <td key={c.key}>
                        <div className="ba-rights__marks">
                          {RIGHTS.map((right) => {
                            const mark = markOf(answer, c, row, right);
                            return mark ? (
                              <MarkButton
                                key={right}
                                mark={mark}
                                right={right}
                                single={row.kind === "tool"}
                                texts={texts}
                                label={t("workbench.rights.mark", {
                                  row: rowTitle(row),
                                  column: columnTitle(c),
                                  right: t(`workbench.rights.right.${right}`),
                                  on: mark.on,
                                  count: mark.tools.length,
                                })}
                                onPress={() => press(c, row, right, mark)}
                              />
                            ) : (
                              <span key={right} className="ba-rights__none" aria-hidden="true">
                                ·
                              </span>
                            );
                          })}
                        </div>
                      </td>
                    ))}
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
      <div className="ba-rights__message" role="status">
        {message?.kind === "changed" && (
          <div className="ba-rights__toast">
            <span>{changeText(message.change)}</span>
            <Button small onClick={() => void undo(message.change.id)}>
              {t("workbench.rights.undo")}
            </Button>
          </div>
        )}
        {message?.kind === "undone" && (
          <div className="ba-rights__toast">{t("workbench.rights.undone")}</div>
        )}
        {message?.kind === "accepted" && (
          <div className="ba-rights__toast">{t("workbench.rights.reclassified.done")}</div>
        )}
        {message?.kind === "bad" && (
          <div className="ba-rights__toast ba-rights__toast--bad">{message.text}</div>
        )}
        {message?.kind === "not-fresh" && (
          <div className="ba-rights__toast ba-rights__toast--bad">
            <span>{t("workbench.rights.not-fresh")}</span>
            <ConfirmLink
              href={freshSignIn.replace("{next}", encodeURIComponent(here))}
              onConfirmed={() => setMessage(null)}
            >
              {t("workbench.rights.not-fresh.link")}
            </ConfirmLink>
          </div>
        )}
      </div>
      <p className="ba-wb-quiet">{t("workbench.rights.cap")}</p>
      <section aria-labelledby="ba-rights-changes">
        <SectionTitle id="ba-rights-changes">{t("workbench.rights.changes")}</SectionTitle>
        {changes.length === 0 ? (
          <p className="ba-wb-quiet">{t("workbench.rights.changes.none")}</p>
        ) : (
          <ul className="ba-rights__changes">
            {(allChanges ? changes : changes.slice(0, CHANGES_SHOWN)).map((c) => (
              <li key={c.id}>
                <span>
                  {changeText(c)}
                  <span className="ba-rights__note">
                    {[when(c.at), c.byName].filter(Boolean).join(" · ")}
                  </span>
                </span>
                {c.state === "open" ? (
                  <Button small onClick={() => void undo(c.id)}>
                    {t("workbench.rights.changes.undo")}
                  </Button>
                ) : (
                  <span className="ba-wb-quiet">{t(`workbench.rights.changes.${c.state}`)}</span>
                )}
              </li>
            ))}
          </ul>
        )}
        {!allChanges && changes.length > CHANGES_SHOWN && (
          <Button small onClick={() => setAllChanges(true)}>
            {t("workbench.rights.changes.all", { count: changes.length })}
          </Button>
        )}
        {moved && (
          <p>
            <a href={`${api}/before`} download="rights-before.json">
              {t("workbench.rights.before")}
            </a>
          </p>
        )}
      </section>
      {asked && (
        <Ask
          asked={asked}
          texts={texts}
          path={pathOf(asked.row.name)}
          column={columnTitle(asked.column)}
          rowTitle={rowTitle}
          rightNames={rightNames}
          onClose={() => setAsked(null)}
          onGive={(rights, grant) => {
            setAsked(null);
            void change(asked.column.key, asked.row.name, rights, grant);
          }}
        />
      )}
    </div>
  );
}

type SignState = "on" | "free" | "part" | "off";
interface SignLook {
  readonly state: SignState;
  readonly free?: boolean;
  readonly asked?: boolean;
  readonly number?: string;
}

/** How a mark looks: "C" allowed, "C!" without asking, "R?" reading after asking, "C 1/2" partly, "−C" not allowed. */
function signOf(mark: Mark, single: boolean): SignLook {
  const count = mark.tools.length;
  const state =
    mark.on === 0 ? "off" : mark.on < count ? "part" : mark.free ? "free" : ("on" as const);
  const number = single ? undefined : state === "part" ? `${mark.on}/${count}` : String(count);
  return { state, free: mark.free, asked: mark.asked > 0, ...(number ? { number } : {}) };
}

function Sign({
  state,
  right,
  number,
  free = state === "free",
  asked = false,
}: SignLook & { readonly right: Right }) {
  return (
    <span
      className={`ba-rights__mark ba-rights__mark--${state}${free ? " ba-rights__mark--asks-not" : ""}`}
    >
      {state === "off" ? "−" : ""}
      {right}
      {free ? "!" : asked ? "?" : ""}
      {number && <small>{number}</small>}
    </span>
  );
}

function MarkButton({
  mark,
  right,
  single,
  label,
  texts,
  onPress,
}: {
  readonly mark: Mark;
  readonly right: Right;
  readonly single: boolean;
  readonly label: string;
  readonly texts: Texts;
  readonly onPress: () => void;
}) {
  const notes = [
    mark.free ? texts.t("workbench.rights.mark.free") : "",
    mark.asked
      ? texts.t(
          mark.asked < mark.on ? "workbench.rights.mark.asked-part" : "workbench.rights.mark.asked",
        )
      : "",
    mark.asksByDefault
      ? texts.t("workbench.rights.mark.asks-by-default")
      : mark.limited
        ? texts.t("workbench.rights.mark.limited")
        : "",
  ].filter(Boolean);
  const name = [label, ...notes].join(", ");
  return (
    <button
      type="button"
      className={`ba-rights__press${mark.limited ? " ba-rights__press--limited" : ""}`}
      aria-label={name}
      title={[texts.t(`workbench.rights.right.${right}`), ...notes].join(", ")}
      onClick={onPress}
    >
      <Sign right={right} {...signOf(mark, single)} />
    </button>
  );
}

function ColumnHead({
  column: c,
  title,
  texts,
  when,
}: {
  readonly column: MatrixColumn;
  readonly title: string;
  readonly texts: Texts;
  readonly when: (ms: number) => string;
}) {
  const t = texts.t;
  const app = c.kind === "connection" || c.kind === "key";
  const notes = [
    c.kind === "connection-default" || c.kind === "key-default"
      ? t(`workbench.rights.column.${c.kind}.help`)
      : c.kind === "person"
        ? t("workbench.rights.column.person")
        : null,
    c.host,
    c.kind === "key" && c.keyLevel
      ? t(`workbench.rights.column.key.${c.keyLevel}`, { tool: c.tool ?? "" })
      : null,
    app && c.account ? t("workbench.rights.column.of", { name: c.account.name }) : null,
    app
      ? c.lastUsedAt
        ? t("workbench.rights.column.used", { when: when(c.lastUsedAt) })
        : t("workbench.rights.column.never")
      : null,
    readsOnly(c) && c.kind === "connection" ? t("workbench.rights.column.read-only") : null,
  ];
  return (
    <>
      {title}
      {notes.map((n) => n && <small key={n}>{n}</small>)}
    </>
  );
}

/** Whether the app was let in, or the key made, for reading only. */
const readsOnly = (c: MatrixColumn) =>
  c.kind === "key" ? c.keyLevel === "read" : !!c.scopes && !c.scopes.includes("mcp:write");

/** Asks once how something is allowed, or says why nothing can be allowed here. */
function Ask({
  asked: { column: c, click, row, right },
  texts,
  path,
  column,
  rowTitle,
  rightNames,
  onGive,
  onClose,
}: {
  readonly asked: Asked;
  readonly texts: Texts;
  readonly path: string;
  readonly column: string;
  readonly rowTitle: (row: MatrixRow) => string;
  readonly rightNames: (rights: readonly Right[]) => string;
  readonly onGive: (rights: readonly Right[], grant: Grant) => void;
  readonly onClose: () => void;
}) {
  const t = texts.t;
  const [grant, setGrant] = useState<Grant>(right === "R" ? "yes" : "ask");
  const de = texts.language.startsWith("de");
  const quoted = (rows: readonly MatrixRow[]) =>
    rows.map((r) => (de ? `„${rowTitle(r)}“` : `“${rowTitle(r)}”`)).join(", ");
  const dialogTexts = de ? DIALOG_TEXTS_DE : DIALOG_TEXTS_EN;
  const needMore = click.needMore.length > 0 && (
    <p>{t("workbench.rights.give.need-more", { tools: quoted(click.needMore) })}</p>
  );
  if (click.kind === "stuck")
    return (
      <Dialog
        title={t("workbench.rights.stuck")}
        intro={path}
        onClose={onClose}
        texts={dialogTexts}
        history={false}
        actions={
          <Button kind="primary" onClick={onClose}>
            {t("workbench.rights.stuck.close")}
          </Button>
        }
      >
        {click.locked.length > 0 && (
          <p>{t("workbench.rights.stuck.locked", { tools: quoted(click.locked) })}</p>
        )}
        {needMore}
        {click.limited.length > 0 && (
          <p>{t("workbench.rights.stuck.limited", { tools: quoted(click.limited) })}</p>
        )}
      </Dialog>
    );
  const key = c.kind === "key" || c.kind === "key-default";
  return (
    <Dialog
      title={t("workbench.rights.give", {
        right:
          click.rights.length > 1 ? rightNames(click.rights) : t(`workbench.rights.right.${right}`),
        column,
      })}
      intro={path}
      onClose={onClose}
      texts={dialogTexts}
      history={false}
      actions={
        <>
          <Button onClick={onClose}>{t("workbench.rights.give.no")}</Button>
          <Button kind="primary" onClick={() => onGive(click.rights, grant)}>
            {t("workbench.rights.give.yes")}
          </Button>
        </>
      }
    >
      {row.kind === "group" && (
        <p>{t("workbench.rights.give.tools", { tools: quoted(click.gives) })}</p>
      )}
      {click.rights.length > 1 && (
        <p>{t("workbench.rights.give.together", { rights: rightNames(click.rights) })}</p>
      )}
      {click.locked.length > 0 && (
        <p>{t("workbench.rights.give.locked", { tools: quoted(click.locked) })}</p>
      )}
      {needMore}
      {readsOnly(c) && click.rights.some((r) => r !== "R") && (
        <p>{t(key ? "workbench.rights.give.key-read-only" : "workbench.rights.give.read-only")}</p>
      )}
      <fieldset className="ba-rights__how">
        <legend>{t("workbench.rights.give.how")}</legend>
        {(["ask", "yes"] as const).map((g) => (
          <label key={g} className="ba-wb-choice">
            <input type="radio" name="grant" checked={grant === g} onChange={() => setGrant(g)} />
            <span>
              {t(
                g === "yes"
                  ? "workbench.rights.give.free"
                  : c.kind === "connection" || c.kind === "connection-default"
                    ? "workbench.rights.give.ask"
                    : "workbench.rights.give.ask.key",
              )}
            </span>
          </label>
        ))}
      </fieldset>
    </Dialog>
  );
}
