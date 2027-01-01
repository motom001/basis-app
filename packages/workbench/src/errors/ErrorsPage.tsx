import { useCallback, useEffect, useState } from "react";
import {
  Button,
  ButtonRow,
  EntryList,
  Facts,
  ListEntry,
  Notice,
  Tag,
  ListHead,
} from "@basis-app/ui";
import { PageHead } from "../web/PageHead.js";
import type { Texts } from "../texts/texts.js";
import { errorIssue, githubIssueUrl, type ErrorGroup } from "./errors.js";
import { browserFetch } from "../web/fetch.js";

/**
 * Workbench → Maintenance and troubleshooting → Reported errors (#69). After Ablago
 * (motom001/dms), path web/src/werkbank/Fehlermeldungen.tsx: the list in the middle (open ones,
 * with "Show done ones"), the chosen error on the right with how often, since when, versions,
 * areas and the frames, "Mark as done" and "Report on GitHub" (a prefilled issue of the app's
 * repository; nothing is sent without that click).
 */
const CHANGED = "basis-app:errors-changed";
const changed = () => {
  if (typeof window !== "undefined") window.dispatchEvent(new Event(CHANGED));
};

interface Shared {
  readonly texts: Texts;
  readonly api?: string;
  readonly fetcher?: typeof fetch;
}

const get = (fetcher: typeof fetch, url: string, init?: RequestInit) =>
  fetcher(url, {
    credentials: "same-origin",
    ...init,
    headers: {
      accept: "application/json",
      ...(init?.body ? { "content-type": "application/json" } : {}),
    },
  });

const when = (iso: string, language: string) =>
  new Date(iso).toLocaleString(language, { dateStyle: "medium", timeStyle: "short" });

export interface ErrorListProps extends Shared {
  /** Heading of the list; default "Reported errors". */
  readonly title?: string;
  /** The chosen error. */
  readonly current?: string;
  /** Where an error's page is, usually `areas.href("errors", id)`. */
  readonly hrefOf: (id: string) => string;
}

export function ErrorList({
  texts,
  api = "/api/workbench",
  fetcher = browserFetch,
  title = texts.t("workbench.errors.title"),
  current,
  hrefOf,
}: ErrorListProps) {
  const t = texts.t;
  const [done, setDone] = useState(false);
  const [list, setList] = useState<ErrorGroup[] | null>(null);
  const [failed, setFailed] = useState(false);
  const load = useCallback(async () => {
    try {
      const response = await get(fetcher, `${api}/errors${done ? "?done=1" : ""}`);
      if (!response.ok) throw new Error(String(response.status));
      setList((await response.json()) as ErrorGroup[]);
      setFailed(false);
    } catch {
      setFailed(true);
    }
  }, [api, fetcher, done]);
  useEffect(() => {
    void load();
    const again = () => void load();
    window.addEventListener(CHANGED, again);
    return () => {
      window.removeEventListener(CHANGED, again);
    };
  }, [load]);
  return (
    <div className="ba-errors-list">
      <ListHead title={title} />
      <label className="ba-errors-list__done">
        <input
          type="checkbox"
          checked={done}
          onChange={(e) => {
            setDone(e.currentTarget.checked);
          }}
        />{" "}
        {t("workbench.errors.show-done")}
      </label>
      {failed && <Notice tone="bad">{t("workbench.errors.failed")}</Notice>}
      {!list && !failed && <p className="ba-errors__quiet">{t("workbench.errors.loading")}</p>}
      {list && list.length === 0 && (
        <p className="ba-errors__quiet">
          {t(done ? "workbench.errors.none-done" : "workbench.errors.none")}
        </p>
      )}
      {list && list.length > 0 && (
        <EntryList label={title}>
          {list.map((g) => (
            <ListEntry
              key={g.id}
              href={hrefOf(g.id)}
              current={g.id === current}
              title={g.message || g.name}
              id={g.name}
              tag={
                <Tag tone={g.source === "server" ? "bad" : "warn"} small>
                  {t(`workbench.errors.source.${g.source}`)}
                </Tag>
              }
              sub={`${t("workbench.errors.times", { count: g.count })} · ${t("workbench.errors.last", { time: when(g.last, texts.language) })}`}
            />
          ))}
        </EntryList>
      )}
    </div>
  );
}

export interface ErrorDetailProps extends Shared {
  readonly id: string;
  readonly help?: string;
  readonly narrow?: boolean;
  /** The app, for the issue: name, version and its repository on GitHub ("owner/name"). */
  readonly app: { readonly name: string; readonly version: string; readonly repository?: string };
  /** Issue template of the app's repository, e.g. "bug.yml". */
  readonly template?: string;
  /** After removing: back to the list. */
  readonly onRemoved?: () => void;
}

