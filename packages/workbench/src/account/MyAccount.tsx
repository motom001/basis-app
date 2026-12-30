import {
  useCallback,
  useEffect,
  useId,
  useMemo,
  useRef,
  useState,
  type FormEvent,
  type ReactNode,
} from "react";
import {
  Avatar,
  Button,
  ButtonRow,
  Card,
  EntryList,
  Facts,
  Icon,
  ListEntry,
  ListHead,
  Notice,
  SectionTitle,
  THREE_COLUMNS_TEXTS_DE,
  THREE_COLUMNS_TEXTS_EN,
  Tag,
  ThreeColumns,
  resetThreeColumns,
} from "@basis-app/ui";
import { PHONE_UP_TO } from "../location.js";
import { useNarrow } from "../web/narrow.js";
import type { Texts } from "../texts/texts.js";
import type { Discover } from "../discover/state.js";
import {
  AccountRequestError,
  DEFAULT_ACCOUNT_API,
  FONT_SIZES,
  deviceName,
  readFontSize,
  refusal,
  saveFontSize,
  type AccountAnswer,
  type AccountApi,
  type ApiKeyLine,
  type ApiKeyOptions,
  keyAbility,
  type ConnectedApp,
  type FontSize,
  type PasskeyLine,
  type PasskeysAnswer,
  type SessionLine,
  type UserPackageAnswer,
} from "./account.js";
import { PicturePart } from "./PicturePart.js";
import { UserPackagePart, userPackageName, userPackageSub } from "./UserPackages.js";

/**
 * My account (#75). After Ablago (motom001/dms), path web/src/profil/ (Profil.tsx, gliederung.tsx,
 * KontoTeil.tsx, SicherheitTeil.tsx, Passkeys.tsx, Zweifaktor.tsx, DarstellungTeil.tsx,
 * ApiSchluessel.tsx, ApiDoku.tsx), on the JSON routes of `@basis-app/server`.
 *
 * One page that looks the same in every app, in the three columns of the Workbench like Ablago's
 * "Mein Konto" (dms #1826):
 *
 *   groups (left)  →  their items (middle)  →  the chosen item (right)
 *
 * Groups: Account (name, language, e-mail address, my rights), Security (password, passkeys,
 * second factor, devices), Interfaces (connected apps, API keys), Display, the app's own, About.
 * "Security" is how I sign in myself; "Interfaces", right below it, is what programs may do in my
 * name (decided in #75). A group without items (About) has no middle. On a phone one column at a
 * time, with the way back on top. A step that needs a fresh sign-in sends the person to confirm it
 * and back.
 */
export interface AccountExtraSection {
  readonly id: string;
  readonly title: string;
  /** Icon in the navigation (#415): a name of the family's icon set (Lucide), e.g. "bell". */
  readonly icon?: string;
  /** A sentence above the list of items. */
  readonly lead?: string;
  /** Items in the middle column; without them `content` is the whole page on the right. */
  readonly items?: readonly {
    readonly id: string;
    readonly title: string;
    readonly sub?: string;
    readonly content: ReactNode;
  }[];
  readonly content?: ReactNode;
}

export interface MyAccountProps {
  readonly texts: Texts;
  readonly api?: Partial<AccountApi>;
  readonly fetcher?: typeof fetch;
  /** The group shown first ("account", "security" …); without it the groups (phone) or Account → Name. */
  readonly section?: string;
  /** The item of the group shown first ("name", "passkeys" …); default the first. */
  readonly item?: string;
  /** Called when the person picks a group or item, e.g. to keep it in the address. */
  readonly onSection?: (group: string, item?: string) => void;
  /** Addresses of groups and items: they become links (opened here, without loading the page). */
  readonly hrefOf?: (group: string, item?: string) => string;
  /**
   * Items the app does not serve, e.g. `["passkeys", "keys"]` without the passkey or API key routes, or
   * `"packages"` without packages of their own per user (#396). A group whose items are all hidden is left out.
   */
  readonly hide?: readonly string[];
  /** Inside `MyAccountDialog`: the window already says "My account". */
  readonly inDialog?: boolean;
  /** A way back above "My account", e.g. to the Workbench. */
  readonly back?: { readonly href: string; readonly label: string };
  /** Language choice in "Account", e.g. `<MyLanguage …/>`; without it a plain choice of `languages`. */
  readonly language?: ReactNode;
  /** Languages of the plain choice; default German and English. */
  readonly languages?: readonly string[];
  /** What the role may do, in "My rights" (the app knows its rights). */
  readonly rights?: ReactNode;
  /** Further settings in "Display", e.g. `<MyDesign …/>` and `<DeveloperModeSwitch …/>`. */
  readonly display?: ReactNode;
  /** Tips of #61: tip of the day on or off, hidden tips back. */
  readonly discover?: Discover;
  /** Places of `ThreeColumns` whose widths "Reset columns" forgets; default the Workbench and this page. */
  readonly columns?: readonly string[];
  readonly person?: string;
  readonly storagePrefix?: string;
  /** Link to the API documentation, in "Interfaces". */
  readonly apiDocs?: string;
  /** The app adds its own sections (Ablago: absence, notifications …). */
  readonly sections?: readonly AccountExtraSection[];
  readonly about?: {
    readonly name: string;
    readonly version: string;
    readonly licence?: string;
    readonly source?: string;
  };
  /** The account as just loaded, also after each change: show the new name and picture in the app bar. */
  readonly onAccount?: (answer: AccountAnswer) => void;
  /** Where "Confirm it's you" leads back to; default the current address. */
  readonly here?: () => string;
}

type Call = <T>(path: string, init?: RequestInit) => Promise<T>;

function useCall(fetcher: typeof fetch): Call {
  return useCallback(
    async <T,>(path: string, init?: RequestInit): Promise<T> => {
      const response = await fetcher(path, {
        credentials: "same-origin",
        ...init,
        headers: {
          accept: "application/json",
          ...(init?.body ? { "content-type": "application/json" } : {}),
        },
      });
      const body: unknown =
        response.status === 204 ? null : await response.json().catch(() => null);
      if (!response.ok) throw refusal(response.status, body);
      return body as T;
    },
    [fetcher],
  );
}

const post = (body: unknown = {}): RequestInit => ({ method: "POST", body: JSON.stringify(body) });

const when = (ms: number | null | undefined, language: string) =>
  ms ? new Date(ms).toLocaleString(language, { dateStyle: "medium", timeStyle: "short" }) : "–";
const day = (ms: number | null | undefined, language: string) =>
  ms ? new Date(ms).toLocaleDateString(language, { dateStyle: "medium" }) : "–";

export interface Shared {
  readonly texts: Texts;
  readonly call: Call;
  readonly api: AccountApi;
  /** Shows a refusal: a fresh sign-in leads away and back, anything else as a sentence. */
  readonly fail: (e: unknown) => string;
}

/** A message under a form: what went well or what was refused. */
export type Said = { readonly tone: "good" | "bad" | "warn"; readonly text: ReactNode } | null;

export function Said({ said }: { said: Said }) {
  return said ? <Notice tone={said.tone}>{said.text}</Notice> : null;
}

