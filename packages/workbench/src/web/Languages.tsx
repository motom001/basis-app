/**
 * Languages in the browser: Workbench → Languages (allowed languages, installation language, the
 * language packs), each person's choice, and the texts of a pack language. From Ablago
 * (motom001/dms), path web/src/werkbank/Sprachen.tsx.
 */
import { useCallback, useEffect, useState } from "react";
import {
  Notice,
  SaveBar,
  Tag,
  useDraft,
  SAVE_BAR_TEXTS_DE,
  SAVE_BAR_TEXTS_EN,
} from "@basis-app/ui";
import { SOURCE_LANGUAGE, type LanguageSetting } from "../languages.js";
import type { LanguageLook, LanguagesAnswer, PackTexts } from "../server/languages.js";
import type { Dictionary, Texts } from "../texts/texts.js";
import { askFirst, type AskFirst } from "./ask.js";
import { browserFetch } from "./fetch.js";

export class LanguageRequestError extends Error {
  constructor(
    readonly status: number,
    readonly code: string,
    readonly details: Readonly<Record<string, unknown>>,
  ) {
    super(code || String(status));
  }
}

const send = async <T,>(url: string, init: RequestInit = {}): Promise<T> => {
  const response = await browserFetch(url, {
    credentials: "same-origin",
    ...init,
    headers: { accept: "application/json", "content-type": "application/json" },
  });
  if (!response.ok) {
    const { error = "", ...details } = (await response.json().catch(() => ({}))) as {
      error?: string;
    } & Record<string, unknown>;
    throw new LanguageRequestError(response.status, error, details);
  }
  return (await response.json()) as T;
};

export interface LanguagesApi {
  load(): Promise<LanguagesAnswer>;
  save(setting: LanguageSetting, confirm?: boolean): Promise<LanguagesAnswer>;
}

/** `GET/PUT <api>/languages?lang=…`. */
export const languagesApi = (api = "/api/workbench", language = "de"): LanguagesApi => {
  const url = `${api}/languages?lang=${encodeURIComponent(language)}`;
  return {
    load: () => send(url),
    save: (setting, confirm = false) =>
      send(url, { method: "PUT", body: JSON.stringify({ ...setting, confirm }) }),
  };
};

export function useLanguages(api: LanguagesApi) {
  const [answer, setAnswer] = useState<LanguagesAnswer>();
  const [failed, setFailed] = useState(false);
  const reload = useCallback(async () => {
    try {
      setAnswer(await api.load());
      setFailed(false);
    } catch {
      setFailed(true);
    }
  }, [api]);
  useEffect(() => {
    void reload();
  }, [reload]);
  return { answer, failed, reload, setAnswer, api };
}
export type LanguagesState = ReturnType<typeof useLanguages>;

/** Asks before a language someone chose is taken away; default the app's own window. */
export type AskRemove = AskFirst;

