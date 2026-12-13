/**
 * Connections (ADR 0004): the instances of every package that allows several, in the three columns of the
 * Workbench. The middle column lists them by package with "+ Connection"; the right column shows one: its name,
 * its settings (the package's form, the values of this instance, secrets sealed per instance), remove, and its
 * last calls. Packages stay where they are: they say how to find and treat a kind of device, a connection says
 * how to reach one device.
 *
 * `useConnections` holds the list; the app calls it once, next to `usePackages`, and gives both to
 * `ConnectionList` and `ConnectionPage`. Entries are `<package>:<instance>` and `new`.
 *
 * A finding (ADR 0002) opens `new` with a preset, `?package=…&name=…&values=<JSON>`: package and name are filled
 * in, and after "Add connection" the values stand in the settings form as an unsaved draft, so the admin checks
 * the address before it is saved and confirmed.
 */
import { useCallback, useEffect, useId, useState } from "react";
import {
  Button,
  ButtonRow,
  EntryList,
  ListEntry,
  ListHead,
  Notice,
  SectionTitle,
  Tag,
} from "@basis-app/ui";
import type { AreaDefinition } from "../areas.js";
import type { Texts } from "../texts/texts.js";
import { PageHead } from "../web/PageHead.js";
import { type Draft, PackageSettingsTab, type PackagesView } from "./PackagesPage.js";
import type { InstancesAnswer, PackageItemAnswer, SettingValue } from "./packages.js";

export const CONNECTIONS_AREA: AreaDefinition = {
  path: "connections",
  group: "build",
  middle: true,
};

/** The entry of a new connection in the middle column. */
export const NEW_CONNECTION = "new";

/** `<package>:<instance>` → its parts; null for anything else. */
export function connectionOf(entry: string | undefined): { pkg: string; instance: string } | null {
  const m = entry ? /^([^:]+):([a-z][a-z0-9_]{0,39})$/u.exec(entry) : null;
  return m ? { pkg: m[1]!, instance: m[2]! } : null;
}

export const connectionEntry = (pkg: string, instance: string) => `${pkg}:${instance}`;

/** What a finding fills in for a new connection (ADR 0002): package, name and values by setting key. */
export interface ConnectionPreset {
  package: string;
  name?: string;
  values?: Record<string, SettingValue>;
}

const PRESET_VALUES_MAX = 20;
const isValue = (v: unknown): v is SettingValue =>
  typeof v === "string" ||
  typeof v === "boolean" ||
  (typeof v === "number" && Number.isFinite(v)) ||
  (Array.isArray(v) && v.every((x) => typeof x === "string"));

/** `?package=…&name=…&values=<JSON>` → a preset; null without a package. Values that are no setting value drop out. */
export function connectionPresetOf(search: string): ConnectionPreset | null {
  const q = new URLSearchParams(search);
  const pkg = q.get("package")?.trim();
  if (!pkg || pkg.length > 100) return null;
  const preset: ConnectionPreset = { package: pkg };
  const name = q.get("name")?.trim();
  if (name) preset.name = name.slice(0, 80);
  const raw = q.get("values");
  if (raw && raw.length <= 4000) {
    try {
      const parsed: unknown = JSON.parse(raw);
      if (parsed && typeof parsed === "object" && !Array.isArray(parsed)) {
        const values = Object.fromEntries(
          Object.entries(parsed as Record<string, unknown>)
            .filter((e): e is [string, SettingValue] => isValue(e[1]))
            .slice(0, PRESET_VALUES_MAX),
        );
        if (Object.keys(values).length) preset.values = values;
      }
    } catch {
      // Not JSON: no values, the rest of the preset still helps.
    }
  }
  return preset;
}

/** The query of a preset, for a link to the entry `new`: `?package=…`. */
export function connectionPresetQuery(preset: ConnectionPreset): string {
  const q = new URLSearchParams({ package: preset.package });
  if (preset.name) q.set("name", preset.name);
  if (preset.values && Object.keys(preset.values).length)
    q.set("values", JSON.stringify(preset.values));
  return `?${q.toString()}`;
}

/** Values of a preset waiting for the connection just made, by entry; its page takes them as its draft once. */
const waiting = new Map<string, Record<string, SettingValue>>();