/** One line in the middle column and the sheet it opens on the right. */
interface AccountItem {
  readonly id: string;
  readonly title: string;
  readonly sub?: string;
  readonly content: ReactNode;
}

/** A group in the left column: its items in the middle, or one page without a middle. */
interface AccountGroup {
  readonly id: string;
  readonly title: string;
  readonly icon?: string;
  readonly lead?: string;
  readonly items: readonly AccountItem[];
  /** Without items: the whole page on the right. */
  readonly page?: ReactNode;
  /** Under the list, e.g. the hint to Interfaces under Security. */
  readonly note?: ReactNode;
}

/** Earlier sections that are items of a group now. */
const EARLIER: Readonly<Record<string, readonly [string, string]>> = {
  rights: ["account", "rights"],
};

const placeOf = (section: string | undefined, item: string | undefined) => {
  const [group, chosen] = section ? (EARLIER[section] ?? [section, item]) : [null, undefined];
  return { group, item: chosen };
};

/** Phone: which column stands alone. */
type Step = "groups" | "list" | "page";

export function MyAccount(props: MyAccountProps) {
  const { texts } = props;
  const t = texts.t;
  const api = useMemo(() => ({ ...DEFAULT_ACCOUNT_API, ...props.api }), [props.api]);
  const fetcher = useMemo(() => props.fetcher ?? ((...a) => fetch(...a)), [props.fetcher]);
  const call = useCall(fetcher);
  const narrow = useNarrow(PHONE_UP_TO);
  const start = placeOf(props.section, props.item);
  const [at, setAt] = useState<{ group: string | null; item: string | undefined }>(start);
  // Another address from outside, e.g. the browser's back button: follow it.
  const [shown, setShown] = useState(start);
  if (shown.group !== start.group || shown.item !== start.item) {
    setShown(start);
    setAt(start);
  }
  const [answer, setAnswer] = useState<AccountAnswer | null>(null);
  const [failed, setFailed] = useState(false);
  const [fresh, setFresh] = useState(false);
  const [packages, setPackages] = useState<readonly UserPackageAnswer[]>([]);
  const here = props.here ?? (() => `${location.pathname}${location.search}`);
  // Packages whose connection each person sets up (#396); an app without those routes answers 404: none.
  useEffect(() => {
    call<UserPackageAnswer[]>(api.packages).then(
      (list) => {
        setPackages(Array.isArray(list) ? list : []);
      },
      () => {
        setPackages([]);
      },
    );
  }, [api.packages, call]);
  const packageChanged = useCallback((p: UserPackageAnswer) => {
    setPackages((list) => list.map((x) => (x.id === p.id ? p : x)));
  }, []);

  const { onAccount } = props;
  const told = useRef(onAccount);
  useEffect(() => {
    told.current = onAccount;
  });
  const reload = useCallback(async () => {
    try {
      const now = await call<AccountAnswer>(api.account);
      setAnswer(now);
      told.current?.(now);
      setFailed(false);
    } catch {
      setFailed(true);
    }
  }, [api.account, call]);
  useEffect(() => {
    void reload();
  }, [reload]);

  const fail = useCallback((e: unknown) => {
    if (e instanceof AccountRequestError && e.notFresh) setFresh(true);
    return (e as Error).message;
  }, []);
  const shared: Shared = { texts, call, api, fail };

  const pick = (group: string | null, item?: string) => {
    setAt({ group, item });
    if (group !== null) props.onSection?.(group, item);
  };
  const href = (group: string, item?: string) => props.hrefOf?.(group, item);

  const groups = accountGroups({
    props,
    shared,
    answer,
    reload,
    pick,
    packages,
    packageChanged,
  });
  const group = groups.find((g) => g.id === at.group) ?? groups[0];
  const chosen = group?.items.find((i) => i.id === at.item);
  const item = chosen ?? group?.items[0];
  const middle = (group?.items.length ?? 0) > 0;
  const step: Step =
    at.group === null || group?.id !== at.group ? "groups" : middle && !chosen ? "list" : "page";
  const columnTexts = texts.language.startsWith("de")
    ? THREE_COLUMNS_TEXTS_DE
    : THREE_COLUMNS_TEXTS_EN;
  const title = t("workbench.account.title");
  const role = answer?.account.role ?? "";

  const back = (to: string | null, label: string) =>
    narrow ? (
      <p className="ba-acc__back">
        <Button
          small
          kind="link"
          onClick={() => {
            pick(to);
          }}
        >
          ‹ {label}
        </Button>
      </p>
    ) : null;

  const link = (
    g: string,
    i: string | undefined,
    className: string,
    current: boolean,
    children: ReactNode,
  ) => {
    const to = href(g, i);
    const go = (event: { preventDefault: () => void }) => {
      event.preventDefault();
      pick(g, i);
    };
    return to ? (
      <a className={className} href={to} aria-current={current ? "page" : undefined} onClick={go}>
        {children}
      </a>
    ) : (
      <button
        type="button"
        className={className}
        aria-current={current ? "page" : undefined}
        onClick={go}
      >
        {children}
      </button>
    );
  };

  const notices = (
    <>
      {fresh && (
        <Notice tone="warn">
          {t("workbench.account.fresh")}{" "}
          <a href={`${api.fresh}?next=${encodeURIComponent(here())}`}>
            {t("workbench.account.fresh-link")}
          </a>
        </Notice>
      )}
      {failed && <Notice tone="bad">{t("workbench.account.failed")}</Notice>}
      {!answer && !failed && <p className="ba-acc__quiet">{t("workbench.account.loading")}</p>}
    </>
  );

  return (
    <div className="ba-acc" data-step={narrow ? step : undefined}>
      <ThreeColumns
        place="account"
        {...(props.person === undefined ? {} : { person: props.person })}
        {...(props.storagePrefix === undefined ? {} : { storagePrefix: props.storagePrefix })}
        open={`${group?.id ?? ""}/${item?.id ?? ""}`}
        middle={middle}
        narrowUpTo={PHONE_UP_TO}
        texts={{ ...columnTexts, left: title, right: item?.title ?? group?.title ?? title }}
      >
        <aside className="ba-acc__left" aria-label={title}>
          {props.back && (
            <p className="ba-acc__home">
              <a href={props.back.href}>‹ {props.back.label}</a>
            </p>
          )}
          <div className="ba-acc__who">
            {!props.inDialog && <h1 className="ba-acc__title">{title}</h1>}
            {answer?.picture !== undefined && (
              <Avatar
                name={answer.account.name || answer.account.email}
                picture={answer.picture}
                id={answer.account.id}
                size={48}
              />
            )}
            {answer && (
              <p className="ba-acc__quiet">
                <strong>{answer.account.name || answer.account.email}</strong>
                {answer.account.name && (
                  <>
                    <br />
                    {answer.account.email}
                  </>
                )}
                {role && (
                  <>
                    <br />
                    {t("workbench.account.role")}:{" "}
                    {texts.has(`workbench.account.role.${role}`)
                      ? t(`workbench.account.role.${role}`)
                      : role}
                  </>
                )}
              </p>
            )}
          </div>
          <nav className="ba-acc__nav" aria-label={title}>
            <ul>
              {groups.map((g) => (
                <li key={g.id}>
                  {link(
                    g.id,
                    undefined,
                    "ba-acc__group",
                    g.id === group?.id && !(narrow && step === "groups"),
                    <>
                      {g.icon && <Icon name={g.icon} className="ba-acc__icon" />}
                      {g.title}
                    </>,
                  )}
                </li>
              ))}
            </ul>
          </nav>
        </aside>
        <section className="ba-acc__middle" aria-label={group?.title ?? title}>
          {back(null, title)}
          {group && middle && (
            <>
              <ListHead title={group.title} lead={group.lead} />
              <EntryList label={group.title}>
                {group.items.map((i) => {
                  const current = i.id === item?.id && !(narrow && !chosen);
                  const to = href(group.id, i.id);
                  return (
                    <ListEntry
                      key={i.id}
                      title={i.title}
                      {...(i.sub ? { sub: i.sub } : {})}
                      current={current}
                      {...(to ? { href: to } : {})}
                      onSelect={() => {
                        pick(group.id, i.id);
                      }}
                    />
                  );
                })}
              </EntryList>
              {group.note}
            </>
          )}
        </section>
        <section className="ba-acc__right" aria-label={item?.title ?? group?.title ?? title}>
          {middle ? back(group?.id ?? null, group?.title ?? title) : back(null, title)}
          <div className="ba-acc__sheet">
            {notices}
            {group && (
              <Card label={middle ? (item?.title ?? group.title) : group.title}>
                <h2 className="ba-acc__sheet-title">{middle ? item?.title : group.title}</h2>
                {middle ? item?.content : group.page}
              </Card>
            )}
          </div>
        </section>
      </ThreeColumns>
    </div>
  );
}

