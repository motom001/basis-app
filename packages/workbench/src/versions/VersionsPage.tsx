import { useCallback, useEffect, useState, type ReactNode } from "react";
import { Button, Disclosure, Facts, Notice, SectionTitle, Tag } from "@basis-app/ui";
import { PageHead } from "../web/PageHead.js";
import type { Texts } from "../texts/texts.js";
import {
  shortVersion,
  supportSummary,
  type CheckStatus,
  type Comparison,
  type VersionsAnswer,
} from "./versions.js";
import { browserFetch } from "../web/fetch.js";
import { ComponentList, type ComponentFilter } from "./ComponentList.js";

/**
 * Workbench → Maintenance and troubleshooting → Versions and components (#67). From Ablago
 * (motom001/dms), paths web/src/werkbank/Technik.tsx and Herkunft.tsx: version, commit, build date
 * and image digests with a copyable summary for support; "Check for newer versions" on button
 * press; components and licences of the build with the changes against the previous version and
 * the list as CSV; installed packages.
 */
export interface VersionsPageProps {
  readonly texts: Texts;
  readonly api?: string;
  readonly help?: string;
  readonly narrow?: boolean;
  readonly fetcher?: typeof fetch;
  /** Tests pass their own; default the clipboard of the browser. */
  readonly copy?: (text: string) => Promise<void>;
}

const TONE: Record<CheckStatus, "good" | "warn" | "bad" | "muted"> = {
  current: "good",
  newer: "warn",
  outdated: "bad",
  unknown: "muted",
};

