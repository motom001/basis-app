import { useCallback, useEffect, useId, useMemo, useState } from "react";
import {
  Button,
  ButtonRow,
  Disclosure,
  EntryList,
  Facts,
  ListEntry,
  Notice,
  Tag,
  ListHead,
} from "@basis-app/ui";
import { PageHead } from "../web/PageHead.js";
import type { Texts } from "../texts/texts.js";
import { githubIssueUrl } from "../errors/errors.js";
import {
  beginningOf,
  detailsLines,
  IMAGE_BYTES,
  IMAGE_TYPES,
  IMAGES_MAX,
  reportIssue,
  reportText,
  TEXT_MAX,
  type MyReport,
  type Report,
  type TechnicalDetails,
} from "./report.js";
import { browserFetch } from "../web/fetch.js";
import { countsChanged } from "../web/changed.js";

/**
 * Report a problem (#77). After Ablago (motom001/dms), paths web/src/profil/FehlerMelden.tsx,
 * MeineMeldungen.tsx and web/src/werkbank/Meldungen.tsx.
 *
 * - `ReportProblem`: for every signed-in person (an account page of the app). Text, up to two
 *   screenshots (also pasted), the technical details to look at, "Send" and "Copy to clipboard".
 * - `MyReports`: what the person reported, open or done.
 * - `ReportList`, `ReportDetail`: the reports in the Workbench, next to the reported errors, with
 *   "Open a prefilled GitHub issue".
 */
const CHANGED = "basis-app:reports-changed";
const changed = () => {
  if (typeof window !== "undefined") window.dispatchEvent(new Event(CHANGED));
  countsChanged();
};

const call = (fetcher: typeof fetch, url: string, init?: RequestInit) =>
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
const day = (iso: string, language: string) =>
  new Date(iso).toLocaleDateString(language, { dateStyle: "medium" });

interface Picked {
  readonly name: string;
  readonly type: string;
  readonly size: number;
  readonly data: string;
}

const readAsDataUrl = (file: Blob) =>
  new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      resolve(String(reader.result));
    };
    reader.onerror = () => {
      reject(reader.error ?? new Error("read"));
    };
    reader.readAsDataURL(file);
  });

export interface ReportProblemProps {
  readonly texts: Texts;
  /** The details to send, usually `() => collectDetails({ app, pages: trail.pages(), errors: reporter.recent() })`. */
  readonly details: () => TechnicalDetails;
  /** Default "/api/reports". */
  readonly own?: string;
  readonly fetcher?: typeof fetch;
  readonly help?: string;
  readonly narrow?: boolean;
  /** Inside `ReportDialog`: the window already has the title. */
  readonly inDialog?: boolean;
  /** Text to begin with, e.g. what the person had typed before closing the window. */
  readonly draft?: string;
  /** Called with the text as it is typed, and with "" once it was sent. */
  readonly onDraft?: (text: string) => void;
  /** Shows "My reports" below the form; default true. */
  readonly mine?: boolean;
  /** For tests: the clipboard. */
  readonly clipboard?: { writeText(text: string): Promise<void> };
}