/** The groups and their items, in this order; the app's own between Display and About. */
function accountGroups({
  props,
  shared,
  answer,
  reload,
  pick,
  packages = [],
  packageChanged = () => {},
}: {
  props: MyAccountProps;
  shared: Shared;
  answer: AccountAnswer | null;
  reload: () => Promise<void>;
  pick: (group: string, item?: string) => void;
  /** Packages whose connection each person sets up (#396), as items of Interfaces. */
  packages?: readonly UserPackageAnswer[];
  packageChanged?: (p: UserPackageAnswer) => void;
}): AccountGroup[] {
  const { texts } = shared;
  const t = texts.t;
  const item = (id: string, content: ReactNode, title?: string): AccountItem => ({
    id,
    title: title ?? t(`workbench.account.item.${id}`),
    sub: t(`workbench.account.item.${id}.sub`),
    content,
  });
  const when = (content: (a: AccountAnswer) => ReactNode) => (answer ? content(answer) : null);
  const account = (show: "name" | "language" | "email") =>
    when((a) => (
      <AccountPart
        {...shared}
        key={show}
        show={show}
        answer={a}
        reload={reload}
        language={props.language}
        languages={props.languages ?? ["de", "en"]}
      />
    ));
  const display = (show: "font-size" | "design" | "tips" | "columns") => (
    <DisplayPart
      key={show}
      show={show}
      texts={texts}
      display={props.display}
      {...(props.discover ? { discover: props.discover } : {})}
      columns={props.columns ?? ["workbench", "account"]}
      person={props.person ?? ""}
      prefix={props.storagePrefix ?? "basis-app"}
    />
  );
  const interfaces = (show: "apps" | "keys") => (
    <InterfacesPart
      {...shared}
      key={show}
      show={show}
      {...(props.apiDocs ? { apiDocs: props.apiDocs } : {})}
    />
  );
  const hide = new Set(props.hide ?? []);
  const groups: AccountGroup[] = [
    {
      id: "account",
      title: t("workbench.account.section.account"),
      icon: "user",
      lead: t("workbench.account.account-lead"),
      items: [
        item("name", account("name")),
        ...(answer?.picture === undefined
          ? []
          : [item("picture", <PicturePart {...shared} answer={answer} reload={reload} />)]),
        item("language", account("language")),
        item("email", account("email")),
        item(
          "rights",
          when((a) => <RightsPart texts={texts} answer={a} rights={props.rights} />),
        ),
      ],
    },
    {
      id: "security",
      title: t("workbench.account.section.security"),
      icon: "shield",
      lead: t("workbench.account.security-lead"),
      items: [
        item(
          "password",
          when((a) => (
            <PasswordPart
              {...shared}
              hasPassword={a.hasPassword}
              reload={reload}
              {...(a.passwordHint !== undefined
                ? { hint: a.passwordHint, off: a.passwordOff === true }
                : {})}
            />
          )),
          answer && !answer.hasPassword ? t("workbench.account.password-set") : undefined,
        ),
        item("passkeys", <PasskeysPart {...shared} />),
        item(
          "second-factor",
          when((a) => <SecondFactorPart {...shared} answer={a} reload={reload} />),
        ),
        item("devices", <SessionsPart {...shared} />),
      ],
      note: <ProgramsNote {...shared} pick={pick} keys={!hide.has("keys")} />,
    },
    {
      id: "interfaces",
      title: t("workbench.account.section.interfaces"),
      icon: "plug",
      lead: t("workbench.account.interfaces-lead"),
      items: [
        item("apps", interfaces("apps")),
        item("keys", interfaces("keys")),
        ...(hide.has("packages") ? [] : packages).map((p): AccountItem => ({
          id: `package-${p.id}`,
          title: userPackageName(p, texts),
          sub: userPackageSub(p, texts),
          content: <UserPackagePart key={p.id} {...shared} pkg={p} changed={packageChanged} />,
        })),
      ],
    },
    {
      id: "display",
      title: t("workbench.account.section.display"),
      icon: "palette",
      lead: t("workbench.account.display-lead"),
      items: [
        item("font-size", display("font-size")),
        ...(props.display ? [item("design", display("design"))] : []),
        ...(props.discover ? [item("tips", display("tips"))] : []),
        item("columns", display("columns")),
      ],
    },
    ...(props.sections ?? []).map((s): AccountGroup => ({
      id: s.id,
      title: s.title,
      ...(s.icon ? { icon: s.icon } : {}),
      ...(s.lead ? { lead: s.lead } : {}),
      items: (s.items ?? []).map((i) => ({
        id: i.id,
        title: i.title,
        ...(i.sub ? { sub: i.sub } : {}),
        content: i.content,
      })),
      page: s.content,
    })),
    ...(props.about
      ? [
          {
            id: "about",
            title: t("workbench.account.section.about"),
            icon: "info",
            items: [],
            page: <AboutPart texts={texts} about={props.about} />,
          },
        ]
      : []),
  ];
  return groups
    .map((g) => ({ ...g, items: g.items.filter((i) => !hide.has(i.id)) }))
    .filter((g) => g.items.length > 0 || g.page !== undefined);
}

// ------------------------------------------------------------------------------------ account

