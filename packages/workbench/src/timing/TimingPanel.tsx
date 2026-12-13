import { useEffect, useId, useState } from "react";
import { Button, Notice } from "@basis-app/ui";
import type { Texts } from "../texts/texts.js";
import type { Measurement } from "./measurement.js";
import { PARTS, timingText, type Part, type RequestTiming } from "./timing.js";
import { browserFetch } from "../web/fetch.js";

/**
 * The timing panel at the bottom right (#76): per request and summed per page where the time went.
 * From Ablago (motom001/dms), path web/src/Messpanel.tsx. Shown only while the developer mode is
 * on for the own account; the app renders it then.
 */
const ms = (x: number | undefined, language: string) =>
  x === undefined
    ? "–"
    : `${x < 10 ? x.toLocaleString(language, { maximumFractionDigits: 1, minimumFractionDigits: 1 }) : Math.round(x).toLocaleString(language)} ms`;

const shortUrl = (url: string) =>
  url
    .replace(/^https?:\/\/[^/]+/u, "")
    .replace(/^\/api/u, "")
    .replace(/[0-9a-f]{8}-[0-9a-f-]{27}/gu, (x) => `${x.slice(0, 8)}…`);

export interface TimingPanelProps {
  readonly measurement: Measurement;
  readonly texts: Texts;
  readonly clipboard?: { writeText(text: string): Promise<void> };
  /** Starts open; default true. */
  readonly open?: boolean;
}

export function TimingPanel({
  measurement,
  texts,
  clipboard,
  open: initially = true,
}: TimingPanelProps) {
  const t = texts.t;
  const lang = texts.language;
  const ids = useId();
  const [open, setOpen] = useState(initially);
  const [, setTick] = useState(0);
  const [copied, setCopied] = useState<"ok" | "failed" | null>(null);
  useEffect(() => {
    measurement.setOn(true);
    const stop = measurement.subscribe(() => {
      setTick((x) => x + 1);
    });
    return () => {
      stop();
      measurement.setOn(false);
    };
  }, [measurement]);
  const page = measurement.page;
  const sum = (part: Part | "storeCount") => page.requests.reduce((a, r) => a + (r[part] ?? 0), 0);
  const name = (part: Part) => t(`workbench.timing.part.${part}`);
  const copy = async () => {
    try {
      await (clipboard ?? navigator.clipboard).writeText(timingText(page));
      setCopied("ok");
    } catch {
      setCopied("failed");
    }
  };
  return (
    <aside
      className={`ba-timing${open ? " ba-timing--open" : ""}`}
      aria-label={t("workbench.timing.title")}
    >
      <button
        type="button"
        className="ba-timing__head"
        aria-expanded={open}
        aria-controls={`${ids}-body`}
        onClick={() => {
          setOpen(!open);
        }}
      >
        <span>
          {page.untilShown === undefined
            ? t("workbench.timing.title")
            : t("workbench.timing.until-shown", { ms: ms(page.untilShown, lang) })}
        </span>
        <span className="ba-timing__quiet">
          {t("workbench.timing.requests", { count: page.requests.length })}
          {page.requests.some((r) => r.storeCount)
            ? ` · ${t("workbench.timing.queries", { count: sum("storeCount") })}`
            : ""}
        </span>
      </button>
      {open && (
        <div className="ba-timing__body" id={`${ids}-body`}>
          <p className="ba-timing__path">{page.path}</p>
          {page.requests.length === 0 && (
            <p className="ba-timing__quiet">{t("workbench.timing.none")}</p>
          )}
          {page.requests.length > 1 && (
            <p className="ba-timing__quiet">
              {t("workbench.timing.sum")}{" "}
              {PARTS.filter((p) => sum(p) >= 1)
                .map((p) => `${name(p)} ${ms(sum(p), lang)}`)
                .join(" · ")}
            </p>
          )}
          {page.requests.map((r) => (
            <div key={r.nr} className="ba-timing__request">
              <p className="ba-timing__line">
                <strong>{r.method}</strong> {shortUrl(r.url)}{" "}
                <span className={r.status >= 400 ? "ba-timing__bad" : "ba-timing__quiet"}>
                  {r.status}
                </span>{" "}
                · <strong>{ms(r.total + (r.paint ?? 0), lang)}</strong>
              </p>
              <Bar timing={r} />
              <ul className="ba-timing__parts">
                {PARTS.map((p) => (
                  <li
                    key={p}
                    className={`ba-timing--${p}`}
                    title={t(`workbench.timing.explain.${p}`)}
                  >
                    {p === "store"
                      ? t("workbench.timing.store", {
                          count: r.storeCount ?? 0,
                          ms: ms(r.store, lang),
                        })
                      : `${name(p)} ${ms(r[p], lang)}`}
                  </li>
                ))}
              </ul>
            </div>
          ))}
          <p className="ba-timing__quiet">{t("workbench.timing.note")}</p>
          {copied && (
            <Notice tone={copied === "ok" ? "good" : "warn"}>
              {t(copied === "ok" ? "workbench.timing.copied" : "workbench.timing.copy-failed")}
            </Notice>
          )}
          <Button small disabled={page.requests.length === 0} onClick={() => void copy()}>
            {t("workbench.timing.copy")}
          </Button>
        </div>
      )}
    </aside>
  );
}

