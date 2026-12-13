/**
 * Clickable mockup of ADR 0004: several instances of one package. A made-up wallbox package with two
 * instances: the list with "+ Instance" and a find from discovery, the settings of one instance (fields of
 * the package, values per instance), the tool as the assistant sees it with the parameter `instance`, and the
 * log with package and instance. Nothing is saved; addresses are from the documentation range 192.0.2.0/24.
 */
import { useMemo, useState, type ReactNode } from "react";
import { Button, Notice, Section, Tag, useSections } from "@basis-app/ui";
import { PageHead, type Texts } from "@basis-app/workbench";
import { HOME_TESTS, evaluate } from "../rules/engine.js";
import { DEMO_APPS, demoSystems } from "../rules/demo.js";
import { instanceTexts } from "./texts.js";

type SectionKey = "instances" | "settings" | "assistant" | "log";
const SECTIONS: readonly SectionKey[] = ["instances", "settings", "assistant", "log"];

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

/** Short name from a name: lower case, a–z, 0–9 and _, at most 40 characters. */
export function slugOf(name: string): string {
  const s = name
    .toLowerCase()
    .normalize("NFKD")
    .replace(/ß/gu, "ss")
    .replace(/[̀-ͯ]/gu, "")
    .replace(/[^a-z0-9]+/gu, "_")
    .replace(/^_+|_+$/gu, "")
    .slice(0, 40);
  return /^[a-z]/u.test(s) ? s : `i_${s}`.slice(0, 40);
}

type Draft = Omit<Instance, "state" | "last" | "passwordSet"> & { password: string };

const empty = (name = "", address = ""): Draft => ({
  id: "",
  name,
  address,
  user: "",
  password: "",
  phases: "3",
});