function AccountPart({
  texts,
  call,
  api,
  fail,
  answer,
  reload,
  language,
  languages,
  show,
}: Shared & {
  show: "name" | "language" | "email";
  answer: AccountAnswer;
  reload: () => Promise<void>;
  language: ReactNode;
  languages: readonly string[];
}) {
  const t = texts.t;
  const ids = useId();
  const [name, setName] = useState(answer.account.name);
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [saidName, setSaidName] = useState<Said>(null);
  const [saidEmail, setSaidEmail] = useState<Said>(null);
  const [saidLanguage, setSaidLanguage] = useState<Said>(null);

  const saveName = async (e: FormEvent) => {
    e.preventDefault();
    try {
      await call(api.account, { method: "PATCH", body: JSON.stringify({ name }) });
      setSaidName({ tone: "good", text: t("workbench.account.saved") });
      await reload();
    } catch (error) {
      setSaidName({ tone: "bad", text: fail(error) });
    }
  };
  const saveEmail = async (e: FormEvent) => {
    e.preventDefault();
    try {
      await call(`${api.account}/email`, post({ email, password }));
      setSaidEmail({ tone: "good", text: t("workbench.account.email-changed") });
      setEmail("");
      setPassword("");
      await reload();
    } catch (error) {
      setSaidEmail({ tone: "bad", text: fail(error) });
    }
  };
  const saveLanguage = async (locale: string | null) => {
    try {
      await call(api.account, { method: "PATCH", body: JSON.stringify({ locale }) });
      setSaidLanguage({ tone: "good", text: t("workbench.account.saved") });
      await reload();
    } catch (error) {
      setSaidLanguage({ tone: "bad", text: fail(error) });
    }
  };
  const names = (code: string) => {
    try {
      return new Intl.DisplayNames([texts.language], { type: "language" }).of(code) ?? code;
    } catch {
      return code;
    }
  };

  return (
    <>
      {show === "name" && answer.notices.length > 0 && (
        <Notice tone="warn">
          {t("workbench.account.link-notice", {
            by: answer.notices[0]?.by ?? "",
            date: when(answer.notices[0]?.at, texts.language),
          })}{" "}
          <Button
            small
            kind="link"
            onClick={() => {
              void call(`${api.account}/notices/seen`, post()).then(reload, () => undefined);
            }}
          >
            {t("workbench.account.seen")}
          </Button>
        </Notice>
      )}
      {show === "name" && (answer.signInAsNotices ?? []).length > 0 && (
        <Notice tone="warn">
          {t("workbench.account.sign-in-as-notice", {
            by: answer.signInAsNotices?.[0]?.by ?? "",
            date: when(answer.signInAsNotices?.[0]?.at, texts.language),
          })}{" "}
          <Button
            small
            kind="link"
            onClick={() => {
              void call(`${api.account}/notices/seen`, post()).then(reload, () => undefined);
            }}
          >
            {t("workbench.account.seen")}
          </Button>
        </Notice>
      )}
      {show === "name" && (
        <form className="ba-acc-form" onSubmit={(e) => void saveName(e)}>
          <label htmlFor={`${ids}-name`}>{t("workbench.account.name")}</label>
          <input
            id={`${ids}-name`}
            value={name}
            required
            autoComplete="name"
            onChange={(e) => {
              setName(e.currentTarget.value);
            }}
          />
          <div>
            <Button type="submit" small disabled={name.trim() === answer.account.name}>
              {t("workbench.account.save")}
            </Button>
          </div>
          <Said said={saidName} />
        </form>
      )}

      {show === "email" && (
        <>
          <p className="ba-acc__quiet">
            {t("workbench.account.email-now", { email: answer.account.email })}
          </p>
          <form className="ba-acc-form" onSubmit={(e) => void saveEmail(e)}>
            <label htmlFor={`${ids}-email`}>{t("workbench.account.email-new")}</label>
            <input
              id={`${ids}-email`}
              type="email"
              required
              autoComplete="email"
              value={email}
              onChange={(e) => {
                setEmail(e.currentTarget.value);
              }}
            />
            <label htmlFor={`${ids}-email-password`}>
              {t("workbench.account.password-current")}
            </label>
            <input
              id={`${ids}-email-password`}
              type="password"
              required
              autoComplete="current-password"
              value={password}
              onChange={(e) => {
                setPassword(e.currentTarget.value);
              }}
            />
            <p className="ba-acc__quiet">{t("workbench.account.email-lead")}</p>
            <div>
              <Button type="submit" small>
                {t("workbench.account.email-change")}
              </Button>
            </div>
            <Said said={saidEmail} />
          </form>
        </>
      )}

      {show === "language" &&
        (language ?? (
          <div className="ba-acc-form">
            <label htmlFor={`${ids}-locale`} className="ba-acc__hidden">
              {t("workbench.account.language")}
            </label>
            <select
              id={`${ids}-locale`}
              value={answer.account.locale ?? ""}
              onChange={(e) => {
                void saveLanguage(e.currentTarget.value || null);
              }}
            >
              <option value="">{t("workbench.account.language-installation")}</option>
              {languages.map((l) => (
                <option key={l} value={l}>
                  {names(l)}
                </option>
              ))}
            </select>
            <Said said={saidLanguage} />
          </div>
        ))}
    </>
  );
}

// ------------------------------------------------------------------------------------ rights

function RightsPart({
  texts,
  answer,
  rights,
}: {
  texts: Texts;
  answer: AccountAnswer;
  rights: ReactNode;
}) {
  const t = texts.t;
  const role = answer.account.role;
  return (
    <>
      <Facts
        rows={[
          {
            label: t("workbench.account.role"),
            value: texts.has(`workbench.account.role.${role}`)
              ? t(`workbench.account.role.${role}`)
              : role,
          },
          {
            label: t("workbench.account.since"),
            value: day(answer.account.createdAt, texts.language),
          },
          {
            label: t("workbench.account.last-sign-in"),
            value: when(answer.account.lastSignInAt, texts.language),
          },
        ]}
      />
      {rights ?? <p className="ba-acc__quiet">{t("workbench.account.rights-lead")}</p>}
    </>
  );
}

// ------------------------------------------------------------------------------------ security

/** Under the list of Security: programs that may act in my name live under Interfaces. */
function ProgramsNote({
  texts,
  call,
  api,
  pick,
  keys,
}: Shared & { pick: (group: string, item?: string) => void; keys: boolean }) {
  const t = texts.t;
  const [counts, setCounts] = useState<{ keys: number; apps: number } | null>(null);
  useEffect(() => {
    let live = true;
    void Promise.all([
      keys
        ? call<{ keys: ApiKeyLine[] }>(api.keys).then(
            (r) => r.keys.filter((k) => !k.expiresAt || k.expiresAt > Date.now()).length,
            () => 0,
          )
        : 0,
      call<{ apps: ConnectedApp[] }>(`${api.account}/apps`).then(
        (r) => r.apps.length,
        () => 0,
      ),
    ]).then(([keys, apps]) => {
      if (live) setCounts({ keys, apps });
    });
    return () => {
      live = false;
    };
  }, [api.account, api.keys, call, keys]);

  if (!counts || (counts.keys === 0 && counts.apps === 0)) return null;
  return (
    <div className="ba-acc-note">
      <Notice tone="info">
        {t("workbench.account.programs", {
          keys: t("workbench.account.keys-count", { count: counts.keys }),
          apps: t("workbench.account.apps-count", { count: counts.apps }),
        })}{" "}
        <Button
          small
          kind="link"
          onClick={() => {
            pick("interfaces");
          }}
        >
          {t("workbench.account.to-interfaces")}
        </Button>
      </Notice>
    </div>
  );
}

