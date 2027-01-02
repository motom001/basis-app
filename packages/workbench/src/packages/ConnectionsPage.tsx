/**
 * Connections (ADR 0004): the instances of every package that connects to something, in the three columns of the
 * Workbench. A package that allows only one has its default instance here, the same settings as on its page, so
 * every connection is in one place. The middle column lists them by state, faults first, with "+ Connection", a
 * search and a filter; the packages stand below the area in the navigation (`connectionParts`). The right column shows one: its name,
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
import { useCallback, useEffect, useId, useMemo, useRef, useState } from "react";
import {
  Button,
  ButtonRow,
  EntryList,
  ListEntry,
  ListHead,
  Markdown,
  Marked,
  Notice,
  SearchField,
  Section,
  SectionJumps,
  SectionTitle,
  Switch,
  Segments,
  Tag,
  searchList,
  useSections,
} from "@basis-app/ui";
import type { AreaDefinition } from "../areas.js";
import type { Texts } from "../texts/texts.js";
import { countsChangedOnChange } from "../web/changed.js";
import type { NavigationParts } from "../web/Navigation.js";
import { ConnectionTools } from "../tools/ToolsPage.js";
import type { ToolsView } from "../tools/tools.js";
import { switchTexts } from "../web/switch-texts.js";
import { PageHead } from "../web/PageHead.js";
import { ConnectionMark, connectionReason } from "./ConnectionMark.js";
import { useUnsavedSettings } from "./unsaved.js";
export { ConnectionMark } from "./ConnectionMark.js";
import { type Draft, PackageSettingsTab, type PackagesView } from "./PackagesPage.js";
import type {
  ConnectionState,
  InstancesAnswer,
  PackageItemAnswer,
  SettingValue,
} from "./packages.js";
import {
  NEW_CONNECTION,
  connectionOf,
  connectionEntry,
  type ConnectionPreset,
  connectionPresetQuery,
  suggestedConnectionName,
} from "./connections.js";

export const CONNECTIONS_AREA: AreaDefinition = {
  path: "connections",
  group: "build",
  middle: true,
};

export {
  NEW_CONNECTION,
  connectionOf,
  connectionEntry,
  type ConnectionPreset,
  connectionPresetOf,
  connectionPresetQuery,
  suggestedConnectionName,
} from "./connections.js";

type ConnectionKey = "help" | "name" | "settings" | "calls" | "try" | "remove";
const CONNECTION_KEYS: readonly ConnectionKey[] = [
  "help",
  "name",
  "settings",
  "calls",
  "try",
  "remove",
];

/**
 * The steps to set a package up, from its README in the person's language (#331): the section whose heading says
 * "Setting up" / "Set up" / "Einrichten", else the whole README; null without one.
 */
