import { type FormEvent, useCallback, useEffect, useId, useMemo, useRef, useState } from "react";
import {
  ConfirmLink,
  Button,
  ButtonRow,
  Notice,
  SAVE_BAR_TEXTS_DE,
  SAVE_BAR_TEXTS_EN,
  SaveBar,
  SectionTitle,
  Switch,
  Tag,
  useDraft,
} from "@basis-app/ui";
import type { Texts } from "../texts/texts.js";
import { askFirst } from "../web/ask.js";
import { browserFetch } from "../web/fetch.js";
import { PageHead } from "../web/PageHead.js";
import { switchTexts } from "../web/switch-texts.js";
import { SignInProtection } from "./SignInProtection.js";

/**
 * Workbench → Accounts and security → Sign-in protection (#719), after Ablago (motom001/dms), path
 * web/src/werkbank/Anmeldeschutz.tsx: how many failed tries are allowed, what is never locked, whom a second factor
 * or a passkey is required of, sign-in through a provider (OpenID Connect), and the locked sign-ins with "Unlock".
 *
 * It comes along with the area "users": the Workbench shows this page by itself when the app has no content of its
 * own for `sign-in-protection`. It talks to `accountRoutes`, `passkeyRoutes` and `oidcRoutes` of
 * `@basis-app/server`; a part whose routes the app does not serve (404) is left out.
 */
export interface SignInProtectionPageProps {
  readonly texts: Texts;
  readonly narrow?: boolean;
  /** Default `/api/account/sign-in-protection`. */
  readonly api?: string;
  /** Default `/api/account/second-factor/requirement`. */
  readonly factorApi?: string;
  /** Default `/api/passkeys/requirement`. */
  readonly passkeysApi?: string;
  /** Default `/api/oidc`. */
  readonly providerApi?: string;
  /** Where a fresh sign-in starts; `next` is added. Default `/signin/fresh`. */
  readonly freshHref?: string;
  readonly fetcher?: typeof fetch;
}

interface Limit {
  readonly attempts: number;
  readonly minutes: number;
}

/** A lock that applies now, as `GET {api}` gives it. */
export interface LockedSignIn {
  readonly kind: "account" | "pair" | "address";
  readonly email: string | null;
  readonly address: string | null;
  readonly attempts: number | null;
  readonly since: number | null;
  /** Null = until unlocked. */
  readonly until: number | null;
}

/** The answer of `GET {api}`. */
export interface SignInProtectionAnswer {
  readonly settings: {
    readonly account: Limit;
    readonly address: Limit;
    readonly exceptions: readonly string[];
  };
  readonly blocks: readonly LockedSignIn[];
  /** The address of who asks, when the server knows it. */
  readonly address: string | null;
  /** Is the sign-in fresh enough for a change that weakens the protection? */
  readonly fresh: boolean;
}

interface Said {
  readonly tone: "good" | "bad" | "warn";
  readonly text: string;
  readonly fresh?: boolean;
}

/** A refusal of the server: its sentence, and whether a fresh sign-in helps. */
class Problem extends Error {
  constructor(
    message: string,
    readonly status: number,
    readonly fresh: boolean,
  ) {
    super(message);
  }
}

/** Requests that answer JSON; a refusal becomes a `Problem` with a sentence for the person. */
function useCalls(fetcher: typeof fetch, texts: Texts) {
  return useMemo(
    () =>
      async <T,>(url: string, method = "GET", body?: unknown): Promise<T> => {
        const r = await fetcher(url, {
          method,
          credentials: "same-origin",
          headers: {
            accept: "application/json",
            ...(body === undefined ? {} : { "content-type": "application/json" }),
          },
          ...(body === undefined ? {} : { body: JSON.stringify(body) }),
        });
        const answer = (await r.json().catch(() => null)) as
          (T & { code?: string; error?: string; message?: string }) | null;
        if (r.ok && answer) return answer;
        const fresh = answer?.code === "not-fresh";
        throw new Problem(
          fresh
            ? texts.t("workbench.protection.fresh")
            : (answer?.message ?? answer?.error ?? texts.t("workbench.protection.failed")),
          r.status,
          fresh,
        );
      },
    [fetcher, texts],
  );
}

const saidOf = (error: unknown, texts: Texts): Said =>
  error instanceof Problem
    ? { tone: error.fresh ? "warn" : "bad", text: error.message, fresh: error.fresh }
    : { tone: "bad", text: texts.t("workbench.protection.failed") };