function PasswordPart({
  texts,
  call,
  api,
  fail,
  hasPassword,
  reload,
  hint,
  off = false,
}: Shared & {
  hasPassword: boolean;
  reload: () => Promise<void>;
  /** One's own password hint (#348); undefined when the app keeps none. */
  hint?: string;
  /** The password is switched off: the hint needs no current password then. */
  off?: boolean;
}) {
  const t = texts.t;
  const ids = useId();
  const [current, setCurrent] = useState("");
  const [next, setNext] = useState("");
  const [again, setAgain] = useState("");
  const [said, setSaid] = useState<Said>(null);
  const save = async (e: FormEvent) => {
    e.preventDefault();
    if (next !== again) {
      setSaid({ tone: "bad", text: t("workbench.account.password-differs") });
      return;
    }
    try {
      const done = await call<{ ended: number }>(
        `${api.account}/password`,
        post({ password: next, ...(hasPassword ? { current } : {}) }),
      );
      setSaid({
        tone: "good",
        text: t("workbench.account.password-changed", { count: done.ended }),
      });
      setCurrent("");
      setNext("");
      setAgain("");
      await reload();
    } catch (error) {
      setSaid({ tone: "bad", text: fail(error) });
    }
  };
  return (
    <>
      <form className="ba-acc-form" onSubmit={(e) => void save(e)}>
        {hasPassword && (
          <>
            <label htmlFor={`${ids}-current`}>{t("workbench.account.password-current")}</label>
            <input
              id={`${ids}-current`}
              type="password"
              required
              autoComplete="current-password"
              value={current}
              onChange={(e) => {
                setCurrent(e.currentTarget.value);
              }}
            />
          </>
        )}
        <label htmlFor={`${ids}-new`}>{t("workbench.account.password-new")}</label>
        <input
          id={`${ids}-new`}
          type="password"
          required
          autoComplete="new-password"
          value={next}
          onChange={(e) => {
            setNext(e.currentTarget.value);
          }}
        />
        <label htmlFor={`${ids}-again`}>{t("workbench.account.password-again")}</label>
        <input
          id={`${ids}-again`}
          type="password"
          required
          autoComplete="new-password"
          value={again}
          onChange={(e) => {
            setAgain(e.currentTarget.value);
          }}
        />
        <p className="ba-acc__quiet">{t("workbench.account.password-lead")}</p>
        <div>
          <Button type="submit" small>
            {t("workbench.account.password-change")}
          </Button>
        </div>
        <Said said={said} />
      </form>
      {hint !== undefined && (
        <HintForm
          texts={texts}
          call={call}
          api={api}
          fail={fail}
          hint={hint}
          off={off}
          reload={reload}
        />
      )}
    </>
  );
}

/** The password hint (#348): one short sentence, shown on the sign-in page after a wrong password. */
function HintForm({
  texts,
  call,
  api,
  fail,
  hint,
  off,
  reload,
}: Pick<Shared, "texts" | "call" | "api" | "fail"> & {
  hint: string;
  off: boolean;
  reload: () => Promise<void>;
}) {
  const t = texts.t;
  const ids = useId();
  const [value, setValue] = useState(hint);
  const [current, setCurrent] = useState("");
  const [said, setSaid] = useState<Said>(null);
  const save = async (e: FormEvent) => {
    e.preventDefault();
    try {
      const done = await call<{ hint: string }>(`${api.account}/password-hint`, {
        method: "PUT",
        body: JSON.stringify({ hint: value, ...(off ? {} : { current }) }),
      });
      setValue(done.hint);
      setCurrent("");
      setSaid({
        tone: "good",
        text: t(done.hint ? "workbench.account.hint-saved" : "workbench.account.hint-removed"),
      });
      await reload();
    } catch (error) {
      setSaid({ tone: "bad", text: fail(error) });
    }
  };
  return (
    <form className="ba-acc-form" onSubmit={(e) => void save(e)}>
      <label htmlFor={`${ids}-hint`}>{t("workbench.account.hint")}</label>
      <input
        id={`${ids}-hint`}
        type="text"
        maxLength={120}
        autoComplete="off"
        value={value}
        onChange={(e) => {
          setValue(e.currentTarget.value);
        }}
      />
      {!off && (
        <>
          <label htmlFor={`${ids}-hint-current`}>{t("workbench.account.password-current")}</label>
          <input
            id={`${ids}-hint-current`}
            type="password"
            required
            autoComplete="current-password"
            value={current}
            onChange={(e) => {
              setCurrent(e.currentTarget.value);
            }}
          />
        </>
      )}
      <p className="ba-acc__quiet">{t("workbench.account.hint-lead")}</p>
      <div>
        <Button type="submit" small>
          {t("workbench.account.hint-save")}
        </Button>
      </div>
      <Said said={said} />
    </form>
  );
}

/* ---------- passkeys: the browser talks to the device ---------- */