export function setUpGuide(
  readme: { readonly readme: string; readonly de?: string } | null,
  language: string,
): string | null {
  const text = (language.startsWith("de") && readme?.de) || readme?.readme || "";
  if (!text.trim()) return null;
  const lines = text.split("\n");
  const at = lines.findIndex((l) =>
    /^##\s+(setting up|set ?up|einrichten|einrichtung)\b/iu.test(l),
  );
  if (at < 0) return text;
  const next = lines.findIndex((l, k) => k > at && /^##\s/u.test(l));
  return lines.slice(at, next < 0 ? undefined : next).join("\n");
}

/** Values of a preset waiting for the connection just made, by entry; its page takes them as its draft once. */
const waiting = new Map<string, Record<string, SettingValue>>();

/** Loads only while `visible` (the area is open). */
export function useConnections(view: PackagesView, visible = true) {
  const { call } = view;
  const [answer, setAnswer] = useState<InstancesAnswer | null>(null);
  const [failed, setFailed] = useState(false);
  // Adding or removing a connection changes the count beside "Connections".
  const [countChanged] = useState(countsChangedOnChange);
  const reload = useCallback(async () => {
    try {
      const next = await call<InstancesAnswer>("/instances");
      setAnswer(next);
      countChanged(next.packages.reduce((n, p) => n + p.instances.length, 0));
      setFailed(false);
    } catch {
      setFailed(true);
    }
  }, [call, countChanged]);
  useEffect(() => {
    if (visible) void reload();
  }, [reload, visible]);
  return { answer, failed, reload };
}

export type ConnectionsView = ReturnType<typeof useConnections>;

type ConnectionsPackage = InstancesAnswer["packages"][number];

const packageName = (p: ConnectionsPackage, texts: Texts) =>
  texts.language.startsWith("de") && p.de?.name ? p.de.name : p.name;

/** Several connections allowed? Older servers list only packages that allow several and say nothing. */
export const allowsMany = (p: ConnectionsPackage) => p.many !== false;

/** The rights path of a connection: the package's own for a package with one, else `<package>.@<instance>`. */
const pathOf = (p: ConnectionsPackage, instance: string) =>
  allowsMany(p) ? `${p.id}.@${instance}` : p.id;

type ConnectionGroup = "todo" | "works" | "disabled";
/** The order of the list: what needs a person first, what somebody disabled on purpose last. */
const CONNECTION_GROUPS: readonly ConnectionGroup[] = ["todo", "works", "disabled"];

const groupOf = (state: ConnectionState | undefined): ConnectionGroup =>
  state?.kind === "disabled" ? "disabled" : !state || state.kind === "ok" ? "works" : "todo";

/**
 * The packages below "Connections" in the navigation, for `parts` of the `Workbench`: each with the number of
 * its connections. A package with one opens it, one with several the list with only
 * its own, one without any yet "New connection" with the package filled in.
 */
export function connectionParts(
  answer: InstancesAnswer | null,
  texts: Texts,
  hrefOf: (entry?: string) => string,
  /** Where the person is in the area; left out elsewhere. */
  at: { readonly entry?: string | undefined; readonly only?: string | undefined } = {},
): NavigationParts {
  const here = connectionOf(at.entry)?.pkg ?? at.only;
  return (answer?.packages ?? [])
    .map((p) => {
      const [first] = p.instances;
      return {
        id: p.id,
        label: packageName(p, texts),
        note: p.instances.length.toLocaleString(texts.language),
        href: !first
          ? hrefOf(NEW_CONNECTION) + connectionPresetQuery({ package: p.id })
          : p.instances.length === 1
            ? hrefOf(connectionEntry(p.id, first.id))
            : hrefOf() + connectionPresetQuery({ package: p.id }),
        current: p.id === here,
      };
    })
    .sort((a, b) => a.label.localeCompare(b.label, texts.language));
}

export function ConnectionList({
  connections,
  texts,
  current,
  hrefOf,
  only,
}: {
  readonly connections: ConnectionsView;
  readonly texts: Texts;
  readonly current?: string;
  readonly hrefOf: (entry?: string) => string;
  /** Only the connections of this package, from the address (`connectionPresetOf(search)?.package`). */
  readonly only?: string | undefined;
}) {
  const t = texts.t;
  const { answer, failed } = connections;
  const [query, setQuery] = useState("");
  const [filter, setFilter] = useState<"all" | ConnectionGroup>("all");
  const packages = answer?.packages ?? [];
  // A package that is gone (an old link) or has no connection yet filters nothing.
  const one = packages.find((p) => p.id === only && p.instances.length > 0);
  const rows = useMemo(
    () =>
      (answer?.packages ?? [])
        .filter((p) => !one || p.id === one.id)
        .flatMap((p) => p.instances.map((i) => ({ p, i })))
        .sort((a, b) => a.i.name.localeCompare(b.i.name, texts.language, { numeric: true })),
    [answer, one, texts.language],
  );
  const count = (group: ConnectionGroup) => rows.filter((r) => groupOf(r.i.state) === group).length;
  const counts = { todo: count("todo"), works: count("works"), disabled: count("disabled") };
  // Only what is there can be picked; a filter that ran empty shows everything again.
  const picks = (["todo", "disabled"] as const).filter(
    (g) => counts[g] > 0 && counts[g] < rows.length,
  );
  const chosen = picks.find((g) => g === filter) ?? "all";
  // The search finds names and short names of connections and the names of their packages.
  const found = searchList(
    rows.filter((r) => chosen === "all" || groupOf(r.i.state) === chosen),
    ({ p, i }) => [
      { where: "", text: i.name, title: true },
      { where: "", text: `@${i.id} ${p.id} ${p.name} ${p.de?.name ?? ""}` },
    ],
    query,
  );
  const keep = one ? connectionPresetQuery({ package: one.id }) : "";
  return (
    <div className="ba-pk-list">
      <ListHead
        title={t("workbench.connections.title")}
        action={
          packages.some((p) => allowsMany(p) || p.instances.length === 0) ? (
            <a
              className="ba-button ba-button--create ba-button--small"
              href={hrefOf(NEW_CONNECTION) + keep}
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
      {packages.length > 0 && packages.every((p) => p.instances.length === 0) && (
        <p className="ba-pk__quiet">{t("workbench.connections.none-yet")}</p>
      )}
      {one && (
        <p className="ba-pk__quiet ba-pk-only">
          {t("workbench.connections.only", { package: packageName(one, texts) })}{" "}
          <a href={hrefOf()}>{t("workbench.connections.only.all")}</a>
        </p>
      )}
      {rows.length > 0 && (
        <div className="ba-pk-find">
          <SearchField
            label={t("workbench.connections.search")}
            clearText={t("workbench.search.clear")}
            value={query}
            onChange={setQuery}
          />
          {picks.length > 0 && (
            <Segments
              className="ba-pk-filter"
              label={t("workbench.connections.filter")}
              value={chosen}
              onChange={setFilter}
              choices={[
                {
                  value: "all",
                  label: `${t("workbench.connections.filter.all")} ${String(rows.length)}`,
                },
                ...picks.map((g) => ({
                  value: g,
                  label: `${t(`workbench.connections.group.${g}`)} ${String(counts[g])}`,
                })),
              ]}
            />
          )}
        </div>
      )}
      {rows.length > 0 && found.length === 0 && (
        <p className="ba-pk__quiet">{t("workbench.connections.none-found")}</p>
      )}
      {CONNECTION_GROUPS.map((group) => {
        const hits = found.filter((h) => groupOf(h.item.i.state) === group);
        if (hits.length === 0) return null;
        const name = t(`workbench.connections.group.${group}`);
        return (
          <section key={group} aria-label={name} className={`ba-pk-state ba-pk-state--${group}`}>
            <SectionTitle>{`${name} · ${String(hits.length)}`}</SectionTitle>
            <EntryList label={name}>
              {hits.map(({ item: { p, i }, title }) => {
                const entry = connectionEntry(p.id, i.id);
                const own = one || i.name === packageName(p, texts) ? "" : packageName(p, texts);
                const why = group === "todo" && i.state ? connectionReason(i.state, texts) : "";
                return (
                  <ListEntry
                    key={entry}
                    title={<Marked parts={title} text={i.name} />}
                    tag={<ConnectionMark state={i.state} texts={texts} inList />}
                    {...(own || why
                      ? {
                          sub: (
                            <>
                              {own}
                              {own && why && " · "}
                              {why && (
                                <span className={`ba-pk-why ba-pk-why--${i.state?.kind ?? ""}`}>
                                  {why}
                                </span>
                              )}
                            </>
                          ),
                        }
                      : {})}
                    current={entry === current}
                    href={hrefOf(entry) + keep}
                  />
                );
              })}
            </EntryList>
          </section>
        );
      })}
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
  tools,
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
  /** The tools (`useTools`), to try out those of the connection; without them the section is missing. */
  readonly tools?: ToolsView;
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
      {...(tools ? { tools } : {})}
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
  // The list may arrive after the form: the first package that allows several until one is picked.
  const pkg = picked || (packages.find(allowsMany) ?? packages[0])?.id || "";
  // A preset may name a package that is not installed.
  const missing =
    !!preset && !!connections.answer && !packages.some((p) => p.id === preset.package);
  // A package with one connection that is there already: open that one instead (with the preset's values).
  const one = packages.find((p) => p.id === pkg && !allowsMany(p) && p.instances.length > 0);
  const openOne = () => {
    if (!one?.instances[0]) return;
    const entry = connectionEntry(one.id, one.instances[0].id);
    if (preset?.values && one.id === preset.package) waiting.set(entry, preset.values);
    go(hrefOf(entry));
  };
  // From a finding (#312): the package's only connection opens right away, without a click on "Open connection".
  const opened = useRef(false);
  useEffect(() => {
    if (opened.current || !preset || !one?.instances[0] || one.id !== preset.package) return;
    opened.current = true;
    openOne();
  });
  // Untouched, the name follows the package and the host the preset brings (#332): "Ablago @ nas.local:8080".
  const [typed, setName] = useState<string | null>(preset?.name ?? null);
  const chosen = packages.find((p) => p.id === pkg);
  const name =
    typed ??
    (chosen
      ? suggestedConnectionName(
          packageName(chosen, texts),
          preset && chosen.id === preset.package ? preset.values : undefined,
          // A first connection that was never set up is replaced by the new one: its name is free.
          chosen.instances
            .filter((i) => !(chosen.instances.length === 1 && i.id === "default" && !i.state?.at))
            .map((i) => i.name),
        )
      : "");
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
      {preset?.values && !missing && !one && (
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
        {one ? (
          <Notice tone="info">
            {t("workbench.connections.one", { package: packageName(one, texts) })}{" "}
            <Button small onClick={openOne}>
              {t("workbench.connections.open")}
            </Button>
          </Notice>
        ) : (
          <>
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
          </>
        )}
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
  tools,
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
  readonly tools?: ToolsView;
  readonly go: (href: string) => void;
}) {
  const t = texts.t;
  // Values of a finding wait here as an unsaved draft, once (see `waiting`).
  const [draft, setDraft] = useState<Draft | null>(() => {
    const entry = connectionEntry(pkg.id, instance.id);
    const values = waiting.get(entry);
    waiting.delete(entry);
    return values ?? null;
  });
  const [name, setName] = useState(instance.name);
  useUnsavedSettings(draft !== null || name.trim() !== instance.name, texts);
  const [asking, setAsking] = useState(false);
  // Sections that fold like on Users (#331); the help starts folded.
  const sections = useSections(
    tools ? CONNECTION_KEYS : CONNECTION_KEYS.filter((k) => k !== "try"),
    ["name", "settings", "calls", "try", "remove"],
  );
  // Counts emptied settings, so the form loads them anew.
  const [cleared, setCleared] = useState(0);
  const [busy, setBusy] = useState<string | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const [item, setItem] = useState<PackageItemAnswer | null>(null);
  const base = `/item/${encodeURIComponent(pkg.id)}/instances/${instance.id}`;
  const { call } = view;
  const loadItem = useCallback(
    () =>
      call<PackageItemAnswer>(`/item/${encodeURIComponent(pkg.id)}`).then(setItem, () =>
        setItem(null),
      ),
    [call, pkg.id],
  );
  useEffect(() => void loadItem(), [loadItem]);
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
  const many = allowsMany(pkg);
  // The last connection goes for good when the package needs settings (#657); else it is only emptied (#315).
  const keep = !pkg.needsSettings && (!many || pkg.instances.length === 1);
  // The calls of this connection; a package with one connection writes none with an instance. One removed before may
  // have had the same short name: its calls are not of this one.
  const calls = (item?.state?.history ?? [])
    .filter(
      (h) =>
        h.kind === "call" &&
        h.at >= instance.created &&
        (many ? h.instance === instance.id : !h.instance),
    )
    .slice(-20)
    .reverse();
  const guide = setUpGuide(item?.readme ?? null, texts.language);
  const names: Record<ConnectionKey, string> = {
    help: t("workbench.connections.help"),
    name: t("workbench.connections.name"),
    settings: t("workbench.packages.tab.settings"),
    calls: t("workbench.connections.calls"),
    try: t("workbench.tools.try"),
    remove: t("workbench.connections.remove"),
  };
  const last = calls[0];
  const disabled = instance.state?.kind === "disabled";
  const enable = (enabled: boolean) =>
    step(enabled ? "enable" : "disable", async () => {
      const at = many ? base : `/item/${encodeURIComponent(pkg.id)}`;
      await call(`${at}/${enabled ? "enable" : "disable"}`, { method: "POST" });
      await connections.reload();
    });
  const switchOn = () =>
    step("switch-on", async () => {
      await call(many ? `${base}/switch-on` : `/item/${encodeURIComponent(pkg.id)}/switch-on`, {
        method: "POST",
      });
      await connections.reload();
    });
  return (
    <div className="ba-pk-page ba-users-page">
      <PageHead
        title={instance.name}
        over={t("workbench.connections.over")}
        texts={texts}
        narrow={narrow}
      >
        <dl className="ba-users__facts ba-pk-facts">
          <div>
            <dt>{t("workbench.connections.package")}</dt>
            <dd>
              <a href={packageHref(pkg.id)}>{packageName(pkg, texts)}</a>
            </dd>
          </div>
          <div>
            <dt>{t("workbench.connections.state")}</dt>
            <dd>
              <ConnectionMark state={instance.state} texts={texts} />
            </dd>
          </div>
          {instance.state && (
            // Right beside its state (#653): back with one click, so no question first.
            <div>
              <Switch
                label={t("workbench.connections.active")}
                checked={!disabled && instance.state.kind !== "off"}
                onChange={(on) => (on && instance.state?.kind === "off" ? switchOn() : enable(on))}
                texts={switchTexts(texts.language)}
              />
            </div>
          )}
          <div>
            <dt>{t("workbench.connections.last-call")}</dt>
            <dd>{last ? new Date(last.at).toLocaleString(texts.language) : "–"}</dd>
          </div>
        </dl>
      </PageHead>
      <SectionJumps
        state={sections}
        names={names}
        label={t("workbench.connections.sections")}
        texts={{
          collapseAll: t("workbench.connections.collapse-all"),
          expandAll: t("workbench.connections.expand-all"),
        }}
      />
      {problem && <Notice tone="bad">{problem}</Notice>}
      {instance.state?.kind === "off" && (
        // Switched itself off after its device refused it again and again (#325): no tools until switched on.
        <Notice tone="bad">
          {connectionReason(instance.state, texts)}{" "}
          <Button small busy={busy === "switch-on"} onClick={() => void switchOn()}>
            {t("workbench.connections.switch-on")}
          </Button>
        </Notice>
      )}

      {disabled && instance.state && (
        // Disabled by a person for a while (#653): on purpose, so no fault, and the way back stands here.
        <Notice tone="info">{connectionReason(instance.state, texts)}</Notice>
      )}

      {/* Help first, folded (#331): the package's own steps, e.g. where a token comes from. */}
      <Section
        id="help"
        state={sections}
        title={names.help}
        summary={t(
          guide ? "workbench.connections.help.summary" : "workbench.connections.help.none",
        )}
      >
        {guide ? (
          <Markdown source={guide} headingLevel={3} withoutTitle className="ba-pk-doc" />
        ) : (
          <p className="ba-pk__quiet">{t("workbench.connections.help.none")}</p>
        )}
        <p>
          <a href={packageHref(pkg.id)}>
            {t("workbench.connections.help.package", { package: packageName(pkg, texts) })}
          </a>
        </p>
      </Section>

      <Section id="name" state={sections} title={names.name} summary={instance.name}>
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
            aria-label={names.name}
            value={name}
            maxLength={80}
            onChange={(e) => setName(e.target.value)}
          />
          <p className="ba-pk__quiet">{t("workbench.connections.name.unique")}</p>
          {many && (
            // The short name steps back (#332): it only matters in rules, tool names and the log.
            <p className="ba-pk__quiet">
              {t("workbench.connections.id", { id: `@${instance.id}` })}
            </p>
          )}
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
      </Section>

      <Section
        id="settings"
        state={sections}
        title={names.settings}
        summary={instance.state ? connectionReason(instance.state, texts) : ""}
      >
        <PackageSettingsTab
          key={cleared}
          view={view}
          texts={texts}
          id={pkg.id}
          // One connection: the package's own settings, the same as on its page.
          {...(many ? { instance: instance.id } : {})}
          // A save or a test changes the mark in the list, and a test is the last call.
          onChange={() => {
            void connections.reload();
            void loadItem();
          }}
          draft={draft}
          setDraft={setDraft}
          bare
          disabled={disabled}
        />
      </Section>

      <Section
        id="calls"
        state={sections}
        title={names.calls}
        summary={
          last
            ? t("workbench.connections.calls.summary", {
                count: calls.length,
                time: new Date(last.at).toLocaleString(texts.language),
              })
            : t("workbench.connections.calls.none")
        }
      >
        {calls.length === 0 ? (
          <p className="ba-pk__quiet">{t("workbench.connections.calls.none")}</p>
        ) : (
          <EntryList label={t("workbench.connections.calls")}>
            {calls.map((c) => (
              <ListEntry
                key={c.at}
                title={new Date(c.at).toLocaleString(texts.language)}
                sub={
                  c.error ??
                  (c.refused ? t("workbench.connections.refused.why") : `${c.ms ?? 0} ms`)
                }
                tag={
                  <Tag tone={!c.ok ? "bad" : c.refused ? "warn" : "good"} small>
                    {t(
                      !c.ok
                        ? "workbench.connections.failed-call"
                        : c.refused
                          ? "workbench.connections.refused"
                          : "workbench.connections.ok",
                    )}
                  </Tag>
                }
              />
            ))}
          </EntryList>
        )}
        <p className="ba-pk__quiet">
          {t("workbench.connections.rights", { path: pathOf(pkg, instance.id) })}
        </p>
      </Section>

      {tools && (
        <Section
          id="try"
          state={sections}
          title={names.try}
          summary={t("workbench.tools.try.summary")}
        >
          {instance.state && (disabled || instance.state.kind === "off") ? (
            <p className="ba-pk__quiet">{connectionReason(instance.state, texts)}</p>
          ) : (
            <ConnectionTools
              view={tools}
              texts={texts}
              system={pkg.id}
              {...(many ? { instance: instance.id } : {})}
              state={`${instance.name} ${instance.state?.kind ?? ""}`}
              onCalled={() => {
                void connections.reload();
                void loadItem();
              }}
            />
          )}
        </Section>
      )}

      <Section
        id="remove"
        state={sections}
        title={names.remove}
        summary={t(
          keep
            ? "workbench.connections.remove.summary-keep"
            : "workbench.connections.remove.summary",
        )}
      >
        {/* The last connection of a package that works without settings is emptied instead of removed (#315). */}
        {keep && <p className="ba-pk__quiet">{t("workbench.connections.remove.keep")}</p>}
        {!keep && pkg.instances.length === 1 && (
          <p className="ba-pk__quiet">{t("workbench.connections.remove.last")}</p>
        )}
        {!disabled && <p className="ba-pk__quiet">{t("workbench.connections.remove.disable")}</p>}
        {asking ? (
          <Notice tone="warn">
            {t(keep ? "workbench.connections.remove.clear" : "workbench.connections.remove.ask", {
              name: instance.name,
            })}{" "}
            <Button
              small
              kind="danger"
              busy={busy === "remove"}
              onClick={() =>
                void step("remove", async () => {
                  if (keep) {
                    await call(
                      many ? `${base}/settings` : `/item/${encodeURIComponent(pkg.id)}/settings`,
                      {
                        method: "DELETE",
                      },
                    );
                    setDraft(null);
                    setAsking(false);
                    setCleared((n) => n + 1);
                    await connections.reload();
                    return;
                  }
                  await call(base, { method: "DELETE" });
                  // What was entered goes with the connection: nothing to ask about on the way out.
                  setDraft(null);
                  setName(instance.name);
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
      </Section>
    </div>
  );
}
