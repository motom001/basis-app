/**
 * Designs in the browser: applying the person's design, the brand, the list and the editor with a
 * live preview, and each person's own choice. From Ablago (motom001/dms), paths web/src/design.ts
 * and web/src/werkbank/Designs.tsx.
 */
import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import {
  Button,
  EntryList,
  ListEntry,
  Notice,
  SaveBar,
  Tag,
  useDraft,
  SAVE_BAR_TEXTS_DE,
  SAVE_BAR_TEXTS_EN,
} from "@basis-app/ui";
import {
  BASES,
  BRAND,
  designCss,
  isColour,
  palette,
  WORDMARK_MAX,
  type Base,
  type Brand,
  type Design,
  type DesignInput,
  type DesignSummary,
} from "../designs.js";
import type { Texts } from "../texts/texts.js";
import { askFirst } from "./ask.js";
import { browserFetch } from "./fetch.js";

/* ---------- Applying a design ---------- */

const STYLE_ID = "ba-design";

/** Open editors with a live preview: while one is open, the person's own design waits. */
let previews = 0;

/** Puts a design on the page (replacing the one before); `null` removes it. */
export function applyDesign(
  design: Pick<Design, "base" | "primary" | "secondary" | "css"> | null,
  withCss = true,
): void {
  if (typeof document === "undefined") return;
  let element = document.getElementById(STYLE_ID) as HTMLStyleElement | null;
  if (!design) {
    element?.remove();
    return;
  }
  if (!element) {
    element = document.createElement("style");
    element.id = STYLE_ID;
    document.head.appendChild(element);
  }
  element.textContent = designCss(design, withCss);
}

/**
 * `?design=standard` in the address: the default design without own CSS, in case an own CSS makes
 * the app unusable. Read once when the page loads.
 */
export const rescue = (search = typeof location === "undefined" ? "" : location.search) =>
  new URLSearchParams(search).get("design") === "standard";

/** The answer of `GET <look>`. */
export interface Look {
  readonly design: Design;
  readonly brand: Brand;
  readonly mine?: string | null;
  readonly standard: string;
  readonly choices?: readonly DesignSummary[];
}

export interface LookApi {
  load(): Promise<Look>;
  choose(id: string | null): Promise<Look>;
}

const send = async <T,>(url: string, init: RequestInit = {}): Promise<T> => {
  const response = await browserFetch(url, {
    credentials: "same-origin",
    ...init,
    headers: { accept: "application/json", ...init.headers },
  });
  if (!response.ok) {
    const answer = (await response.json().catch(() => ({}))) as {
      error?: string;
      problems?: string[];
    };
    throw new DesignRequestError(response.status, answer.error ?? "", answer.problems ?? []);
  }
  return (response.status === 204 ? undefined : await response.json()) as T;
};

export class DesignRequestError extends Error {
  constructor(
    readonly status: number,
    readonly code: string,
    readonly problems: readonly string[],
  ) {
    super(code || String(status));
  }
}

const jsonBody = (method: string, value: unknown): RequestInit => ({
  method,
  headers: { "content-type": "application/json" },
  body: JSON.stringify(value),
});

/** `GET/PUT <look>`. */
export const lookApi = (base = "/api/look"): LookApi => ({
  load: () => send<Look>(base),
  choose: (id) => send<Look>(base, jsonBody("PUT", { id })),
});

/** Loads the person's design and applies it (also after a choice); the rescue way leaves own CSS out. */
export function useLook(api: LookApi, { apply = true }: { readonly apply?: boolean } = {}) {
  const [look, setLook] = useState<Look>();
  const [failed, setFailed] = useState(false);
  const withCss = useRef(!rescue());
  const reload = useCallback(async () => {
    try {
      const answer = await api.load();
      setLook(answer);
      setFailed(false);
    } catch {
      setFailed(true);
    }
  }, [api]);
  useEffect(() => {
    void reload();
  }, [reload]);
  useEffect(() => {
    if (apply && look && previews === 0) applyDesign(look.design, withCss.current);
  }, [apply, look]);
  const choose = useCallback(
    async (id: string | null) => {
      setLook(await api.choose(id));
    },
    [api],
  );
  return { look, failed, reload, choose, withCss: withCss.current };
}