export function LanguagesPage({
  state,
  texts,
  ask = askFirst,
}: {
  readonly state: LanguagesState;
  readonly texts: Texts;
  readonly ask?: AskRemove;
}) {
  const saved = state.answer?.setting ?? null;
  const [current, setCurrent] = useState<LanguageSetting | null>(null);
  const [message, setMessage] = useState<{ tone: "good" | "bad"; text: string }>();
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    if (saved && !current) setCurrent(saved);
  }, [saved, current]);
  const saveTexts = texts.language.startsWith("de") ? SAVE_BAR_TEXTS_DE : SAVE_BAR_TEXTS_EN;
  const draft = useDraft(saved, current, {
    off: !current,
    texts: saveTexts,
    reset: () => {
      setCurrent(saved);
      setMessage(undefined);
    },
  });
  if (!state.answer || !current)
    return state.failed ? (
      <Notice tone="bad">{texts.t("workbench.languages.failed")}</Notice>
    ) : (
      <p className="ba-wb-quiet">{texts.t("workbench.overview.loading")}</p>
    );
  const { languages } = state.answer;
  const nameOf = (code: string) => languages.find((l) => l.code === code)?.name ?? code;
  const toggle = (code: string, on: boolean) =>
    setCurrent({
      ...current,
      allowed: on ? [...current.allowed, code] : current.allowed.filter((l) => l !== code),
    });

  async function save(confirm = false): Promise<void> {
    if (!current) return;
    setBusy(true);
    setMessage(undefined);
    try {
      const next = await state.api.save(current, confirm);
      state.setAnswer(next);
      setCurrent(next.setting);
      setMessage({ tone: "good", text: texts.t("workbench.languages.saved") });
    } catch (error) {
      if (error instanceof LanguageRequestError && error.code === "people-chose") {
        const people = (error.details.people ?? {}) as Record<string, number>;
        const list = Object.entries(people)
          .map(([code, count]) =>
            texts.t("workbench.languages.chosen-by", { name: nameOf(code), count }),
          )
          .join(", ");
        setBusy(false);
        const yes = texts.t("workbench.languages.remove.yes");
        if (await ask(texts.t("workbench.languages.remove.ask", { list }), { yes, danger: true }))
          return save(true);
        return;
      }
      setMessage({
        tone: "bad",
        text:
          error instanceof LanguageRequestError && error.code
            ? texts.t(`workbench.languages.problem.${error.code}`)
            : texts.t("workbench.languages.save-failed"),
      });
    } finally {
      setBusy(false);
    }
  }

  const packs = languages.filter((l) => l.pack);
  return (
    <form
      className="ba-wb-design"
      onKeyDown={draft.onKeyDown}
      onSubmit={(e) => {
        e.preventDefault();
        void save();
      }}
    >
      <p className="ba-wb-quiet">{texts.t("workbench.languages.lead")}</p>
      <fieldset className="ba-wb-fieldset">
        <legend>{texts.t("workbench.languages.allowed")}</legend>
        <p className="ba-wb-quiet">{texts.t("workbench.languages.allowed.text")}</p>
        {languages.map((l) => {
          const fixed = l.code === SOURCE_LANGUAGE || l.code === current.installation;
          return (
            <label key={l.code} className="ba-wb-choice">
              <input
                type="checkbox"
                checked={current.allowed.includes(l.code)}
                disabled={fixed}
                onChange={(e) => toggle(l.code, e.currentTarget.checked)}
              />
              <span>
                <strong>{l.name}</strong>
                {l.ownName !== l.name && <span className="ba-wb-quiet"> · {l.ownName}</span>}
                {l.people > 0 && (
                  <span className="ba-wb-quiet">
                    {" "}
                    – {texts.t("workbench.languages.people", { count: l.people })}
                  </span>
                )}
                {fixed && (
                  <span className="ba-wb-quiet">
                    {" "}
                    –{" "}
                    {l.code === SOURCE_LANGUAGE
                      ? texts.t("workbench.languages.source")
                      : texts.t("workbench.languages.installation-always")}
                  </span>
                )}
              </span>
            </label>
          );
        })}
      </fieldset>

      <fieldset className="ba-wb-fieldset">
        <legend>{texts.t("workbench.languages.installation")}</legend>
        <p className="ba-wb-quiet">{texts.t("workbench.languages.installation.text")}</p>
        <label className="ba-wb-field">
          <span className="ba-sr">{texts.t("workbench.languages.installation")}</span>
          <select
            value={current.installation}
            onChange={(e) => {
              const installation = e.currentTarget.value;
              setCurrent({
                installation,
                allowed: current.allowed.includes(installation)
                  ? current.allowed
                  : [...current.allowed, installation],
              });
            }}
          >
            {languages.map((l) => (
              <option key={l.code} value={l.code}>
                {l.name}
              </option>
            ))}
          </select>
        </label>
      </fieldset>

      <section className="ba-wb-fieldset" aria-labelledby="ba-wb-packs">
        <h2 id="ba-wb-packs" className="ba-wb-region__h">
          {texts.t("workbench.languages.packs")}
        </h2>
        {packs.length === 0 ? (
          <p className="ba-wb-quiet">{texts.t("workbench.languages.packs.none")}</p>
        ) : (
          <ul className="ba-wb-packs">
            {packs.map((l) =>
              l.pack ? (
                <li key={l.code}>
                  <strong>{l.name}</strong>{" "}
                  <Tag small tone={l.pack.coverage.percent === 100 ? "good" : "warn"}>
                    {texts.t("workbench.languages.coverage", { percent: l.pack.coverage.percent })}
                  </Tag>{" "}
                  {l.pack.machine ? (
                    <Tag small>{texts.t("workbench.languages.machine")}</Tag>
                  ) : l.pack.reviewedBy ? (
                    <Tag small tone="info">
                      {texts.t("workbench.languages.reviewed-by", { name: l.pack.reviewedBy })}
                    </Tag>
                  ) : null}
                  <br />
                  <span className="ba-wb-quiet">
                    {texts.t("workbench.languages.pack.line", {
                      name: l.pack.name,
                      version: l.pack.version,
                      madeFor: l.pack.madeFor,
                    })}
                    {" · "}
                    {texts.t("workbench.languages.people", { count: l.people })}
                  </span>
                </li>
              ) : null,
            )}
          </ul>
        )}
        <p className="ba-wb-quiet">{texts.t("workbench.languages.packs.text")}</p>
      </section>

      <SaveBar
        draft={draft}
        item={texts.t("workbench.languages.item")}
        texts={saveTexts}
        busy={busy}
        {...(message ? { message } : {})}
      />
    </form>
  );
}

