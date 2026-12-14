import { useCallback, useEffect, useId, useState } from "react";
import { Notice, SectionTitle } from "@basis-app/ui";
import type { Texts } from "../texts/texts.js";
import { browserFetch } from "../web/fetch.js";

/**
 * Where the web interface answers (#301): from everywhere, or from the local network only while AI assistants
 * keep reaching the MCP endpoint from outside. Reads and switches `GET/PUT {api}` of `webAccessRoutes`
 * (`@basis-app/server`). Admins, fresh sign-in; "local network only" can only be chosen from inside it.
 */
export type WebAccessMode = "everywhere" | "local";

export interface WebAccessSettingProps {
  readonly texts: Texts;
  /** Default `/api/web-access`. */
  readonly api?: string;
  /** Where a fresh sign-in starts; `next` is added. Default `/signin/fresh`. */
  readonly freshHref?: string;
  readonly fetcher?: typeof fetch;
}

type Said = { tone: "good" | "bad" | "warn"; text: string; fresh?: boolean };

export function WebAccessSetting({
  texts,
  api = "/api/web-access",
  freshHref = "/signin/fresh",
  fetcher = browserFetch,
}: WebAccessSettingProps) {
  const t = texts.t;
  const id = useId();
  const [state, setState] = useState<{ mode: WebAccessMode; local: boolean } | null>(null);
  const [failed, setFailed] = useState(false);
  const [busy, setBusy] = useState(false);
  const [said, setSaid] = useState<Said | null>(null);

  const load = useCallback(async () => {
    try {
      const r = await fetcher(api, {
        credentials: "same-origin",
        headers: { accept: "application/json" },
      });
      if (!r.ok) throw new Error(String(r.status));
      setState((await r.json()) as { mode: WebAccessMode; local: boolean });
      setFailed(false);
    } catch {
      setFailed(true);
    }
  }, [api, fetcher]);
  useEffect(() => {
    void load();
  }, [load]);

  const choose = async (mode: WebAccessMode) => {
    setBusy(true);
    setSaid(null);
    try {
      const r = await fetcher(api, {
        method: "PUT",
        credentials: "same-origin",
        headers: { "content-type": "application/json", accept: "application/json" },
        body: JSON.stringify({ mode }),
      });
      const body = (await r.json().catch(() => null)) as {
        mode?: WebAccessMode;
        local?: boolean;
        code?: string;
        error?: string;
      } | null;
      if (!r.ok || !body?.mode) {
        if (body?.code === "not-fresh")
          setSaid({ tone: "warn", text: t("workbench.web-access.fresh"), fresh: true });
        else setSaid({ tone: "bad", text: body?.error ?? t("workbench.web-access.failed") });
        return;
      }
      setState({ mode: body.mode, local: body.local ?? false });
      setSaid({ tone: "good", text: t("workbench.web-access.saved") });
    } catch {
      setSaid({ tone: "bad", text: t("workbench.web-access.failed") });
    } finally {
      setBusy(false);
    }
  };

  const here =
    typeof location === "undefined"
      ? "/"
      : `${location.pathname}${location.search}${location.hash}`;
  const option = (mode: WebAccessMode) => (
    <label className="ba-web-access__option">
      <input
        type="radio"
        name={`${id}-mode`}
        value={mode}
        checked={state?.mode === mode}
        disabled={busy || (mode === "local" && state?.mode !== "local" && !state?.local)}
        onChange={() => void choose(mode)}
      />
      <span>
        <strong>{t(`workbench.web-access.${mode}`)}</strong>
        <span className="ba-web-access__hint">{t(`workbench.web-access.${mode}.hint`)}</span>
      </span>
    </label>
  );

  return (
    <section className="ba-web-access" aria-labelledby={`${id}-title`}>
      <SectionTitle id={`${id}-title`}>{t("workbench.web-access.title")}</SectionTitle>
      <p className="ba-web-access__hint">{t("workbench.web-access.lead")}</p>
      {failed && <Notice tone="bad">{t("workbench.web-access.load-failed")}</Notice>}
      {state && (
        <fieldset className="ba-web-access__group">
          <legend>{t("workbench.web-access.legend")}</legend>
          {option("everywhere")}
          {option("local")}
        </fieldset>
      )}
      {state && !state.local && state.mode !== "local" && (
        <p className="ba-web-access__hint">{t("workbench.web-access.from-outside")}</p>
      )}
      {state?.mode === "local" && (
        <Notice tone="info">{t("workbench.web-access.local.notice")}</Notice>
      )}
      {said && (
        <Notice tone={said.tone}>
          {said.text}
          {said.fresh && (
            <>
              {" "}
              <a href={`${freshHref}?next=${encodeURIComponent(here)}`}>
                {t("workbench.web-access.fresh-link")}
              </a>
            </>
          )}
        </Notice>
      )}
    </section>
  );
}
