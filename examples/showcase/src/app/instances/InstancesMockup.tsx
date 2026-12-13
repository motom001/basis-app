/**
 * Clickable mockup of ADR 0004: several instances of one package, in the three columns of the Workbench.
 * The middle column lists the instances of a made-up wallbox package with "+ Instance" and a find from
 * discovery; the right column shows one instance: its settings (fields of the package, values per instance),
 * the tool as the assistant sees it with the parameter `instance`, its rows in the rights matrix and its log.
 * Without a chosen instance the right column shows the package as a whole. Nothing is saved; addresses are
 * from the documentation range 192.0.2.0/24.
 */
import { useState, useSyncExternalStore, type ReactNode } from "react";
import {
  Button,
  ColumnHead,
  EntryList,
  ListEntry,
  Notice,
  Section,
  Tag,
  useSections,
} from "@basis-app/ui";
import { PageHead, type Texts } from "@basis-app/workbench";
import { HOME_TESTS, evaluate } from "../rules/engine.js";
import { DEMO_APPS, demoSystems } from "../rules/demo.js";
import { instanceTexts } from "./texts.js";

/** Entries of the middle column besides the instances. */
export const NEW_INSTANCE = "new";
export const FOUND_INSTANCE = "found";

interface Instance {
  readonly id: string;
  readonly name: string;
  readonly address: string;
  readonly user: string;
  readonly passwordSet: boolean;
  readonly phases: "1" | "3";
  readonly state: "ok" | "auth" | "new";
  readonly last: string | null;
}

const EXAMPLE: readonly Instance[] = [
  {
    id: "garage",
    name: "Garage",
    address: "http://192.0.2.21",
    user: "admin",
    passwordSet: true,
    phases: "3",
    state: "ok",
    last: "17:12",
  },
  {
    id: "carport",
    name: "Carport",
    address: "http://192.0.2.22",
    user: "admin",
    passwordSet: true,
    phases: "1",
    state: "auth",
    last: "16:58",
  },
];

const FOUND = { name: "Wallbox 192.0.2.23", address: "http://192.0.2.23" };

const LOG = [
  { at: "17:12", app: "demo-claude", call: "wallbox.@garage.status", ok: true },
  { at: "17:05", app: "demo-other", call: "wallbox.@garage.sessions.list", ok: true },
  { at: "16:58", app: "demo-claude", call: "wallbox.@carport.status", ok: false },
  { at: "16:40", app: "demo-other", call: "wallbox.@carport.status", ok: false, denied: true },
] as const;

/** The read tools of the wallbox package, as rows below each instance in the matrix. */
const TOOLS = [
  { name: "status", en: "Read the state", de: "Zustand lesen" },
  { name: "sessions.list", en: "List charging sessions", de: "Ladevorgänge auflisten" },
] as const;

// --- Shared state of both columns (a mockup: kept in memory only) ---

interface State {
  readonly instances: readonly Instance[];
  readonly found: boolean;
}
let state: State = { instances: EXAMPLE, found: true };
const listeners = new Set<() => void>();
const setState = (next: State) => {
  state = next;
  for (const l of listeners) l();
};
const subscribe = (l: () => void) => {
  listeners.add(l);
  return () => {
    listeners.delete(l);
  };
};
const useInstances = () => useSyncExternalStore(subscribe, () => state);

/** Short name from a name: lower case, a–z, 0–9 and _, at most 40 characters. */
export function slugOf(name: string): string {
  const s = name
    .toLowerCase()
    .replace(/ß/gu, "ss")
    .normalize("NFKD")
    .replace(/[̀-ͯ]/gu, "")
    .replace(/[^a-z0-9]+/gu, "_")
    .replace(/^_+|_+$/gu, "")
    .slice(0, 40);
  return /^[a-z]/u.test(s) ? s : `i_${s}`.slice(0, 40);
}

const wallboxRules = (german: boolean) => demoSystems(german).find((s) => s.name === "wallbox")!;
const canRead = (german: boolean, app: string, path: string) =>
  evaluate(wallboxRules(german).rules, { app, tool: path }, HOME_TESTS).result.R;

const appTitle = (german: boolean, a: string) => {
  const x = DEMO_APPS.find((d) => d.id === a);
  return x ? (german ? x.title.de : x.title.en) : a;
};

const stateTone = (s: Instance["state"]) => (s === "ok" ? "good" : s === "auth" ? "bad" : "muted");