const barTexts = (texts: Texts) =>
  texts.language.startsWith("de") ? SAVE_BAR_TEXTS_DE : SAVE_BAR_TEXTS_EN;

function FreshLink({
  texts,
  href,
  onConfirmed,
}: {
  texts: Texts;
  href: string;
  onConfirmed: () => void;
}) {
  const here =
    typeof location === "undefined"
      ? "/"
      : `${location.pathname}${location.search}${location.hash}`;
  return (
    <ConfirmLink href={`${href}?next=${encodeURIComponent(here)}`} onConfirmed={onConfirmed}>
      {texts.t("workbench.protection.fresh-link")}
    </ConfirmLink>
  );
}

function SaidNote({ said, texts, href }: { said: Said | null; texts: Texts; href: string }) {
  // Confirmed after this refusal: it holds no longer.
  const [over, setOver] = useState<Said | null>(null);
  if (!said || said === over) return null;
  return (
    <Notice tone={said.tone}>
      {said.text}
      {said.fresh && (
        <>
          {" "}
          <FreshLink texts={texts} href={href} onConfirmed={() => setOver(said)} />
        </>
      )}
    </Notice>
  );
}

export function SignInProtectionPage({
  texts,
  narrow = false,
  api = "/api/account/sign-in-protection",
  factorApi = "/api/account/second-factor/requirement",
  passkeysApi = "/api/passkeys/requirement",
  providerApi = "/api/oidc",
  freshHref = "/signin/fresh",
  fetcher = browserFetch,
}: SignInProtectionPageProps) {
  const t = texts.t;
  const id = useId();
  const call = useCalls(fetcher, texts);
  const [state, setState] = useState<SignInProtectionAnswer | null>(null);
  const [failed, setFailed] = useState(false);

  const load = useCallback(async () => {
    try {
      setState(await call<SignInProtectionAnswer>(api));
      setFailed(false);
    } catch {
      setFailed(true);
    }
  }, [api, call]);
  useEffect(() => {
    void load();
    // Locks come and go by themselves.
    const timer = setInterval(() => void load(), 30_000);
    return () => clearInterval(timer);
  }, [load]);

  const locked = state?.blocks.length ?? 0;
  return (
    <div className="ba-users-page">
      <PageHead title={t("workbench.protection.title")} narrow={narrow} texts={texts}>
        <p className="ba-users__quiet">{t("workbench.protection.page-lead")}</p>
      </PageHead>
      {failed && <Notice tone="bad">{t("workbench.protection.load-failed")}</Notice>}
      {state && !state.fresh && (
        <Notice tone="info">
          {t("workbench.protection.fresh-first")}{" "}
          <FreshLink texts={texts} href={freshHref} onConfirmed={() => void load()} />
        </Notice>
      )}
      {locked > 0 && (
        <Notice tone="warn">
          {t("workbench.protection.locked-now", { count: locked })}{" "}
          <Button
            small
            onClick={() =>
              document.getElementById(`${id}-locked`)?.scrollIntoView({ block: "start" })
            }
          >
            {t("workbench.protection.locked-show")}
          </Button>
        </Notice>
      )}
      {state && (
        <FailedTries
          texts={texts}
          state={state}
          freshHref={freshHref}
          save={async (body) => {
            const next = await call<SignInProtectionAnswer>(api, "PUT", body);
            setState(next);
            return next;
          }}
        />
      )}
      <SignInProtection
        texts={texts}
        title={t("workbench.protection.require.title")}
        api={factorApi}
        passkeysApi={passkeysApi}
        freshHref={freshHref}
        fetcher={fetcher}
      />
      <SignInProvider texts={texts} api={providerApi} freshHref={freshHref} fetcher={fetcher} />
      {state && (
        <LockedSignIns
          texts={texts}
          id={`${id}-locked`}
          blocks={state.blocks}
          freshHref={freshHref}
          unlock={async ({ kind, email, address }) =>
            setState(
              await call<SignInProtectionAnswer>(`${api}/unlock`, "POST", { kind, email, address }),
            )
          }
        />
      )}
    </div>
  );
}

interface TriesForm {
  accountAttempts: string;
  accountMinutes: string;
  addressAttempts: string;
  addressMinutes: string;
  exceptions: string;
}

const triesForm = ({
  account,
  address,
  exceptions,
}: SignInProtectionAnswer["settings"]): TriesForm => ({
  accountAttempts: String(account.attempts),
  accountMinutes: String(account.minutes),
  addressAttempts: String(address.attempts),
  addressMinutes: String(address.minutes),
  exceptions: exceptions.join(", "),
});