export function ErrorDetail({
  texts,
  api = "/api/workbench",
  fetcher = browserFetch,
  id,
  help,
  narrow = false,
  app,
  template,
  onRemoved,
}: ErrorDetailProps) {
  const t = texts.t;
  const lang = texts.language;
  const [group, setGroup] = useState<ErrorGroup | null | "missing">(null);
  useEffect(() => {
    let live = true;
    void (async () => {
      const response = await get(fetcher, `${api}/errors/${encodeURIComponent(id)}`);
      const value = response.ok ? ((await response.json()) as ErrorGroup) : "missing";
      if (live) setGroup(value);
    })().catch(() => {
      if (live) setGroup("missing");
    });
    return () => {
      live = false;
    };
  }, [api, fetcher, id]);

  if (group === null) return <p className="ba-errors__quiet">{t("workbench.errors.loading")}</p>;
  if (group === "missing") return <Notice tone="warn">{t("workbench.errors.not-found")}</Notice>;

  const mark = async (done: boolean) => {
    const response = await get(fetcher, `${api}/errors/${encodeURIComponent(id)}/done`, {
      method: "PUT",
      body: JSON.stringify({ done }),
    });
    if (response.ok) {
      setGroup((await response.json()) as ErrorGroup);
      changed();
    }
  };
  const remove = async () => {
    const response = await get(fetcher, `${api}/errors/${encodeURIComponent(id)}`, {
      method: "DELETE",
    });
    if (response.ok) {
      changed();
      onRemoved?.();
    }
  };
  const issue = app.repository
    ? githubIssueUrl(app.repository, {
        ...errorIssue(group, app),
        ...(template ? { template } : {}),
      })
    : null;

  return (
    <div className="ba-wb-page ba-errors">
      <PageHead
        title={group.message || group.name}
        over={t("workbench.errors.title")}
        {...(help ? { help } : {})}
        narrow={narrow}
        texts={texts}
      >
        <p>
          <code>{group.name}</code>
        </p>
      </PageHead>
      {group.done && (
        <Notice tone="good">
          {t("workbench.errors.done-by", { by: group.doneBy ?? "?", time: when(group.done, lang) })}
        </Notice>
      )}
      <Facts
        rows={[
          {
            label: t("workbench.errors.where"),
            value: t(`workbench.errors.source.${group.source}`),
          },
          {
            label: t("workbench.errors.how-often"),
            value: t("workbench.errors.times", { count: group.count }),
          },
          { label: t("workbench.errors.first"), value: when(group.first, lang) },
          { label: t("workbench.errors.latest"), value: when(group.last, lang) },
          { label: t("workbench.errors.versions"), value: group.versions.join(", ") },
          { label: t("workbench.errors.areas"), value: group.areas.join(", ") },
        ]}
      />
      {group.stack && (
        <>
          <h3 className="ba-errors__h">{t("workbench.errors.stack")}</h3>
          <pre className="ba-errors__stack">{group.stack}</pre>
        </>
      )}
      <ButtonRow>
        {group.done ? (
          <Button onClick={() => void mark(false)}>{t("workbench.errors.reopen")}</Button>
        ) : (
          <Button kind="primary" onClick={() => void mark(true)}>
            {t("workbench.errors.mark-done")}
          </Button>
        )}
        {issue && (
          <a className="ba-button" href={issue} target="_blank" rel="noreferrer">
            {t("workbench.errors.report")}
          </a>
        )}
        <Button kind="danger" onClick={() => void remove()}>
          {t("workbench.errors.remove")}
        </Button>
      </ButtonRow>
      {issue && <p className="ba-errors__quiet">{t("workbench.errors.report-hint")}</p>}
      <p className="ba-errors__quiet">{t("workbench.errors.privacy")}</p>
    </div>
  );
}

/** The page on the right before an error is chosen (phone: the list comes first). */
export function ErrorsLead({
  texts,
  help,
  narrow = false,
  reports = false,
}: {
  readonly texts: Texts;
  readonly help?: string;
  readonly narrow?: boolean;
  /** People can report errors too (`ReportDialog`): says where. */
  readonly reports?: boolean;
}) {
  return (
    <div className="ba-wb-page ba-errors">
      <PageHead
        title={texts.t("workbench.errors.title")}
        {...(help ? { help } : {})}
        narrow={narrow}
        texts={texts}
      >
        <p>{texts.t("workbench.errors.lead")}</p>
        {reports && <p>{texts.t("workbench.errors.lead-reports")}</p>}
      </PageHead>
      <p className="ba-errors__quiet">{texts.t("workbench.errors.privacy")}</p>
    </div>
  );
}