// --- Middle column ---

export function InstanceList({
  texts,
  current,
  hrefOf,
}: {
  readonly texts: Texts;
  readonly current?: string;
  readonly hrefOf: (entry?: string) => string;
}) {
  const german = texts.language.startsWith("de");
  const t = instanceTexts(german);
  const { instances, found } = useInstances();
  return (
    <div className="showcase-list">
      <ColumnHead
        over={german ? "Demo-Wallbox" : "Demo wallbox"}
        title={t("instances")}
        aside={String(instances.length)}
      />
      <p className="showcase-actions">
        <a className="ba-button ba-button--create ba-button--small" href={hrefOf(NEW_INSTANCE)}>
          {t("add")}
        </a>
      </p>
      <EntryList label={t("instances")}>
        {instances.map((i) => (
          <ListEntry
            key={i.id}
            title={i.name}
            id={`@${i.id}`}
            sub={i.address}
            tag={
              <Tag tone={stateTone(i.state)} small>
                {t(`state.${i.state}`)}
              </Tag>
            }
            current={i.id === current}
            href={hrefOf(i.id)}
          />
        ))}
      </EntryList>
      {found && (
        <div className="showcase-instances__found">
          <span>{t("found")}</span>
          <strong>{FOUND.name}</strong>
          <a
            className="ba-button ba-button--secondary ba-button--small"
            href={hrefOf(FOUND_INSTANCE)}
          >
            {t("found.add")}
          </a>
        </div>
      )}
    </div>
  );
}

// --- Right column ---

type Draft = Omit<Instance, "state" | "last" | "passwordSet"> & { password: string };

const draftOf = (entry: string | undefined, instances: readonly Instance[]): Draft => {
  const i = instances.find((x) => x.id === entry);
  if (i) return { ...i, password: "" };
  const from = entry === FOUND_INSTANCE ? FOUND : { name: "", address: "" };
  return { id: "", ...from, user: "", password: "", phases: "3" };
};