/** Logo and wordmark: header, sign-in page. Without a logo the app's own symbol (`symbol`). */
export function BrandMark({
  brand,
  name,
  symbol,
}: {
  readonly brand: Brand | undefined;
  /** The app's name, shown when the design has no wordmark of its own. */
  readonly name: string;
  readonly symbol?: ReactNode;
}) {
  const wordmark = brand?.wordmark ?? name;
  return (
    <span className="ba-wb-brand">
      {brand?.logo ? (
        <img className="ba-wb-brand__logo" src={brand.logo} alt={wordmark ? "" : name} />
      ) : (
        symbol
      )}
      {wordmark && <span className="ba-wb-brand__wordmark">{wordmark}</span>}
    </span>
  );
}

/** "Demo house – Rooms" for the tab. */
export const brandTitle = (brand: Brand | undefined, name: string, page?: string) => {
  const mark = brand?.wordmark || name;
  return page ? `${mark} – ${page}` : mark;
};

/* ---------- Managing designs ---------- */

export interface DesignListAnswer {
  readonly designs: readonly Design[];
  readonly standard: string;
}

export interface DesignsApi {
  list(): Promise<DesignListAnswer>;
  create(design: DesignInput): Promise<Design>;
  change(id: string, design: DesignInput): Promise<Design>;
  remove(id: string): Promise<void>;
  setDefault(id: string): Promise<DesignListAnswer>;
  setLogo(id: string, file: Blob): Promise<Design>;
  removeLogo(id: string): Promise<Design>;
}

/** `<api>/designs…`. */
export const designsApi = (api = "/api/workbench"): DesignsApi => {
  const at = (id: string, part = "") =>
    `${api}/designs/${encodeURIComponent(id)}${part ? `/${part}` : ""}`;
  return {
    list: () => send(`${api}/designs`),
    create: (design) => send(`${api}/designs`, jsonBody("POST", design)),
    change: (id, design) => send(at(id), jsonBody("PUT", design)),
    remove: (id) => send(at(id), { method: "DELETE" }),
    setDefault: (id) => send(at(id, "default"), { method: "PUT" }),
    setLogo: (id, file) =>
      send(at(id, "logo"), {
        method: "PUT",
        headers: { "content-type": file.type || "application/octet-stream" },
        body: file,
      }),
    removeLogo: (id) => send(at(id, "logo"), { method: "DELETE" }),
  };
};

export function useDesigns(api: DesignsApi) {
  const [list, setList] = useState<DesignListAnswer>();
  const [failed, setFailed] = useState(false);
  const reload = useCallback(async () => {
    try {
      setList(await api.list());
      setFailed(false);
    } catch {
      setFailed(true);
    }
  }, [api]);
  useEffect(() => {
    void reload();
  }, [reload]);
  return { list, failed, reload, api };
}
export type DesignsState = ReturnType<typeof useDesigns>;

/** The name to show: built-in designs are named after their base, in the person's language. */
export const designName = (design: Pick<Design, "name" | "base">, texts: Texts) =>
  design.name || texts.t(`workbench.designs.base.${design.base}`);

/** Three small fields: surface, primary, secondary. */
export function Swatches({
  design,
}: {
  readonly design: Pick<Design, "base" | "primary" | "secondary">;
}) {
  const p = palette(
    design.base === "automatic" ? "light" : design.base,
    design.primary,
    design.secondary,
  );
  return (
    <span className="ba-wb-swatches" aria-hidden="true">
      <span style={{ background: p.surface, borderColor: p["line-strong"] }} />
      <span style={{ background: p.accent }} />
      <span style={{ background: p.good }} />
    </span>
  );
}