/** How many failed tries are allowed, for how long a lock lasts, and what is never locked. */
function FailedTries({
  texts,
  state,
  save,
  freshHref,
}: {
  texts: Texts;
  state: SignInProtectionAnswer;
  save: (body: unknown) => Promise<SignInProtectionAnswer>;
  freshHref: string;
}) {
  const t = texts.t;
  const id = useId();
  const saved = triesForm(state.settings);
  const [form, setForm] = useState(saved);
  const [busy, setBusy] = useState(false);
  const [said, setSaid] = useState<Said | null>(null);
  const draft = useDraft(saved, form, {
    reset: () => {
      setForm(saved);
      setSaid(null);
    },
    texts: barTexts(texts),
  });
  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setSaid(null);
    try {
      const next = await save({
        account: { attempts: Number(form.accountAttempts), minutes: Number(form.accountMinutes) },
        address: { attempts: Number(form.addressAttempts), minutes: Number(form.addressMinutes) },
        exceptions: form.exceptions.split(/[\s,;]+/u).filter(Boolean),
      });
      setForm(triesForm(next.settings));
      setSaid({ tone: "good", text: t("workbench.protection.saved") });
    } catch (error) {
      setSaid(saidOf(error, texts));
    } finally {
      setBusy(false);
    }
  };
  const number = (
    key: Exclude<keyof TriesForm, "exceptions">,
    label: string,
    min: number,
    max: number,
  ) => (
    <label className="ba-users__field">
      <span>{t(label)}</span>
      <input
        type="number"
        required
        min={min}
        max={max}
        step={1}
        value={form[key]}
        onChange={(e) => {
          const value = e.currentTarget.value;
          setForm((f) => ({ ...f, [key]: value }));
        }}
      />
    </label>
  );
  return (
    <form
      className="ba-protection"
      aria-labelledby={`${id}-title`}
      onSubmit={(e) => void submit(e)}
      onKeyDown={draft.onKeyDown}
    >
      <SectionTitle id={`${id}-title`}>{t("workbench.protection.tries.title")}</SectionTitle>
      <p className="ba-users__quiet">{t("workbench.protection.tries.lead")}</p>
      <fieldset className="ba-protection__group">
        <legend>{t("workbench.protection.tries.account")}</legend>
        <div className="ba-users__grid">
          {number("accountAttempts", "workbench.protection.tries.attempts", 1, 1000)}
          {number("accountMinutes", "workbench.protection.tries.minutes", 1, 525_600)}
        </div>
      </fieldset>
      <fieldset className="ba-protection__group">
        <legend>{t("workbench.protection.tries.address")}</legend>
        <div className="ba-users__grid">
          {number("addressAttempts", "workbench.protection.tries.attempts", 1, 1000)}
          {number("addressMinutes", "workbench.protection.tries.minutes-or-0", 0, 525_600)}
        </div>
      </fieldset>
      <label className="ba-users__field">
        <span>{t("workbench.protection.never")}</span>
        <input
          value={form.exceptions}
          placeholder="192.168.0.0/16, 10.0.0.0/8"
          autoComplete="off"
          spellCheck={false}
          onChange={(e) => {
            const exceptions = e.currentTarget.value;
            setForm((f) => ({ ...f, exceptions }));
          }}
        />
        <small>
          {t("workbench.protection.never.hint")}
          {state.address && ` ${t("workbench.protection.never.yours", { address: state.address })}`}
        </small>
      </label>
      <SaidNote said={said} texts={texts} href={freshHref} />
      <SaveBar
        draft={draft}
        item={t("workbench.protection.tries.item")}
        texts={barTexts(texts)}
        busy={busy}
      />
    </form>
  );
}