export function InstancePage({
  texts,
  narrow,
  entry,
  packageHref,
  hrefOf,
  go,
}: {
  readonly texts: Texts;
  readonly narrow: boolean;
  readonly entry?: string;
  readonly packageHref: string;
  readonly hrefOf: (entry?: string) => string;
  readonly go: (href: string) => void;
}) {
  const german = texts.language.startsWith("de");
  const t = instanceTexts(german);
  const { instances, found } = useInstances();
  const isNew = entry === NEW_INSTANCE || entry === FOUND_INSTANCE;
  const current = instances.find((x) => x.id === entry);
  const shown = current ? [current] : instances;
  const [app, setApp] = useState(DEMO_APPS[1]!.id);
  const sections = useSections(["assistant", "rights", "log"] as const);

  // The tool `wallbox.status` as `tools/list` hands it to the chosen app.
  const visible = instances.filter((i) => canRead(german, app, `wallbox.@${i.id}.status`));
  const listed = visible.length
    ? {
        name: "wallbox.status",
        description:
          "Shows whether the wallbox is charging, with power, energy of the session and errors.",
        inputSchema: {
          type: "object",
          properties: {
            instance: {
              type: "string",
              enum: visible.map((i) => i.id),
              description: `Which wallbox: ${visible.map((i) => `${i.id}: ${i.name}`).join(", ")}.`,
            },
          },
          ...(visible.length > 1 ? { required: ["instance"] } : {}),
        },
      }
    : null;

  return (
    <div className={`showcase-instances${narrow ? " showcase-instances--narrow" : ""}`}>
      <PageHead
        title={current ? current.name : isNew ? t("settings.new") : t("title")}
        texts={texts}
        narrow={narrow}
      >
        {current ? (
          <>
            <code>wallbox.@{current.id}</code> · {current.address}
          </>
        ) : (
          t("lead")
        )}
      </PageHead>
      <Notice tone="info">
        <strong>{t("mockup.title")}</strong> {t("mockup.body")}{" "}
        <Button
          small
          kind="link"
          onClick={() => {
            setState({ instances: EXAMPLE, found: true });
            go(hrefOf());
          }}
        >
          {t("mockup.reset")}
        </Button>
      </Notice>

      {current || isNew ? (
        <Settings
          key={entry}
          texts={texts}
          entry={entry}
          isNew={isNew}
          current={current}
          onSaved={(id, wasFound) => {
            if (wasFound) setState({ ...state, found: false });
            go(hrefOf(id));
          }}
          onRemoved={() => go(hrefOf())}
        />
      ) : (
        <p className="showcase-instances__package">
          {t("package")} <strong>{german ? "Demo-Wallbox" : "Demo wallbox"}</strong>{" "}
          <span className="showcase-instances__muted">
            0.3.0 · {t("package.many")} · {t("instances.count", { count: instances.length })}
            {found ? ` · ${t("found")} ${FOUND.name}` : ""}
          </span>{" "}
          <a href={packageHref}>{t("package.open")}</a>
        </p>
      )}

      {!isNew && (
        <>
          <Section id="assistant" state={sections} title={t("assistant")}>
            <p className="showcase-instances__lead">{t("assistant.lead")}</p>
            <Field label={t("assistant.app")}>
              <select value={app} onChange={(e) => setApp(e.target.value)}>
                {DEMO_APPS.map((a) => (
                  <option key={a.id} value={a.id}>
                    {appTitle(german, a.id)}
                  </option>
                ))}
              </select>
            </Field>
            {listed ? (
              <pre className="showcase-instances__code">{JSON.stringify(listed, null, 2)}</pre>
            ) : (
              <Notice tone="info">{t("assistant.none")}</Notice>
            )}
          </Section>

          <Section id="rights" state={sections} title={t("rights")}>
            <p className="showcase-instances__lead">{t("rights.lead")}</p>
            <table className="showcase-instances__table">
              <thead>
                <tr>
                  <th scope="col">{t("col.where")}</th>
                  {DEMO_APPS.map((a) => (
                    <th scope="col" key={a.id}>
                      {appTitle(german, a.id)}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {shown.flatMap((i) => [
                  <tr key={i.id} className="showcase-instances__group">
                    <th scope="row" colSpan={DEMO_APPS.length + 1}>
                      {t("rights.instance", { name: i.name })} <code>wallbox.@{i.id}</code>
                    </th>
                  </tr>,
                  ...TOOLS.map((tool) => (
                    <tr key={`${i.id}.${tool.name}`}>
                      <th scope="row" className="showcase-instances__tool">
                        {german ? tool.de : tool.en}
                      </th>
                      {DEMO_APPS.map((a) => {
                        const yes = canRead(german, a.id, `wallbox.@${i.id}.${tool.name}`);
                        return (
                          <td key={a.id}>
                            <Tag tone={yes ? "good" : "bad"} small>
                              {yes ? "+R" : "−R"}
                            </Tag>
                          </td>
                        );
                      })}
                    </tr>
                  )),
                ])}
              </tbody>
            </table>
            <p className="showcase-instances__muted">
              {t("rights.rules")}{" "}
              {wallboxRules(german)
                .rules.rules.map((r) => r.name)
                .join(" · ")}
            </p>
          </Section>

          <Section id="log" state={sections} title={t("log")}>
            <p className="showcase-instances__lead">{t("log.lead")}</p>
            <table className="showcase-instances__table">
              <thead>
                <tr>
                  <th scope="col">{t("col.when")}</th>
                  <th scope="col">{t("col.app")}</th>
                  <th scope="col">{t("col.call")}</th>
                  <th scope="col">{t("col.result")}</th>
                </tr>
              </thead>
              <tbody>
                {LOG.filter((l) => !current || l.call.startsWith(`wallbox.@${current.id}.`)).map(
                  (l) => (
                    <tr key={`${l.at}${l.call}`}>
                      <td>{l.at}</td>
                      <td>{appTitle(german, l.app)}</td>
                      <td>
                        <code>{l.call}</code>
                      </td>
                      <td>
                        {"denied" in l ? (
                          <Tag tone="bad" small>
                            −R
                          </Tag>
                        ) : (
                          <Tag tone={l.ok ? "good" : "bad"} small>
                            {l.ok ? t("state.ok") : t("state.auth")}
                          </Tag>
                        )}
                      </td>
                    </tr>
                  ),
                )}
              </tbody>
            </table>
          </Section>
        </>
      )}
    </div>
  );
}

function Field({
  label,
  help,
  children,
}: {
  readonly label: string;
  readonly help?: string;
  readonly children: ReactNode;
}) {
  return (
    <label className="showcase-instances__field">
      <span>{label}</span>
      {children}
      {help && <small>{help}</small>}
    </label>
  );
}

function Settings({
  texts,
  entry,
  isNew,
  current,
  onSaved,
  onRemoved,
}: {
  readonly texts: Texts;
  readonly entry: string | undefined;
  readonly isNew: boolean;
  readonly current: Instance | undefined;
  readonly onSaved: (id: string, wasFound: boolean) => void;
  readonly onRemoved: () => void;
}) {
  const german = texts.language.startsWith("de");
  const t = instanceTexts(german);
  const sections = useSections(["settings"] as const);
  const [draft, setDraft] = useState<Draft>(() => draftOf(entry, state.instances));
  const [tested, setTested] = useState<string | null>(null);
  const [asking, setAsking] = useState(false);
  const id = isNew ? slugOf(draft.name) : draft.id;
  const problem = !draft.name.trim()
    ? t("name.missing")
    : isNew && state.instances.some((x) => x.id === id)
      ? t("id.taken")
      : null;

  const save = () => {
    if (problem) return;
    const next: Instance = {
      id,
      name: draft.name.trim(),
      address: draft.address,
      user: draft.user,
      passwordSet: (current?.passwordSet ?? false) || !!draft.password,
      phases: draft.phases,
      state: current?.state ?? "new",
      last: current?.last ?? null,
    };
    setState({
      ...state,
      instances: isNew
        ? [...state.instances, next]
        : state.instances.map((x) => (x.id === id ? next : x)),
    });
    onSaved(id, entry === FOUND_INSTANCE);
  };

  const kw = draft.phases === "3" ? 11 : 3.7;

  return (
    <Section id="settings" state={sections} title={t("settings")}>
      <p className="showcase-instances__lead">{t("settings.package")}</p>
      <div className="showcase-instances__form">
        <Field label={t("field.name")} help={t("field.name.help")}>
          <input
            value={draft.name}
            onChange={(e) => setDraft({ ...draft, name: e.target.value })}
          />
        </Field>
        <Field label={t("field.id")} help={t("field.id.help")}>
          <input value={id ? `@${id}` : ""} readOnly />
        </Field>
        <Field label={t("field.address")}>
          <input
            value={draft.address}
            placeholder="http://192.0.2.10"
            onChange={(e) => setDraft({ ...draft, address: e.target.value })}
          />
        </Field>
        <Field label={t("field.user")}>
          <input
            value={draft.user}
            onChange={(e) => setDraft({ ...draft, user: e.target.value })}
          />
        </Field>
        <Field label={t("field.password")}>
          <input
            type="password"
            value={draft.password}
            placeholder={current?.passwordSet ? t("field.password.set") : ""}
            onChange={(e) => setDraft({ ...draft, password: e.target.value })}
          />
        </Field>
        <Field label={t("field.phases")}>
          <select
            value={draft.phases}
            onChange={(e) => setDraft({ ...draft, phases: e.target.value as "1" | "3" })}
          >
            <option value="1">{t("field.phases.1")}</option>
            <option value="3">{t("field.phases.3")}</option>
          </select>
        </Field>
      </div>
      {problem && <p className="showcase-instances__error">{problem}</p>}
      <div className="showcase-instances__row">
        <Button kind="primary" disabled={!!problem} onClick={save}>
          {isNew ? t("create") : t("save")}
        </Button>
        {current && (
          <>
            <Button
              onClick={() =>
                setTested(
                  t("test.ok", {
                    ms: 84,
                    model: german ? "Demo-Wallbox 11 kW" : "Demo wallbox 11 kW",
                    kw: kw.toLocaleString(texts.language, { minimumFractionDigits: 1 }),
                  }),
                )
              }
            >
              {t("test")}
            </Button>
            <Button kind="danger" onClick={() => setAsking(true)}>
              {t("remove")}
            </Button>
          </>
        )}
      </div>
      {tested && <Notice tone="good">{tested}</Notice>}
      {asking && current && (
        <Notice tone="warn">
          {t("remove.ask", { name: current.name })}{" "}
          <Button
            small
            kind="danger"
            onClick={() => {
              setState({ ...state, instances: state.instances.filter((x) => x.id !== current.id) });
              onRemoved();
            }}
          >
            {t("remove.yes")}
          </Button>{" "}
          <Button small onClick={() => setAsking(false)}>
            {t("cancel")}
          </Button>
        </Notice>
      )}
    </Section>
  );
}