/** Loads only while `visible` (the area is open). */
export function useConnections(view: PackagesView, visible = true) {
  const { call } = view;
  const [answer, setAnswer] = useState<InstancesAnswer | null>(null);
  const [failed, setFailed] = useState(false);
  const reload = useCallback(async () => {
    try {
      setAnswer(await call<InstancesAnswer>("/instances"));
      setFailed(false);
    } catch {
      setFailed(true);
    }
  }, [call]);
  useEffect(() => {
    if (visible) void reload();
  }, [reload, visible]);
  return { answer, failed, reload };
}

export type ConnectionsView = ReturnType<typeof useConnections>;

const packageName = (p: InstancesAnswer["packages"][number], texts: Texts) =>
  texts.language.startsWith("de") && p.de?.name ? p.de.name : p.name;

export function ConnectionList({
  connections,
  texts,
  current,
  hrefOf,
}: {
  readonly connections: ConnectionsView;
  readonly texts: Texts;
  readonly current?: string;
  readonly hrefOf: (entry?: string) => string;
}) {
  const t = texts.t;
  const { answer, failed } = connections;
  return (
    <div className="ba-pk-list">
      <ListHead
        title={t("workbench.connections.title")}
        action={
          answer?.packages.length ? (
            <a
              className="ba-button ba-button--create ba-button--small"
              href={hrefOf(NEW_CONNECTION)}
            >
              {t("workbench.connections.add")}
            </a>
          ) : undefined
        }
      />
      {failed && <Notice tone="bad">{t("workbench.connections.failed")}</Notice>}
      {!answer && !failed && <p className="ba-pk__quiet">{t("workbench.packages.loading")}</p>}
      {answer?.packages.length === 0 && (
        <p className="ba-pk__quiet">{t("workbench.connections.none")}</p>
      )}
      {answer?.packages.map((p) => (
        <section key={p.id} aria-label={packageName(p, texts)}>
          <SectionTitle>{packageName(p, texts)}</SectionTitle>
          <EntryList label={packageName(p, texts)}>
            {p.instances.map((i) => {
              const entry = connectionEntry(p.id, i.id);
              return (
                <ListEntry
                  key={entry}
                  title={i.name}
                  id={`@${i.id}`}
                  current={entry === current}
                  href={hrefOf(entry)}
                />
              );
            })}
          </EntryList>
        </section>
      ))}
    </div>
  );
}

export function ConnectionPage({
  view,
  connections,
  texts,
  narrow,
  entry,
  hrefOf,
  packageHref,
  go,
  preset,
}: {
  readonly view: PackagesView;
  readonly connections: ConnectionsView;
  readonly texts: Texts;
  readonly narrow: boolean;
  readonly entry?: string | undefined;
  readonly hrefOf: (entry?: string) => string;
  /** Where a package is shown. */
  readonly packageHref: (id: string) => string;
  readonly go: (href: string) => void;
  /** For the entry `new`: what a finding fills in (`connectionPresetOf(location.search)`). */
  readonly preset?: ConnectionPreset | null | undefined;
}) {
  const t = texts.t;
  if (entry === NEW_CONNECTION)
    return (
      <NewConnection
        key={preset ? connectionPresetQuery(preset) : ""}
        view={view}
        connections={connections}
        texts={texts}
        narrow={narrow}
        hrefOf={hrefOf}
        go={go}
        preset={preset ?? null}
      />
    );
  const at = connectionOf(entry);
  const pkg = at && connections.answer?.packages.find((p) => p.id === at.pkg);
  const instance = at && pkg?.instances.find((i) => i.id === at.instance);
  if (!pkg || !instance)
    return (
      <div className="ba-pk-page">
        <PageHead title={t("workbench.connections.title")} texts={texts} narrow={narrow}>
          {t("workbench.connections.lead")}
        </PageHead>
        {entry && connections.answer && (
          <Notice tone="warn">{t("workbench.connections.unknown")}</Notice>
        )}
      </div>
    );
  return (
    <Connection
      key={entry}
      view={view}
      connections={connections}
      texts={texts}
      narrow={narrow}
      pkg={pkg}
      instance={instance}
      hrefOf={hrefOf}
      packageHref={packageHref}
      go={go}
    />
  );
}