/** Every lock that applies now, each with "Unlock". */
function LockedSignIns({
  texts,
  id,
  blocks,
  unlock,
  freshHref,
}: {
  texts: Texts;
  id: string;
  blocks: readonly LockedSignIn[];
  unlock: (block: LockedSignIn) => Promise<void>;
  freshHref: string;
}) {
  const t = texts.t;
  const [busy, setBusy] = useState<string | null>(null);
  const [said, setSaid] = useState<Said | null>(null);
  const time = (ms: number) =>
    new Date(ms).toLocaleString(texts.language, { dateStyle: "short", timeStyle: "short" });
  return (
    <section className="ba-protection" id={id} aria-labelledby={`${id}-title`}>
      <SectionTitle id={`${id}-title`}>{t("workbench.protection.locked.title")}</SectionTitle>
      <p className="ba-users__quiet">{t("workbench.protection.locked.lead")}</p>
      {blocks.length === 0 && <p>{t("workbench.protection.locked.none")}</p>}
      <ul className="ba-users__sessions">
        {blocks.map((b) => {
          const key = `${b.kind}|${b.address ?? ""}|${b.email ?? ""}`;
          const who = [b.email, b.address].filter(Boolean).join(" · ");
          return (
            <li key={key}>
              <span>
                <strong className="ba-protection__who">{who}</strong>{" "}
                <Tag small>{t(`workbench.protection.locked.${b.kind}`)}</Tag>
                <span className="ba-users__line ba-users__quiet">
                  {[
                    b.attempts === null
                      ? null
                      : t("workbench.protection.locked.attempts", { count: b.attempts }),
                    b.since === null
                      ? null
                      : t("workbench.protection.locked.since", { time: time(b.since) }),
                    b.until === null
                      ? t("workbench.protection.locked.until-unlocked")
                      : t("workbench.protection.locked.until", { time: time(b.until) }),
                  ]
                    .filter(Boolean)
                    .join(" · ")}
                </span>
              </span>
              <Button
                small
                busy={busy === key}
                aria-label={t("workbench.protection.unlock-who", { who })}
                onClick={() => {
                  setBusy(key);
                  setSaid(null);
                  unlock(b)
                    .then(() =>
                      setSaid({ tone: "good", text: t("workbench.protection.unlocked", { who }) }),
                    )
                    .catch((error: unknown) => setSaid(saidOf(error, texts)))
                    .finally(() => setBusy(null));
                }}
              >
                {t("workbench.protection.unlock")}
              </Button>
            </li>
          );
        })}
      </ul>
      <SaidNote said={said} texts={texts} href={freshHref} />
    </section>
  );
}

interface ProviderValues {
  enabled: boolean;
  preset: string;
  issuer: string;
  clientId: string;
  buttonLabel: string;
  createAccounts: boolean;
  newAccountRole: string;
  adminGroup: string;
  groupsClaim: string;
  passwordOnlyAdmins: boolean;
  logoutAtProvider: boolean;
  signInName: boolean;
}

interface ProviderPreset {
  readonly id: string;
  readonly name: string;
  readonly issuer: string;
  readonly groupsClaim: string;
  readonly signInName: boolean;
  readonly guide: string;
}

interface ProviderAnswer extends ProviderValues {
  readonly secretSet: boolean;
  readonly redirectUri: string;
  readonly postLogoutUri: string;
  readonly presets: readonly ProviderPreset[];
}

type ProviderForm = ProviderValues & { clientSecret: string };

const providerForm = (a: ProviderAnswer): ProviderForm => ({
  enabled: a.enabled,
  preset: a.preset,
  issuer: a.issuer,
  clientId: a.clientId,
  buttonLabel: a.buttonLabel,
  createAccounts: a.createAccounts,
  newAccountRole: a.newAccountRole,
  adminGroup: a.adminGroup,
  groupsClaim: a.groupsClaim,
  passwordOnlyAdmins: a.passwordOnlyAdmins,
  logoutAtProvider: a.logoutAtProvider,
  signInName: a.signInName,
  clientSecret: "",
});

export interface SignInProviderProps {
  readonly texts: Texts;
  /** `oidcRoutes` of `@basis-app/server`; default `/api/oidc`. */
  readonly api?: string;
  readonly freshHref?: string;
  readonly fetcher?: typeof fetch;
}

/** Sign-in through a provider (OpenID Connect): the settings of `oidcRoutes`. Nothing when the app has no such routes. */
export function SignInProvider({
  texts,
  api = "/api/oidc",
  freshHref = "/signin/fresh",
  fetcher = browserFetch,
}: SignInProviderProps) {
  const call = useCalls(fetcher, texts);
  const [state, setState] = useState<ProviderAnswer | "missing" | "failed" | null>(null);
  useEffect(() => {
    let gone = false;
    call<ProviderAnswer>(api).then(
      (answer) => {
        if (!gone) setState(answer);
      },
      (error: unknown) => {
        if (!gone)
          setState(error instanceof Problem && error.status === 404 ? "missing" : "failed");
      },
    );
    return () => {
      gone = true;
    };
  }, [api, call]);
  if (state === null || state === "missing") return null;
  if (state === "failed")
    return <Notice tone="bad">{texts.t("workbench.provider.load-failed")}</Notice>;
  return (
    <ProviderSettings
      texts={texts}
      state={state}
      setState={setState}
      {...{ call, api, freshHref }}
    />
  );
}