export function InstancesMockup({
  texts,
  narrow,
  packageHref,
  rulesHref,
}: {
  readonly texts: Texts;
  readonly narrow: boolean;
  readonly packageHref: string;
  readonly rulesHref: string;
}) {
  const german = texts.language.startsWith("de");
  const t = instanceTexts(german);
  const sections = useSections(SECTIONS);
  const [instances, setInstances] = useState<readonly Instance[]>(EXAMPLE);
  const [selected, setSelected] = useState<string | "new">("garage");
  const [draft, setDraft] = useState<Draft>(() => ({ ...EXAMPLE[0]!, password: "" }));
  const [found, setFound] = useState(true);
  const [tested, setTested] = useState<string | null>(null);
  const [asking, setAsking] = useState(false);
  const [app, setApp] = useState(DEMO_APPS[1]!.id);
  const [logFilter, setLogFilter] = useState("");

  const wallbox = demoSystems(german).find((s) => s.name === "wallbox")!;
  const canRead = (appId: string, path: string) =>
    evaluate(wallbox.rules, { app: appId, tool: path }, HOME_TESTS).result.R;

  const pick = (id: string) => {
    const i = instances.find((x) => x.id === id);
    if (!i) return;
    setSelected(id);
    setDraft({ ...i, password: "" });
    setTested(null);
    setAsking(false);
  };
  const startNew = (name = "", address = "") => {
    setSelected("new");
    setDraft(empty(name, address));
    setTested(null);
    setAsking(false);
  };

  const isNew = selected === "new";
  const current = instances.find((x) => x.id === selected);
  const id = isNew ? slugOf(draft.name) : draft.id;
  const problem = !draft.name.trim()
    ? t("name.missing")
    : isNew && instances.some((x) => x.id === id)
      ? t("id.taken")
      : null;

  const save = () => {
    if (problem) return;
    if (isNew) {
      const next: Instance = {
        id,
        name: draft.name.trim(),
        address: draft.address,
        user: draft.user,
        passwordSet: !!draft.password,
        phases: draft.phases,
        state: "new",
        last: null,
      };
      setInstances((all) => [...all, next]);
      if (draft.address === FOUND.address) setFound(false);
      setSelected(id);
      setDraft({ ...next, password: "" });
      return;
    }
    setInstances((all) =>
      all.map((x) =>
        x.id === selected
          ? {
              ...x,
              name: draft.name.trim(),
              address: draft.address,
              user: draft.user,
              phases: draft.phases,
              passwordSet: x.passwordSet || !!draft.password,
            }
          : x,
      ),
    );
  };

  const remove = () => {
    const rest = instances.filter((x) => x.id !== selected);
    setInstances(rest);
    if (rest[0]) pick(rest[0].id);
    else startNew();
    setAsking(false);
  };

  // The tool `wallbox.status` as `tools/list` hands it to the chosen app.
  const visible = instances.filter((i) => canRead(app, `wallbox.@${i.id}.status`));
  const listed = useMemo(() => {
    if (!visible.length) return null;
    const instance = {
      type: "string",
      enum: visible.map((i) => i.id),
      description: `Which wallbox: ${visible.map((i) => `${i.id}: ${i.name}`).join(", ")}.`,
    };
    return {
      name: "wallbox.status",
      description:
        "Shows whether the wallbox is charging, with power, energy of the session and errors.",
      inputSchema: {
        type: "object",
        properties: { instance },
        ...(visible.length > 1 ? { required: ["instance"] } : {}),
      },
    };
  }, [visible]);

  const appTitle = (a: string) => {
    const x = DEMO_APPS.find((d) => d.id === a);
    return x ? (german ? x.title.de : x.title.en) : a;
  };

  const stateTag = (i: Instance) => (
    <Tag tone={i.state === "ok" ? "good" : i.state === "auth" ? "bad" : "muted"} small>
      {t(`state.${i.state}`)}
    </Tag>
  );

  const field = (label: string, input: ReactNode, help?: string) => (
    <label className="showcase-instances__field">
      <span>{label}</span>
      {input}
      {help && <small>{help}</small>}
    </label>
  );

  const log = LOG.filter((l) => !logFilter || l.call.startsWith(`wallbox.@${logFilter}.`));

  return (
    <div className={`showcase-instances${narrow ? " showcase-instances--narrow" : ""}`}>
      <PageHead title={t("title")} texts={texts} narrow={narrow}>
        {t("lead")}
      </PageHead>
      <Notice tone="info">
        <strong>{t("mockup.title")}</strong> {t("mockup.body")}{" "}
        <Button
          small
          kind="link"
          onClick={() => {
            setInstances(EXAMPLE);
            setFound(true);
            pick("garage");
            setDraft({ ...EXAMPLE[0]!, password: "" });
            setSelected("garage");
          }}
        >
          {t("mockup.reset")}
        </Button>
      </Notice>

      <div className="showcase-instances__package">
        <span>{t("package")}</span> <strong>{german ? "Demo-Wallbox" : "Demo wallbox"}</strong>{" "}
        <span className="showcase-instances__muted">0.3.0 · {t("package.many")}</span>{" "}
        <a href={packageHref}>{t("package.open")}</a>
      </div>

      <Section
        id="instances"
        state={sections}
        title={t("instances")}
        summary={t("instances.count", { count: instances.length })}
      >
        <p className="showcase-instances__lead">{t("instances.lead")}</p>
        <table className="showcase-instances__table">
          <thead>
            <tr>
              <th scope="col">{t("col.name")}</th>
              <th scope="col">{t("col.address")}</th>
              <th scope="col">{t("col.state")}</th>
            </tr>
          </thead>
          <tbody>
            {instances.map((i) => (
              <tr key={i.id} aria-selected={i.id === selected}>
                <th scope="row">
                  <button
                    type="button"
                    className="showcase-instances__pick"
                    onClick={() => pick(i.id)}
                  >
                    {i.name}
                  </button>{" "}
                  <code>@{i.id}</code>
                </th>
                <td>{i.address}</td>
                <td>
                  {stateTag(i)}{" "}
                  {i.last && <span className="showcase-instances__muted">{i.last}</span>}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
        <div className="showcase-instances__row">
          <Button kind="create" onClick={() => startNew()}>
            {t("add")}
          </Button>
          {found && (
            <span className="showcase-instances__found">
              {t("found")} <strong>{FOUND.name}</strong>{" "}
              <Button small onClick={() => startNew(FOUND.name, FOUND.address)}>
                {t("found.add")}
              </Button>
            </span>
          )}
        </div>
      </Section>

      <Section
        id="settings"
        state={sections}
        title={isNew ? t("settings.new") : `${t("settings")} · ${current?.name ?? ""}`}
      >
        <p className="showcase-instances__lead">{t("settings.package")}</p>
        <div className="showcase-instances__form">
          {field(
            t("field.name"),
            <input
              value={draft.name}
              onChange={(e) => setDraft({ ...draft, name: e.target.value })}
            />,
            t("field.name.help"),
          )}
          {field(t("field.id"), <input value={id ? `@${id}` : ""} readOnly />, t("field.id.help"))}
          {field(
            t("field.address"),
            <input
              value={draft.address}
              placeholder="http://192.0.2.10"
              onChange={(e) => setDraft({ ...draft, address: e.target.value })}
            />,
          )}
          {field(
            t("field.user"),
            <input
              value={draft.user}
              onChange={(e) => setDraft({ ...draft, user: e.target.value })}
            />,
          )}
          {field(
            t("field.password"),
            <input
              type="password"
              value={draft.password}
              placeholder={!isNew && current?.passwordSet ? t("field.password.set") : ""}
              onChange={(e) => setDraft({ ...draft, password: e.target.value })}
            />,
          )}
          {field(
            t("field.phases"),
            <select
              value={draft.phases}
              onChange={(e) => setDraft({ ...draft, phases: e.target.value as "1" | "3" })}
            >
              <option value="1">{t("field.phases.1")}</option>
              <option value="3">{t("field.phases.3")}</option>
            </select>,
          )}
        </div>
        {problem && <p className="showcase-instances__error">{problem}</p>}
        <div className="showcase-instances__row">
          <Button kind="primary" disabled={!!problem} onClick={save}>
            {isNew ? t("create") : t("save")}
          </Button>
          {!isNew && (
            <>
              <Button
                onClick={() =>
                  setTested(
                    t("test.ok", {
                      ms: 84,
                      model: german ? "Demo-Wallbox 11 kW" : "Demo wallbox 11 kW",
                      kw: draft.phases === "3" ? "11,0" : "3,7",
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
            <Button small kind="danger" onClick={remove}>
              {t("remove.yes")}
            </Button>{" "}
            <Button small onClick={() => setAsking(false)}>
              {t("cancel")}
            </Button>
          </Notice>
        )}
      </Section>

      <Section id="assistant" state={sections} title={t("assistant")}>
        <p className="showcase-instances__lead">{t("assistant.lead")}</p>
        <div className="showcase-instances__row">
          {field(
            t("assistant.app"),
            <select value={app} onChange={(e) => setApp(e.target.value)}>
              {DEMO_APPS.map((a) => (
                <option key={a.id} value={a.id}>
                  {appTitle(a.id)}
                </option>
              ))}
            </select>,
          )}
          <a href={rulesHref}>{t("assistant.matrix")}</a>
        </div>
        {listed ? (
          <pre className="showcase-instances__code">{JSON.stringify(listed, null, 2)}</pre>
        ) : (
          <Notice tone="info">{t("assistant.none")}</Notice>
        )}
        <p className="showcase-instances__muted">
          {t("assistant.path")}:{" "}
          {instances.map((i) => (
            <span key={i.id}>
              <code>wallbox.@{i.id}.status</code>{" "}
              <Tag tone={canRead(app, `wallbox.@${i.id}.status`) ? "good" : "bad"} small>
                {canRead(app, `wallbox.@${i.id}.status`) ? "+R" : "−R"}
              </Tag>{" "}
            </span>
          ))}
        </p>
      </Section>

      <Section id="log" state={sections} title={t("log")}>
        <p className="showcase-instances__lead">{t("log.lead")}</p>
        {field(
          t("log.filter"),
          <select value={logFilter} onChange={(e) => setLogFilter(e.target.value)}>
            <option value="">{t("log.all")}</option>
            {instances.map((i) => (
              <option key={i.id} value={i.id}>
                {i.name}
              </option>
            ))}
          </select>,
        )}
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
            {log.map((l) => (
              <tr key={`${l.at}${l.call}`}>
                <td>{l.at}</td>
                <td>{appTitle(l.app)}</td>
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
            ))}
          </tbody>
        </table>
      </Section>
    </div>
  );
}
