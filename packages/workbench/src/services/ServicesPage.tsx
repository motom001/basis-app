import { useCallback, useEffect, useState } from "react";
import { Notice, SectionTitle, Tag } from "@basis-app/ui";
import { PageHead } from "../web/PageHead.js";
import type { Texts } from "../texts/texts.js";
import type { CallResult, ServicesAnswer } from "./services.js";
import { browserFetch } from "../web/fetch.js";

/**
 * Workbench → Maintenance and troubleshooting → External services (#66). From Ablago
 * (motom001/dms), path web/src/werkbank/ExterneDienste.tsx, without AI tokens and costs: per
 * service the calls of the chosen period, error rate, mean and p95, the last call and this month's
 * sums; below the last calls and the sums of earlier months.
 */
export interface ServicesPageProps {
  readonly texts: Texts;
  readonly api?: string;
  readonly help?: string;
  readonly narrow?: boolean;
  /** Only the calls of this package (the package's own page). */
  readonly package?: string;
  readonly fetcher?: typeof fetch;
}

const PERIODS = [1, 24, 168, 720] as const;
const TONE: Record<CallResult, "good" | "bad" | "warn"> = {
  ok: "good",
  error: "bad",
  timeout: "warn",
};

export function amount(value: number, language: string): string {
  const units = ["B", "KB", "MB", "GB", "TB"];
  let v = value;
  let unit = 0;
  while (v >= 1024 && unit < units.length - 1) {
    v /= 1024;
    unit += 1;
  }
  return `${v.toLocaleString(language, { maximumFractionDigits: unit >= 2 ? 1 : 0 })} ${units[unit] ?? "B"}`;
}