export function VersionsPage({
  texts,
  api = "/api/workbench",
  help,
  narrow = false,
  fetcher = browserFetch,
  copy = (text) => navigator.clipboard.writeText(text),
}: VersionsPageProps) {
  const t = texts.t;
  const lang = texts.language;
  const [state, setState] = useState<VersionsAnswer | null>(null);
  const [failed, setFailed] = useState(false);
  const [copied, setCopied] = useState<"yes" | "no" | null>(null);
  const [check, setCheck] = useState<Comparison[] | "running" | "failed" | null>(null);

  const load = useCallback(async () => {
    try {
      const response = await fetcher(`${api}/versions`, {
        credentials: "same-origin",
        headers: { accept: "application/json" },
      });
      if (!response.ok) throw new Error(String(response.status));
      setState((await response.json()) as VersionsAnswer);
    } catch {
      setFailed(true);
    }
  }, [api, fetcher]);
  useEffect(() => {
    void load();
  }, [load]);

  const runCheck = async () => {
    setCheck("running");
    try {
      const response = await fetcher(`${api}/versions/check`, {
        method: "POST",
        credentials: "same-origin",
        headers: { accept: "application/json" },
      });
      if (!response.ok) throw new Error(String(response.status));
      setCheck((await response.json()) as Comparison[]);
    } catch {
      setCheck("failed");
    }
  };

  const when = (iso: string | null | undefined) =>
    iso ? new Date(iso).toLocaleString(lang, { dateStyle: "medium", timeStyle: "short" }) : null;
  const summary = state ? supportSummary(state) : "";

  return (
    <div className="ba-wb-page ba-versions">
      <PageHead
        title={t("workbench.versions.title")}
        {...(help ? { help } : {})}
        narrow={narrow}
        texts={texts}
      >
        <p>{t("workbench.versions.lead")}</p>
      </PageHead>
      {failed && <Notice tone="bad">{t("workbench.versions.failed")}</Notice>}
      {!state && !failed && <p className="ba-versions__quiet">{t("workbench.versions.loading")}</p>}
      {state && (
        <>
          <section aria-labelledby="versions-app">
            <SectionTitle
              id="versions-app"
              action={
                <Button
                  small
                  onClick={() => {
                    copy(summary).then(
                      () => {
                        setCopied("yes");
                      },
                      () => {
                        setCopied("no");
                      },
                    );
                  }}
                >
                  {t("workbench.versions.copy")}
                </Button>
              }
            >
              {state.build.name}
            </SectionTitle>
            <Facts
              rows={[
                {
                  label: t("workbench.versions.version"),
                  value: shortVersion(state.build.version),
                },
                {
                  label: t("workbench.versions.commit"),
                  value: state.build.commit ? (
                    <code>{state.build.commit.slice(0, 7)}</code>
                  ) : (
                    t("workbench.versions.commit-unknown")
                  ),
                },
                { label: t("workbench.versions.built"), value: when(state.build.built) },
                ...Object.entries(state.build.digests ?? {}).map(([arch, digest]) => ({
                  label: t("workbench.versions.image", { arch }),
                  value: <code className="ba-versions__digest">{digest}</code>,
                })),
                { label: "Node.js", value: state.runtime.node },
                {
                  label: t("workbench.versions.system"),
                  value: `${state.runtime.platform} ${state.runtime.arch}${state.runtime.baseImage ? ` · ${state.runtime.baseImage}` : ""}`,
                },
                {
                  label: t("workbench.versions.container"),
                  value: state.runtime.container
                    ? t("workbench.versions.yes")
                    : t("workbench.versions.no"),
                },
                { label: t("workbench.versions.time-zone"), value: state.runtime.timeZone },
                {
                  label: t("workbench.versions.running-since"),
                  value: when(state.runtime.startedAt),
                },
                ...(Object.keys(state.libraries).length
                  ? [
                      {
                        label: t("workbench.versions.libraries"),
                        value: Object.entries(state.libraries)
                          .map(([n, v]) => `${n} ${v ?? "?"}`)
                          .join(", "),
                      },
                    ]
                  : []),
              ]}
            />
            {copied === "yes" && <Notice tone="good">{t("workbench.versions.copied")}</Notice>}
            {copied === "no" && (
              <>
                <Notice tone="warn">{t("workbench.versions.copy-failed")}</Notice>
                <pre className="ba-versions__summary">{summary}</pre>
              </>
            )}
          </section>

          <section aria-labelledby="versions-check">
            <SectionTitle
              id="versions-check"
              action={
                <Button
                  small
                  kind="primary"
                  busy={check === "running"}
                  onClick={() => void runCheck()}
                >
                  {check === "running"
                    ? t("workbench.versions.checking")
                    : t("workbench.versions.check")}
                </Button>
              }
            >
              {t("workbench.versions.check")}
            </SectionTitle>
            <p className="ba-versions__quiet">{t("workbench.versions.check-lead")}</p>
            {check === "failed" && (
              <Notice tone="bad">{t("workbench.versions.check-failed")}</Notice>
            )}
            {Array.isArray(check) && <CheckTable list={check} texts={texts} />}
          </section>

          <section aria-labelledby="versions-components">
            <SectionTitle
              id="versions-components"
              action={
                state.components ? (
                  <a
                    className="ba-button ba-button--small"
                    href={`${api}/versions/components.csv`}
                    download
                  >
                    {t("workbench.versions.components-csv")}
                  </a>
                ) : undefined
              }
            >
              {t("workbench.versions.components")}
            </SectionTitle>
            <p className="ba-versions__quiet">{t("workbench.versions.components-lead")}</p>
            {state.components ? (
              <Components
                summary={state.components}
                appName={state.build.name}
                texts={texts}
                api={api}
                fetcher={fetcher}
              />
            ) : (
              <p>{t("workbench.versions.components-none")}</p>
            )}
          </section>

          <section aria-labelledby="versions-packages">
            <SectionTitle id="versions-packages">{t("workbench.versions.packages")}</SectionTitle>
            {state.packages.length === 0 ? (
              <p>{t("workbench.versions.packages-none")}</p>
            ) : (
              <Facts
                framed={false}
                rows={state.packages.map((p) => ({
                  label: p.name,
                  value: `${p.id} · ${p.version}`,
                }))}
              />
            )}
          </section>
        </>
      )}
    </div>
  );
}

