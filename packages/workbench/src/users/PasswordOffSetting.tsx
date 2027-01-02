import { type FormEvent, useCallback, useEffect, useId, useState } from "react";
import { ConfirmLink, Button, Notice, SectionTitle } from "@basis-app/ui";
import type { Texts } from "../texts/texts.js";
import { browserFetch } from "../web/fetch.js";

/**
 * The password switched off on purpose (#348), for an installation with one person at home. Reads and switches
 * `GET/PUT {api}` of `accountRoutes` (`/api/account/password-off`, with `passwordOff`). Switching off needs full
 * administration, a fresh sign-in and the only active account; switching on asks for a new password (and,
 * optionally, a password hint). While it is off, a red notice says that anyone who reaches the app is signed in.
 */
export interface PasswordOffAnswer {
  readonly off: boolean;
  readonly accounts: number;
  readonly may: boolean;
  readonly since: number | null;
}

export interface PasswordOffSettingProps {
  readonly texts: Texts;
  /** Default `/api/account/password-off`. */
  readonly api?: string;
  /** Where a fresh sign-in starts; `next` is added. Default `/signin/fresh`. */
  readonly freshHref?: string;
  readonly fetcher?: typeof fetch;
}

type Said = { tone: "good" | "bad" | "warn"; text: string; fresh?: boolean };

export function PasswordOffSetting({
  texts,
  api = "/api/account/password-off",
  freshHref = "/signin/fresh",
  fetcher = browserFetch,
}: PasswordOffSettingProps) {
  const t = texts.t;
  const id = useId();
  const [state, setState] = useState<PasswordOffAnswer | null>(null);
  const [failed, setFailed] = useState(false);
  const [busy, setBusy] = useState(false);
  const [said, setSaid] = useState<Said | null>(null);
  const [understood, setUnderstood] = useState(false);
  const [password, setPassword] = useState("");
  const [again, setAgain] = useState("");
  const [hint, setHint] = useState("");

  const load = useCallback(async () => {
    try {
      const r = await fetcher(api, {
        credentials: "same-origin",
        headers: { accept: "application/json" },
      });
      if (!r.ok) throw new Error(String(r.status));
      setState((await r.json()) as PasswordOffAnswer);
      setFailed(false);
    } catch {
      setFailed(true);
    }
  }, [api, fetcher]);
  useEffect(() => {
    void load();
  }, [load]);

  const send = async (body: Record<string, unknown>, done: string) => {
    setBusy(true);
    setSaid(null);
    try {
      const r = await fetcher(api, {
        method: "PUT",
        credentials: "same-origin",
        headers: { "content-type": "application/json", accept: "application/json" },
        body: JSON.stringify(body),
      });
      const answer = (await r.json().catch(() => null)) as
        (Partial<PasswordOffAnswer> & { code?: string; error?: string }) | null;
      if (!r.ok || typeof answer?.off !== "boolean") {
        if (answer?.code === "not-fresh")
          setSaid({ tone: "warn", text: t("workbench.password-off.fresh"), fresh: true });
        else setSaid({ tone: "bad", text: answer?.error ?? t("workbench.password-off.failed") });
        return;
      }
      setState(answer as PasswordOffAnswer);
      setUnderstood(false);
      setPassword("");
      setAgain("");
      setHint("");
      setSaid({ tone: "good", text: done });
    } catch {
      setSaid({ tone: "bad", text: t("workbench.password-off.failed") });
    } finally {
      setBusy(false);
    }
  };

  const switchOn = (e: FormEvent) => {
    e.preventDefault();
    if (password !== again) {
      setSaid({ tone: "bad", text: t("workbench.password-off.differs") });
      return;
    }
    void send({ off: false, password, hint }, t("workbench.password-off.on-done"));
  };

  const here =
    typeof location === "undefined"
      ? "/"
      : `${location.pathname}${location.search}${location.hash}`;

  return (
    <section className="ba-password-off" aria-labelledby={`${id}-title`}>
      <SectionTitle id={`${id}-title`}>{t("workbench.password-off.title")}</SectionTitle>
      <p className="ba-users__quiet">{t("workbench.password-off.lead")}</p>
      {failed && <Notice tone="bad">{t("workbench.password-off.load-failed")}</Notice>}
      {state?.off && (
        <>
          <Notice tone="bad">{t("workbench.password-off.notice")}</Notice>
          <form className="ba-password-off__form" onSubmit={switchOn}>
            <label htmlFor={`${id}-new`}>{t("workbench.password-off.new")}</label>
            <input
              id={`${id}-new`}
              type="password"
              required
              autoComplete="new-password"
              value={password}
              onChange={(e) => {
                setPassword(e.currentTarget.value);
              }}
            />
            <label htmlFor={`${id}-again`}>{t("workbench.password-off.again")}</label>
            <input
              id={`${id}-again`}
              type="password"
              required
              autoComplete="new-password"
              value={again}
              onChange={(e) => {
                setAgain(e.currentTarget.value);
              }}
            />
            <label htmlFor={`${id}-hint`}>{t("workbench.password-off.hint")}</label>
            <input
              id={`${id}-hint`}
              type="text"
              maxLength={120}
              autoComplete="off"
              value={hint}
              onChange={(e) => {
                setHint(e.currentTarget.value);
              }}
            />
            <p className="ba-users__quiet">{t("workbench.password-off.on-lead")}</p>
            <div>
              <Button type="submit" kind="primary" small disabled={busy}>
                {t("workbench.password-off.on")}
              </Button>
            </div>
          </form>
        </>
      )}
      {state && !state.off && !state.may && (
        <p className="ba-users__quiet">
          {t("workbench.password-off.only-one", { count: state.accounts })}
        </p>
      )}
      {state && !state.off && state.may && (
        <div className="ba-password-off__form">
          <Notice tone="warn">{t("workbench.password-off.warning")}</Notice>
          <label className="ba-users__check">
            <input
              type="checkbox"
              checked={understood}
              onChange={(e) => {
                setUnderstood(e.currentTarget.checked);
              }}
            />{" "}
            {t("workbench.password-off.understood")}
          </label>
          <div>
            <Button
              kind="danger"
              small
              disabled={busy || !understood}
              onClick={() =>
                void send({ off: true, understood: true }, t("workbench.password-off.off-done"))
              }
            >
              {t("workbench.password-off.off")}
            </Button>
          </div>
        </div>
      )}
      {said && (
        <Notice tone={said.tone}>
          {said.text}
          {said.fresh && (
            <>
              {" "}
              <ConfirmLink
                href={`${freshHref}?next=${encodeURIComponent(here)}`}
                onConfirmed={() => setSaid(null)}
              >
                {t("workbench.password-off.fresh-link")}
              </ConfirmLink>
            </>
          )}
        </Notice>
      )}
    </section>
  );
}