function ProviderSettings({
  texts,
  state,
  setState,
  call,
  api,
  freshHref,
}: {
  texts: Texts;
  state: ProviderAnswer;
  setState: (next: ProviderAnswer) => void;
  call: ReturnType<typeof useCalls>;
  api: string;
  freshHref: string;
}) {
  const t = texts.t;
  const id = useId();
  const saved = providerForm(state);
  const [form, setForm] = useState(saved);
  const [busy, setBusy] = useState<"save" | "test" | "secret" | null>(null);
  const [said, setSaid] = useState<Said | null>(null);
  const draft = useDraft(saved, form, {
    reset: () => {
      setForm(saved);
      setSaid(null);
    },
    texts: barTexts(texts),
  });
  const set = (change: Partial<ProviderForm>) => setForm((f) => ({ ...f, ...change }));
  const [copied, setCopied] = useState<string | null>(null);
  const copy = async (address: string) => {
    try {
      await navigator.clipboard.writeText(address);
      setCopied(address);
    } catch {
      // Without https the browser gives no clipboard: the address stays to be marked by hand.
      setCopied(null);
    }
  };
  /** An address to enter at the provider, with "Copy". */
  const address = (title: string, value: string) => (
    <div className="ba-protection__copy">
      <span>{title}</span>
      <code className="ba-protection__who">{value}</code>
      <Button
        small
        aria-label={`${t("workbench.ai-assistants.copy")}: ${title}`}
        onClick={() => void copy(value)}
      >
        {t(copied === value ? "workbench.ai-assistants.copied" : "workbench.ai-assistants.copy")}
      </Button>
    </div>
  );
  const running = useRef(false);
  const run = async (what: "save" | "test" | "secret", work: () => Promise<string>) => {
    if (running.current) return;
    running.current = true;
    setBusy(what);
    setSaid(null);
    try {
      setSaid({ tone: "good", text: await work() });
    } catch (error) {
      setSaid(saidOf(error, texts));
    } finally {
      running.current = false;
      setBusy(null);
    }
  };
  const save = () =>
    run("save", async () => {
      const { clientSecret, ...rest } = form;
      const next = await call<ProviderAnswer>(api, "PUT", {
        ...rest,
        ...(clientSecret ? { clientSecret } : {}),
      });
      setState(next);
      setForm(providerForm(next));
      return t("workbench.protection.saved");
    });
  const removeSecret = async () => {
    const yes = t("workbench.provider.secret-delete");
    if (!(await askFirst(t("workbench.provider.secret-ask"), { yes, danger: true }))) return;
    await run("secret", async () => {
      setState(await call<ProviderAnswer>(api, "PUT", { deleteClientSecret: true }));
      return t("workbench.provider.secret-deleted");
    });
  };
  const preset = state.presets.find((p) => p.id === form.preset);
  const text = (
    key: "issuer" | "clientId" | "buttonLabel" | "adminGroup" | "groupsClaim",
    options: { hint?: string; placeholder?: string } = {},
  ) => (
    <label className="ba-users__field">
      <span>{t(`workbench.provider.${key}`)}</span>
      <input
        value={form[key]}
        autoComplete="off"
        spellCheck={false}
        {...(options.placeholder ? { placeholder: options.placeholder } : {})}
        onChange={(e) => set({ [key]: e.currentTarget.value })}
      />
      {options.hint && <small>{options.hint}</small>}
    </label>
  );
  const check = (
    key: "createAccounts" | "passwordOnlyAdmins" | "logoutAtProvider" | "signInName",
  ) => (
    <label className="ba-users__check">
      <input
        type="checkbox"
        checked={form[key]}
        onChange={(e) => set({ [key]: e.currentTarget.checked })}
      />{" "}
      {t(`workbench.provider.${key}`)}
    </label>
  );
  return (
    <form
      className="ba-protection"
      aria-labelledby={`${id}-title`}
      onSubmit={(e) => {
        e.preventDefault();
        void save();
      }}
      onKeyDown={draft.onKeyDown}
    >
      <SectionTitle id={`${id}-title`}>{t("workbench.provider.title")}</SectionTitle>
      <p className="ba-users__quiet">{t("workbench.provider.lead")}</p>
      <div className="ba-users__switch">
        <Switch
          checked={form.enabled}
          onChange={(enabled) => set({ enabled })}
          label={t("workbench.provider.enabled")}
          hint={t("workbench.provider.enabled.hint")}
          texts={switchTexts(texts.language)}
        />
      </div>
      {/* Most homes need no provider: its fields open with the switch. */}
      {(form.enabled || state.issuer !== "") && (
        <>
          <fieldset className="ba-protection__group">
            <legend>{t("workbench.provider.at-provider")}</legend>
            <label className="ba-users__field">
              <span>{t("workbench.provider.preset")}</span>
              <select
                value={form.preset}
                onChange={(e) => {
                  const next = state.presets.find((p) => p.id === e.currentTarget.value);
                  if (!next) return;
                  // An address the person typed stays; only a pattern of the list is exchanged.
                  const typed = form.issuer && !state.presets.some((p) => p.issuer === form.issuer);
                  set({
                    preset: next.id,
                    groupsClaim: next.groupsClaim || form.groupsClaim,
                    signInName: next.signInName,
                    ...(typed ? {} : { issuer: next.issuer }),
                  });
                }}
              >
                {state.presets.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.id === "other" ? t("workbench.provider.preset.other") : p.name}
                  </option>
                ))}
              </select>
              {preset && <small>{preset.guide}</small>}
            </label>
            <div role="group" aria-label={t("workbench.provider.addresses")}>
              {address(t("workbench.provider.redirect"), state.redirectUri)}
              {address(t("workbench.provider.after-sign-out"), state.postLogoutUri)}
            </div>
            <div className="ba-users__grid">
              {text("issuer", {
                hint: t("workbench.provider.issuer.hint"),
                placeholder: "https://…",
              })}
              {text("clientId")}
              <label className="ba-users__field">
                <span>{t("workbench.provider.secret")}</span>
                <input
                  type="password"
                  autoComplete="new-password"
                  value={form.clientSecret}
                  onChange={(e) => set({ clientSecret: e.currentTarget.value })}
                />
                <small>
                  {t(
                    state.secretSet
                      ? "workbench.provider.secret.saved"
                      : "workbench.provider.secret.none",
                  )}
                </small>
              </label>
              {text("buttonLabel", { hint: t("workbench.provider.buttonLabel.hint") })}
            </div>
            {check("signInName")}
            <ButtonRow>
              <Button
                small
                busy={busy === "test"}
                disabled={draft.changed || !state.issuer || busy !== null}
                onClick={() =>
                  void run("test", async () => {
                    const r = await call<{ message: string }>(`${api}/test`, "POST", {});
                    return r.message;
                  })
                }
              >
                {t("workbench.provider.test")}
              </Button>
              {state.secretSet && (
                <Button
                  small
                  kind="danger"
                  busy={busy === "secret"}
                  disabled={busy !== null}
                  onClick={() => void removeSecret()}
                >
                  {t("workbench.provider.secret-delete")}
                </Button>
              )}
            </ButtonRow>
            {draft.changed && (
              <p className="ba-users__quiet">{t("workbench.provider.test.save-first")}</p>
            )}
          </fieldset>
          <fieldset className="ba-protection__group">
            <legend>{t("workbench.provider.accounts")}</legend>
            {check("createAccounts")}
            {form.createAccounts && (
              <label className="ba-users__field">
                <span>{t("workbench.provider.newAccountRole")}</span>
                <select
                  value={form.newAccountRole}
                  onChange={(e) => set({ newAccountRole: e.currentTarget.value })}
                >
                  <option value="person">{t("workbench.provider.newAccountRole.person")}</option>
                  <option value="admin">{t("workbench.provider.newAccountRole.admin")}</option>
                </select>
              </label>
            )}
            <div className="ba-users__grid">
              {text("adminGroup", { hint: t("workbench.provider.adminGroup.hint") })}
              {text("groupsClaim", { hint: t("workbench.provider.groupsClaim.hint") })}
            </div>
            {check("passwordOnlyAdmins")}
            {check("logoutAtProvider")}
          </fieldset>
        </>
      )}
      <SaidNote said={said} texts={texts} href={freshHref} />
      <SaveBar
        draft={draft}
        item={t("workbench.provider.item")}
        texts={barTexts(texts)}
        busy={busy === "save"}
      />
    </form>
  );
}