const b64 = (buf: ArrayBuffer) =>
  btoa(String.fromCharCode(...new Uint8Array(buf)))
    .replace(/\+/gu, "-")
    .replace(/\//gu, "_")
    .replace(/=+$/u, "");
const bytes = (s: string) =>
  Uint8Array.from(
    atob(s.replace(/-/gu, "+").replace(/_/gu, "/") + "===".slice((s.length + 3) % 4)),
    (c) => c.charCodeAt(0),
  );

/** Asks the device for a new passkey with the options of the server; the answer as JSON. */
async function createPasskey(options: Record<string, unknown>): Promise<unknown> {
  const o = options as {
    challenge: string;
    user: { id: string };
    excludeCredentials?: { id: string }[];
  };
  const credential = (await navigator.credentials.create({
    publicKey: {
      ...(options as object),
      challenge: bytes(o.challenge),
      user: { ...o.user, id: bytes(o.user.id) },
      excludeCredentials: (o.excludeCredentials ?? []).map((c) => ({ ...c, id: bytes(c.id) })),
    } as unknown as PublicKeyCredentialCreationOptions,
  })) as PublicKeyCredential | null;
  if (!credential) throw new Error("cancelled");
  const r = credential.response as AuthenticatorAttestationResponse;
  return {
    id: credential.id,
    rawId: b64(credential.rawId),
    type: credential.type,
    clientExtensionResults: credential.getClientExtensionResults(),
    authenticatorAttachment: credential.authenticatorAttachment ?? undefined,
    response: {
      clientDataJSON: b64(r.clientDataJSON),
      attestationObject: b64(r.attestationObject),
      transports: typeof r.getTransports === "function" ? r.getTransports() : [],
    },
  };
}

function PasskeysPart({ texts, call, api, fail }: Shared) {
  const t = texts.t;
  const ids = useId();
  const [state, setState] = useState<PasskeysAnswer | null>(null);
  const [name, setName] = useState("");
  const [said, setSaid] = useState<Said>(null);
  const [busy, setBusy] = useState(false);
  const load = useCallback(async () => {
    try {
      setState(await call<PasskeysAnswer>(api.passkeys));
    } catch {
      setState(null);
    }
  }, [api.passkeys, call]);
  useEffect(() => {
    void load();
  }, [load]);

  const add = async (e: FormEvent) => {
    e.preventDefault();
    setSaid(null);
    if (typeof window === "undefined" || !window.PublicKeyCredential) {
      setSaid({ tone: "bad", text: t("workbench.account.passkey-unsupported") });
      return;
    }
    setBusy(true);
    try {
      const start = await call<{ options: Record<string, unknown> }>(
        `${api.passkeys}/register/options`,
        post(),
      );
      let response: unknown;
      try {
        response = await createPasskey(start.options);
      } catch {
        setSaid({ tone: "warn", text: t("workbench.account.passkey-cancelled") });
        return;
      }
      await call(`${api.passkeys}/register`, post({ response, name }));
      setSaid({ tone: "good", text: t("workbench.account.passkey-added") });
      setName("");
      await load();
    } catch (error) {
      setSaid({ tone: "bad", text: fail(error) });
    } finally {
      setBusy(false);
    }
  };
  const remove = async (p: PasskeyLine) => {
    try {
      await call(`${api.passkeys}/${encodeURIComponent(p.id)}`, { method: "DELETE" });
      await load();
    } catch (error) {
      setSaid({ tone: "bad", text: fail(error) });
    }
  };

  if (!state) return null;
  return (
    <>
      <p className="ba-acc__quiet">{t("workbench.account.passkeys-lead")}</p>
      {state.passkeys.length === 0 ? (
        <p className="ba-acc__quiet">{t("workbench.account.passkeys-none")}</p>
      ) : (
        <ul className="ba-acc-list">
          {state.passkeys.map((p) => (
            <li key={p.id}>
              <div>
                <strong>{p.name}</strong>{" "}
                {p.multiDevice && (
                  <Tag small tone="info">
                    {t("workbench.account.passkey-synced")}
                  </Tag>
                )}{" "}
                {!p.fits && (
                  <Tag small tone="muted">
                    {t("workbench.account.passkey-other", { host: p.rpId })}
                  </Tag>
                )}
                <div className="ba-acc__quiet">
                  {t("workbench.account.added-used", {
                    added: day(p.createdAt, texts.language),
                    used: when(p.lastUsedAt, texts.language),
                  })}
                </div>
              </div>
              <Button
                small
                kind="danger"
                aria-label={t("workbench.account.remove-named", { name: p.name })}
                onClick={() => void remove(p)}
              >
                {t("workbench.account.remove")}
              </Button>
            </li>
          ))}
        </ul>
      )}
      {state.available ? (
        <form className="ba-acc-form" onSubmit={(e) => void add(e)}>
          <label htmlFor={`${ids}-name`}>{t("workbench.account.passkey-name")}</label>
          <input
            id={`${ids}-name`}
            value={name}
            placeholder={t("workbench.account.passkey-name-example")}
            onChange={(e) => {
              setName(e.currentTarget.value);
            }}
          />
          <div>
            <Button type="submit" small busy={busy}>
              {t("workbench.account.passkey-add")}
            </Button>
          </div>
        </form>
      ) : (
        <p className="ba-acc__quiet">{t("workbench.account.passkey-unavailable")}</p>
      )}
      <Said said={said} />
    </>
  );
}

function SecondFactorPart({
  texts,
  call,
  api,
  fail,
  answer,
  reload,
}: Shared & { answer: AccountAnswer; reload: () => Promise<void> }) {
  const t = texts.t;
  const ids = useId();
  const status = answer.secondFactor;
  const [setup, setSetup] = useState<{ secret: string; qrSvg: string } | null>(null);
  const [code, setCode] = useState("");
  const [codes, setCodes] = useState<string[] | null>(null);
  const [said, setSaid] = useState<Said>(null);
  const run = async (f: () => Promise<void>) => {
    setSaid(null);
    try {
      await f();
    } catch (error) {
      setSaid({ tone: "bad", text: fail(error) });
    }
  };
  const begin = () =>
    run(async () => {
      setCodes(null);
      setSetup(await call(`${api.account}/second-factor`, post()));
    });
  const confirm = (e: FormEvent) => {
    e.preventDefault();
    void run(async () => {
      const r = await call<{ recoveryCodes: string[] }>(
        `${api.account}/second-factor/confirm`,
        post({ code }),
      );
      setSetup(null);
      setCode("");
      setCodes(r.recoveryCodes);
      await reload();
    });
  };
  const renew = () =>
    run(async () => {
      const r = await call<{ recoveryCodes: string[] }>(
        `${api.account}/second-factor/recovery-codes`,
        post(),
      );
      setCodes(r.recoveryCodes);
      await reload();
    });
  const remove = () =>
    run(async () => {
      await call(`${api.account}/second-factor`, { method: "DELETE" });
      setCodes(null);
      await reload();
    });

  return (
    <>
      <p>
        {status.enabled ? (
          <>
            <Tag small tone="good">
              {t("workbench.account.on")}
            </Tag>{" "}
            {t("workbench.account.second-factor-since", {
              date: day(status.since, texts.language),
              count: status.recoveryCodesLeft,
            })}
          </>
        ) : (
          <>
            <Tag small tone="warn">
              {t("workbench.account.off")}
            </Tag>{" "}
            {t("workbench.account.second-factor-lead")}
          </>
        )}
      </p>
      {!setup && (
        <ButtonRow>
          {!status.enabled && (
            <Button small kind="primary" onClick={() => void begin()}>
              {t("workbench.account.second-factor-begin")}
            </Button>
          )}
          {status.enabled && (
            <>
              <Button small onClick={() => void renew()}>
                {t("workbench.account.recovery-new")}
              </Button>
              <Button small kind="danger" onClick={() => void remove()}>
                {t("workbench.account.second-factor-remove")}
              </Button>
            </>
          )}
        </ButtonRow>
      )}
      {setup && (
        <form className="ba-acc-form ba-acc-setup" onSubmit={confirm}>
          <p>{t("workbench.account.second-factor-scan")}</p>
          <img
            className="ba-acc-qr"
            src={`data:image/svg+xml;utf8,${encodeURIComponent(setup.qrSvg)}`}
            alt={t("workbench.account.qr")}
            width={180}
            height={180}
          />
          <p className="ba-acc__quiet">
            {t("workbench.account.second-factor-key")} <code>{setup.secret}</code>
          </p>
          <label htmlFor={`${ids}-code`}>{t("workbench.account.code")}</label>
          <input
            id={`${ids}-code`}
            inputMode="numeric"
            autoComplete="one-time-code"
            required
            value={code}
            onChange={(e) => {
              setCode(e.currentTarget.value);
            }}
          />
          <ButtonRow>
            <Button type="submit" small kind="primary">
              {t("workbench.account.second-factor-confirm")}
            </Button>
            <Button
              small
              onClick={() => {
                setSetup(null);
              }}
            >
              {t("workbench.account.cancel")}
            </Button>
          </ButtonRow>
        </form>
      )}
      {codes && (
        <div className="ba-acc-codes">
          <Notice tone="warn">{t("workbench.account.recovery-once")}</Notice>
          <ol>
            {codes.map((c) => (
              <li key={c}>
                <code>{c}</code>
              </li>
            ))}
          </ol>
          <Button
            small
            onClick={() => {
              if (typeof window !== "undefined") window.print();
            }}
          >
            {t("workbench.account.print")}
          </Button>
        </div>
      )}
      <Said said={said} />
    </>
  );
}

function SessionsPart({ texts, call, api, fail }: Shared) {
  const t = texts.t;
  const [list, setList] = useState<SessionLine[] | null>(null);
  const [said, setSaid] = useState<Said>(null);
  const load = useCallback(async () => {
    try {
      setList((await call<{ sessions: SessionLine[] }>(`${api.account}/sessions`)).sessions);
    } catch (error) {
      setSaid({ tone: "bad", text: fail(error) });
    }
  }, [api.account, call, fail]);
  useEffect(() => {
    void load();
  }, [load]);
  const end = async (path: string, init: RequestInit) => {
    try {
      await call(path, init);
      await load();
    } catch (error) {
      setSaid({ tone: "bad", text: fail(error) });
    }
  };
  const others = (list ?? []).filter((s) => !s.current).length;
  return (
    <>
      {list && (
        <ul className="ba-acc-list">
          {[...list]
            .sort((a, b) => Number(b.current) - Number(a.current) || b.lastUsedAt - a.lastUsedAt)
            .map((s) => {
              const d = deviceName(s.userAgent);
              const label =
                d.browser && d.system
                  ? t("workbench.account.device", d)
                  : d.browser || d.system || t("workbench.account.device-unknown");
              return (
                <li key={s.id}>
                  <div>
                    <strong>{label}</strong>{" "}
                    {s.current && (
                      <Tag small tone="good">
                        {t("workbench.account.this-device")}
                      </Tag>
                    )}
                    <div className="ba-acc__quiet">
                      {t("workbench.account.device-line", {
                        last: when(s.lastUsedAt, texts.language),
                        address: s.address,
                      })}
                    </div>
                  </div>
                  {!s.current && (
                    <Button
                      small
                      aria-label={t("workbench.account.sign-out-named", { name: label })}
                      onClick={() =>
                        void end(`${api.account}/sessions/${encodeURIComponent(s.id)}`, {
                          method: "DELETE",
                        })
                      }
                    >
                      {t("workbench.account.sign-out")}
                    </Button>
                  )}
                </li>
              );
            })}
        </ul>
      )}
      {others > 0 && (
        <Button
          small
          kind="danger"
          onClick={() => void end(`${api.account}/sessions/end-others`, post())}
        >
          {t("workbench.account.sign-out-others", { count: others })}
        </Button>
      )}
      <Said said={said} />
    </>
  );
}

// ------------------------------------------------------------------------------------ interfaces

function InterfacesPart({
  texts,
  call,
  api,
  fail,
  apiDocs,
  show,
}: Shared & { apiDocs?: string; show: "apps" | "keys" }) {
  const t = texts.t;
  const ids = useId();
  const [keys, setKeys] = useState<{ max: number; keys: ApiKeyLine[] } | null>(null);
  const [options, setOptions] = useState<ApiKeyOptions | null>(null);
  const [apps, setApps] = useState<ConnectedApp[] | null>(null);
  const [name, setName] = useState("");
  const [level, setLevel] = useState("");
  const [tool, setTool] = useState("");
  const [extras, setExtras] = useState<string[]>([]);
  const [until, setUntil] = useState("");
  const [token, setToken] = useState<string | null>(null);
  const [said, setSaid] = useState<Said>(null);

  const load = useCallback(async () => {
    const none = Promise.reject(new Error("not shown"));
    none.catch(() => undefined);
    const [k, o, a] = await Promise.allSettled([
      show === "keys" ? call<{ max: number; keys: ApiKeyLine[] }>(api.keys) : none,
      show === "keys" ? call<ApiKeyOptions>(`${api.keys}/options`) : none,
      show === "apps" ? call<{ apps: ConnectedApp[] }>(`${api.account}/apps`) : none,
    ]);
    if (k.status === "fulfilled") setKeys(k.value);
    if (o.status === "fulfilled") {
      setOptions(o.value);
      setLevel((l) => l || (o.value.levels[0]?.level ?? ""));
    }
    if (a.status === "fulfilled") setApps(a.value.apps);
  }, [api.account, api.keys, call, show]);
  useEffect(() => {
    void load();
  }, [load]);

  const levelTitle = (k: ApiKeyLine) => keyAbility(k, options);
  /** The extra rights the chosen level may have (#349). */
  const offered = (options?.extras ?? []).filter((x) => x.levels.includes(level));
  const chosen = extras.filter((id) => offered.some((x) => x.id === id));
  const create = async (e: FormEvent) => {
    e.preventDefault();
    setSaid(null);
    try {
      const made = await call<{ token: string }>(
        api.keys,
        post({
          name,
          level,
          ...(level === "tool" && tool ? { tool } : {}),
          ...(chosen.length ? { extras: chosen } : {}),
          ...(until ? { expiresAt: new Date(`${until}T23:59:59`).getTime() } : {}),
        }),
      );
      setToken(made.token);
      setName("");
      setExtras([]);
      setUntil("");
      await load();
    } catch (error) {
      setSaid({ tone: "bad", text: fail(error) });
    }
  };
  const revoke = async (path: string) => {
    try {
      await call(path, { method: "DELETE" });
      await load();
    } catch (error) {
      setSaid({ tone: "bad", text: fail(error) });
    }
  };

  return (
    <>
      {show === "apps" && apps && apps.length === 0 && (
        <p className="ba-acc__quiet">{t("workbench.account.apps-none")}</p>
      )}
      {show === "apps" && apps && apps.length > 0 && (
        <ul className="ba-acc-list">
          {apps.map((a) => (
            <li key={a.id}>
              <div>
                <strong>{a.app}</strong> {a.host && <span className="ba-acc__quiet">{a.host}</span>}
                <div className="ba-acc__quiet">
                  {t("workbench.account.added-used", {
                    added: day(a.createdAt, texts.language),
                    used: when(a.lastUsedAt, texts.language),
                  })}
                  {a.scopes.length > 0 && ` · ${a.scopes.join(", ")}`}
                </div>
              </div>
              <Button
                small
                kind="danger"
                aria-label={t("workbench.account.disconnect-named", { name: a.app })}
                onClick={() => void revoke(`${api.account}/apps/${encodeURIComponent(a.id)}`)}
              >
                {t("workbench.account.disconnect")}
              </Button>
            </li>
          ))}
        </ul>
      )}

      {show === "keys" && (
        <>
          {keys && (
            <p className="ba-acc__quiet">
              {t("workbench.account.keys-lead", { n: keys.keys.length, count: keys.max })}
            </p>
          )}
          {keys && keys.keys.length > 0 && (
            <ul className="ba-acc-list">
              {keys.keys.map((k) => (
                <li key={k.id}>
                  <div>
                    <strong>{k.name}</strong> <code>{k.prefix}…</code>{" "}
                    <Tag small tone={k.level === "read" ? "info" : "warn"}>
                      {levelTitle(k)}
                    </Tag>
                    <div className="ba-acc__quiet">
                      {t("workbench.account.added-used", {
                        added: day(k.createdAt, texts.language),
                        used: when(k.lastUsedAt, texts.language),
                      })}
                      {" · "}
                      {k.expiresAt
                        ? t("workbench.account.key-until", {
                            date: day(k.expiresAt, texts.language),
                          })
                        : t("workbench.account.key-no-end")}
                    </div>
                  </div>
                  <Button
                    small
                    kind="danger"
                    aria-label={t("workbench.account.revoke-named", { name: k.name })}
                    onClick={() => void revoke(`${api.keys}/${encodeURIComponent(k.id)}`)}
                  >
                    {t("workbench.account.revoke")}
                  </Button>
                </li>
              ))}
            </ul>
          )}
          {token && (
            <div className="ba-acc-token">
              <Notice tone="warn">{t("workbench.account.token-once")}</Notice>
              <code>{token}</code>
              <ButtonRow>
                <Button
                  small
                  onClick={() => {
                    void navigator.clipboard?.writeText(token);
                  }}
                >
                  {t("workbench.account.copy")}
                </Button>
                <Button
                  small
                  onClick={() => {
                    setToken(null);
                  }}
                >
                  {t("workbench.account.done")}
                </Button>
              </ButtonRow>
            </div>
          )}
          {options && (
            <form className="ba-acc-form" onSubmit={(e) => void create(e)}>
              <label htmlFor={`${ids}-key-name`}>{t("workbench.account.key-name")}</label>
              <input
                id={`${ids}-key-name`}
                required
                value={name}
                placeholder={t("workbench.account.key-name-example")}
                onChange={(e) => {
                  setName(e.currentTarget.value);
                }}
              />
              <label htmlFor={`${ids}-level`}>{t("workbench.account.key-level")}</label>
              <select
                id={`${ids}-level`}
                value={level}
                onChange={(e) => {
                  setLevel(e.currentTarget.value);
                }}
              >
                {options.levels.map((l) => (
                  <option key={l.level} value={l.level}>
                    {l.title}
                  </option>
                ))}
              </select>
              <p className="ba-acc__quiet">{options.levels.find((l) => l.level === level)?.help}</p>
              {level === "tool" && options.tools.length > 0 && (
                <>
                  <label htmlFor={`${ids}-tool`}>{t("workbench.account.key-tool")}</label>
                  <select
                    id={`${ids}-tool`}
                    value={tool}
                    required
                    onChange={(e) => {
                      setTool(e.currentTarget.value);
                    }}
                  >
                    <option value="" />
                    {options.tools.map((x) => (
                      <option key={x.name} value={x.name}>
                        {x.title}
                      </option>
                    ))}
                  </select>
                </>
              )}
              {offered.length > 0 && (
                <fieldset className="ba-acc-form__extras">
                  <legend>{t("workbench.account.key-extras")}</legend>
                  {offered.map((x) => (
                    <label key={x.id}>
                      <input
                        type="checkbox"
                        checked={chosen.includes(x.id)}
                        onChange={(e) => {
                          const on = e.currentTarget.checked;
                          setExtras((list) =>
                            on ? [...list, x.id] : list.filter((id) => id !== x.id),
                          );
                        }}
                      />{" "}
                      {x.title}
                      {x.help && <span className="ba-acc__quiet"> · {x.help}</span>}
                    </label>
                  ))}
                </fieldset>
              )}
              <label htmlFor={`${ids}-until`}>{t("workbench.account.key-until-label")}</label>
              <input
                id={`${ids}-until`}
                type="date"
                value={until}
                onChange={(e) => {
                  setUntil(e.currentTarget.value);
                }}
              />
              <p className="ba-acc__quiet">{t("workbench.account.key-fresh")}</p>
              <div>
                <Button type="submit" small kind="primary">
                  {t("workbench.account.key-create")}
                </Button>
              </div>
            </form>
          )}
          <Said said={said} />
          {apiDocs && (
            <>
              <SectionTitle id={`${ids}-docs`}>{t("workbench.account.api-docs")}</SectionTitle>
              <p>
                <a href={apiDocs} target="_blank" rel="noreferrer">
                  {t("workbench.account.api-docs-link")}
                </a>
              </p>
            </>
          )}
        </>
      )}
      {show === "apps" && <Said said={said} />}
    </>
  );
}

// ------------------------------------------------------------------------------------ display

function DisplayPart({
  texts,
  display,
  discover,
  columns,
  person,
  prefix,
  show,
}: {
  show: "font-size" | "design" | "tips" | "columns";
  texts: Texts;
  display: ReactNode;
  discover?: Discover;
  columns: readonly string[];
  person: string;
  prefix: string;
}) {
  const t = texts.t;
  const ids = useId();
  const [size, setSize] = useState<FontSize>(() => readFontSize(prefix) ?? "normal");
  const [reset, setReset] = useState(false);
  const [, rerender] = useState(0);
  useEffect(() => discover?.subscribe(() => rerender((n) => n + 1)), [discover]);
  const tips = discover?.state();
  const hidden = tips?.tips.filter((x) => x.hidden) ?? [];

  return (
    <>
      {show === "font-size" && (
        <fieldset className="ba-acc-sizes">
          <legend>{t("workbench.account.font-size")}</legend>
          {FONT_SIZES.map((s) => (
            <label key={s}>
              <input
                type="radio"
                name={`${ids}-size`}
                checked={size === s}
                onChange={() => {
                  setSize(s);
                  saveFontSize(s, prefix);
                }}
              />{" "}
              {t(`workbench.account.font-size.${s}`)}
            </label>
          ))}
          <p className="ba-acc__quiet">{t("workbench.account.font-size-lead")}</p>
        </fieldset>
      )}
      {show === "design" && display}
      {show === "tips" && tips && discover && (
        <>
          <label className="ba-acc-check">
            <input
              type="checkbox"
              checked={tips.tipsOn}
              onChange={(e) => {
                void discover.setTipsOn(e.currentTarget.checked);
              }}
            />{" "}
            {t("workbench.account.tip-of-the-day")}
          </label>
          {hidden.length > 0 && (
            <Button
              small
              onClick={() => {
                void Promise.all(hidden.map((x) => discover.tip(x.key, "show")));
              }}
            >
              {t("workbench.account.tips-show-hidden", { count: hidden.length })}
            </Button>
          )}
        </>
      )}
      {show === "columns" && (
        <>
          <p className="ba-acc__quiet">{t("workbench.account.columns-lead")}</p>
          <Button
            small
            onClick={() => {
              resetThreeColumns(columns, person, prefix);
              setReset(true);
            }}
          >
            {t("workbench.account.columns-reset")}
          </Button>
          {reset && <Notice tone="good">{t("workbench.account.columns-done")}</Notice>}
        </>
      )}
    </>
  );
}

// ------------------------------------------------------------------------------------ about

function AboutPart({
  texts,
  about,
}: {
  texts: Texts;
  about: NonNullable<MyAccountProps["about"]>;
}) {
  const t = texts.t;
  return (
    <Facts
      rows={[
        { label: t("workbench.account.app"), value: about.name },
        { label: t("workbench.account.version"), value: about.version },
        ...(about.licence ? [{ label: t("workbench.account.licence"), value: about.licence }] : []),
        ...(about.source
          ? [
              {
                label: t("workbench.account.source"),
                value: (
                  <a href={about.source} target="_blank" rel="noreferrer">
                    {about.source.replace(/^https?:\/\//u, "")}
                  </a>
                ),
              },
            ]
          : []),
      ]}
    />
  );
}
