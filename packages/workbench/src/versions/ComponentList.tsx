import { Fragment, useCallback, useEffect, useMemo, useState, type ReactNode } from "react";
import {
  Button,
  Disclosure,
  Facts,
  LIST_SEARCH_TEXTS_DE,
  LIST_SEARCH_TEXTS_EN,
  ListSearch,
  Marked,
  NoHits,
  Notice,
  useListSearch,
  type SearchSource,
} from "@basis-app/ui";
import type { Texts } from "../texts/texts.js";
import {
  APP_REF,
  IMAGE_REF,
  componentGraph,
  componentRef,
  partOf,
  type Component,
  type ComponentPart,
} from "./versions.js";

/**
 * All components of the build: loaded when somebody opens the list, with search, filters and a
 * sort by each column. An opened component shows the ways that lead to it and what it brings along;
 * every name in there leads on to that component.
 */
export interface ComponentFilter {
  readonly part: ComponentPart | null;
  /** The licence as the list states it, "" = none found; null shows all. */
  readonly licence: string | null;
}

type Column = "name" | "version" | "licence" | "by";
const COLUMNS: readonly Column[] = ["name", "version", "licence", "by"];

interface Row {
  readonly component: Component;
  readonly ref: string;
  /** What needs it directly, in words. */
  readonly by: readonly string[];
}

const WAYS_SHOWN = 5;
const rowId = (ref: string) => `versions-component-${ref}`;
/** Of "npm:demo-router@2.4.1" the name: for a component the list does not hold. */
const nameInRef = (ref: string) => ref.replace(/^[^:]*:/u, "").replace(/(?<=.)@[^@]*$/u, "");