export function ServicesPage({
  texts,
  api = "/api/workbench",
  help,
  narrow = false,
  package: pkg,
  fetcher = browserFetch,
}: ServicesPageProps) {
  const [hours, setHours] = useState(24);
  const [state, setState] = useState<ServicesAnswer | null>(null);
  const [failed, setFailed] = useState(false);
  const t = texts.t;
  const lang = texts.language;
  const load = useCallback(async () => {
    try {
      const query = new URLSearchParams({ hours: String(hours), ...(pkg ? { package: pkg } : {}) });
      const response = await fetcher(`${api}/services?${query.toString()}`, {
        credentials: "same-origin",
        headers: { accept: "application/json" },
      });
      if (!response.ok) throw new Error(String(response.status));
      setState((await response.json()) as ServicesAnswer);
      setFailed(false);
    } catch {
      setFailed(true);
    }
  }, [api, fetcher, hours, pkg]);
  useEffect(() => {
    void load();
  }, [load]);

  const name = (service: string) =>
    texts.has(`workbench.services.service.${service}`)
      ? t(`workbench.services.service.${service}`)
      : service;
  const ms = (v: number | null) => (v === null ? "–" : `${v.toLocaleString(lang)} ms`);
  const when = (iso: string | null) =>
    iso === null
      ? "–"
      : new Date(iso).toLocaleString(lang, { dateStyle: "short", timeStyle: "short" });
  const rate = (errors: number, calls: number) =>
    calls === 0 ? "–" : `${(Math.round((errors / calls) * 1000) / 10).toLocaleString(lang)} %`;

  return (
    <div className="ba-wb-page ba-services">
      <PageHead
        title={t("workbench.services.title")}
        {...(help ? { help } : {})}
        narrow={narrow}
        texts={texts}
      >
        <p>{t("workbench.services.lead")}</p>
      </PageHead>
      <label className="ba-services__period">
        {t("workbench.services.period")}{" "}
        <select
          value={hours}
          onChange={(e) => {
            setHours(Number(e.currentTarget.value));
          }}
        >
          {PERIODS.map((h) => (
            <option key={h} value={h}>
              {t("workbench.services.hours", { count: h })}
            </option>
          ))}
        </select>
      </label>
      {failed && <Notice tone="bad">{t("workbench.services.failed")}</Notice>}
      {!state && !failed && <p className="ba-services__quiet">{t("workbench.services.loading")}</p>}
      {state && (
        <>
          {state.services.length === 0 ? (
            <p>{t("workbench.services.none", { count: state.hours })}</p>
          ) : (
            <div className="ba-services__scroll">
              <table className="ba-services__table">
                <thead>
                  <tr>
                    <th scope="col">{t("workbench.services.column.service")}</th>
                    <th scope="col">{t("workbench.services.column.calls")}</th>
                    <th scope="col">{t("workbench.services.column.error-rate")}</th>
                    <th scope="col">{t("workbench.services.column.mean")}</th>
                    <th scope="col">{t("workbench.services.column.p95")}</th>
                    <th scope="col">{t("workbench.services.column.first")}</th>
                    <th scope="col">{t("workbench.services.column.data")}</th>
                    <th scope="col">{t("workbench.services.column.last")}</th>
                    <th scope="col">{t("workbench.services.column.month")}</th>
                  </tr>
                </thead>
                <tbody>
                  {state.services.map((s) => (
                    <tr key={`${s.service}/${s.package ?? ""}`}>
                      <th scope="row">
                        {name(s.service)}
                        <span className="ba-services__from">
                          {s.package ?? t("workbench.services.app")}
                        </span>
                        {s.failingInARow >= 3 && (
                          <Tag tone="bad" small>
                            {t("workbench.services.failing", { count: s.failingInARow })}
                          </Tag>
                        )}
                      </th>
                      <td>{s.calls}</td>
                      <td>{rate(s.errors + s.timeouts, s.calls)}</td>
                      <td>{ms(s.meanMs)}</td>
                      <td>{ms(s.p95Ms)}</td>
                      <td>{ms(s.firstMs)}</td>
                      <td>
                        {t("workbench.services.out-in", {
                          sent: amount(s.sent, lang),
                          received: amount(s.received, lang),
                        })}
                      </td>
                      <td>{when(s.last)}</td>
                      <td>
                        {t("workbench.services.month-sum", {
                          calls: s.month.calls,
                          errors: s.month.errors,
                        })}
                        <span className="ba-services__from">
                          {t("workbench.services.out-in", {
                            sent: amount(s.month.sent, lang),
                            received: amount(s.month.received, lang),
                          })}
                        </span>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
          {state.last.length > 0 && (
            <section aria-labelledby="services-last">
              <SectionTitle id="services-last">{t("workbench.services.last")}</SectionTitle>
              <div className="ba-services__scroll">
                <table className="ba-services__table">
                  <thead>
                    <tr>
                      <th scope="col">{t("workbench.services.column.time")}</th>
                      <th scope="col">{t("workbench.services.column.service")}</th>
                      <th scope="col">{t("workbench.services.column.purpose")}</th>
                      <th scope="col">{t("workbench.services.column.duration")}</th>
                      <th scope="col">{t("workbench.services.column.data")}</th>
                      <th scope="col">{t("workbench.services.column.result")}</th>
                      <th scope="col">{t("workbench.services.column.account")}</th>
                    </tr>
                  </thead>
                  <tbody>
                    {state.last.map((c, i) => (
                      <tr key={`${c.time}-${String(i)}`}>
                        <td>{when(c.time)}</td>
                        <td>
                          {name(c.service)}
                          <span className="ba-services__from">
                            {c.package ?? t("workbench.services.app")}
                          </span>
                        </td>
                        <td>{c.purpose ?? "–"}</td>
                        <td>{ms(c.ms)}</td>
                        <td>
                          {t("workbench.services.out-in", {
                            sent: amount(c.sent, lang),
                            received: amount(c.received, lang),
                          })}
                        </td>
                        <td>
                          <Tag tone={TONE[c.result]} small>
                            {t(`workbench.services.result.${c.result}`)}
                          </Tag>
                        </td>
                        <td>{c.account ?? t("workbench.services.background")}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </section>
          )}
          {state.months.length > 0 && (
            <section aria-labelledby="services-months">
              <SectionTitle id="services-months">{t("workbench.services.months")}</SectionTitle>
              <ul className="ba-services__months">
                {state.months.map((m) => (
                  <li key={`${m.month}/${m.service}/${m.package ?? ""}`}>
                    <strong>{m.month}</strong> {name(m.service)}
                    {m.package ? ` · ${m.package}` : ""}:{" "}
                    {t("workbench.services.month-sum", {
                      calls: m.calls.toLocaleString(lang),
                      errors: m.errors.toLocaleString(lang),
                    })}
                  </li>
                ))}
              </ul>
            </section>
          )}
          <p className="ba-services__quiet">{t("workbench.services.privacy")}</p>
          <p className="ba-services__quiet">
            {t("workbench.services.months-lead", { days: state.rawDays, months: state.keptMonths })}
          </p>
        </>
      )}
    </div>
  );
}
