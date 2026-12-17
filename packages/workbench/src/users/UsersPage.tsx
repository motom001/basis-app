import { useCallback, useEffect, useId, useMemo, useState, type ReactNode } from "react";
import {
  Button,
  ButtonRow,
  Disclosure,
  EntryList,
  Facts,
  ListEntry,
  ListHead,
  Notice,
  SaveBar,
  SAVE_BAR_TEXTS_DE,
  SAVE_BAR_TEXTS_EN,
  Section,
  SectionJumps,
  Tag,
  useDraft,
  useSections,
} from "@basis-app/ui";
import type { AreaList } from "../areas.js";
import type { Texts } from "../texts/texts.js";
import { countsChanged } from "../web/changed.js";
import { PageHead } from "../web/PageHead.js";
import {
  ACTIVE_MINUTES,
  activeNow,
  assistantWrites,
  awayOn,
  deviceOf,
  managesAll,
  mayManage,
  NO_ABSENCE,
  userState,
  UsersProblem,
  type Absence,
  type AssistantAccountRow,
  type IssuedLink,
  type ServiceAccountRow,
  type ServiceAccountsAnswer,
  type SessionLine,
  type UserRow,
  type UsersApi,
} from "./users.js";

/**
 * Workbench → Accounts and security → Users (#174). After Ablago (motom001/dms), paths
 * web/src/werkbank/Benutzer.tsx, Systemkonten.tsx and benutzerdetail/: the people in the middle
 * with their chips (you, active, active now, away, administration), the system accounts and the
 * AI assistants (#318) folded above them, and on the right one person in sections with one save bar
 * for name, rights and absence. What acts at once stays at once: password link, resets, devices, lock.
 */

const CHANGED = "basis-app:users-changed";
const changed = () => {
  if (typeof window !== "undefined") window.dispatchEvent(new Event(CHANGED));
  countsChanged();
};

const when = (ms: number | null | undefined, texts: Texts) =>
  ms == null
    ? texts.t("workbench.users.never")
    : new Date(ms).toLocaleString(texts.language, { dateStyle: "medium", timeStyle: "short" });