/** The middle column: every design, the default marked. */
export function DesignList({
  state,
  texts,
  open,
  href = (id) => `/workbench/designs/${encodeURIComponent(id)}`,
}: {
  readonly state: DesignsState;
  readonly texts: Texts;
  /** The open design, or "new". */
  readonly open?: string | undefined;
  readonly href?: (id: string) => string;
}) {
  if (state.failed) return <Notice tone="bad">{texts.t("workbench.designs.failed")}</Notice>;
  if (!state.list) return <p className="ba-wb-quiet">{texts.t("workbench.overview.loading")}</p>;
  const { designs, standard } = state.list;
  return (
    <EntryList>
      {open === "new" && (
        <ListEntry
          title={texts.t("workbench.designs.new-design")}
          sub={texts.t("workbench.designs.not-saved")}
          current
        />
      )}
      {designs.map((d) => (
        <ListEntry
          key={d.id}
          href={href(d.id)}
          current={open === d.id}
          title={designName(d, texts)}
          tag={
            d.id === standard ? (
              <Tag small tone="info">
                {texts.t("workbench.designs.default")}
              </Tag>
            ) : undefined
          }
          sub={
            <>
              <Swatches design={d} /> {d.name ? texts.t(`workbench.designs.base.${d.base}`) : ""}
              {d.css.trim() ? ` · ${texts.t("workbench.designs.own-css")}` : ""}
            </>
          }
        />
      ))}
    </EntryList>
  );
}

const EMPTY: DesignInput = {
  name: "",
  base: "automatic",
  primary: BRAND.blue,
  secondary: BRAND.green,
  css: "",
  wordmark: null,
};

const inputOf = (d: Design): DesignInput => ({
  name: d.name,
  base: d.base,
  primary: d.primary,
  secondary: d.secondary,
  css: d.css,
  wordmark: d.wordmark,
});

const problemText = (error: unknown, texts: Texts) => {
  if (error instanceof DesignRequestError) {
    if (error.problems.length)
      return error.problems.map((p) => texts.t(`workbench.designs.problem.${p}`)).join(" ");
    if (error.code) return texts.t(`workbench.designs.problem.${error.code}`);
  }
  return texts.t("workbench.designs.save-failed");
};

/**
 * The editor: the edited design applies to the own view at once; on leaving without saving the
 * person's own design applies again (`restore`).
 */