export function ReportProblem({
  texts,
  details,
  own = "/api/reports",
  fetcher = browserFetch,
  help,
  narrow = false,
  inDialog = false,
  draft = "",
  onDraft,
  mine = true,
  clipboard,
}: ReportProblemProps) {
  const t = texts.t;
  const ids = useId();
  const [text, setText] = useState(draft);
  const [images, setImages] = useState<Picked[]>([]);
  const [open, setOpen] = useState(false);
  const [state, setState] = useState<"idle" | "sending" | "sent">("idle");
  const [problem, setProblem] = useState<string | null>(null);
  const [copied, setCopied] = useState<"ok" | "failed" | null>(null);
  const [round, setRound] = useState(0);
  // The details are taken when the page opens and again on each look, so what is shown is what is sent.
  const [shown, setShown] = useState<TechnicalDetails>(() => details());

  const add = async (files: readonly File[]) => {
    setProblem(null);
    const room = IMAGES_MAX - images.length;
    if (files.length > room) setProblem(t("workbench.report.problem.images", { max: IMAGES_MAX }));
    const next: Picked[] = [];
    for (const file of files.slice(0, Math.max(0, room))) {
      if (!(IMAGE_TYPES as readonly string[]).includes(file.type)) {
        setProblem(t("workbench.report.problem.image-type"));
        continue;
      }
      if (file.size > IMAGE_BYTES) {
        setProblem(t("workbench.report.problem.image-size", { max: IMAGE_BYTES / 1024 / 1024 }));
        continue;
      }
      next.push({
        name: file.name || `image-${String(images.length + next.length + 1)}`,
        type: file.type,
        size: file.size,
        data: await readAsDataUrl(file),
      });
    }
    if (next.length) setImages((old) => [...old, ...next].slice(0, IMAGES_MAX));
  };

  const send = async () => {
    setProblem(null);
    setCopied(null);
    const clean = text.trim();
    if (!clean) {
      setProblem(t("workbench.report.problem.text"));
      return;
    }
    if (clean.length > TEXT_MAX) {
      setProblem(t("workbench.report.problem.too-long", { max: TEXT_MAX }));
      return;
    }
    const now = details();
    setShown(now);
    setState("sending");
    try {
      const response = await call(fetcher, own, {
        method: "POST",
        body: JSON.stringify({
          text: clean,
          details: now,
          images: images.map((i) => ({ name: i.name, data: i.data })),
        }),
      });
      if (!response.ok) {
        const answer = (await response.json().catch(() => ({}))) as {
          error?: string;
          values?: Record<string, number>;
        };
        setProblem(
          answer.error?.startsWith("workbench.report.")
            ? t(answer.error, answer.values)
            : t("workbench.report.failed"),
        );
        setState("idle");
        return;
      }
      setState("sent");
      onDraft?.("");
      // Whoever may see the reports gets the new count right away.
      countsChanged();
      setRound((r) => r + 1);
    } catch {
      setProblem(t("workbench.report.failed"));
      setState("idle");
    }
  };

  const copy = async () => {
    const now = details();
    setShown(now);
    try {
      const target = clipboard ?? navigator.clipboard;
      await target.writeText(reportText(text, now));
      setCopied("ok");
    } catch {
      setCopied("failed");
    }
  };

  const again = () => {
    setText("");
    setImages([]);
    setOpen(false);
    setProblem(null);
    setCopied(null);
    setShown(details());
    setState("idle");
  };

  return (
    <div className="ba-wb-page ba-report">
      {!inDialog && (
        <PageHead
          title={t("workbench.report.title")}
          over={t("workbench.report.over")}
          {...(help ? { help } : {})}
          narrow={narrow}
          texts={texts}
        >
          <p>{t("workbench.report.lead")}</p>
        </PageHead>
      )}
      {state === "sent" ? (
        <>
          <Notice tone="good">{t("workbench.report.sent")}</Notice>
          <ButtonRow>
            <Button onClick={again}>{t("workbench.report.another")}</Button>
          </ButtonRow>
        </>
      ) : (
        <form
          className="ba-report__form"
          onSubmit={(e) => {
            e.preventDefault();
            void send();
          }}
        >
          <label className="ba-report__label" htmlFor={`${ids}-text`}>
            {t("workbench.report.text")}
          </label>
          <textarea
            id={`${ids}-text`}
            className="ba-report__text"
            name="text"
            rows={6}
            maxLength={TEXT_MAX}
            placeholder={t("workbench.report.placeholder")}
            value={text}
            onChange={(e) => {
              setText(e.currentTarget.value);
              onDraft?.(e.currentTarget.value);
            }}
            onPaste={(e) => {
              const files = Array.from(e.clipboardData.files).filter((f) =>
                f.type.startsWith("image/"),
              );
              if (files.length) {
                e.preventDefault();
                void add(files);
              }
            }}
          />
          <label className="ba-report__label" htmlFor={`${ids}-images`}>
            {t("workbench.report.images")}
          </label>
          <input
            id={`${ids}-images`}
            className="ba-report__file"
            type="file"
            accept={IMAGE_TYPES.join(",")}
            multiple
            disabled={images.length >= IMAGES_MAX}
            onChange={(e) => {
              const files = Array.from(e.currentTarget.files ?? []);
              e.currentTarget.value = "";
              void add(files);
            }}
          />
          <p className="ba-report__quiet">{t("workbench.report.images-hint")}</p>
          {images.length > 0 && (
            <ul className="ba-report__images">
              {images.map((image, i) => (
                <li key={`${image.name}-${String(i)}`}>
                  <img src={image.data} alt={image.name} />
                  <span>{image.name}</span>
                  <Button
                    kind="link"
                    small
                    onClick={() => {
                      setImages((old) => old.filter((_, j) => j !== i));
                    }}
                  >
                    {t("workbench.report.image-remove", { name: image.name })}
                  </Button>
                </li>
              ))}
            </ul>
          )}
          <div className="ba-report__details">
            <Disclosure
              open={open}
              controls={`${ids}-details`}
              onToggle={() => {
                if (!open) setShown(details());
                setOpen(!open);
              }}
            >
              {t("workbench.report.details")}
            </Disclosure>
            {open && (
              <div id={`${ids}-details`}>
                <p className="ba-report__quiet">{t("workbench.report.details-hint")}</p>
                <pre className="ba-report__pre">{detailsLines(shown).join("\n")}</pre>
              </div>
            )}
          </div>
          {problem && <Notice tone="bad">{problem}</Notice>}
          {copied && (
            <Notice tone={copied === "ok" ? "good" : "warn"}>
              {t(copied === "ok" ? "workbench.report.copied" : "workbench.report.copy-failed")}
            </Notice>
          )}
          <ButtonRow>
            <Button kind="primary" type="submit" disabled={state === "sending"}>
              {t(state === "sending" ? "workbench.report.sending" : "workbench.report.send")}
            </Button>
            <Button onClick={() => void copy()}>{t("workbench.report.copy")}</Button>
          </ButtonRow>
        </form>
      )}
      {mine && <MyReports texts={texts} own={own} fetcher={fetcher} key={round} />}
    </div>
  );
}