function Bar({ timing }: { readonly timing: RequestTiming }) {
  const parts = PARTS.map((p) => ({ p, w: timing[p] ?? 0 }));
  const all = parts.reduce((a, x) => a + x.w, 0) || 1;
  return (
    <div className="ba-timing__bar" aria-hidden="true">
      {parts.map((x) => (
        <span
          key={x.p}
          className={`ba-timing--${x.p}`}
          style={{ width: `${String((x.w / all) * 100)}%` }}
        />
      ))}
    </div>
  );
}

export interface DeveloperModeSwitchProps {
  readonly texts: Texts;
  /** Default "/api/account/developer-mode". */
  readonly own?: string;
  readonly fetcher?: typeof fetch;
  /** After a change, e.g. to show or hide the panel. */
  readonly onChange?: (on: boolean) => void;
}

/** The switch for My account → Display (#75): for the own account only. */
export function DeveloperModeSwitch({
  texts,
  own = "/api/account/developer-mode",
  fetcher = browserFetch,
  onChange,
}: DeveloperModeSwitchProps) {
  const t = texts.t;
  const ids = useId();
  const [state, setState] = useState<{ on: boolean; allowed: boolean } | null>(null);
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    let live = true;
    void fetcher(own, { credentials: "same-origin", headers: { accept: "application/json" } })
      .then(async (r) => (r.ok ? ((await r.json()) as { on: boolean; allowed: boolean }) : null))
      .catch(() => null)
      .then((value) => {
        if (live) setState(value);
      });
    return () => {
      live = false;
    };
  }, [own, fetcher]);
  if (!state || (!state.allowed && !state.on)) return null;
  const turn = async (on: boolean) => {
    const r = await fetcher(own, {
      method: "PUT",
      credentials: "same-origin",
      headers: { accept: "application/json", "content-type": "application/json" },
      body: JSON.stringify({ on }),
    }).catch(() => null);
    if (!r?.ok) {
      setFailed(true);
      return;
    }
    setFailed(false);
    setState({ ...state, on });
    onChange?.(on);
  };
  return (
    <div className="ba-timing-switch">
      <label htmlFor={`${ids}-on`} className="ba-timing-switch__label">
        <input
          id={`${ids}-on`}
          type="checkbox"
          checked={state.on}
          onChange={(e) => void turn(e.currentTarget.checked)}
        />{" "}
        {t("workbench.timing.switch")}
      </label>
      <p className="ba-timing__quiet">{t("workbench.timing.switch-text")}</p>
      {failed && <Notice tone="bad">{t("workbench.timing.switch-failed")}</Notice>}
    </div>
  );
}