export function ComponentList({
  appName,
  texts,
  api,
  fetcher,
  filter,
  onFilter,
}: {
  readonly appName: string;
  readonly texts: Texts;
  readonly api: string;
  readonly fetcher: typeof fetch;
  readonly filter: ComponentFilter;
  readonly onFilter: (filter: ComponentFilter) => void;
}) {
  const t = texts.t;
  const lang = texts.language;
  const searchTexts = lang.startsWith("de") ? LIST_SEARCH_TEXTS_DE : LIST_SEARCH_TEXTS_EN;
  const [list, setList] = useState<readonly Component[] | "loading" | "failed">("loading");
  const [sort, setSort] = useState<{ by: Column; down: boolean }>({ by: "name", down: false });
  const [opened, setOpened] = useState<string | null>(null);
  /** A component somebody followed a name to: it gets the focus once it stands in the list. */
  const [goal, setGoal] = useState<string | null>(null);

  const load = useCallback(async () => {
    setList("loading");
    try {
      const response = await fetcher(`${api}/versions/components`, {
        credentials: "same-origin",
        headers: { accept: "application/json" },
      });
      if (!response.ok) throw new Error(String(response.status));
      setList((await response.json()) as Component[]);
    } catch {
      setList("failed");
    }
  }, [api, fetcher]);
  useEffect(() => {
    void load();
  }, [load]);

  const all = useMemo(() => (Array.isArray(list) ? (list as readonly Component[]) : []), [list]);
  const graph = useMemo(() => componentGraph(all), [all]);
  const names = useMemo(() => new Map(all.map((c) => [componentRef(c), c.name])), [all]);
  const nameOf = useCallback(
    (ref: string) =>
      ref === APP_REF
        ? appName
        : ref === IMAGE_REF
          ? t("workbench.versions.image-ref")
          : (names.get(ref) ?? nameInRef(ref)),
    [appName, names, t],
  );
  const rows = useMemo<Row[]>(
    () =>
      all.map((component) => ({
        component,
        ref: componentRef(component),
        by: (component.requiredBy ?? []).map(nameOf),
      })),
    [all, nameOf],
  );
  const licenceText = useCallback(
    (licence: string) => licence || t("workbench.versions.licence-none"),
    [t],
  );
  const sources = useCallback(
    ({ component, by }: Row): SearchSource[] => [
      { where: "", text: component.name, title: true },
      { where: t("workbench.versions.version"), text: component.version },
      { where: t("workbench.versions.list.licence"), text: licenceText(component.licence) },
      { where: t("workbench.versions.list.by"), text: by.join(", ") },
    ],
    [licenceText, t],
  );
  const { query, setQuery, hits, searching } = useListSearch(rows, sources);

  const fits = ({ component }: Row) =>
    (filter.part === null || partOf(component) === filter.part) &&
    (filter.licence === null || component.licence === filter.licence);
  const value = (row: Row): string =>
    sort.by === "by" ? (row.by[0] ?? "") : row.component[sort.by];
  // "1.10.0" comes after "1.9.0"; what is empty comes last, whichever way it is sorted.
  const compare = (a: string, b: string) => a.localeCompare(b, lang, { numeric: true });
  const shown = hits
    .filter((hit) => fits(hit.item))
    .sort((one, other) => {
      const a = value(one.item);
      const b = value(other.item);
      if (!a || !b) {
        if (a || b) return a ? -1 : 1;
      } else {
        const order = compare(a, b);
        if (order) return sort.down ? -order : order;
      }
      return (
        compare(one.item.component.name, other.item.component.name) ||
        compare(one.item.component.version, other.item.component.version)
      );
    });

  const reset = () => {
    setQuery("");
    onFilter({ part: null, licence: null });
  };
  const goTo = (ref: string) => {
    if (!shown.some((hit) => hit.item.ref === ref)) reset();
    setOpened(ref);
    setGoal(ref);
  };
  useEffect(() => {
    const row = goal === null ? null : document.getElementById(rowId(goal));
    if (!row) return;
    row.scrollIntoView?.({ block: "center" });
    row.querySelector("button")?.focus({ preventScroll: true });
    setGoal(null);
  }, [goal, shown]);

  if (list === "loading")
    return <p className="ba-versions__quiet">{t("workbench.versions.list.loading")}</p>;
  if (list === "failed")
    return (
      <Notice tone="bad">
        {t("workbench.versions.list.failed")}{" "}
        <Button small onClick={() => void load()}>
          {t("workbench.versions.list.retry")}
        </Button>
      </Notice>
    );

  const licences = [
    ...new Set(
      all.filter((c) => filter.part === null || partOf(c) === filter.part).map((c) => c.licence),
    ),
  ].sort((a, b) => Number(!a) - Number(!b) || compare(a, b));
  /** A name that leads to its component, where the list holds one. */
  const link = (ref: string): ReactNode =>
    names.has(ref) ? (
      <Button kind="link" small onClick={() => goTo(ref)}>
        {nameOf(ref)}
      </Button>
    ) : (
      nameOf(ref)
    );

  return (
    <div className="ba-components">
      <ListSearch
        label={t("workbench.versions.list.search")}
        placeholder={t("workbench.versions.list.search-in")}
        value={query}
        onChange={setQuery}
        count={shown.length}
        active={searching || filter.part !== null || filter.licence !== null}
        total={t("workbench.versions.components-count", { count: all.length.toLocaleString(lang) })}
        texts={searchTexts}
        filters={
          <>
            <label className="ba-components__filter">
              {t("workbench.versions.list.part")}
              <select
                className="ba-input"
                value={filter.part ?? ""}
                onChange={(event) => {
                  const part = (event.currentTarget.value || null) as ComponentPart | null;
                  // A licence of the other part would leave an empty list behind.
                  const kept = all.some(
                    (c) => c.licence === filter.licence && (part === null || partOf(c) === part),
                  );
                  onFilter({ part, licence: kept ? filter.licence : null });
                }}
              >
                <option value="">{t("workbench.versions.list.part-all")}</option>
                <option value="app">{t("workbench.versions.part.app")}</option>
                <option value="system">{t("workbench.versions.part.system")}</option>
              </select>
            </label>
            <label className="ba-components__filter">
              {t("workbench.versions.list.licence")}
              <select
                className="ba-input"
                value={filter.licence === null ? "" : `=${filter.licence}`}
                onChange={(event) => {
                  const chosen = event.currentTarget.value;
                  onFilter({ ...filter, licence: chosen ? chosen.slice(1) : null });
                }}
              >
                <option value="">{t("workbench.versions.list.licence-all")}</option>
                {licences.map((licence) => (
                  <option key={licence} value={`=${licence}`}>
                    {licenceText(licence)}
                  </option>
                ))}
              </select>
            </label>
          </>
        }
      />
      {shown.length === 0 ? (
        <NoHits onReset={reset} texts={searchTexts} />
      ) : (
        <table
          className="ba-versions__table ba-components__table"
          aria-label={t("workbench.versions.list")}
        >
          <thead>
            <tr>
              {COLUMNS.map((column) => {
                const on = sort.by === column;
                return (
                  <th
                    key={column}
                    scope="col"
                    className={`ba-components__${column}`}
                    aria-sort={on ? (sort.down ? "descending" : "ascending") : undefined}
                  >
                    <button
                      type="button"
                      className="ba-components__sort"
                      onClick={() => setSort({ by: column, down: on && !sort.down })}
                    >
                      {column === "version"
                        ? t("workbench.versions.version")
                        : t(`workbench.versions.list.${column}`)}
                      <span className="ba-components__arrow" aria-hidden="true">
                        {on ? (sort.down ? "↓" : "↑") : ""}
                      </span>
                    </button>
                  </th>
                );
              })}
            </tr>
          </thead>
          <tbody>
            {shown.map(({ item: { component, ref, by }, title }, index) => {
              const open = opened === ref;
              const id = rowId(ref);
              return (
                // Lists of older builds can name the same component twice.
                // oxlint-disable-next-line react/no-array-index-key -- the ref alone is not unique there
                <Fragment key={`${ref} ${index}`}>
                  <tr id={id}>
                    <th scope="row">
                      <Disclosure
                        shape="row"
                        open={open}
                        controls={`${id}-detail`}
                        onToggle={() => setOpened(open ? null : ref)}
                      >
                        <Marked parts={title} text={component.name} />
                      </Disclosure>
                    </th>
                    <td>{component.version || "–"}</td>
                    <td>{licenceText(component.licence)}</td>
                    <td className="ba-components__by">
                      {component.kind === "app"
                        ? "–"
                        : by.length === 0
                          ? t("workbench.versions.list.unknown")
                          : by.length === 1
                            ? by[0]
                            : t("workbench.versions.list.more", {
                                name: by[0]!,
                                count: by.length - 1,
                              })}
                    </td>
                  </tr>
                  {open && (
                    <tr id={`${id}-detail`} className="ba-components__detail">
                      <td colSpan={COLUMNS.length}>
                        <Detail
                          component={component}
                          ways={graph.waysTo(ref)}
                          brings={graph.broughtBy(ref)}
                          link={link}
                          texts={texts}
                        />
                      </td>
                    </tr>
                  )}
                </Fragment>
              );
            })}
          </tbody>
        </table>
      )}
    </div>
  );
}