function NewConnection({
  view,
  connections,
  texts,
  narrow,
  hrefOf,
  go,
  preset,
}: {
  readonly view: PackagesView;
  readonly connections: ConnectionsView;
  readonly texts: Texts;
  readonly narrow: boolean;
  readonly hrefOf: (entry?: string) => string;
  readonly go: (href: string) => void;
  readonly preset: ConnectionPreset | null;
}) {
  const t = texts.t;
  const ids = useId();
  const packages = connections.answer?.packages ?? [];
  const [picked, setPkg] = useState(preset?.package ?? "");
  // The list may arrive after the form: the first package until one is picked.
  const pkg = picked || packages[0]?.id || "";
  // A preset may name a package that is not installed or allows only one connection.
  const missing =
    !!preset && !!connections.answer && !packages.some((p) => p.id === preset.package);
  const [name, setName] = useState(preset?.name ?? "");
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const create = async () => {
    setBusy(true);
    setProblem(null);
    try {
      const made = await view.call<{ id: string }>(`/item/${encodeURIComponent(pkg)}/instances`, {
        method: "POST",
        body: JSON.stringify({ name }),
      });
      await connections.reload();
      const entry = connectionEntry(pkg, made.id);
      if (preset?.values && pkg === preset.package) waiting.set(entry, preset.values);
      go(hrefOf(entry));
    } catch (e) {
      setProblem((e as Error).message);
    } finally {
      setBusy(false);
    }
  };
  return (
    <div className="ba-pk-page">
      <PageHead title={t("workbench.connections.new")} texts={texts} narrow={narrow}>
        {t("workbench.connections.new.lead")}
      </PageHead>
      {missing && (
        <Notice tone="warn">
          {t("workbench.connections.preset.missing", { package: preset.package })}
        </Notice>
      )}
      {preset?.values && !missing && (
        <p className="ba-pk__quiet">{t("workbench.connections.preset.values")}</p>
      )}
      <form
        className="ba-pk-settings"
        noValidate
        onSubmit={(e) => {
          e.preventDefault();
          void create();
        }}
      >
        <label htmlFor={`${ids}-pkg`}>{t("workbench.connections.package")}</label>
        <select
          id={`${ids}-pkg`}
          value={missing ? "" : pkg}
          onChange={(e) => setPkg(e.target.value)}
        >
          {packages.map((p) => (
            <option key={p.id} value={p.id}>
              {packageName(p, texts)}
            </option>
          ))}
        </select>
        <label htmlFor={`${ids}-name`}>{t("workbench.connections.name")}</label>
        <input
          id={`${ids}-name`}
          value={name}
          maxLength={80}
          required
          aria-describedby={`${ids}-name-help`}
          onChange={(e) => setName(e.target.value)}
        />
        <p id={`${ids}-name-help`} className="ba-pk__quiet">
          {t("workbench.connections.name.help")}
        </p>
        {problem && <Notice tone="bad">{problem}</Notice>}
        <ButtonRow>
          <Button
            kind="primary"
            type="submit"
            busy={busy}
            disabled={!pkg || missing || !name.trim()}
          >
            {t("workbench.connections.create")}
          </Button>
        </ButtonRow>
      </form>
    </div>
  );
}

