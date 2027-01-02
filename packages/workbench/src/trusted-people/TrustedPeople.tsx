import { useCallback, useEffect, useId, useState, type FormEvent } from "react";
import { ConfirmLink, Button, Notice, SectionTitle, Tag } from "@basis-app/ui";
import type { Texts } from "../texts/texts.js";
import { askFirst, type AskFirst } from "../web/ask.js";
import { browserFetch } from "../web/fetch.js";

/**
 * Trusted people on the emergency sheet (#350): people who know the app exists and whom to ask, without an
 * account, a right or a link. Reads and changes `{api}` of `encryptionRoutes` (`@basis-app/server`,
 * `trustedPeople`): admins only, changes after a fresh sign-in. Apps place it next to their emergency sheet.
 */
export interface TrustedPersonView {
  readonly id: string;
  readonly name: string;
  readonly email: string;
  readonly note: string;
  readonly mail: "waiting" | "sent" | "failed";
  readonly mailAt: number | null;
}

export interface TrustedPeopleState {
  readonly people: readonly TrustedPersonView[];
  readonly max: number;
  readonly sending: boolean;
  readonly sheetOutdated: boolean;
}

export interface TrustedPeopleProps {
  readonly texts: Texts;
  /** Default `/api/encryption/trusted-people`. */
  readonly api?: string;
  /** Where the emergency sheet downloads, shown when the sheet is out of date. Default `/api/encryption/sheet`. */
  readonly sheetHref?: string;
  /** Where a fresh sign-in starts; `next` is added. Default `/signin/fresh`. */
  readonly freshHref?: string;
  readonly fetcher?: typeof fetch;
  /** Asks before removing; default the app's own window. */
  readonly ask?: AskFirst;
}

type Said = { tone: "good" | "bad" | "warn"; text: string; fresh?: boolean };
type Draft = { id: string | null; name: string; email: string; note: string };

const DONE: Record<string, string> = {
  sent: "workbench.trusted.done.sent",
  waiting: "workbench.trusted.done.waiting",
  failed: "workbench.trusted.done.failed",
  none: "workbench.trusted.done.none",
};