function CheckTable({
  list,
  texts,
}: {
  readonly list: readonly Comparison[];
  readonly texts: Texts;
}) {
  const t = texts.t;
  const groups: Comparison["group"][] = ["self", "app"];
  return (
    <div className="ba-versions__scroll">
      <table className="ba-versions__table">
        <thead>
          <tr>
            <th scope="col">{t("workbench.versions.column.component")}</th>
            <th scope="col">{t("workbench.versions.column.installed")}</th>
            <th scope="col">{t("workbench.versions.column.latest")}</th>
            <th scope="col">{t("workbench.versions.column.state")}</th>
          </tr>
        </thead>
        {groups.map((group) => {
          const rows = list.filter((c) => c.group === group);
          if (!rows.length) return null;
          return (
            <tbody key={group}>
              <tr>
                <th colSpan={4} scope="colgroup" className="ba-versions__group">
                  {t(`workbench.versions.group.${group}`)}
                </th>
              </tr>
              {rows.map((c) => (
                <tr key={c.component}>
                  <th scope="row">
                    {/^https?:\/\//u.test(c.source) ? (
                      <a href={c.source} target="_blank" rel="noreferrer">
                        {c.label}
                      </a>
                    ) : (
                      c.label
                    )}
                  </th>
                  <td>{c.installed ?? "–"}</td>
                  <td>{c.latest ?? "–"}</td>
                  <td>
                    <Tag tone={TONE[c.status]} small>
                      {t(`workbench.versions.status.${c.status}`)}
                    </Tag>
                    {c.note && (
                      <span className="ba-versions__note">{t(c.note.key, c.note.values)}</span>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          );
        })}
      </table>
    </div>
  );
}

const LIST_ID = "versions-component-list";

function Components({
  summary,
  appName,
  texts,
  api,
  fetcher,
}: {
  readonly summary: NonNullable<VersionsAnswer["components"]>;
  readonly appName: string;
  readonly texts: Texts;
  readonly api: string;
  readonly fetcher: typeof fetch;
}) {
  const [open, setOpen] = useState(false);
  const [filter, setFilter] = useState<ComponentFilter>({ part: null, licence: null });
  const show = (next: ComponentFilter) => {
    setFilter(next);
    setOpen(true);
    // After the list is there; the buttons above it stay where they are.
    requestAnimationFrame(() => {
      document.getElementById(LIST_ID)?.scrollIntoView?.({ block: "nearest" });
    });
  };
  const t = texts.t;
  const licence = (l: string) => l || t("workbench.versions.licence-none");
  const changes = summary.changes;
  const part = (title: string, items: readonly ReactNode[]) =>
    items.length > 0 && (
      <div className="ba-versions__change">
        <h3>
          {title} <span className="ba-versions__quiet">({items.length})</span>
        </h3>
        <ul>{items}</ul>
      </div>
    );
  return (
    <>
      <p>
        <strong>
          {t("workbench.versions.components-count", {
            count: summary.count.toLocaleString(texts.language),
          })}
        </strong>
      </p>
      {summary.parts.map((p) => (
        <div key={p.part} className="ba-versions__part">
          <h3>
            {t(`workbench.versions.part.${p.part}`)}{" "}
            <span className="ba-versions__quiet">({p.count.toLocaleString(texts.language)})</span>
          </h3>
          <p className="ba-versions__quiet">{t(`workbench.versions.part.${p.part}.lead`)}</p>
          <ul className="ba-versions__licences">
            {p.licences.map((l) => (
              <li key={l.licence}>
                <Button
                  small
                  aria-label={t("workbench.versions.licence-show", {
                    licence: licence(l.licence),
                    count: l.count,
                  })}
                  onClick={() => show({ part: p.part, licence: l.licence })}
                >
                  {licence(l.licence)} <strong>{l.count}</strong>
                </Button>
              </li>
            ))}
          </ul>
        </div>
      ))}
      <Disclosure
        open={open}
        onToggle={() => setOpen(!open)}
        controls={LIST_ID}
        className="ba-versions__all"
      >
        {t("workbench.versions.list")}
      </Disclosure>
      <div id={LIST_ID} hidden={!open}>
        {open && (
          <ComponentList
            appName={appName}
            texts={texts}
            api={api}
            fetcher={fetcher}
            filter={filter}
            onFilter={setFilter}
          />
        )}
      </div>
      {changes && summary.previous && (
        <div className="ba-versions__changes">
          <h3>{t("workbench.versions.changes", { version: summary.previous })}</h3>
          {changes.licence.length +
            changes.added.length +
            changes.removed.length +
            changes.updated.length ===
            0 && <p>{t("workbench.versions.changes-none", { version: summary.previous })}</p>}
          {part(
            t("workbench.versions.changes.licence"),
            changes.licence.map((c) => (
              <li key={`${c.kind}/${c.name}`}>
                <strong>{c.name}</strong>: {licence(c.before)} → <strong>{licence(c.after)}</strong>
              </li>
            )),
          )}
          {part(
            t("workbench.versions.changes.added"),
            changes.added.map((c) => (
              <li key={`${c.kind}/${c.name}`}>
                {c.name} {c.version} · {licence(c.licence)}
              </li>
            )),
          )}
          {part(
            t("workbench.versions.changes.removed"),
            changes.removed.map((c) => (
              <li key={`${c.kind}/${c.name}`}>
                {c.name} {c.version}
              </li>
            )),
          )}
          {part(
            t("workbench.versions.changes.updated"),
            changes.updated.map((c) => (
              <li key={`${c.kind}/${c.name}`}>
                {c.name} {c.before} → {c.after}
              </li>
            )),
          )}
        </div>
      )}
    </>
  );
}