function Detail({
  component,
  ways,
  brings,
  link,
  texts,
}: {
  readonly component: Component;
  readonly ways: readonly (readonly string[])[];
  readonly brings: readonly string[];
  readonly link: (ref: string) => ReactNode;
  readonly texts: Texts;
}) {
  const t = texts.t;
  const [whole, setWhole] = useState(false);
  const rest = whole ? 0 : Math.max(0, ways.length - WAYS_SHOWN);
  const { source, origin, commit } = component;
  return (
    <>
      <h4>{t("workbench.versions.why")}</h4>
      {component.kind === "app" ? (
        <p>{t("workbench.versions.why.app")}</p>
      ) : ways.length === 0 ? (
        <p>{t("workbench.versions.why.unknown")}</p>
      ) : (
        <ul className="ba-components__ways">
          {ways.slice(0, ways.length - rest).map((way) => (
            <li key={way.join(" ")}>
              {way.map((ref, index) => (
                <Fragment key={ref}>
                  {index > 0 && <span className="ba-components__to">→</span>}
                  {index === way.length - 1 ? <strong>{component.name}</strong> : link(ref)}
                </Fragment>
              ))}
            </li>
          ))}
        </ul>
      )}
      {rest > 0 && (
        <Button small onClick={() => setWhole(true)}>
          {t("workbench.versions.why.more", { count: rest })}
        </Button>
      )}
      {brings.length > 0 && (
        <>
          <h4>
            {t("workbench.versions.brings")}{" "}
            <span className="ba-versions__quiet">({brings.length})</span>
          </h4>
          <ul className="ba-components__brings">
            {brings.map((ref) => (
              <li key={ref}>{link(ref)}</li>
            ))}
          </ul>
        </>
      )}
      <Facts
        framed={false}
        rows={[
          {
            label: t("workbench.versions.kind"),
            value: ["app", "npm", "bundled", "apk", "runtime"].includes(component.kind)
              ? t(`workbench.versions.kind.${component.kind}`)
              : component.kind,
          },
          ...(origin
            ? [
                {
                  label: t("workbench.versions.origin"),
                  value: commit
                    ? t("workbench.versions.origin.commit", { origin, commit: commit.slice(0, 12) })
                    : origin,
                },
              ]
            : []),
          ...(source && /^https?:\/\//u.test(source)
            ? [
                {
                  label: t("workbench.versions.source"),
                  value: (
                    <a href={source} target="_blank" rel="noreferrer">
                      {source}
                    </a>
                  ),
                },
              ]
            : []),
        ]}
      />
    </>
  );
}