export function TrustedPeople({
  texts,
  api = "/api/encryption/trusted-people",
  sheetHref = "/api/encryption/sheet",
  freshHref = "/signin/fresh",
  fetcher = browserFetch,
  ask = askFirst,
}: TrustedPeopleProps) {
  const t = texts.t;
  const id = useId();
  const [state, setState] = useState<TrustedPeopleState | null>(null);
  const [failed, setFailed] = useState(false);
  const [busy, setBusy] = useState(false);
  const [said, setSaid] = useState<Said | null>(null);
  const [draft, setDraft] = useState<Draft | null>(null);

  const load = useCallback(async () => {
    try {
      const r = await fetcher(api, {
        credentials: "same-origin",
        headers: { accept: "application/json" },
      });
      if (!r.ok) throw new Error(String(r.status));
      setState((await r.json()) as TrustedPeopleState);
      setFailed(false);
    } catch {
      setFailed(true);
    }
  }, [api, fetcher]);
  useEffect(() => {
    void load();
  }, [load]);

  /** Sends one change; answers the body, or null after saying what went wrong. */
  const send = async (method: string, url: string, body?: unknown) => {
    setBusy(true);
    setSaid(null);
    try {
      const r = await fetcher(url, {
        method,
        credentials: "same-origin",
        headers: { "content-type": "application/json", accept: "application/json" },
        ...(body === undefined ? {} : { body: JSON.stringify(body) }),
      });
      const answer = (await r.json().catch(() => null)) as {
        mail?: string;
        error?: string;
        message?: string;
      } | null;
      if (!r.ok) {
        if (answer?.error === "freshSignIn")
          setSaid({ tone: "warn", text: t("workbench.trusted.fresh"), fresh: true });
        else setSaid({ tone: "bad", text: answer?.message ?? t("workbench.trusted.failed") });
        return null;
      }
      return answer ?? {};
    } catch {
      setSaid({ tone: "bad", text: t("workbench.trusted.failed") });
      return null;
    } finally {
      setBusy(false);
    }
  };

  const save = async (event: FormEvent) => {
    event.preventDefault();
    if (!draft) return;
    const { id: personId, ...input } = draft;
    const answer = personId
      ? await send("PUT", `${api}/${encodeURIComponent(personId)}`, input)
      : await send("POST", api, input);
    if (!answer) return;
    setDraft(null);
    const key = DONE[answer.mail ?? "none"] ?? DONE.none!;
    setSaid({ tone: answer.mail === "failed" ? "warn" : "good", text: t(key) });
    await load();
  };

  const remove = async (person: TrustedPersonView) => {
    const question = t("workbench.trusted.ask-remove", { name: person.name });
    if (!(await ask(question, { yes: t("workbench.trusted.remove"), danger: true }))) return;
    const answer = await send("DELETE", `${api}/${encodeURIComponent(person.id)}`);
    if (!answer) return;
    const key =
      answer.mail === "sent"
        ? "workbench.trusted.done.removed-mail"
        : answer.mail === "limit"
          ? "workbench.trusted.done.limit"
          : "workbench.trusted.done.removed";
    setSaid({ tone: "good", text: t(key) });
    await load();
  };

  const here =
    typeof location === "undefined"
      ? "/"
      : `${location.pathname}${location.search}${location.hash}`;
  const date = (ms: number) =>
    new Date(ms).toLocaleDateString(texts.language, { dateStyle: "medium" });
  const mailTag = (person: TrustedPersonView) =>
    person.mail === "sent" ? (
      <Tag tone="good" small>
        {t("workbench.trusted.mail.sent", { date: person.mailAt ? date(person.mailAt) : "–" })}
      </Tag>
    ) : person.mail === "failed" ? (
      <Tag tone="bad" small>
        {t("workbench.trusted.mail.failed")}
      </Tag>
    ) : (
      <Tag tone="warn" small>
        {t("workbench.trusted.mail.waiting")}
      </Tag>
    );
  const full = state ? state.people.length >= state.max : true;

  return (
    <section className="ba-trusted" aria-labelledby={`${id}-title`}>
      <SectionTitle id={`${id}-title`}>{t("workbench.trusted.title")}</SectionTitle>
      <p className="ba-trusted__hint">{t("workbench.trusted.lead")}</p>
      {failed && <Notice tone="bad">{t("workbench.trusted.load-failed")}</Notice>}
      {state?.sheetOutdated && (
        <Notice tone="warn">
          {t("workbench.trusted.outdated")} <a href={sheetHref}>{t("workbench.trusted.sheet")}</a>
        </Notice>
      )}
      {state && !state.sending && (
        <p className="ba-trusted__hint">{t("workbench.trusted.no-sending")}</p>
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
                {t("workbench.trusted.fresh-link")}
              </ConfirmLink>
            </>
          )}
        </Notice>
      )}
      {state && (
        <>
          <p className="ba-trusted__count">
            {t("workbench.trusted.count", { count: state.people.length, max: state.max })}
          </p>
          {state.people.length === 0 ? (
            <p className="ba-trusted__hint">{t("workbench.trusted.none")}</p>
          ) : (
            <ul className="ba-trusted__list">
              {state.people.map((person) => (
                <li key={person.id} className="ba-trusted__person">
                  <div className="ba-trusted__who">
                    <strong>{person.name}</strong>
                    <span className="ba-trusted__hint">{person.email}</span>
                    {person.note && <span className="ba-trusted__note">{person.note}</span>}
                    {mailTag(person)}
                  </div>
                  <div className="ba-trusted__actions">
                    <Button
                      small
                      disabled={busy}
                      onClick={() =>
                        setDraft({
                          id: person.id,
                          name: person.name,
                          email: person.email,
                          note: person.note,
                        })
                      }
                    >
                      {t("workbench.trusted.change")}
                    </Button>
                    <Button small kind="danger" disabled={busy} onClick={() => void remove(person)}>
                      {t("workbench.trusted.remove")}
                    </Button>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </>
      )}
      {draft ? (
        <form className="ba-trusted__form" onSubmit={(e) => void save(e)}>
          <h4 className="ba-trusted__form-title">
            {draft.id
              ? t("workbench.trusted.edit", {
                  name: state?.people.find((p) => p.id === draft.id)?.name ?? draft.name,
                })
              : t("workbench.trusted.add")}
          </h4>
          <label className="ba-trusted__field">
            <span>{t("workbench.trusted.name")}</span>
            <input
              required
              maxLength={60}
              autoComplete="off"
              value={draft.name}
              onChange={(e) => setDraft({ ...draft, name: e.target.value })}
            />
          </label>
          <label className="ba-trusted__field">
            <span>{t("workbench.trusted.email")}</span>
            <input
              required
              type="email"
              maxLength={254}
              autoComplete="off"
              value={draft.email}
              onChange={(e) => setDraft({ ...draft, email: e.target.value })}
            />
          </label>
          <label className="ba-trusted__field">
            <span>{t("workbench.trusted.note")}</span>
            <input
              maxLength={120}
              autoComplete="off"
              value={draft.note}
              onChange={(e) => setDraft({ ...draft, note: e.target.value })}
            />
            <span className="ba-trusted__hint">{t("workbench.trusted.note.hint")}</span>
          </label>
          <div className="ba-trusted__actions">
            <Button kind="primary" type="submit" busy={busy}>
              {t("workbench.trusted.save")}
            </Button>
            <Button disabled={busy} onClick={() => setDraft(null)}>
              {t("workbench.trusted.cancel")}
            </Button>
          </div>
        </form>
      ) : (
        state &&
        !full && (
          <Button
            kind="create"
            disabled={busy}
            onClick={() => {
              setSaid(null);
              setDraft({ id: null, name: "", email: "", note: "" });
            }}
          >
            + {t("workbench.trusted.add")}
          </Button>
        )
      )}
    </section>
  );
}