const today = () => {
  const d = new Date();
  const p = (n: number) => String(n).padStart(2, "0");
  return `${String(d.getFullYear())}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
};

const message = (error: unknown, texts: Texts) =>
  error instanceof UsersProblem && error.code === "not-fresh"
    ? texts.t("workbench.users.fresh")
    : error instanceof Error
      ? error.message
      : String(error);

/**
 * The list of people, the system accounts and the AI assistants (#318); reloads after every change. Where the
 * server has no system accounts or AI assistants (or the viewer may not see them), that part stays null.
 */
export function useUsers(api: UsersApi) {
  const [list, setList] = useState<UserRow[] | null>(null);
  const [system, setSystem] = useState<ServiceAccountsAnswer | null>(null);
  const [assistants, setAssistants] = useState<AssistantAccountRow[] | null>(null);
  const [failed, setFailed] = useState(false);
  const load = useCallback(async () => {
    try {
      const [people, accounts, ai] = await Promise.all([
        api.list(),
        api.serviceAccounts().catch(() => null),
        api.assistants().catch(() => null),
      ]);
      setList(people);
      setSystem(accounts);
      setAssistants(ai);
      setFailed(false);
    } catch {
      setFailed(true);
    }
  }, [api]);
  useEffect(() => {
    void load();
    const again = () => void load();
    window.addEventListener(CHANGED, again);
    return () => {
      window.removeEventListener(CHANGED, again);
    };
  }, [load]);
  return { list, system, assistants, failed, load, api };
}

export type UsersState = ReturnType<typeof useUsers>;

const SYSTEM_PREFIX = "system-";
const ASSISTANT_PREFIX = "assistant-";
/** The id in the address of a system account ("system-package%3Anotes"). */
export const systemEntry = (id: string) => `${SYSTEM_PREFIX}${encodeURIComponent(id)}`;
/** The id in the address of an AI assistant ("assistant-<connection id>", #318). */
export const assistantEntry = (id: string) => `${ASSISTANT_PREFIX}${encodeURIComponent(id)}`;
export const isAssistantEntry = (entry: string | undefined) =>
  !!entry?.startsWith(ASSISTANT_PREFIX);
/**
 * An account that is not a person: a system account or an AI assistant (#318). Both open in
 * `ServiceAccountDetail`, so an app that routes system accounts there shows AI assistants too.
 */
export const isSystemEntry = (entry: string | undefined) =>
  !!entry?.startsWith(SYSTEM_PREFIX) || isAssistantEntry(entry);
const systemId = (entry: string) => decodeURIComponent(entry.slice(SYSTEM_PREFIX.length));
const assistantId = (entry: string) => decodeURIComponent(entry.slice(ASSISTANT_PREFIX.length));

function StateTags({
  u,
  texts,
  showActive = true,
}: {
  u: UserRow;
  texts: Texts;
  showActive?: boolean;
}) {
  const t = texts.t;
  const state = userState(u);
  const day = today();
  const absence = u.absence;
  return (
    <span className="ba-users__tags">
      <Tag tone={state === "active" ? "good" : state === "invited" ? "warn" : "muted"} small>
        {t(`workbench.users.state.${state}`)}
      </Tag>
      {showActive && activeNow(u) && (
        <Tag tone="good" dot small>
          {t("workbench.users.active-now")}
        </Tag>
      )}
      {!u.locked && absence?.on && (
        <Tag tone="warn" small>
          {awayOn(absence, day) ? t("workbench.users.away") : t("workbench.users.away-soon")}
          {absence.to
            ? t("workbench.users.until", { date: absence.to.split("-").reverse().join(".") })
            : ""}
        </Tag>
      )}
    </span>
  );
}

export interface UserListProps {
  readonly texts: Texts;
  readonly users: UsersState;
  /** The chosen entry: a person's id, "new" or a system account (`systemEntry`). */
  readonly current?: string;
  readonly hrefOf: (entry: string) => string;
  /** The signed-in person ("you"). */
  readonly me?: string;
}

export function UserList({ texts, users, current, hrefOf, me }: UserListProps) {
  const t = texts.t;
  const [showLocked, setShowLocked] = useState(false);
  const all = users.list ?? [];
  const locked = all.filter((u) => u.locked);
  const shown = [
    ...all.filter((u) => !u.locked),
    ...(showLocked || locked.some((u) => u.id === current) ? locked : []),
  ];
  const active = all.filter((u) => activeNow(u)).length;
  const name = (id: string | null) => all.find((u) => u.id === id)?.name ?? "–";
  return (
    <div className="ba-users-list">
      <ListHead
        title={t("workbench.users.title")}
        lead={t("workbench.users.lead", { count: active, minutes: ACTIVE_MINUTES })}
        action={
          <a className="ba-button ba-button--create ba-button--small" href={hrefOf("new")}>
            <span className="ba-button__label">{t("workbench.users.new")}</span>
          </a>
        }
      />
      {locked.length > 0 && (
        <label className="ba-users__check">
          <input
            type="checkbox"
            checked={showLocked}
            onChange={(e) => {
              setShowLocked(e.currentTarget.checked);
            }}
          />{" "}
          {t("workbench.users.show-locked", { count: locked.length })}
        </label>
      )}
      {users.system && (
        <ServiceAccountsGroup
          texts={texts}
          answer={users.system}
          current={current}
          hrefOf={hrefOf}
        />
      )}
      {users.assistants && users.assistants.length > 0 && (
        <AssistantsGroup texts={texts} list={users.assistants} current={current} hrefOf={hrefOf} />
      )}
      {users.failed && <Notice tone="bad">{t("workbench.users.failed")}</Notice>}
      {!users.list && !users.failed && (
        <p className="ba-users__quiet">{t("workbench.users.loading")}</p>
      )}
      <EntryList label={t("workbench.users.title")}>
        {current === "new" && (
          <ListEntry
            current
            title={t("workbench.users.new.title")}
            sub={t("workbench.users.new.not-yet")}
          />
        )}
        {shown.map((u) => (
          <ListEntry
            key={u.id}
            href={hrefOf(u.id)}
            current={u.id === current}
            title={
              <span className={u.locked ? "ba-users__former" : undefined}>{u.name || u.email}</span>
            }
            tag={
              u.id === me ? (
                <>
                  {" "}
                  <Tag small>{t("workbench.users.you")}</Tag>
                </>
              ) : undefined
            }
            sub={
              <>
                <span className="ba-users__line">
                  {u.email}
                  {mayManage(u) && (
                    <>
                      {" · "}
                      <Tag small>
                        {managesAll(u)
                          ? t("workbench.users.manages-all")
                          : t("workbench.users.manages-some")}
                      </Tag>
                    </>
                  )}
                </span>
                <span className="ba-users__line">
                  {t("workbench.users.last-sign-in", { time: when(u.lastSignInAt, texts) })}
                </span>
                <StateTags u={u} texts={texts} />
                {!u.locked && u.absence?.on && (
                  <span className="ba-users__line">
                    {t("workbench.users.deputy", { name: name(u.absence.deputyId) })}
                  </span>
                )}
              </>
            }
          />
        ))}
      </EntryList>
    </div>
  );
}

/** System accounts as a folded group above the people (Ablago #817). */
function ServiceAccountsGroup({
  texts,
  answer,
  current,
  hrefOf,
}: {
  texts: Texts;
  answer: ServiceAccountsAnswer;
  current?: string | undefined;
  hrefOf: (entry: string) => string;
}) {
  const t = texts.t;
  const id = useId();
  const [open, setOpen] = useState(false);
  const isOpen = open || !!current?.startsWith(SYSTEM_PREFIX);
  const s = answer.summary;
  if (s.count === 0) return <p className="ba-users__quiet">{t("workbench.users.system.none")}</p>;
  const parts = [
    ...(s.packages ? [t("workbench.users.system.packages", { count: s.packages })] : []),
    ...(s.programs ? [t("workbench.users.system.programs", { count: s.programs })] : []),
  ];
  return (
    <section className="ba-users__system">
      <Disclosure
        open={isOpen}
        onToggle={() => {
          setOpen(!isOpen);
        }}
        controls={id}
        framed
        hint={
          <>
            {parts.length > 0 && `· ${parts.join(" · ")}`}
            {s.farReaching > 0 && (
              <>
                {" "}
                <Tag tone="warn" small>
                  {t("workbench.users.system.far-reaching", { count: s.farReaching })}
                </Tag>
              </>
            )}
          </>
        }
      >
        {t("workbench.users.system.group", { count: s.count })}
      </Disclosure>
      {isOpen && (
        <div id={id} className="ba-users__system-body">
          <p className="ba-users__quiet">{t("workbench.users.system.text")}</p>
          <EntryList label={t("workbench.users.system.group", { count: s.count })}>
            {answer.accounts.map((a) => (
              <ListEntry
                key={a.id}
                href={hrefOf(systemEntry(a.id))}
                current={current === systemEntry(a.id)}
                title={a.name}
                tag={<SystemTags a={a} texts={texts} />}
                sub={`${ownerName(a, texts)} · ${t("workbench.users.system.cannot-sign-in")}`}
              />
            ))}
          </EntryList>
        </div>
      )}
    </section>
  );
}

/** AI assistants as accounts of their own type, folded like the system accounts (#318). */
function AssistantsGroup({
  texts,
  list,
  current,
  hrefOf,
}: {
  texts: Texts;
  list: readonly AssistantAccountRow[];
  current?: string | undefined;
  hrefOf: (entry: string) => string;
}) {
  const t = texts.t;
  const id = useId();
  const [open, setOpen] = useState(false);
  const isOpen = open || isAssistantEntry(current);
  const writing = list.filter(assistantWrites).length;
  const group = t("workbench.users.assistants.group", { count: list.length });
  return (
    <section className="ba-users__system">
      <Disclosure
        open={isOpen}
        onToggle={() => {
          setOpen(!isOpen);
        }}
        controls={id}
        framed
        hint={
          writing > 0 ? (
            <Tag tone="warn" small>
              {t("workbench.users.assistants.writing", { count: writing })}
            </Tag>
          ) : undefined
        }
      >
        {group}
      </Disclosure>
      {isOpen && (
        <div id={id} className="ba-users__system-body">
          <p className="ba-users__quiet">{t("workbench.users.assistants.text")}</p>
          <EntryList label={group}>
            {list.map((a) => (
              <ListEntry
                key={a.id}
                href={hrefOf(assistantEntry(a.id))}
                current={current === assistantEntry(a.id)}
                title={a.app}
                tag={
                  <>
                    {" "}
                    <Tag small>{t("workbench.users.assistants.type")}</Tag>{" "}
                    <WritesTag a={a} texts={texts} />
                  </>
                }
                sub={`${t("workbench.users.assistants.for", { person: personOf(a, texts) })} · ${t(
                  "workbench.users.assistants.last-used",
                  { time: when(a.lastUsedAt, texts) },
                )}`}
              />
            ))}
          </EntryList>
        </div>
      )}
    </section>
  );
}

const personOf = (a: AssistantAccountRow, texts: Texts) =>
  a.account?.name ?? texts.t("workbench.ai-assistants.unknown-person");

function WritesTag({ a, texts }: { a: AssistantAccountRow; texts: Texts }) {
  return assistantWrites(a) ? (
    <Tag tone="warn" small>
      {texts.t("workbench.ai-assistants.writes")}
    </Tag>
  ) : (
    <Tag tone="good" small>
      {texts.t("workbench.ai-assistants.reads")}
    </Tag>
  );
}

const ownerName = (a: ServiceAccountRow, texts: Texts) =>
  texts.t(
    a.owner === "package" ? "workbench.users.system.package" : "workbench.users.system.program",
  );

function SystemTags({ a, texts }: { a: ServiceAccountRow; texts: Texts }) {
  const t = texts.t;
  return (
    <>
      {a.paused && (
        <>
          {" "}
          <Tag small>{t("workbench.users.system.paused")}</Tag>
        </>
      )}
      {a.farReaching && (
        <>
          {" "}
          <Tag tone="warn" small>
            {t("workbench.users.system.far")}
          </Tag>
        </>
      )}
    </>
  );
}

export interface ServiceAccountDetailProps {
  readonly texts: Texts;
  readonly users: UsersState;
  /** `systemEntry(id)` or `assistantEntry(id)`. */
  readonly entry: string;
  readonly narrow?: boolean;
  /** Address of an entry of this list; with it an AI assistant links to its person. */
  readonly hrefOf?: (entry: string) => string;
  /** The rights matrix; with it an AI assistant links to its rights. */
  readonly rightsHref?: string;
  /** The AI assistant in the area AI assistants (its log and guide); without it there is no link. */
  readonly assistantHref?: (id: string) => string;
  /** After an AI assistant was disconnected: back to the list. */
  readonly onRemoved?: () => void;
}

/**
 * Right column for an account that is not a person. A system account: what it is and its rights, nothing to
 * edit. An AI assistant (#318): its type, the person it acts for, what it may do, and "Disconnect".
 */
export function ServiceAccountDetail(props: ServiceAccountDetailProps) {
  if (isAssistantEntry(props.entry)) return <AssistantAccountDetail {...props} />;
  const { texts, users, entry, narrow } = props;
  const t = texts.t;
  const a = users.system?.accounts.find((x) => x.id === systemId(entry));
  if (!users.system) return <p className="ba-users__quiet">{t("workbench.users.loading")}</p>;
  if (!a) return <Notice tone="info">{t("workbench.users.missing")}</Notice>;
  return (
    <div className="ba-users-page">
      <PageHead title={a.name} over={ownerName(a, texts)} narrow={narrow ?? false} texts={texts}>
        <p className="ba-users__quiet">{t("workbench.users.system.text")}</p>
      </PageHead>
      <p>
        <Tag small>{ownerName(a, texts)}</Tag>{" "}
        <Tag small>{t("workbench.users.system.cannot-sign-in")}</Tag>
        <SystemTags a={a} texts={texts} />
      </p>
      <p>
        {a.rights.length
          ? t("workbench.users.system.rights", { rights: a.rights.join(", ") })
          : t("workbench.users.system.no-rights")}
      </p>
      <p className="ba-users__quiet">
        {t("workbench.users.system.last-active", { time: when(a.lastActiveAt, texts) })}
      </p>
    </div>
  );
}

/** An AI assistant like a person (#318): who it acts for, what it may, when it was used, and "Disconnect". */
function AssistantAccountDetail({
  texts,
  users,
  entry,
  narrow,
  hrefOf,
  rightsHref,
  assistantHref,
  onRemoved,
}: ServiceAccountDetailProps) {
  const t = texts.t;
  const [asking, setAsking] = useState(false);
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const a = users.assistants?.find((x) => x.id === assistantId(entry));
  if (!users.assistants) return <p className="ba-users__quiet">{t("workbench.users.loading")}</p>;
  if (!a) return <Notice tone="info">{t("workbench.users.assistants.gone")}</Notice>;
  const person = personOf(a, texts);
  const type = t("workbench.users.assistants.type");
  const disconnect = async () => {
    setBusy(true);
    setProblem(null);
    try {
      await users.api.disconnectAssistant(a.id);
      changed();
      onRemoved?.();
    } catch (error) {
      setProblem(message(error, texts));
    } finally {
      setBusy(false);
    }
  };
  return (
    <div className="ba-users-page">
      <PageHead title={a.app} over={type} narrow={narrow ?? false} texts={texts}>
        <p className="ba-users__quiet">{t("workbench.users.assistants.text")}</p>
      </PageHead>
      <p>
        <Tag small>{type}</Tag> <WritesTag a={a} texts={texts} />{" "}
        <Tag small>{t("workbench.users.system.cannot-sign-in")}</Tag>
      </p>
      <Facts
        rows={[
          { label: t("workbench.users.assistants.fact.type"), value: type },
          {
            label: t("workbench.users.assistants.fact.person"),
            value: a.account && hrefOf ? <a href={hrefOf(a.account.id)}>{person}</a> : person,
          },
          { label: t("workbench.ai-assistants.fact.host"), value: a.host },
          { label: t("workbench.ai-assistants.fact.added"), value: when(a.createdAt, texts) },
          { label: t("workbench.ai-assistants.fact.used"), value: when(a.lastUsedAt, texts) },
        ]}
      />
      <h3 className="ba-users__h">{t("workbench.users.section.rights")}</h3>
      <p>
        {t(
          assistantWrites(a)
            ? "workbench.ai-assistants.its-rights.writes"
            : "workbench.ai-assistants.its-rights.reads",
          { person },
        )}
      </p>
      {(rightsHref || assistantHref) && (
        <p>
          {rightsHref && <a href={rightsHref}>{t("workbench.ai-assistants.rights-edit")}</a>}
          {rightsHref && assistantHref && " · "}
          {assistantHref && (
            <a href={assistantHref(a.id)}>{t("workbench.users.assistants.more")}</a>
          )}
        </p>
      )}
      <h3 className="ba-users__h">{t("workbench.ai-assistants.disconnect")}</h3>
      <p className="ba-users__quiet">{t("workbench.ai-assistants.disconnect.summary")}</p>
      {problem && <Notice tone="bad">{problem}</Notice>}
      {asking ? (
        <Notice tone="warn">
          {t("workbench.ai-assistants.disconnect-ask", { name: a.app, person })}
          <ButtonRow>
            <Button small kind="danger" busy={busy} onClick={() => void disconnect()}>
              {t("workbench.ai-assistants.disconnect")}
            </Button>
            <Button small onClick={() => setAsking(false)}>
              {t("workbench.ai-assistants.cancel")}
            </Button>
          </ButtonRow>
        </Notice>
      ) : (
        <ButtonRow>
          <Button small kind="danger" onClick={() => setAsking(true)}>
            {t("workbench.ai-assistants.disconnect")}
          </Button>
        </ButtonRow>
      )}
    </div>
  );
}

/** Right column without a choice. */
/** The page beside the list when nobody is chosen; `children` below it, for example `SignInProtection` (#300). */
export function UsersLead({
  texts,
  narrow,
  children,
}: {
  texts: Texts;
  narrow?: boolean;
  children?: ReactNode;
}) {
  return (
    <div className="ba-users-page">
      <PageHead title={texts.t("workbench.users.title")} narrow={narrow ?? false} texts={texts}>
        <p className="ba-users__quiet">{texts.t("workbench.users.lead-page")}</p>
      </PageHead>
      {children}
    </div>
  );
}

type Key = "basics" | "rights" | "absence" | "security" | "access";

interface DraftState {
  name: string;
  /** `null` all, `[]` none, else these areas. */
  admin: readonly string[] | null;
  absence: Absence;
}

const adminOf = (u: UserRow): readonly string[] | null =>
  u.role !== "admin" ? [] : (u.adminAreas ?? null);

const draftOf = (u: UserRow): DraftState => ({
  name: u.name,
  admin: (() => {
    const a = adminOf(u);
    return a === null ? null : [...a].sort();
  })(),
  absence: u.absence ?? NO_ABSENCE,
});

export interface UserDetailProps {
  readonly texts: Texts;
  readonly users: UsersState;
  readonly id: string;
  readonly areas: AreaList;
  /** The signed-in person. */
  readonly me?: string;
  /** Does the viewer have all of the administration (only then rights to manage change)? */
  readonly viewerManagesAll: boolean;
  readonly narrow?: boolean;
  /** After deleting: back to the list. */
  readonly onRemoved?: () => void;
  /**
   * Sign in as another person (#347, glossary: reproduce a problem): the form action of the server's
   * `/signin/as` (`pageRoutes` with `signInAs`). Without it the page offers nothing.
   */
  readonly signInAs?: string;
}

export function UserDetail(props: UserDetailProps) {
  const u = props.users.list?.find((x) => x.id === props.id);
  if (!props.users.list)
    return <p className="ba-users__quiet">{props.texts.t("workbench.users.loading")}</p>;
  if (!u) return <Notice tone="info">{props.texts.t("workbench.users.missing")}</Notice>;
  return <UserPage key={u.id} {...props} u={u} />;
}

function UserPage({
  texts,
  users,
  u,
  areas,
  me,
  viewerManagesAll,
  narrow,
  onRemoved,
  signInAs,
}: UserDetailProps & { u: UserRow }) {
  const t = texts.t;
  const api = users.api;
  const self = u.id === me;
  const removable = !u.hasPassword && u.lastSignInAt === null;
  // Absence with a deputy only where the server serves it (`absences` of `accountRoutes`); an app without tasks
  // to hand on, such as CustosHome, has none.
  const withAbsence = u.absence !== undefined;
  const keys: Key[] = [
    "basics",
    "rights",
    ...(withAbsence ? (["absence"] as const) : []),
    "security",
    ...(!self || u.locked ? (["access"] as const) : []),
  ];
  // Starts folded: the summaries and the jump bar give the overview, a click opens a section.
  const sections = useSections<Key>(keys, []);
  const saved = useMemo(() => draftOf(u), [u]);
  const [d, setD] = useState<DraftState>(saved);
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState<{ tone: "good" | "bad"; text: string } | null>(null);
  const [saveError, setSaveError] = useState<string | null>(null);
  const [link, setLink] = useState<IssuedLink | null>(null);
  const [devices, setDevices] = useState(0);
  useEffect(() => {
    setD(saved);
  }, [saved]);
  const draft = useDraft(
    saved,
    { ...d, admin: d.admin === null ? null : [...d.admin].sort() },
    {
      reset: () => {
        setD(saved);
        setSaveError(null);
      },
      texts: texts.language === "de" ? SAVE_BAR_TEXTS_DE : SAVE_BAR_TEXTS_EN,
    },
  );

  const act = async (fn: () => Promise<unknown>, good = t("workbench.users.done")) => {
    setNote(null);
    try {
      await fn();
      setNote({ tone: "good", text: good });
      changed();
    } catch (error) {
      setNote({ tone: "bad", text: message(error, texts) });
    }
  };

  async function save() {
    setBusy(true);
    setSaveError(null);
    try {
      const change: Parameters<UsersApi["update"]>[1] = {
        ...(d.name !== saved.name ? { name: d.name } : {}),
        ...(viewerManagesAll && JSON.stringify(d.admin) !== JSON.stringify(saved.admin)
          ? d.admin !== null && d.admin.length === 0
            ? { role: "person", adminAreas: [] }
            : { role: "admin", adminAreas: d.admin }
          : {}),
        ...(JSON.stringify(d.absence) !== JSON.stringify(saved.absence)
          ? { absence: d.absence }
          : {}),
      };
      await api.update(u.id, change);
      setNote({ tone: "good", text: t("workbench.users.saved") });
      changed();
    } catch (error) {
      setSaveError(message(error, texts));
      sections.open(["rights"], false);
    } finally {
      setBusy(false);
    }
  }

  const names: Record<Key, string> = {
    basics: t("workbench.users.section.basics"),
    rights: t("workbench.users.section.rights"),
    absence: t("workbench.users.section.absence"),
    security: t("workbench.users.section.security"),
    access: t("workbench.users.section.access"),
  };
  const others = (users.list ?? []).filter((x) => x.id !== u.id && !x.locked);
  const person = (id: string | null) => others.find((x) => x.id === id)?.name ?? "–";
  const state = userState(u);

  return (
    <div className="ba-users-page" onKeyDown={draft.onKeyDown}>
      <PageHead
        title={u.name || u.email}
        over={t("workbench.users.over")}
        narrow={narrow ?? false}
        texts={texts}
      >
        <dl className="ba-users__facts">
          <div>
            <dt>{t("workbench.users.status")}</dt>
            <dd>
              <Tag
                tone={state === "active" ? "good" : state === "invited" ? "warn" : "muted"}
                small
              >
                {t(`workbench.users.state.${state}`)}
              </Tag>
              {self && (
                <>
                  {" "}
                  <Tag small>{t("workbench.users.you")}</Tag>
                </>
              )}
              {mayManage(u) && (
                <>
                  {" "}
                  <Tag small>
                    {managesAll(u)
                      ? t("workbench.users.manages-all")
                      : t("workbench.users.manages-some")}
                  </Tag>
                </>
              )}
            </dd>
          </div>
          <div>
            <dt>{t("workbench.users.created")}</dt>
            <dd>{when(u.createdAt, texts)}</dd>
          </div>
          <div>
            <dt>{t("workbench.users.last-sign-in-head")}</dt>
            <dd>{when(u.lastSignInAt, texts)}</dd>
          </div>
          <div>
            <dt>{t("workbench.users.last-active")}</dt>
            <dd>
              {when(u.lastActiveAt ?? null, texts)}
              {activeNow(u) && (
                <>
                  {" "}
                  <Tag tone="good" dot small>
                    {t("workbench.users.active-now")}
                  </Tag>
                </>
              )}
            </dd>
          </div>
        </dl>
      </PageHead>
      <SectionJumps
        state={sections}
        names={names}
        label={t("workbench.users.sections")}
        texts={{
          collapseAll: t("workbench.users.collapse-all"),
          expandAll: t("workbench.users.expand-all"),
        }}
        marked={(k) => k === "rights" && saveError !== null}
      />
      {note && <Notice tone={note.tone}>{note.text}</Notice>}
      {link && <LinkNote link={link} u={u} texts={texts} onClose={() => setLink(null)} />}

      <form
        id="ba-users-form"
        onSubmit={(e) => {
          e.preventDefault();
          void save();
        }}
      >
        <Section
          id="basics"
          state={sections}
          title={names.basics}
          summary={`${d.name} · ${u.email}`}
        >
          <div className="ba-users__grid">
            <label className="ba-users__field">
              <span>{t("workbench.users.name")}</span>
              <input
                value={d.name}
                onChange={(e) => {
                  const name = e.currentTarget.value;
                  setD((x) => ({ ...x, name }));
                }}
              />
            </label>
            <label className="ba-users__field">
              <span>{t("workbench.users.email")}</span>
              <input value={u.email} readOnly />
              <small>
                {self ? t("workbench.users.email-self") : t("workbench.users.email-other")}
              </small>
            </label>
          </div>
        </Section>
        <Section
          id="rights"
          state={sections}
          title={names.rights}
          marked={saveError !== null}
          summary={
            d.admin === null
              ? t("workbench.users.manages-all")
              : d.admin.length
                ? t("workbench.users.manages-some")
                : t("workbench.users.admin.summary-none")
          }
        >
          <AdminRights
            texts={texts}
            areas={areas}
            value={d.admin}
            onChange={(admin) => {
              setD((x) => ({ ...x, admin }));
            }}
            mayChange={viewerManagesAll && !busy}
          />
        </Section>
        {withAbsence && (
          <Section
            id="absence"
            state={sections}
            title={names.absence}
            summary={
              d.absence.on
                ? t("workbench.users.deputy", { name: person(d.absence.deputyId) })
                : t("workbench.users.absence.summary-off")
            }
          >
            <AbsenceFields
              texts={texts}
              value={d.absence}
              people={others}
              onChange={(absence) => {
                setD((x) => ({ ...x, absence }));
              }}
            />
          </Section>
        )}
      </form>

      <Section
        id="security"
        state={sections}
        title={names.security}
        summary={
          u.hasPassword
            ? t("workbench.users.last-sign-in", { time: when(u.lastSignInAt, texts) })
            : t("workbench.users.state.invited")
        }
      >
        <h3 className="ba-users__h">{t("workbench.users.password.title")}</h3>
        <p className="ba-users__quiet">
          {u.hasPassword ? t("workbench.users.password.has") : t("workbench.users.password.none")}
        </p>
        <ButtonRow>
          <Button
            small
            disabled={u.locked}
            onClick={() =>
              void act(async () => {
                setLink(await api.link(u.id));
              })
            }
          >
            {u.hasPassword
              ? t("workbench.users.password.link")
              : t("workbench.users.password.invite-again")}
          </Button>
        </ButtonRow>
        <h3 className="ba-users__h">{t("workbench.users.second-factor.title")}</h3>
        <p>
          {u.secondFactor
            ? t("workbench.users.second-factor.on")
            : t("workbench.users.second-factor.off")}
        </p>
        {u.secondFactor && (
          <ButtonRow>
            <Button small onClick={() => void act(() => api.resetSecondFactor(u.id))}>
              {t("workbench.users.second-factor.reset")}
            </Button>
          </ButtonRow>
        )}
        <Passkeys texts={texts} api={api} id={u.id} act={act} />
        <h3 className="ba-users__h">{t("workbench.users.lock.title")}</h3>
        <p>{u.locked ? t("workbench.users.lock.on") : t("workbench.users.lock.off")}</p>
        <Devices
          texts={texts}
          api={api}
          id={u.id}
          stamp={devices}
          onEnded={() => {
            setDevices((n) => n + 1);
            changed();
          }}
        />
      </Section>

      {keys.includes("access") && (
        <Section id="access" state={sections} title={names.access}>
          <p className="ba-users__quiet">{t("workbench.users.access.lock-text")}</p>
          <ButtonRow>
            {u.locked ? (
              <Button small onClick={() => void act(() => api.unlock(u.id))}>
                {t("workbench.users.access.unlock")}
              </Button>
            ) : (
              <Button small kind="danger" onClick={() => void act(() => api.lock(u.id))}>
                {t("workbench.users.access.lock")}
              </Button>
            )}
          </ButtonRow>
          {removable && (
            <>
              <p className="ba-users__quiet">{t("workbench.users.access.remove-text")}</p>
              <ButtonRow>
                <Button
                  small
                  kind="danger"
                  onClick={() => {
                    if (
                      typeof window !== "undefined" &&
                      !window.confirm(
                        t("workbench.users.access.ask-remove", { name: u.name || u.email }),
                      )
                    )
                      return;
                    void act(async () => {
                      await api.remove(u.id);
                      onRemoved?.();
                    });
                  }}
                >
                  {t("workbench.users.access.remove")}
                </Button>
              </ButtonRow>
            </>
          )}
          {signInAs && viewerManagesAll && u.role !== "admin" && !u.locked && (
            <>
              <h3 className="ba-users__h">{t("workbench.users.sign-in-as.title")}</h3>
              <p className="ba-users__quiet">
                {t("workbench.users.sign-in-as.text", { name: u.name || u.email })}
              </p>
              {/* A real form: the server sets the cookies and the whole app opens as this person. */}
              <form method="post" action={signInAs}>
                <input type="hidden" name="account" value={u.id} />
                <input
                  type="hidden"
                  name="next"
                  value={
                    typeof window === "undefined"
                      ? "/workbench/users"
                      : `${window.location.pathname}${window.location.search}`
                  }
                />
                <ButtonRow>
                  <Button small type="submit">
                    {t("workbench.users.sign-in-as.button", { name: u.name || u.email })}
                  </Button>
                </ButtonRow>
              </form>
            </>
          )}
        </Section>
      )}

      <SaveBar
        draft={draft}
        item={t("workbench.users.item")}
        texts={texts.language === "de" ? SAVE_BAR_TEXTS_DE : SAVE_BAR_TEXTS_EN}
        busy={busy}
        form="ba-users-form"
        {...(saveError ? { message: { tone: "bad" as const, text: saveError } } : {})}
      />
    </div>
  );
}

/** "May manage the app", "All of the administration" and the areas grouped like the navigation. */
function AdminRights({
  texts,
  areas,
  value,
  onChange,
  mayChange,
}: {
  texts: Texts;
  areas: AreaList;
  value: readonly string[] | null;
  onChange: (v: readonly string[] | null) => void;
  mayChange: boolean;
}) {
  const t = texts.t;
  const on = value === null || value.length > 0;
  const all = value === null;
  const list = areas.all().filter((a) => !a.searchOnly);
  const groups = areas.groups
    .map((g) => ({ group: g, items: list.filter((a) => a.group === g) }))
    .filter((g) => g.items.length > 0);
  const toggle = (path: string, yes: boolean) => {
    const now = value ?? [];
    onChange(yes ? [...now.filter((p) => p !== path), path] : now.filter((p) => p !== path));
  };
  return (
    <div className="ba-users__admin">
      <h3 className="ba-users__h">{t("workbench.users.admin.title")}</h3>
      <p className="ba-users__quiet">{t("workbench.users.admin.text")}</p>
      {!mayChange && <Notice tone="info">{t("workbench.users.admin.only-all")}</Notice>}
      <fieldset disabled={!mayChange} className="ba-users__fieldset">
        <legend className="ba-sr">{t("workbench.users.admin.title")}</legend>
        <label className="ba-users__check">
          <input
            type="checkbox"
            checked={on}
            onChange={(e) => {
              onChange(e.currentTarget.checked ? null : []);
            }}
          />{" "}
          {t("workbench.users.admin.may")}
        </label>
        {on && (
          <div className="ba-users__tree">
            <label className="ba-users__check">
              <input
                type="checkbox"
                checked={all}
                onChange={(e) => {
                  onChange(e.currentTarget.checked ? null : list.map((a) => a.path));
                }}
              />{" "}
              <span>
                {t("workbench.users.admin.all")}
                <small className="ba-users__quiet ba-users__block">
                  {t("workbench.users.admin.all-text")}
                </small>
              </span>
            </label>
            {groups.map((g) => (
              <fieldset key={g.group} className="ba-users__group">
                <legend>{areas.groupName(g.group, texts)}</legend>
                <div className="ba-users__areas">
                  {g.items.map((a) => (
                    <label key={a.path} className="ba-users__check">
                      <input
                        type="checkbox"
                        checked={all || (value?.includes(a.path) ?? false)}
                        disabled={all}
                        onChange={(e) => {
                          toggle(a.path, e.currentTarget.checked);
                        }}
                      />{" "}
                      <span>
                        {areas.shortName(a.path, texts)}
                        {a.sensitive && (
                          <Tag tone="warn" small title={t("workbench.users.admin.sensitive-title")}>
                            ⚠ {t("workbench.users.admin.sensitive")}
                          </Tag>
                        )}
                      </span>
                    </label>
                  ))}
                </div>
              </fieldset>
            ))}
          </div>
        )}
      </fieldset>
    </div>
  );
}

function AbsenceFields({
  texts,
  value,
  people,
  onChange,
}: {
  texts: Texts;
  value: Absence;
  people: readonly UserRow[];
  onChange: (a: Absence) => void;
}) {
  const t = texts.t;
  const opt = <span className="ba-users__quiet"> {t("workbench.users.absence.optional")}</span>;
  return (
    <>
      <p className="ba-users__quiet">{t("workbench.users.absence.text")}</p>
      <label className="ba-users__switch">
        <input
          type="checkbox"
          role="switch"
          checked={value.on}
          onChange={(e) => {
            onChange({ ...value, on: e.currentTarget.checked });
          }}
        />{" "}
        <strong>{t("workbench.users.absence.on")}</strong>{" "}
        <span className="ba-users__quiet">{value.on ? "" : t("workbench.users.absence.off")}</span>
      </label>
      <div className="ba-users__grid ba-users__grid--three">
        <label className="ba-users__field">
          <span>
            {t("workbench.users.absence.from")}
            {opt}
          </span>
          <input
            type="date"
            value={value.from ?? ""}
            onChange={(e) => {
              onChange({ ...value, from: e.currentTarget.value || null });
            }}
          />
        </label>
        <label className="ba-users__field">
          <span>
            {t("workbench.users.absence.to")}
            {opt}
          </span>
          <input
            type="date"
            value={value.to ?? ""}
            onChange={(e) => {
              onChange({ ...value, to: e.currentTarget.value || null });
            }}
          />
          <small>{t("workbench.users.absence.inclusive")}</small>
        </label>
        <label className="ba-users__field">
          <span>
            {t("workbench.users.absence.deputy")}
            {opt}
          </span>
          <select
            value={value.deputyId ?? ""}
            onChange={(e) => {
              onChange({ ...value, deputyId: e.currentTarget.value || null });
            }}
          >
            <option value="">{t("workbench.users.absence.choose")}</option>
            {people.map((p) => (
              <option key={p.id} value={p.id}>
                {p.name || p.email}
              </option>
            ))}
          </select>
          <small>{t("workbench.users.absence.kept")}</small>
        </label>
      </div>
    </>
  );
}

function Passkeys({
  texts,
  api,
  id,
  act,
}: {
  texts: Texts;
  api: UsersApi;
  id: string;
  act: (fn: () => Promise<unknown>) => Promise<void>;
}) {
  const t = texts.t;
  const [count, setCount] = useState<number | null>(null);
  const load = useCallback(async () => {
    setCount(await api.passkeys(id).catch(() => null));
  }, [api, id]);
  useEffect(() => {
    void load();
  }, [load]);
  if (count === null) return null;
  return (
    <>
      <h3 className="ba-users__h">{t("workbench.users.passkeys.title")}</h3>
      <p>
        {count
          ? t("workbench.users.passkeys.count", { count })
          : t("workbench.users.passkeys.none")}
      </p>
      {count > 0 && (
        <ButtonRow>
          <Button
            small
            onClick={() =>
              void act(async () => {
                await api.resetPasskeys(id);
                await load();
              })
            }
          >
            ↺ {t("workbench.users.passkeys.reset")}
          </Button>
        </ButtonRow>
      )}
    </>
  );
}

function deviceName(s: SessionLine, texts: Texts) {
  const { browser, system } = deviceOf(s.userAgent);
  if (browser && system) return texts.t("workbench.users.devices.on", { browser, system });
  return browser || system || texts.t("workbench.users.devices.browser");
}

function Devices({
  texts,
  api,
  id,
  stamp,
  onEnded,
}: {
  texts: Texts;
  api: UsersApi;
  id: string;
  stamp: number;
  onEnded: () => void;
}) {
  const t = texts.t;
  const [list, setList] = useState<SessionLine[] | null>(null);
  const [failed, setFailed] = useState<string | null>(null);
  useEffect(() => {
    let live = true;
    api
      .sessions(id)
      .then((s) => {
        if (live) setList(s);
      })
      .catch((e: unknown) => {
        if (live) setFailed(message(e, texts));
      });
    return () => {
      live = false;
    };
  }, [api, id, stamp, texts]);
  const end = async (fn: () => Promise<unknown>) => {
    try {
      await fn();
      onEnded();
    } catch (e) {
      setFailed(message(e, texts));
    }
  };
  return (
    <div className="ba-users__devices">
      <h3 className="ba-users__h">
        {list
          ? t("workbench.users.devices.title", { count: list.length })
          : t("workbench.users.devices.title", { count: 0 })}
      </h3>
      {failed && <Notice tone="bad">{failed}</Notice>}
      {list && list.length === 0 && (
        <p className="ba-users__quiet">{t("workbench.users.devices.none")}</p>
      )}
      {list && list.length > 0 && (
        <ul className="ba-users__sessions">
          {list.map((s) => (
            <li key={s.id}>
              <div>
                <strong>{deviceName(s, texts)}</strong>
                {s.current && (
                  <>
                    {" "}
                    <Tag small>{t("workbench.users.devices.this")}</Tag>
                  </>
                )}
                {activeNow({
                  ...(s.activeNow === undefined ? {} : { activeNow: s.activeNow }),
                  lastActiveAt: s.lastUsedAt,
                }) && (
                  <>
                    {" "}
                    <Tag tone="good" dot small>
                      {t("workbench.users.active-now")}
                    </Tag>
                  </>
                )}
                <span className="ba-users__quiet ba-users__block">
                  {t("workbench.users.devices.line", {
                    last: when(s.lastUsedAt, texts),
                    since: when(s.createdAt, texts),
                  })}
                  {s.address ? ` · ${s.address}` : ""}
                </span>
              </div>
              <Button small onClick={() => void end(() => api.endSession(id, s.id))}>
                ⇥ {t("workbench.users.devices.sign-out")}
              </Button>
            </li>
          ))}
        </ul>
      )}
      {list && list.length > 1 && (
        <ButtonRow>
          <Button small kind="danger" onClick={() => void end(() => api.endSessions(id))}>
            ⇥ {t("workbench.users.devices.sign-out-all")}
          </Button>
        </ButtonRow>
      )}
    </div>
  );
}

function LinkNote({
  link,
  u,
  texts,
  onClose,
}: {
  link: IssuedLink;
  u: UserRow;
  texts: Texts;
  onClose: () => void;
}) {
  const t = texts.t;
  const until = when(link.expiresAt, texts);
  return (
    <Notice tone="info">
      {link.sent ? (
        t("workbench.users.password.sent", { time: until })
      ) : (
        <>
          {t("workbench.users.password.shown", { name: u.name || u.email, time: until })}
          <code className="ba-users__link">{link.link}</code>
        </>
      )}{" "}
      <Button small kind="link" onClick={onClose}>
        ✕
      </Button>
    </Notice>
  );
}

/** Right column for "+ User": name and e-mail; the invitation goes out on saving. */
export function NewUser({
  texts,
  users,
  hrefOf,
  narrow,
  onClose,
}: {
  texts: Texts;
  users: UsersState;
  hrefOf: (entry: string) => string;
  narrow?: boolean;
  /** Back to the list when the draft is thrown away. */
  onClose?: () => void;
}) {
  const t = texts.t;
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState<{ account: UserRow; link: IssuedLink | null } | null>(null);
  const saveTexts = texts.language === "de" ? SAVE_BAR_TEXTS_DE : SAVE_BAR_TEXTS_EN;
  const draft = useDraft(
    { name: "", email: "" },
    { name, email },
    {
      isNew: true,
      off: done !== null,
      reset: () => {
        setName("");
        setEmail("");
      },
      ...(onClose ? { close: onClose } : {}),
      texts: saveTexts,
    },
  );
  if (done)
    return (
      <div className="ba-users-page">
        <PageHead
          title={t("workbench.users.new.created", {
            name: done.account.name || done.account.email,
          })}
          over={t("workbench.users.over")}
          narrow={narrow ?? false}
          texts={texts}
        />
        {done.link && (
          <LinkNote link={done.link} u={done.account} texts={texts} onClose={() => undefined} />
        )}
        <ButtonRow>
          <a className="ba-button ba-button--small" href={hrefOf(done.account.id)}>
            <span className="ba-button__label">{t("workbench.users.new.to-user")}</span>
          </a>
        </ButtonRow>
      </div>
    );
  return (
    <form
      className="ba-users-page"
      onKeyDown={draft.onKeyDown}
      onSubmit={(e) => {
        e.preventDefault();
        setBusy(true);
        setError(null);
        users.api
          .create({ name, email })
          .then((answer) => {
            setDone(answer);
            changed();
          })
          .catch((x: unknown) => {
            setError(message(x, texts));
          })
          .finally(() => {
            setBusy(false);
          });
      }}
    >
      <PageHead
        title={t("workbench.users.new.title")}
        over={t("workbench.users.over")}
        narrow={narrow ?? false}
        texts={texts}
      >
        <p className="ba-users__quiet">{t("workbench.users.new.lead")}</p>
      </PageHead>
      <div className="ba-section">
        <div className="ba-users__grid">
          <label className="ba-users__field">
            <span>{t("workbench.users.name")}</span>
            <input
              value={name}
              onChange={(e) => {
                setName(e.currentTarget.value);
              }}
            />
          </label>
          <label className="ba-users__field">
            <span>{t("workbench.users.email")}</span>
            <input
              type="email"
              required
              value={email}
              onChange={(e) => {
                setEmail(e.currentTarget.value);
              }}
            />
          </label>
        </div>
        <p className="ba-users__quiet">{t("workbench.users.new.manage-later")}</p>
      </div>
      <SaveBar
        draft={draft}
        texts={saveTexts}
        busy={busy}
        invalid={!email.includes("@")}
        mainLabel={t("workbench.users.new.save")}
        {...(error ? { message: { tone: "bad" as const, text: error } } : {})}
      />
    </form>
  );
}

export type { ReactNode };