/* ---------- Each person's language ---------- */

export interface LanguageApi {
  load(): Promise<LanguageLook>;
  choose(language: string | null): Promise<LanguageLook>;
  texts(language: string): Promise<PackTexts>;
}

/** `GET/PUT /api/look/language`, `GET /api/look/texts/<code>`. */
export const languageApi = (base = "/api/look"): LanguageApi => ({
  load: () => send(`${base}/language`),
  choose: (language) =>
    send(`${base}/language`, { method: "PUT", body: JSON.stringify({ language }) }),
  texts: (language) => send(`${base}/texts/${encodeURIComponent(language)}`),
});

/**
 * The language that holds for this person, with the texts of a pack language as a dictionary for
 * `createTexts(language, { [language]: texts })`. Built-in languages need no texts.
 */
export function useLanguage(api: LanguageApi) {
  const [look, setLook] = useState<LanguageLook>();
  const [texts, setTexts] = useState<Readonly<Record<string, Dictionary>>>({});
  useEffect(() => {
    void api
      .load()
      .then(setLook)
      .catch(() => {});
  }, [api]);
  useEffect(() => {
    const language = look?.language;
    if (!language || language === "de" || language === "en" || texts[language]) return;
    void api
      .texts(language)
      .then((t) => setTexts((x) => ({ ...x, [language]: t.texts })))
      .catch(() => {});
  }, [api, look, texts]);
  const choose = useCallback(
    async (language: string | null) => {
      setLook(await api.choose(language));
    },
    [api],
  );
  return { look, texts, choose };
}

/** Each person's language, for an account page. A choice no longer allowed is named. */
export function MyLanguage({
  look,
  choose,
  texts,
}: {
  readonly look: LanguageLook | undefined;
  readonly choose: (language: string | null) => Promise<void>;
  readonly texts: Texts;
}) {
  const [message, setMessage] = useState<{ tone: "good" | "bad"; text: string }>();
  if (!look || look.mine === undefined) return null;
  const pick = async (language: string | null) => {
    setMessage(undefined);
    try {
      await choose(language);
      setMessage({ tone: "good", text: texts.t("workbench.languages.mine.saved") });
    } catch {
      setMessage({ tone: "bad", text: texts.t("workbench.languages.save-failed") });
    }
  };
  const installation =
    look.allowed.find((l) => l.code === look.installation)?.ownName ?? look.installation;
  const gone = look.mine !== null && !look.allowed.some((l) => l.code === look.mine);
  return (
    <fieldset className="ba-wb-fieldset">
      <legend>{texts.t("workbench.languages.mine")}</legend>
      {gone && (
        <Notice tone="warn">
          {texts.t("workbench.languages.mine.gone", { code: look.mine ?? "" })}
        </Notice>
      )}
      <label className="ba-wb-choice">
        <input
          type="radio"
          name="my-language"
          checked={look.mine === null || gone}
          onChange={() => void pick(null)}
        />
        <span>{texts.t("workbench.languages.mine.installation", { name: installation })}</span>
      </label>
      {look.allowed.map((l) => (
        <label key={l.code} className="ba-wb-choice" lang={l.code}>
          <input
            type="radio"
            name="my-language"
            checked={look.mine === l.code}
            onChange={() => void pick(l.code)}
          />
          <span>{l.ownName}</span>
        </label>
      ))}
      {message && <Notice tone={message.tone}>{message.text}</Notice>}
    </fieldset>
  );
}