export function DesignEditor({
  state,
  id,
  texts,
  appName,
  restore,
  go,
}: {
  readonly state: DesignsState;
  /** A design's id or "new". */
  readonly id: string;
  readonly texts: Texts;
  /** Shown when a design has no wordmark. */
  readonly appName: string;
  /** Puts the person's own design back (e.g. `() => look.reload()`). */
  readonly restore: () => void;
  /** Opens another page: the new design after creating it, the list after removing one. */
  readonly go: (to: string | null) => void;
}) {
  const isNew = id === "new";
  const found = state.list?.designs.find((d) => d.id === id);
  const saved = found ? inputOf(found) : EMPTY;
  const [current, setCurrent] = useState<DesignInput>(saved);
  const [message, setMessage] = useState<{ tone: "good" | "bad"; text: string }>();
  const [busy, setBusy] = useState(false);
  const pick = useRef<HTMLInputElement>(null);
  const saveTexts = texts.language.startsWith("de") ? SAVE_BAR_TEXTS_DE : SAVE_BAR_TEXTS_EN;
  const draft = useDraft(saved, current, {
    isNew,
    texts: saveTexts,
    reset: () => {
      setCurrent(saved);
      setMessage(undefined);
    },
    close: () => go(null),
  });
  // A different design opened, or the saved state came in: start from it.
  // Done while rendering, so an edit made right after it came in is not overwritten.
  const key = `${id}:${JSON.stringify(saved)}`;
  const [last, setLast] = useState(key);
  if (last !== key) {
    setLast(key);
    setCurrent(saved);
  }
  // The preview: the edited design applies to the own view at once.
  useEffect(() => {
    applyDesign(current);
  }, [current]);
  const back = useRef(restore);
  back.current = restore;
  useEffect(() => {
    previews += 1;
    return () => {
      previews -= 1;
      back.current();
    };
  }, []);

  if (!isNew && state.list && !found)
    return <Notice tone="bad">{texts.t("workbench.designs.problem.design-unknown")}</Notice>;
  const standard = !isNew && id === state.list?.standard;
  const builtIn = found?.name === "";
  const set = (part: Partial<DesignInput>) => setCurrent((x) => ({ ...x, ...part }));
  async function run(step: () => Promise<unknown>, good: string) {
    setBusy(true);
    setMessage(undefined);
    try {
      await step();
      setMessage({ tone: "good", text: texts.t(good) });
    } catch (error) {
      setMessage({ tone: "bad", text: problemText(error, texts) });
    } finally {
      setBusy(false);
    }
  }
  const title = current.name || (found ? designName(found, texts) : "");

  return (
    <form
      className="ba-wb-design"
      onKeyDown={draft.onKeyDown}
      onSubmit={(event) => {
        event.preventDefault();
        void run(async () => {
          if (isNew) {
            const created = await state.api.create(current);
            await state.reload();
            go(created.id);
          } else {
            await state.api.change(id, current);
            await state.reload();
          }
        }, "workbench.designs.saved");
      }}
    >
      <header className="ba-wb-design__head">
        <p className="ba-wb-over">{texts.t("workbench.designs.design")}</p>
        <h1>
          {title || texts.t("workbench.designs.new-design")}{" "}
          {standard && <Tag tone="info">{texts.t("workbench.designs.default")}</Tag>}
        </h1>
        <p className="ba-wb-quiet">{texts.t("workbench.designs.preview-applies")}</p>
      </header>

      <fieldset className="ba-wb-fieldset">
        <legend>{texts.t("workbench.designs.colours")}</legend>
        <div className="ba-wb-design__grid">
          <label className="ba-wb-field">
            <span>{texts.t("workbench.designs.name")}</span>
            <input
              value={current.name}
              onChange={(e) => set({ name: e.currentTarget.value })}
              placeholder={
                builtIn && found
                  ? designName(found, texts)
                  : texts.t("workbench.designs.name-example")
              }
              required={!builtIn}
              maxLength={60}
            />
          </label>
          <label className="ba-wb-field">
            <span>{texts.t("workbench.designs.base")}</span>
            <select
              value={current.base}
              onChange={(e) => set({ base: e.currentTarget.value as Base })}
            >
              {BASES.map((b) => (
                <option key={b} value={b}>
                  {texts.t(`workbench.designs.base.${b}`)}
                </option>
              ))}
            </select>
          </label>
          <ColourPick
            label={texts.t("workbench.designs.primary")}
            hint={texts.t("workbench.designs.primary.hint")}
            value={current.primary}
            set={(primary) => set({ primary })}
            texts={texts}
          />
          <ColourPick
            label={texts.t("workbench.designs.secondary")}
            hint={texts.t("workbench.designs.secondary.hint")}
            value={current.secondary}
            set={(secondary) => set({ secondary })}
            texts={texts}
          />
        </div>
        <p className="ba-wb-quiet">{texts.t("workbench.designs.derived")}</p>
      </fieldset>

      <fieldset className="ba-wb-fieldset">
        <legend>{texts.t("workbench.designs.preview")}</legend>
        <div className="ba-wb-design__preview">
          <a href="#preview" onClick={(e) => e.preventDefault()}>
            {texts.t("workbench.designs.preview.link")}
          </a>
          <Tag tone="good">{texts.t("workbench.designs.preview.tag")}</Tag>
          <Button kind="primary" small>
            {texts.t("workbench.designs.preview.main")}
          </Button>
          <Button kind="create" small>
            {texts.t("workbench.designs.preview.create")}
          </Button>
        </div>
        <EntryList>
          <ListEntry
            title={texts.t("workbench.designs.preview.entry")}
            sub={texts.t("workbench.designs.preview.sub")}
            current
          />
          <ListEntry
            title={texts.t("workbench.designs.preview.other")}
            sub={texts.t("workbench.designs.preview.sub")}
          />
        </EntryList>
        <Notice tone="warn">{texts.t("workbench.designs.preview.notice")}</Notice>
      </fieldset>

      <fieldset className="ba-wb-fieldset">
        <legend>{texts.t("workbench.designs.brand")}</legend>
        <p className="ba-wb-quiet">{texts.t("workbench.designs.brand.where")}</p>
        <div className="ba-wb-design__grid">
          <label className="ba-wb-field">
            <span>{texts.t("workbench.designs.wordmark")}</span>
            <input
              value={current.wordmark ?? appName}
              maxLength={WORDMARK_MAX}
              onChange={(e) =>
                set({
                  wordmark: e.currentTarget.value === appName ? null : e.currentTarget.value,
                })
              }
            />
            <small className="ba-wb-quiet">{texts.t("workbench.designs.wordmark.hint")}</small>
          </label>
          <div className="ba-wb-field">
            <span>{texts.t("workbench.designs.preview")}</span>
            <span className="ba-wb-design__brand">
              <BrandMark
                brand={{
                  wordmark: current.wordmark,
                  logo: found?.logo
                    ? `/api/look/logo/${encodeURIComponent(found.id)}?v=${found.logo.sha256.slice(0, 8)}`
                    : null,
                }}
                name={appName}
              />
            </span>
          </div>
        </div>
        {isNew ? (
          <p className="ba-wb-quiet">{texts.t("workbench.designs.logo.after-create")}</p>
        ) : (
          <div className="ba-wb-design__logo">
            <Button small disabled={busy} onClick={() => pick.current?.click()}>
              {found?.logo
                ? texts.t("workbench.designs.logo.other")
                : texts.t("workbench.designs.logo.upload")}
            </Button>
            <input
              ref={pick}
              type="file"
              accept="image/png,image/jpeg,image/webp,image/svg+xml"
              hidden
              onChange={(e) => {
                const file = e.currentTarget.files?.[0];
                e.currentTarget.value = "";
                if (file)
                  void run(async () => {
                    await state.api.setLogo(id, file);
                    await state.reload();
                  }, "workbench.designs.logo.saved");
              }}
            />
            {found?.logo && (
              <Button
                small
                disabled={busy}
                onClick={() =>
                  void run(async () => {
                    await state.api.removeLogo(id);
                    await state.reload();
                  }, "workbench.designs.logo.removed")
                }
              >
                {texts.t("workbench.designs.logo.remove")}
              </Button>
            )}
            <span className="ba-wb-quiet">{texts.t("workbench.designs.logo.types")}</span>
          </div>
        )}
      </fieldset>

      <fieldset className="ba-wb-fieldset">
        <legend>{texts.t("workbench.designs.own-css")}</legend>
        <p className="ba-wb-quiet">{texts.t("workbench.designs.own-css.text")}</p>
        <textarea
          className="ba-wb-mono"
          rows={8}
          aria-label={texts.t("workbench.designs.own-css")}
          value={current.css}
          onChange={(e) => set({ css: e.currentTarget.value })}
          placeholder="header { border-bottom-width: 3px; }"
          spellCheck={false}
        />
        <details>
          <summary className="ba-wb-quiet">{texts.t("workbench.designs.tokens")}</summary>
          <pre className="ba-wb-mono ba-wb-design__tokens">
            {designCss({ ...current, css: "" })}
          </pre>
        </details>
      </fieldset>

      <SaveBar
        draft={draft}
        item={texts.t("workbench.designs.design")}
        texts={saveTexts}
        busy={busy}
        invalid={!isColour(current.primary) || !isColour(current.secondary)}
        {...(message ? { message } : {})}
        {...(!isNew && !standard
          ? {
              remove: (
                <Button
                  kind="danger"
                  small
                  disabled={busy}
                  onClick={async () => {
                    const question = texts.t("workbench.designs.remove.ask");
                    const yes = texts.t("workbench.designs.remove");
                    if (!(await askFirst(question, { yes, danger: true }))) return;
                    await run(async () => {
                      await state.api.remove(id);
                      await state.reload();
                      go(null);
                    }, "workbench.designs.removed");
                  }}
                >
                  {texts.t("workbench.designs.remove")}
                </Button>
              ),
              extra: (
                <Button
                  small
                  disabled={busy || draft.changed}
                  title={draft.changed ? texts.t("workbench.designs.save-first") : undefined}
                  onClick={() =>
                    void run(async () => {
                      await state.api.setDefault(id);
                      await state.reload();
                    }, "workbench.designs.default.set")
                  }
                >
                  {texts.t("workbench.designs.make-default")}
                </Button>
              ),
            }
          : {})}
      />
    </form>
  );
}