export interface MyReportsProps {
  readonly texts: Texts;
  readonly own?: string;
  readonly fetcher?: typeof fetch;
}

export function MyReports({ texts, own = "/api/reports", fetcher = browserFetch }: MyReportsProps) {
  const t = texts.t;
  const [list, setList] = useState<MyReport[] | null>(null);
  useEffect(() => {
    let live = true;
    void call(fetcher, `${own}/mine`)
      .then(async (r) => (r.ok ? ((await r.json()) as MyReport[]) : []))
      .catch(() => [])
      .then((value) => {
        if (live) setList(value);
      });
    return () => {
      live = false;
    };
  }, [own, fetcher]);
  if (!list) return null;
  return (
    <section className="ba-report__mine">
      <h2 className="ba-report__h">{t("workbench.report.mine")}</h2>
      {list.length === 0 ? (
        <p className="ba-report__quiet">{t("workbench.report.mine-none")}</p>
      ) : (
        <ul className="ba-report__mine-list">
          {list.map((r) => (
            <li key={r.id}>
              <span className="ba-report__date">{day(r.created, texts.language)}</span>
              <span className="ba-report__beginning">
                {r.beginning ?? <em>{t("workbench.report.removed")}</em>}
              </span>
              <Tag tone={r.done ? "good" : "warn"} small>
                {t(r.done ? "workbench.report.done" : "workbench.report.open")}
              </Tag>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

interface Shared {
  readonly texts: Texts;
  readonly api?: string;
  readonly fetcher?: typeof fetch;
}

export interface ReportListProps extends Shared {
  readonly current?: string;
  /** Where a report's page is, usually `areas.href("errors", "report-" + id)` or the app's own. */
  readonly hrefOf: (id: string) => string;
  /** Names for account ids, e.g. from the accounts list; otherwise the id is shown. */
  readonly nameOf?: (account: string) => string;
}

export function ReportList({
  texts,
  api = "/api/workbench",
  fetcher = browserFetch,
  current,
  hrefOf,
  nameOf = (a) => a,
}: ReportListProps) {
  const t = texts.t;
  const [done, setDone] = useState(false);
  const [list, setList] = useState<Report[] | null>(null);
  const [failed, setFailed] = useState(false);
  const load = useCallback(async () => {
    try {
      const response = await call(fetcher, `${api}/reports${done ? "?done=1" : ""}`);
      if (!response.ok) throw new Error(String(response.status));
      setList((await response.json()) as Report[]);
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
    <div className="ba-report-list">
      <ListHead title={t("workbench.reports.title")} />
      <label className="ba-report-list__done">
        <input
          type="checkbox"
          checked={done}
          onChange={(e) => {
            setDone(e.currentTarget.checked);
          }}
        />{" "}
        {t("workbench.reports.show-done")}
      </label>
      {failed && <Notice tone="bad">{t("workbench.report.failed")}</Notice>}
      {list && list.length === 0 && (
        <p className="ba-report__quiet">
          {t(done ? "workbench.reports.none-done" : "workbench.reports.none")}
        </p>
      )}
      {list && list.length > 0 && (
        <EntryList label={t("workbench.reports.title")}>
          {list.map((r) => (
            <ListEntry
              key={r.id}
              href={hrefOf(r.id)}
              current={r.id === current}
              title={beginningOf(r.text)}
              {...(r.images.length
                ? {
                    tag: (
                      <Tag tone="muted" small>
                        {t("workbench.reports.image-count", { count: r.images.length })}
                      </Tag>
                    ),
                  }
                : {})}
              sub={`${r.account ? nameOf(r.account) : "–"} · ${when(r.created, texts.language)}`}
            />
          ))}
        </EntryList>
      )}
    </div>
  );
}

export interface ReportDetailProps extends Shared {
  readonly id: string;
  readonly help?: string;
  readonly narrow?: boolean;
  /** The app's repository on GitHub ("owner/name"), for the prefilled issue. */
  readonly repository?: string;
  /** Issue template of the app's repository, e.g. "bug.yml". */
  readonly template?: string;
  readonly labels?: readonly string[];
  readonly nameOf?: (account: string) => string;
  readonly onRemoved?: () => void;
}

export function ReportDetail({
  texts,
  api = "/api/workbench",
  fetcher = browserFetch,
  id,
  help,
  narrow = false,
  repository,
  template,
  labels,
  nameOf = (a) => a,
  onRemoved,
}: ReportDetailProps) {
  const t = texts.t;
  const lang = texts.language;
  const [report, setReport] = useState<Report | null | "missing">(null);
  const base = `${api}/reports/${encodeURIComponent(id)}`;
  useEffect(() => {
    let live = true;
    void (async () => {
      const response = await call(fetcher, base);
      const value = response.ok ? ((await response.json()) as Report) : "missing";
      if (live) setReport(value);
    })().catch(() => {
      if (live) setReport("missing");
    });
    return () => {
      live = false;
    };
  }, [base, fetcher]);

  const issue = useMemo(() => {
    if (!repository || report === null || report === "missing") return null;
    return githubIssueUrl(repository, {
      ...reportIssue(report),
      ...(template ? { template } : {}),
      ...(labels ? { labels } : {}),
    });
  }, [repository, report, template, labels]);

  if (report === null) return null;
  if (report === "missing") return <Notice tone="warn">{t("workbench.reports.not-found")}</Notice>;

  const mark = async (done: boolean) => {
    const response = await call(fetcher, `${base}/done`, {
      method: "PUT",
      body: JSON.stringify({ done }),
    });
    if (response.ok) {
      setReport((await response.json()) as Report);
      changed();
    }
  };
  const remove = async () => {
    const response = await call(fetcher, base, { method: "DELETE" });
    if (response.ok) {
      changed();
      onRemoved?.();
    }
  };
  const d = report.details as Partial<TechnicalDetails>;
  const lines =
    typeof d.app === "object" && Array.isArray(d.pages) && Array.isArray(d.errors)
      ? detailsLines(d as TechnicalDetails)
      : [JSON.stringify(report.details, null, 2)];

  return (
    <div className="ba-wb-page ba-report">
      <PageHead
        title={beginningOf(report.text)}
        over={t("workbench.reports.title")}
        {...(help ? { help } : {})}
        narrow={narrow}
        texts={texts}
      />
      {report.done && (
        <Notice tone="good">
          {t("workbench.reports.done-by", {
            by: report.doneBy ?? "?",
            time: when(report.done, lang),
          })}
        </Notice>
      )}
      <Facts
        rows={[
          {
            label: t("workbench.reports.from"),
            value: report.account ? nameOf(report.account) : "–",
          },
          { label: t("workbench.reports.created"), value: when(report.created, lang) },
        ]}
      />
      <p className="ba-report__body">{report.text}</p>
      {report.images.length > 0 && (
        <>
          <h3 className="ba-report__h">{t("workbench.reports.images")}</h3>
          <ul className="ba-report__images ba-report__images--large">
            {report.images.map((image) => (
              <li key={image.nr}>
                <a href={`${base}/images/${String(image.nr)}`} target="_blank" rel="noreferrer">
                  <img src={`${base}/images/${String(image.nr)}`} alt={image.name} />
                </a>
                <span>{image.name}</span>
              </li>
            ))}
          </ul>
        </>
      )}
      <h3 className="ba-report__h">{t("workbench.reports.details")}</h3>
      <pre className="ba-report__pre">{lines.join("\n")}</pre>
      <ButtonRow>
        {report.done ? (
          <Button onClick={() => void mark(false)}>{t("workbench.reports.reopen")}</Button>
        ) : (
          <Button kind="primary" onClick={() => void mark(true)}>
            {t("workbench.reports.mark-done")}
          </Button>
        )}
        {issue && (
          <a
            className="ba-button ba-button--secondary"
            href={issue}
            target="_blank"
            rel="noreferrer"
          >
            {t("workbench.reports.issue")}
          </a>
        )}
        <Button kind="danger" onClick={() => void remove()}>
          {t("workbench.reports.remove")}
        </Button>
      </ButtonRow>
      {issue && <p className="ba-report__quiet">{t("workbench.reports.issue-hint")}</p>}
    </div>
  );
}