function Connection({
  view,
  connections,
  texts,
  narrow,
  pkg,
  instance,
  hrefOf,
  packageHref,
  go,
}: {
  readonly view: PackagesView;
  readonly connections: ConnectionsView;
  readonly texts: Texts;
  readonly narrow: boolean;
  readonly pkg: InstancesAnswer["packages"][number];
  readonly instance: InstancesAnswer["packages"][number]["instances"][number];
  readonly hrefOf: (entry?: string) => string;
  readonly packageHref: (id: string) => string;
  readonly go: (href: string) => void;
}) {
  const t = texts.t;
  const ids = useId();
  // Values of a finding wait here as an unsaved draft, once (see `waiting`).
  const [draft, setDraft] = useState<Draft | null>(() => {
    const entry = connectionEntry(pkg.id, instance.id);
    const values = waiting.get(entry);
    waiting.delete(entry);
    return values ?? null;
  });
  const [name, setName] = useState(instance.name);
  const [asking, setAsking] = useState(false);
  const [busy, setBusy] = useState<string | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const [item, setItem] = useState<PackageItemAnswer | null>(null);
  const base = `/item/${encodeURIComponent(pkg.id)}/instances/${instance.id}`;
  const { call } = view;
  useEffect(() => {
    call<PackageItemAnswer>(`/item/${encodeURIComponent(pkg.id)}`).then(setItem, () =>
      setItem(null),
    );
  }, [call, pkg.id]);
  const step = async (what: string, f: () => Promise<void>) => {
    setBusy(what);
    setProblem(null);
    try {
      await f();
    } catch (e) {
      setProblem((e as Error).message);
    } finally {
      setBusy(null);
    }
  };
  const calls = (item?.state?.history ?? [])
    .filter((h) => h.kind === "call" && h.instance === instance.id)
    .slice(-20)
    .reverse();
  const single = pkg.instances.length === 1;
  return (
    <div className="ba-pk-page">
      <PageHead title={instance.name} texts={texts} narrow={narrow}>
        <code>
          {pkg.id}.@{instance.id}
        </code>{" "}
        · <a href={packageHref(pkg.id)}>{packageName(pkg, texts)}</a>
      </PageHead>
      {problem && <Notice tone="bad">{problem}</Notice>}

      <section className="ba-pk-card" aria-labelledby={`${ids}-name`}>
        <SectionTitle id={`${ids}-name`}>{t("workbench.connections.name")}</SectionTitle>
        <form
          className="ba-pk-settings"
          noValidate
          onSubmit={(e) => {
            e.preventDefault();
            void step("rename", async () => {
              await call(base, { method: "PATCH", body: JSON.stringify({ name }) });
              await connections.reload();
            });
          }}
        >
          <input
            aria-labelledby={`${ids}-name`}
            value={name}
            maxLength={80}
            onChange={(e) => setName(e.target.value)}
          />
          <p className="ba-pk__quiet">{t("workbench.connections.id", { id: `@${instance.id}` })}</p>
          <ButtonRow>
            <Button
              type="submit"
              busy={busy === "rename"}
              disabled={!name.trim() || name.trim() === instance.name}
            >
              {t("workbench.connections.rename")}
            </Button>
          </ButtonRow>
        </form>
      </section>

      <PackageSettingsTab
        view={view}
        texts={texts}
        id={pkg.id}
        instance={instance.id}
        draft={draft}
        setDraft={setDraft}
      />

      <section className="ba-pk-card" aria-labelledby={`${ids}-calls`}>
        <SectionTitle id={`${ids}-calls`}>{t("workbench.connections.calls")}</SectionTitle>
        {calls.length === 0 ? (
          <p className="ba-pk__quiet">{t("workbench.connections.calls.none")}</p>
        ) : (
          <EntryList label={t("workbench.connections.calls")}>
            {calls.map((c) => (
              <ListEntry
                key={c.at}
                title={new Date(c.at).toLocaleString(texts.language)}
                sub={c.error ?? `${c.ms ?? 0} ms`}
                tag={
                  <Tag tone={c.ok ? "good" : "bad"} small>
                    {c.ok ? t("workbench.connections.ok") : t("workbench.connections.failed-call")}
                  </Tag>
                }
              />
            ))}
          </EntryList>
        )}
        <p className="ba-pk__quiet">
          {t("workbench.connections.rights", { path: `${pkg.id}.@${instance.id}` })}
        </p>
      </section>

      <section className="ba-pk-card" aria-labelledby={`${ids}-remove`}>
        <SectionTitle id={`${ids}-remove`}>{t("workbench.connections.remove")}</SectionTitle>
        {single ? (
          <p className="ba-pk__quiet">{t("workbench.connections.remove.last")}</p>
        ) : asking ? (
          <Notice tone="warn">
            {t("workbench.connections.remove.ask", { name: instance.name })}{" "}
            <Button
              small
              kind="danger"
              busy={busy === "remove"}
              onClick={() =>
                void step("remove", async () => {
                  await call(base, { method: "DELETE" });
                  await connections.reload();
                  go(hrefOf());
                })
              }
            >
              {t("workbench.connections.remove")}
            </Button>{" "}
            <Button small onClick={() => setAsking(false)}>
              {t("workbench.connections.cancel")}
            </Button>
          </Notice>
        ) : (
          <Button kind="danger" onClick={() => setAsking(true)}>
            {t("workbench.connections.remove")}
          </Button>
        )}
      </section>
    </div>
  );
}