function ColourPick({
  label,
  hint,
  value,
  set,
  texts,
}: {
  readonly label: string;
  readonly hint: string;
  readonly value: string;
  readonly set: (value: string) => void;
  readonly texts: Texts;
}) {
  const [text, setText] = useState(value);
  useEffect(() => setText(value), [value]);
  return (
    <div className="ba-wb-field">
      <span>{label}</span>
      <span className="ba-wb-colour">
        <input
          type="color"
          value={value.toLowerCase()}
          onChange={(e) => set(e.currentTarget.value.toUpperCase())}
          aria-label={texts.t("workbench.designs.choose", { name: label })}
        />
        <input
          className="ba-wb-mono"
          value={text}
          maxLength={7}
          aria-label={label}
          aria-invalid={!isColour(text)}
          onChange={(e) => {
            const next = e.currentTarget.value;
            setText(next);
            if (isColour(next)) set(next.toUpperCase());
          }}
        />
      </span>
      <small className="ba-wb-quiet">{hint}</small>
    </div>
  );
}

/** Each person's own design, for an account page ("Appearance"). */
export function MyDesign({
  look,
  choose,
  texts,
}: {
  readonly look: Look | undefined;
  readonly choose: (id: string | null) => Promise<void>;
  readonly texts: Texts;
}) {
  const [message, setMessage] = useState<{ tone: "good" | "bad"; text: string }>();
  if (!look?.choices) return null;
  const standard = look.choices.find((d) => d.id === look.standard);
  const pickOne = async (id: string | null) => {
    setMessage(undefined);
    try {
      await choose(id);
      setMessage({ tone: "good", text: texts.t("workbench.designs.mine.saved") });
    } catch {
      setMessage({ tone: "bad", text: texts.t("workbench.designs.save-failed") });
    }
  };
  return (
    <fieldset className="ba-wb-fieldset">
      <legend>{texts.t("workbench.designs.mine")}</legend>
      <label className="ba-wb-choice">
        <input
          type="radio"
          name="my-design"
          checked={look.mine === null || look.mine === undefined}
          onChange={() => void pickOne(null)}
        />
        <span>
          {texts.t("workbench.designs.mine.default", {
            name: standard ? designName(standard, texts) : "",
          })}
        </span>
      </label>
      {look.choices.map((d) => (
        <label key={d.id} className="ba-wb-choice">
          <input
            type="radio"
            name="my-design"
            checked={look.mine === d.id}
            onChange={() => void pickOne(d.id)}
          />
          <span>
            <Swatches design={d} /> {designName(d, texts)}
          </span>
        </label>
      ))}
      {message && <Notice tone={message.tone}>{message.text}</Notice>}
    </fieldset>
  );
}
