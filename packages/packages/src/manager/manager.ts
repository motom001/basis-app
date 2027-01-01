/**
 * Install, update and remove packages: plan first (a preview with everything that needs a confirmation), then run.
 * Several packages in one step, with dependencies resolved; each package is applied all or nothing, and one failed
 * package does not stop the others (only the packages that depend on it are skipped).
 * From Ablago (motom001/dms), paths server/src/pakete/verwaltung/{planen*,plan,installieren,entfernen,uploads,
 * hochladen}.ts and mitkommt.ts (generic part; folder types, views, samples and conversions stay with Ablago and
 * come back through the `Contents` port).
 */
import { AsyncLocalStorage } from "node:async_hooks";
import { createHash, randomUUID } from "node:crypto";
import { isIP } from "node:net";
import { bundleBudget, isBundle, readBundle } from "../bundle.js";
import type { Catalogue, CatalogueVersion } from "../catalogue.js";
import { pinnedWithoutUpdate } from "../catalogue.js";
import type { Catalogues } from "../catalogues.js";
import { PackageError } from "../errors.js";
import { ARCHIVE_MAX, fetchBytes } from "../fetch.js";
import { mainPackage } from "../ids.js";
import { BUILT_IN_KINDS } from "../manifest.js";
import type {
  Actor,
  AppInfo,
  Blobs,
  ContentChange,
  ContentKind,
  Contents,
  Logger,
  PackageRef,
  RunnerApp,
  Store,
  Texts,
} from "../ports.js";
import {
  addonPublisher,
  incomingPublisher,
  otherPublisher,
  type OriginCheck,
  type PublisherContext,
} from "../publisher.js";
import type { Anchor } from "../registry/kinds.js";
import { defaultContentNames } from "../registry/build.js";
import {
  hasNetwork,
  needsConfirmation,
  publicAddresses,
  rightsPoints,
  type RightsPoint,
} from "../runner/code.js";
import { addressKind } from "../runner/addresses.js";
import { checkRange } from "../runner/ranges.js";
import type { PackageRunner, RunnableInstance } from "../runner/manager.js";
import {
  type CertificateInfo,
  namesCover,
  normalFingerprint,
  packageNetwork,
  probeCertificate,
} from "../runner/network.js";
import { pairingAddress, pairingAnswer, type PairingInfo } from "../runner/pairing.js";
import {
  checkSettings,
  checkValue,
  settingDefaults,
  type SettingField,
  type SettingProblem,
  type SettingValue,
} from "../runner/settings.js";
import { packageTexts } from "../texts.js";
import {
  appFits,
  byDependencies,
  compareVersions,
  type NewVersion,
  satisfies,
  type Origin,
} from "../versions.js";
import { ArchiveError, checkArchive, type CheckedPackage } from "./archive.js";
import type {
  HistoryEntry,
  InstalledPackage,
  InstallPlan,
  PlanItem,
  RemovePlan,
  RemoveItem,
  RunResult,
} from "./types.js";
import { updatesFor } from "./updates.js";

export const INSTALLED_KEY = "packages.installed";
export const HISTORY_KEY = "packages.history";
export const contentsKey = (id: string) => `packages.contents.${id}`;
/** Store key of an installed package's README, in English and German (#331), for its guide on the connection. */
export const readmeKey = (id: string) => `packages.readme.${id}`;

/** The README of an installed package; `de` when it brings README.de.md. */
export interface PackageReadme {
  readme: string;
  de?: string;
}
export const moduleKey = (id: string) => `packages.module.${id}`;
/** Lines of history kept over all packages. */
export const HISTORY_MAX = 2000;

/**
 * Languages of `wanted` that some text of the contents lacks. A text is an object with `en` and `de` (the
 * registry requires both); further languages stand beside them as `fr`, `pt-BR` … English and German never
 * count as missing.
 */
export function missingTextLanguages(
  contents: readonly unknown[],
  wanted: readonly string[],
): string[] {
  const asked = wanted.filter((l) => l !== "en" && l !== "de");
  if (!asked.length) return [];
  const missing = new Set<string>();
  const walk = (v: unknown, depth: number) => {
    if (depth > 12 || !v || typeof v !== "object") return;
    if (Array.isArray(v)) {
      for (const x of v) walk(x, depth + 1);
      return;
    }
    const o = v as Record<string, unknown>;
    if (typeof o.en === "string" && typeof o.de === "string") {
      for (const l of asked)
        if (typeof o[l] !== "string" || !(o[l] as string).trim()) missing.add(l);
      return;
    }
    for (const x of Object.values(o)) walk(x, depth + 1);
  };
  for (const c of contents) walk(c, 0);
  return asked.filter((l) => missing.has(l));
}
/** A plan stays valid this long; then it must be made again. */
export const PLAN_TTL_MS = 30 * 60_000;

export interface ManagerOptions {
  store: Store;
  blobs: Blobs;
  logger: Logger;
  app: AppInfo;
  catalogues: Catalogues;
  contents?: Contents;
  texts?: Texts;
  /** Events and rights the app offers package code. */
  runnerApp?: RunnerApp;
  /** Loads the packages with code after every change. */
  runner?: PackageRunner;
  /** Anchor points of the app's UI, for tours and tips. */
  anchors?: readonly Anchor[];
  /**
   * Languages people may choose in this installation (#62). The preview names those that tours and tips of a
   * package do not bring (`missingLanguages`); English and German are always there.
   */
  languages?: () => readonly string[] | Promise<readonly string[]>;
  /**
   * Runs one package's step in a transaction of the app's database, if it has one. Without it, a failed step is
   * rolled back by applying the earlier contents again.
   */
  transaction?: <T>(f: () => Promise<T>) => Promise<T>;
  /** Install, update and remove one after another, also over several instances of the app. */
  lock?: <T>(f: () => Promise<T>) => Promise<T>;
  /**
   * Seals secrets of package settings before they are stored (#176), e.g. with the server key. Without it, a
   * setting of type secret cannot be saved.
   */
  secrets?: { seal(plain: string): string; unseal(sealed: string): string };
  /**
   * Networks the app knows (#403), offered under every setting of type `ranges` to pick with one tap: its own
   * networks, those other packages name. Only private ranges are offered, written plainly, at most `NETWORKS_MAX`.
   */
  networks?: (
    id: string,
    instance: string,
  ) => readonly KnownNetwork[] | Promise<readonly KnownNetwork[]>;
  /** For tests: what the certificate check of a service address sees (#193). */
  probe?: (url: string, authorities?: string) => Promise<CertificateInfo>;
  /** For tests. */
  fetch?: (url: string, max: number) => Promise<Uint8Array>;
  now?: () => number;
}

/** The instance every package has from its installation on (ADR 0004); its settings keep the key of #176. */
export const DEFAULT_INSTANCE = "default";
/** At most this many instances per package (ADR 0004). */
export const INSTANCES_MAX = 50;
/** Short name of an instance: fixed once given, a segment of the rights path `<package>.@<instance>.<tool>`. */
export const INSTANCE_ID = /^[a-z][a-z0-9_]{0,39}$/;

/** Store key of the settings of a package's instance (#176, ADR 0004). */
export const settingsKey = (id: string, instance: string = DEFAULT_INSTANCE) =>
  instance === DEFAULT_INSTANCE ? `packages.settings.${id}` : `packages.settings.${id}/${instance}`;
/** Store key of the instances of a package (ADR 0004); absent: only the default instance. */
export const instancesKey = (id: string) => `packages.instances.${id}`;

/** One instance of an installed package (ADR 0004): one device, one connection, its own settings. */
export interface PackageInstance {
  /** Short name, made from the first name, never changed. */
  id: string;
  name: string;
  created: string;
  by: string;
  /** An instance of a user (#396, `code.instances: user`): only this user sees and edits it. */
  owner?: string;
  /**
   * Disabled by a person for a while (#653), since when and by whom: it keeps its settings, but offers no tools
   * and nothing reaches its device. An app that connects by itself with the settings of a package without code
   * leaves such an instance alone too; `onSettings` tells it of the change.
   */
  disabled?: { at: string; by: string };
}

/** Short name of a user's instance (#396): from the user id, so no user name lands in rights paths or logs. */
export const userInstanceId = (user: string) =>
  `u_${createHash("sha256").update(user).digest("hex").slice(0, 16)}`;

/** Store key of the hosts the admin allows in the home network for users' addresses of a package (#396). */
export const homeHostsKey = (id: string) => `packages.homeHosts.${id}`;
/** At most so many such hosts per package. */
export const HOME_HOSTS_MAX = 20;
const HOST =
  /^(?=.{1,253}$)[a-z0-9](?:[a-z0-9-]{0,62}[a-z0-9])?(?:\.[a-z0-9](?:[a-z0-9-]{0,62}[a-z0-9])?)*$/u;

/** A user connected to a package (#396), as the admin sees it: never values or addresses. */
export interface ConnectedUser {
  user: string;
  instance: string;
  since: string;
  saved: string | null;
}

/** Does every user get an instance of their own (#396)? */
export const perUser = (p: Pick<InstalledPackage, "code">) => p.code?.instances === "user";

/** May the package have several instances? */
export const allowsInstances = (p: Pick<InstalledPackage, "code" | "instances">) =>
  p.code?.instances === "many" || p.instances === "many";

/** Does the package need settings before it can do anything: a required one without a default? */
export const needsSettings = (p: Pick<InstalledPackage, "code" | "settings">): boolean => {
  const fields = p.code?.settings ?? p.settings ?? [];
  const values = settingDefaults(fields);
  return fields.some((f) => f.required && (values[f.key] === undefined || values[f.key] === ""));
};

/** Without `_` at the start and the end (a loop: a regular expression here could run slow on long input). */
function trimUnderscores(s: string): string {
  let a = 0;
  let b = s.length;
  while (a < b && s[a] === "_") a++;
  while (b > a && s[b - 1] === "_") b--;
  return s.slice(a, b);
}

/** Short name from a name: lower case, a–z, 0–9 and _, starting with a letter, at most 40 characters. */
export function instanceIdOf(name: string): string {
  const s = trimUnderscores(
    name
      .slice(0, 200)
      .toLowerCase()
      .replace(/ß/gu, "ss")
      .normalize("NFKD")
      .replace(/[\u0300-\u036f]/gu, "")
      .replace(/[^a-z0-9]+/gu, "_"),
  ).slice(0, 40);
  return /^[a-z]/u.test(s) ? s : trimUnderscores(`i_${s}`.slice(0, 40));
}

interface StoredSettings {
  values: Record<string, SettingValue>;
  saved: string;
  by: string;
  /** Confirmed certificates of HTTPS service addresses (#193): setting key → SHA-256 fingerprint. */
  pins?: Record<string, string>;
}

/** A network the app knows (#403), offered under a setting of type `ranges`. */
export interface KnownNetwork {
  /** The range, like 192.168.178.0/24. */
  range: string;
  /** Where it comes from, like "Home network" or "Omada: IoT". */
  label: string;
  labelDe?: string;
}

/** At most this many known networks are offered under a setting. */
export const NETWORKS_MAX = 30;

/** The settings of a package as the Settings tab shows them (#176): secrets only as "set". */
export interface PackageSettings {
  fields: SettingField[];
  values: Record<string, SettingValue>;
  /** Keys of secrets that have a stored value; their values never leave the server. */
  secretsSet: string[];
  saved: string | null;
  by: string | null;
  /** Confirmed certificates of HTTPS service addresses (#193): setting key → SHA-256 fingerprint. */
  pins: Record<string, string>;
  /** Networks the app knows (#403), only when a field has the type `ranges`. */
  networks?: KnownNetwork[];
  /** The key can be fetched by pressing a button on the device (#563). */
  pairing?: PairingInfo;
}

/** The device at an address, before pairing (#563): its certificate checked, nothing sent. */
export interface PairingDevice {
  /** The address as it will be saved. */
  address: string;
  /** The number (common name) in its certificate; null without one (`http://`). */
  device: string | null;
  fingerprint: string | null;
  /** Signed by an authority of the maker, or else by a public one: counts without a question. */
  verified: boolean;
  /** Its certificate must be confirmed by a person: nobody signed it, and it is not in the list of trusted ones. */
  confirm: boolean;
}

/** `waiting`: the button was not pressed yet. */
export type PairingResult =
  { paired: false; waiting: true } | { paired: true; settings: PackageSettings };

/** Store key of the list of trusted certificates (#277). */
export const CERTIFICATES_KEY = "packages.certificates";

/**
 * A certificate the admin trusts (#277): it counts at every confirmed HTTPS address whose host one of its names
 * covers, without a new question, and at the addresses where it is pinned.
 */
export interface TrustedCertificate {
  fingerprint: string;
  subject: string;
  issuer: string;
  /** Host names it covers, as the certificate names them (`*.home.example`). */
  names: string[];
  validFrom: string;
  validTo: string;
  selfSigned: boolean;
  /** Since when, and who trusted it. */
  at: string;
  by: string;
}

/** Where a trusted certificate counts (#277): a saved HTTPS address of a package's instance. */
export interface CertificateUse {
  package: string;
  name: string;
  de?: { name: string };
  instance: string;
  instanceName: string;
  setting: string;
  address: string;
  /** Pinned at this address (#193), not only named by the certificate. */
  pinned: boolean;
}

/**
 * One line of the list of trusted certificates (#277). A pin of an earlier version that is not in the list yet
 * comes with its fingerprint only (`listed: false`) until its address is checked once.
 */
export type TrustedCertificateEntry =
  | (TrustedCertificate & { listed: true; usedBy: CertificateUse[] })
  | { fingerprint: string; listed: false; usedBy: CertificateUse[] };

/** The certificate of a service address as the admin checks it (#193), and whether it is the confirmed one. */
export interface AddressCertificate extends CertificateInfo {
  address: string;
  pinned: string | null;
  /** Pinned here, or in the list of trusted certificates and naming this host (#277). */
  matches: boolean;
  /** In the list of trusted certificates (#277), whether or not it names this host. */
  listed: boolean;
  /** Its names cover the host of the address (#277). */
  covers: boolean;
}

/** What to install: a package of a catalogue (newest fitting version unless named). */
export interface InstallRequest {
  id: string;
  version?: string;
  /** Catalogue address; default: the official catalogue. */
  source?: string;
}

/** Confirmations the person gave in the preview. */
export interface Confirmations {
  origin?: boolean;
  rights?: boolean;
  publisher?: boolean;
}

interface Prepared {
  item: PlanItem;
  pkg: CheckedPackage;
}

interface StoredPlan {
  plan: InstallPlan | RemovePlan;
  prepared: Prepared[];
  until: number;
}

const who = (a: Actor) => a.name ?? a.id;
const sha256 = (b: Uint8Array) => createHash("sha256").update(b).digest("hex");

export class PackageManager {
  private readonly t: Texts;
  /** The texts of the request being answered (`speaking`), else the manager's own. */
  private readonly speech = new AsyncLocalStorage<Texts>();
  private readonly plans = new Map<string, StoredPlan>();
  private queue: Promise<unknown> = Promise.resolve();

  constructor(private readonly o: ManagerOptions) {
    const own = o.texts ?? packageTexts();
    this.t = (key, values) => (this.speech.getStore() ?? own)(key, values);
    o.runner?.useSettings((id, instance) => this.settingValues(id, instance));
  }

  /**
   * Answers in the language of the person asking (#261): previews, problems and results that `fn` makes are
   * phrased in `language`. An app that brought its own `texts` keeps them; they decide the language themselves.
   */
  speaking<T>(language: string, fn: () => Promise<T>): Promise<T> {
    if (this.o.texts) return fn();
    return this.speech.run(packageTexts(language), fn);
  }

  private now() {
    return this.o.now?.() ?? Date.now();
  }

  private iso() {
    return new Date(this.now()).toISOString();
  }

  private fail(
    status: number,
    key: string,
    values: Record<string, string | number> = {},
    details?: Record<string, unknown>,
  ): never {
    throw new PackageError(status, this.t(key, values), details);
  }

  private get publisherContext(): PublisherContext {
    return { appPublisher: this.o.app.publisher, officialUrl: this.o.app.catalogueUrl };
  }

  private kinds(): ContentKind[] {
    const own = [...(this.o.contents?.kinds() ?? [])];
    for (const k of BUILT_IN_KINDS)
      if (!own.some((x) => x.kind === k)) own.push({ kind: k, label: `kind.${k}` });
    return own;
  }

  /** Installed packages, by id. */
  async installed(): Promise<InstalledPackage[]> {
    return Object.values(
      (await this.o.store.get<Record<string, InstalledPackage>>(INSTALLED_KEY)) ?? {},
    ).sort((a, b) => a.name.localeCompare(b.name));
  }

  /**
   * Newer versions of the installed packages in catalogues just fetched (#56): the same rule as the search for new
   * versions (the catalogue a package came from, fitting this app, not pinned), so "Fetch catalogue" shows them too.
   */
  async newerIn(
    catalogues: ReadonlyArray<{ url: string; catalogue: Catalogue | null }>,
  ): Promise<NewVersion[]> {
    return updatesFor(await this.installed(), catalogues, this.o.app.version);
  }

  private async installedMap(): Promise<Record<string, InstalledPackage>> {
    return (await this.o.store.get<Record<string, InstalledPackage>>(INSTALLED_KEY)) ?? {};
  }

  /** The installed contents of one package, by kind (the app reads tours, tips and its own kinds here). */
  async contents(id: string): Promise<Record<string, unknown>> {
    return (await this.o.store.get<Record<string, unknown>>(contentsKey(id))) ?? {};
  }

  /**
   * The settings of an instance. A user's instance (#396) is only found with its owner: the admin's paths name none,
   * so they never see or change it.
   */
  private async settingsOf(id: string, instance: string, owner?: string) {
    const p = (await this.installedMap())[id];
    if (!p) this.fail(404, "settings.notInstalled", { id });
    const found = (await this.instancesOf(p)).find((i) => i.id === instance);
    if (!found || (found.owner ?? undefined) !== owner)
      this.fail(404, "instances.unknown", { instance });
    const stored = await this.o.store.get<StoredSettings>(settingsKey(id, instance));
    return { p, fields: p.code?.settings ?? p.settings ?? [], stored };
  }

  private async instancesOf(p: InstalledPackage): Promise<PackageInstance[]> {
    const stored = await this.o.store.get<PackageInstance[]>(instancesKey(p.id));
    // Instances of users (#396): only those who connected, no default one.
    if (perUser(p)) return stored ?? [];
    return stored?.length
      ? stored
      : [{ id: DEFAULT_INSTANCE, name: p.de?.name ?? p.name, created: p.installed, by: p.by }];
  }

  /** Was the default instance never touched: no settings saved, no name given, no other instance added? */
  private async untouched(p: InstalledPackage): Promise<boolean> {
    return (
      !(await this.o.store.get<PackageInstance[]>(instancesKey(p.id)))?.length &&
      !(await this.o.store.get<StoredSettings>(settingsKey(p.id)))
    );
  }

  /**
   * The instances that count as connections (#657): a package that needs settings has none until a person adds one or
   * saves settings. One that works without settings keeps its default instance.
   */
  private async connectionsOf(p: InstalledPackage): Promise<PackageInstance[]> {
    if (!perUser(p) && needsSettings(p) && (await this.untouched(p))) return [];
    return this.instancesOf(p);
  }

  /**
   * The instances of an installed package (ADR 0004); none while a package that needs settings has no connection
   * (#657). Instances of users (#396) are not listed: see `connectedUsers`.
   */
  async instances(id: string): Promise<PackageInstance[]> {
    const p = (await this.installedMap())[id];
    if (!p) this.fail(404, "settings.notInstalled", { id });
    return (await this.connectionsOf(p)).filter((i) => !i.owner);
  }

  /** The name is what people tell connections apart by (#332): one per package, whatever the case. */
  private uniqueName(others: readonly PackageInstance[], name: string): void {
    const key = name.toLocaleLowerCase();
    if (others.some((i) => i.name.toLocaleLowerCase() === key))
      this.fail(409, "instances.nameTaken", { name });
  }

  private instanceName(name: string): string {
    const n = typeof name === "string" ? name.trim() : "";
    if (!n || n.length > 80) this.fail(422, "instances.name");
    return n;
  }

  /**
   * Adds an instance to a package that allows several (ADR 0004). Its short name comes from the name and never
   * changes; a taken one gets a number. Its settings start empty (defaults). A line in the history. A first
   * instance that was never saved is replaced, so no unset one stays next to the instance in use (#296). A package
   * that allows one gets its only instance this way while it has none (#657).
   */
  async addInstance(id: string, name: string, by: Actor): Promise<PackageInstance> {
    const p = (await this.installedMap())[id];
    if (!p) this.fail(404, "settings.notInstalled", { id });
    const many = allowsInstances(p);
    const shown = (await this.connectionsOf(p)).length > 0;
    if (!many && (shown || perUser(p))) this.fail(409, "instances.one", { id });
    const n = this.instanceName(name);
    const unset = await this.untouched(p);
    const list = unset ? [] : await this.instancesOf(p);
    this.uniqueName(list, n);
    if (list.length >= INSTANCES_MAX) this.fail(409, "instances.max", { max: INSTANCES_MAX });
    const base = many ? instanceIdOf(n) || "instance" : DEFAULT_INSTANCE;
    let instanceId = base;
    for (let k = 2; list.some((i) => i.id === instanceId); k++)
      instanceId = `${base.slice(0, 36)}_${k}`;
    const instance: PackageInstance = { id: instanceId, name: n, created: this.iso(), by: who(by) };
    await this.o.store.set<PackageInstance[]>(instancesKey(id), [...list, instance]);
    if (unset && shown) await this.noteInstance(p, DEFAULT_INSTANCE, "removed", by);
    await this.noteInstance(p, instanceId, "added", by);
    if (unset) {
      await this.loadRunner();
      for (const listener of this.settingsListeners) listener(id);
    }
    return instance;
  }

  /** Gives an instance another name; its short name stays (ADR 0004). */
  async renameInstance(
    id: string,
    instance: string,
    name: string,
    by: Actor,
  ): Promise<PackageInstance> {
    const p = (await this.installedMap())[id];
    if (!p) this.fail(404, "settings.notInstalled", { id });
    const n = this.instanceName(name);
    const list = await this.connectionsOf(p);
    const at = list.findIndex((i) => i.id === instance && !i.owner);
    if (at < 0) this.fail(404, "instances.unknown", { instance });
    this.uniqueName(
      list.filter((i) => i.id !== instance),
      n,
    );
    const next = { ...list[at]!, name: n };
    await this.o.store.set<PackageInstance[]>(
      instancesKey(id),
      list.map((i, k) => (k === at ? next : i)),
    );
    await this.noteInstance(p, instance, "renamed", by);
    return next;
  }

  /**
   * Removes an instance with its settings and sealed secrets (ADR 0004), the last one too when the package needs
   * settings (#657): it stays installed without a connection. The last one of a package that works without settings
   * stays. A line in the history.
   */
  async removeInstance(id: string, instance: string, by: Actor): Promise<PackageInstance[]> {
    const p = (await this.installedMap())[id];
    if (!p) this.fail(404, "settings.notInstalled", { id });
    const list = await this.connectionsOf(p);
    if (!list.some((i) => i.id === instance && !i.owner))
      this.fail(404, "instances.unknown", { instance });
    if (list.length === 1 && !needsSettings(p)) this.fail(409, "instances.last");
    const rest = list.filter((i) => i.id !== instance);
    await this.o.store.set(instancesKey(id), rest.length ? rest : undefined);
    await this.o.store.set(settingsKey(id, instance), undefined);
    await this.noteInstance(p, instance, "removed", by);
    await this.loadRunner();
    for (const listener of this.settingsListeners) listener(id);
    return rest;
  }

  /**
   * Disables an instance for a while, or enables it again (#653). Its settings, sealed secrets, name and the rules that
   * name it stay. While it is disabled, the runner offers no tools of it and calls nothing. A line in the history.
   */
  async enableInstance(
    id: string,
    instance: string,
    enabled: boolean,
    by: Actor,
  ): Promise<PackageInstance> {
    const p = (await this.installedMap())[id];
    if (!p) this.fail(404, "settings.notInstalled", { id });
    const list = await this.connectionsOf(p);
    const before = list.find((i) => i.id === instance && !i.owner);
    if (!before) this.fail(404, "instances.unknown", { instance });
    if (enabled === !before.disabled) return before;
    const { disabled: _disabled, ...rest } = before;
    const next: PackageInstance = enabled
      ? rest
      : { ...rest, disabled: { at: this.iso(), by: who(by) } };
    await this.o.store.set<PackageInstance[]>(
      instancesKey(id),
      list.map((i) => (i.id === instance ? next : i)),
    );
    await this.noteInstance(p, instance, enabled ? "enabled" : "disabled", by);
    await this.loadRunner();
    for (const listener of this.settingsListeners) listener(id);
    return next;
  }

  private async noteInstance(
    p: InstalledPackage,
    instance: string,
    step: NonNullable<HistoryEntry["step"]>,
    by: Actor,
  ) {
    await this.note({
      at: this.iso(),
      id: p.id,
      name: p.name,
      action: "instance",
      instance,
      step,
      from: null,
      to: null,
      by: who(by),
    });
    this.o.logger.info(
      "Package instance changed",
      {
        package: p.id,
        instance,
        step,
        by: who(by),
      },
      "workbench.log.line.instance-changed",
    );
  }

  private readonly settingsListeners = new Set<(id: string) => void>();

  /**
   * Called after the settings of a package were saved (#223) or one of its instances was removed, disabled or
   * enabled (#653), e.g. for an app that reads the settings of a package
   * without code and connects with them. Returns how to stop listening.
   */
  onSettings(listener: (id: string) => void): () => void {
    this.settingsListeners.add(listener);
    return () => this.settingsListeners.delete(listener);
  }

  /** The settings of an installed package (#176): fields, values (defaults until saved), which secrets are set. */
  async settings(id: string, instance: string = DEFAULT_INSTANCE): Promise<PackageSettings> {
    return this.settingsFor(id, instance);
  }

  private async settingsFor(
    id: string,
    instance: string,
    owner?: string,
  ): Promise<PackageSettings> {
    const { p, fields, stored } = await this.settingsOf(id, instance, owner);
    const pairing = p.code?.pairing;
    const values = stored ? { ...stored.values } : settingDefaults(fields);
    const secretsSet: string[] = [];
    for (const f of fields)
      if (f.type === "secret" && f.key in values) {
        delete values[f.key];
        secretsSet.push(f.key);
      }
    const networks = fields.some((f) => f.type === "ranges")
      ? await this.knownNetworks(id, instance)
      : [];
    return {
      fields,
      values,
      secretsSet,
      saved: stored?.saved ?? null,
      by: stored?.by ?? null,
      pins: { ...stored?.pins },
      ...(networks.length ? { networks } : {}),
      ...(pairing
        ? {
            pairing: {
              address: pairing.address,
              key: pairing.key,
              press: pairing.press,
              ...(pairing.pressDe ? { pressDe: pairing.pressDe } : {}),
              ...(pairing.device ? { device: pairing.device } : {}),
              ...(pairing.deviceDe ? { deviceDe: pairing.deviceDe } : {}),
            },
          }
        : {}),
    };
  }

  /** The networks of `networks` that may be offered: private, written plainly, each once (#403). */
  private async knownNetworks(id: string, instance: string): Promise<KnownNetwork[]> {
    if (!this.o.networks) return [];
    let given: readonly KnownNetwork[];
    try {
      given = await this.o.networks(id, instance);
    } catch (e) {
      this.o.logger.warn(
        "Known networks not read",
        { package: id, error: String(e) },
        "workbench.log.line.networks-unread",
      );
      return [];
    }
    const out = new Map<string, KnownNetwork>();
    for (const n of given) {
      const r = checkRange(String(n?.range ?? ""));
      if (!r.ok || out.has(r.cidr) || out.size >= NETWORKS_MAX) continue;
      const label = String(n.label ?? "").slice(0, 80);
      const labelDe = typeof n.labelDe === "string" ? n.labelDe.slice(0, 80) : "";
      out.set(r.cidr, { range: r.cidr, label, ...(labelDe ? { labelDe } : {}) });
    }
    return [...out.values()];
  }

  /**
   * Checks and stores the settings of a package (#176). An empty secret keeps the stored one. Problems come back
   * as a 422 with `details.fields` (key → message); a change is a line in the history, never with values.
   */
  async saveSettings(
    id: string,
    input: Readonly<Record<string, unknown>>,
    by: Actor,
    instance: string = DEFAULT_INSTANCE,
  ): Promise<PackageSettings> {
    return this.writeSettings(id, input, by, instance);
  }

  private async writeSettings(
    id: string,
    input: Readonly<Record<string, unknown>>,
    by: Actor,
    instance: string,
    owner?: string,
  ): Promise<PackageSettings> {
    const { p, fields, stored } = await this.settingsOf(id, instance, owner);
    const checked = checkSettings(fields, input, stored?.values ?? {});
    if (owner) await this.checkPublic(id, fields, checked);
    const problems = Object.entries(checked.problems);
    if (problems.length)
      this.fail(
        422,
        "settings.invalid",
        {},
        {
          fields: Object.fromEntries(problems.map(([k, x]) => [k, this.t(x.key, x.values)])),
        },
      );
    const values = { ...checked.values };
    for (const f of fields) {
      const v = values[f.key];
      if (f.type !== "secret" || typeof v !== "string" || v === stored?.values[f.key]) continue;
      if (!this.o.secrets) this.fail(501, "settings.noSecrets");
      values[f.key] = this.o.secrets.seal(v);
    }
    // A pin belongs to its address: a changed address needs its certificate confirmed again (#193).
    const pins: Record<string, string> = {};
    for (const [key, fp] of Object.entries(stored?.pins ?? {}))
      if (values[key] === stored?.values[key]) pins[key] = fp;
    await this.o.store.set<StoredSettings>(settingsKey(id, instance), {
      values,
      saved: this.iso(),
      by: who(by),
      ...(Object.keys(pins).length ? { pins } : {}),
    });
    await this.note({
      at: this.iso(),
      id,
      name: p.name,
      action: "settings",
      ...(instance === DEFAULT_INSTANCE ? {} : { instance }),
      from: null,
      to: null,
      by: who(by),
    });
    await this.loadRunner();
    for (const listener of this.settingsListeners) listener(id);
    this.o.logger.info(
      "Package settings saved",
      {
        package: id,
        instance,
        keys: Object.keys(values).join(","),
        by: who(by),
      },
      "workbench.log.line.package-settings-saved",
    );
    return this.settingsFor(id, instance, owner);
  }

  /**
   * Forgets the saved settings of a package or instance with its sealed secrets and pins (#315): the way to remove
   * a package's only connection, or the last of several, without removing the package. A line in the history.
   */
  async clearSettings(
    id: string,
    by: Actor,
    instance: string = DEFAULT_INSTANCE,
  ): Promise<PackageSettings> {
    const { p } = await this.settingsOf(id, instance);
    await this.o.store.set(settingsKey(id, instance), undefined);
    await this.note({
      at: this.iso(),
      id,
      name: p.name,
      action: "settings",
      ...(instance === DEFAULT_INSTANCE ? {} : { instance }),
      from: null,
      to: null,
      by: who(by),
    });
    await this.loadRunner();
    for (const listener of this.settingsListeners) listener(id);
    this.o.logger.info(
      "Package settings cleared",
      { package: id, instance, by: who(by) },
      "workbench.log.line.package-settings-cleared",
    );
    return this.settings(id, instance);
  }

  /**
   * The settings of a user's own instance of a package with `code.instances: user` (#396): fields and values
   * (defaults while not connected), secrets only as "set". Only this user gets them; `connected` says whether they
   * saved once.
   */
  async userSettings(id: string, user: Actor): Promise<PackageSettings & { connected: boolean }> {
    const p = await this.perUserPackage(id);
    const mine = (await this.instancesOf(p)).find((i) => i.owner === user.id);
    if (!mine) {
      const fields = p.code?.settings ?? [];
      return {
        fields,
        values: settingDefaults(fields),
        secretsSet: [],
        saved: null,
        by: null,
        pins: {},
        connected: false,
      };
    }
    return { ...(await this.settingsFor(id, mine.id, user.id)), connected: true };
  }

  /**
   * Checks and stores the settings of a user's own instance (#396); the first save connects the user (adds the
   * instance). An address with `scope: public` must be `https://`; an IP address in the home network only when the
   * admin allowed it as a host. A line in the history, without values and without the user's name.
   */
  async saveUserSettings(
    id: string,
    input: Readonly<Record<string, unknown>>,
    user: Actor,
  ): Promise<PackageSettings & { connected: boolean }> {
    const p = await this.perUserPackage(id);
    const instance = userInstanceId(user.id);
    const list = await this.instancesOf(p);
    const added = !list.some((i) => i.id === instance);
    if (added) {
      // Checked before the instance is added, so a form that does not fit connects no one.
      const fields = p.code?.settings ?? [];
      const checked = checkSettings(fields, input);
      await this.checkPublic(id, fields, checked);
      if (Object.keys(checked.problems).length)
        this.fail(
          422,
          "settings.invalid",
          {},
          {
            fields: Object.fromEntries(
              Object.entries(checked.problems).map(([k, x]) => [k, this.t(x.key, x.values)]),
            ),
          },
        );
      await this.o.store.set<PackageInstance[]>(instancesKey(id), [
        ...list,
        { id: instance, name: instance, created: this.iso(), by: instance, owner: user.id },
      ]);
    }
    const settings = await this.writeSettings(id, input, { id: instance }, instance, user.id);
    if (added) await this.noteInstance(p, instance, "added", { id: instance });
    return { ...settings, connected: true };
  }

  /**
   * Disconnects a user from a package (#396): their instance goes with its settings and sealed secrets. The user
   * themselves, or the app when the user was deleted or may no longer use the package. Nothing happens for a user
   * who was not connected.
   */
  async disconnectUser(id: string, user: string): Promise<void> {
    const p = await this.perUserPackage(id);
    const instance = userInstanceId(user);
    const list = await this.instancesOf(p);
    if (!list.some((i) => i.id === instance && i.owner === user)) return;
    await this.o.store.set<PackageInstance[]>(
      instancesKey(id),
      list.filter((i) => i.id !== instance),
    );
    await this.o.store.set(settingsKey(id, instance), undefined);
    this.o.runner?.forget?.(id, instance);
    await this.noteInstance(p, instance, "removed", { id: instance });
    await this.loadRunner();
    for (const listener of this.settingsListeners) listener(id);
  }

  /** Who is connected to a package with `code.instances: user` (#396), for the admin: never values or addresses. */
  async connectedUsers(id: string): Promise<ConnectedUser[]> {
    const p = await this.perUserPackage(id);
    const out: ConnectedUser[] = [];
    for (const i of await this.instancesOf(p)) {
      if (!i.owner) continue;
      const stored = await this.o.store.get<StoredSettings>(settingsKey(id, i.id));
      out.push({ user: i.owner, instance: i.id, since: i.created, saved: stored?.saved ?? null });
    }
    return out;
  }

  /** The hosts the admin allows in the home network for the addresses users enter in a package (#396). */
  async homeHosts(id: string): Promise<string[]> {
    await this.perUserPackage(id);
    return (await this.o.store.get<string[]>(homeHostsKey(id))) ?? [];
  }

  /**
   * Sets the hosts users may enter although they are in the home network (#396), e.g. `nas.home.example` for a
   * calendar on the NAS: host names or IP addresses without scheme and port, at most {@link HOME_HOSTS_MAX}. Users
   * then send their credentials there; HTTPS with a certificate a CA signed stays the rule. A line in the history.
   */
  async setHomeHosts(id: string, hosts: readonly string[], by: Actor): Promise<string[]> {
    const p = await this.perUserPackage(id);
    const list = [...new Set(hosts.map((h) => String(h).trim().toLowerCase()).filter(Boolean))];
    if (
      list.length > HOME_HOSTS_MAX ||
      list.some((h) => !HOST.test(h) && isIP(h.replace(/^\[|\]$/gu, "")) === 0)
    )
      this.fail(422, "homeHosts.invalid", { max: HOME_HOSTS_MAX });
    await this.o.store.set(homeHostsKey(id), list.length ? list : undefined);
    await this.note({
      at: this.iso(),
      id,
      name: p.name,
      action: "settings",
      from: null,
      to: null,
      by: who(by),
    });
    await this.loadRunner();
    this.o.logger.info(
      "Package home hosts saved",
      {
        package: id,
        count: list.length,
        by: who(by),
      },
      "workbench.log.line.home-hosts-saved",
    );
    return list;
  }

  private async perUserPackage(id: string): Promise<InstalledPackage> {
    const p = (await this.installedMap())[id];
    if (!p) this.fail(404, "settings.notInstalled", { id });
    if (!perUser(p)) this.fail(409, "instances.notPerUser", { id });
    return p;
  }

  /**
   * Addresses a user enters (#396): an IP address must be public unless the admin allowed it; a name is checked on
   * every connect (`checkingLookup`), so it cannot point at the home network later either.
   */
  private async checkPublic(
    id: string,
    fields: readonly SettingField[],
    checked: { values: Record<string, SettingValue>; problems: Record<string, SettingProblem> },
  ): Promise<void> {
    const allowed = new Set((await this.o.store.get<string[]>(homeHostsKey(id))) ?? []);
    for (const f of fields) {
      const v = checked.values[f.key];
      if (f.scope !== "public" || typeof v !== "string" || checked.problems[f.key]) continue;
      const host = new URL(v).hostname.replace(/^\[|\]$/gu, "").toLowerCase();
      if (isIP(host) !== 0 && addressKind(host) !== "public" && !allowed.has(host))
        checked.problems[f.key] = { key: "setting.publicOnly", values: { host } };
    }
  }

  /** The saved HTTPS address of an address setting, or a 404/422. */
  private async httpsAddress(id: string, key: string, instance: string) {
    const { p, fields, stored } = await this.settingsOf(id, instance);
    const field = fields.find((f) => f.key === key && f.type === "address");
    if (!field) this.fail(404, "settings.noAddress", { setting: key });
    const address = stored?.values[key];
    if (typeof address !== "string" || !address.startsWith("https://"))
      this.fail(422, "settings.notHttps", { setting: key });
    return { p, stored: stored!, address };
  }

  /**
   * Shows the certificate a saved HTTPS service address presents (#193), for the admin to confirm on first contact
   * or after a change; only the handshake, nothing is sent.
   */
  async certificate(
    id: string,
    key: string,
    instance: string = DEFAULT_INSTANCE,
  ): Promise<AddressCertificate> {
    const { stored, address } = await this.httpsAddress(id, key, instance);
    let info: CertificateInfo;
    try {
      info = await (this.o.probe ?? probeCertificate)(address);
    } catch (e) {
      this.fail(502, "settings.certificateUnreachable", {
        setting: key,
        error: (e as Error).message,
      });
    }
    const pinned = stored.pins?.[key] ?? null;
    const host = new URL(address).hostname;
    let entry = (await this.certificateList()).find((c) => c.fingerprint === info.fingerprint);
    // A pin of the time before the list (#193) joins it once its certificate is seen here (#277).
    if (!entry && pinned === info.fingerprint)
      entry = await this.listCertificate(info, { at: stored.saved, by: stored.by });
    const names = info.names ?? entry?.names ?? [];
    const covers = namesCover(names, host);
    return {
      ...info,
      names,
      address,
      pinned,
      matches: pinned === info.fingerprint || (!!entry && namesCover(entry.names, host)),
      listed: !!entry,
      covers,
    };
  }

  /**
   * Trusts exactly this certificate for a service address (#193), or none again (`null`). The fingerprint must be
   * the one the admin saw; the runner then accepts only that certificate there. It also joins the list of trusted
   * certificates (#277), and so counts at every other confirmed address it names. A line in the history.
   */
  async pinCertificate(
    id: string,
    key: string,
    fingerprint: string | null,
    by: Actor,
    instance: string = DEFAULT_INSTANCE,
  ): Promise<PackageSettings> {
    const { p, stored, address } = await this.httpsAddress(id, key, instance);
    const pins = { ...stored.pins };
    if (fingerprint === null) delete pins[key];
    else {
      const fp = normalFingerprint(fingerprint);
      if (!fp) this.fail(422, "settings.fingerprint", { setting: key });
      pins[key] = fp;
    }
    const { pins: _old, ...rest } = stored;
    await this.o.store.set<StoredSettings>(settingsKey(id, instance), {
      ...rest,
      ...(Object.keys(pins).length ? { pins } : {}),
    });
    const fp = pins[key];
    if (
      fingerprint !== null &&
      fp &&
      !(await this.certificateList()).some((c) => c.fingerprint === fp)
    ) {
      // The details come from the address once more; a certificate that changed in between is pinned, not listed.
      const info = await (this.o.probe ?? probeCertificate)(address).catch(() => null);
      if (info?.fingerprint === fp)
        await this.listCertificate(info, { at: this.iso(), by: who(by) });
    }
    await this.note({
      at: this.iso(),
      id,
      name: p.name,
      action: "settings",
      ...(instance === DEFAULT_INSTANCE ? {} : { instance }),
      from: null,
      to: null,
      by: who(by),
    });
    await this.loadRunner();
    this.o.logger.info(
      fingerprint ? "Certificate confirmed" : "Certificate no longer trusted",
      {
        package: id,
        instance,
        setting: key,
        ...(fingerprint ? { fingerprint: pins[key] } : {}),
        by: who(by),
      },
      fingerprint
        ? "workbench.log.line.certificate-confirmed"
        : "workbench.log.line.certificate-untrusted",
    );
    return this.settings(id, instance);
  }

  /**
   * Looks at the device a person wants to pair (#563): its address as it will be saved, and whether its certificate
   * counts. Only the handshake, nothing is sent or stored.
   */
  async pairingDevice(
    id: string,
    typed: unknown,
    instance: string = DEFAULT_INSTANCE,
  ): Promise<PairingDevice> {
    const { p } = await this.settingsOf(id, instance);
    const pairing = p.code?.pairing;
    if (!pairing) this.fail(404, "pairing.none", { id });
    const address = pairingAddress(typed, !!pairing.authorities);
    if (!address)
      this.fail(
        422,
        "settings.invalid",
        {},
        { fields: { [pairing.address]: this.t("pairing.address") } },
      );
    if (!address.startsWith("https://"))
      return { address, device: null, fingerprint: null, verified: false, confirm: false };
    let info: CertificateInfo;
    try {
      info = await (
        this.o.probe ??
        ((url, authorities) =>
          probeCertificate(url, { ms: 10_000, ...(authorities ? { authorities } : {}) }))
      )(address, pairing.authorities);
    } catch (e) {
      this.o.logger.info(
        "Device to pair not reached",
        { package: id, error: String(e) },
        "workbench.log.line.pair-unreached",
      );
      this.fail(502, "pairing.unreachable", { address });
    }
    const listed = (await this.certificateList()).some((c) => c.fingerprint === info.fingerprint);
    return {
      address,
      device: /(?:^|, )CN=([^,]+)/u.exec(info.subject)?.[1] ?? null,
      fingerprint: info.fingerprint,
      verified: info.trusted,
      confirm: !info.trusted && !listed,
    };
  }

  /**
   * Fetches the key of a device after somebody pressed its button (#563), and saves it with the address and the
   * other `values` of the form. The certificate must be the one shown before (`fingerprint`), and one nobody signed
   * needs `confirmed`; it is pinned, and the request goes out only over a connection with exactly it.
   */
  async pair(
    id: string,
    input: {
      address: unknown;
      fingerprint?: string | null;
      confirmed?: boolean;
      values?: Readonly<Record<string, unknown>>;
    },
    by: Actor,
    instance: string = DEFAULT_INSTANCE,
  ): Promise<PairingResult> {
    const seen = await this.pairingDevice(id, input.address, instance);
    const { p, fields, stored } = await this.settingsOf(id, instance);
    const pairing = p.code!.pairing!;
    if (seen.fingerprint !== (normalFingerprint(input.fingerprint) ?? null))
      this.fail(409, "pairing.changed");
    if (seen.confirm && input.confirmed !== true) this.fail(409, "pairing.confirm");
    if (!this.o.secrets) this.fail(501, "settings.noSecrets");
    // The other settings first: a key fetched for a form that cannot be saved would be lost.
    const values: Record<string, unknown> = {
      ...(await this.settings(id, instance)).values,
      ...input.values,
      [pairing.address]: seen.address,
    };
    delete values[pairing.key];
    const others = checkSettings(
      fields.filter((f) => f.key !== pairing.key),
      values,
      stored?.values ?? {},
    );
    const problems = Object.entries(others.problems);
    if (problems.length)
      this.fail(
        422,
        "settings.invalid",
        {},
        { fields: Object.fromEntries(problems.map(([k, x]) => [k, this.t(x.key, x.values)])) },
      );

    // A public authority signed it and the package names none: no pin, so the device may renew its certificate.
    const pin = seen.verified && !pairing.authorities ? null : seen.fingerprint;
    const { method, path, body } = pairing.request;
    const answer = await packageNetwork({
      grant: {
        manifest: [],
        confirmed: [seen.address],
        ...(pin ? { pinned: { [seen.address]: pin } } : {}),
      },
      callMs: 30_000,
    }).net(
      JSON.stringify({
        method,
        url: `${seen.address}${path}`,
        ...(body ? { headers: { "Content-Type": "application/json" } } : {}),
      }),
      body ? new TextEncoder().encode(JSON.stringify(body)) : undefined,
      false,
    );
    if (answer.status < 0) this.fail(502, "pairing.unreachable", { address: seen.address });
    const got = pairingAnswer(pairing.answer, answer.status, answer.body);
    if (got === "waiting") return { paired: false, waiting: true };
    const field = fields.find((f) => f.key === pairing.key)!;
    if (!got || checkValue(field, got.key)) {
      this.o.logger.warn(
        "Device gave no key",
        { package: id, instance, status: answer.status },
        "workbench.log.line.pair-no-key",
      );
      this.fail(502, "pairing.noKey");
    }
    let settings = await this.saveSettings(id, { ...values, [pairing.key]: got.key }, by, instance);
    if (pin) settings = await this.pinCertificate(id, pairing.address, pin, by, instance);
    this.o.logger.info(
      "Device paired",
      { package: id, instance, by: who(by) },
      "workbench.log.line.paired",
    );
    return { paired: true, settings };
  }

  private async certificateList(): Promise<TrustedCertificate[]> {
    return (await this.o.store.get<TrustedCertificate[]>(CERTIFICATES_KEY)) ?? [];
  }

  private async listCertificate(
    info: CertificateInfo,
    since: { at: string; by: string },
  ): Promise<TrustedCertificate> {
    const entry: TrustedCertificate = {
      fingerprint: info.fingerprint,
      subject: info.subject,
      issuer: info.issuer,
      names: info.names ?? [],
      validFrom: info.validFrom,
      validTo: info.validTo,
      selfSigned: info.selfSigned,
      ...since,
    };
    const list = (await this.certificateList()).filter((c) => c.fingerprint !== info.fingerprint);
    await this.o.store.set<TrustedCertificate[]>(CERTIFICATES_KEY, [...list, entry]);
    this.o.logger.info(
      "Certificate trusted for every address it names",
      {
        fingerprint: entry.fingerprint,
        names: entry.names.join(","),
        by: since.by,
      },
      "workbench.log.line.certificate-everywhere",
    );
    return entry;
  }

  /** Every saved HTTPS address of every instance, with its pin (#193). */
  private async httpsAddresses(): Promise<
    (Omit<CertificateUse, "pinned"> & { pin: string | null })[]
  > {
    const all = [];
    for (const p of await this.installed()) {
      const fields = (p.code?.settings ?? p.settings ?? []).filter((f) => f.type === "address");
      if (!fields.length) continue;
      for (const i of await this.instancesOf(p)) {
        const stored = await this.o.store.get<StoredSettings>(settingsKey(p.id, i.id));
        for (const f of fields) {
          const address = stored?.values[f.key];
          if (typeof address !== "string" || !address.startsWith("https://")) continue;
          all.push({
            package: p.id,
            name: p.name,
            ...(p.de ? { de: { name: p.de.name } } : {}),
            instance: i.id,
            instanceName: i.name,
            setting: f.key,
            address,
            pin: stored?.pins?.[f.key] ?? null,
          });
        }
      }
    }
    return all;
  }

  /**
   * The list of trusted certificates (#277), each with the saved addresses where it counts: those it names and
   * those where it is pinned. Pins of the time before the list follow with their fingerprint only.
   */
  async trustedCertificates(): Promise<TrustedCertificateEntry[]> {
    const list = await this.certificateList();
    const addresses = await this.httpsAddresses();
    const toUse = (
      { pin: _pin, ...a }: (typeof addresses)[number],
      pinned: boolean,
    ): CertificateUse => ({
      ...a,
      pinned,
    });
    const hostOf = (address: string) => {
      try {
        return new URL(address).hostname;
      } catch {
        return "";
      }
    };
    const entries: TrustedCertificateEntry[] = list
      .map((c) => ({
        ...c,
        listed: true as const,
        usedBy: addresses
          .filter((a) => a.pin === c.fingerprint || namesCover(c.names, hostOf(a.address)))
          .map((a) => toUse(a, a.pin === c.fingerprint)),
      }))
      .sort(
        (a, b) => a.subject.localeCompare(b.subject) || a.fingerprint.localeCompare(b.fingerprint),
      );
    const known = new Set(list.map((c) => c.fingerprint));
    const unlisted = new Map<string, CertificateUse[]>();
    for (const a of addresses)
      if (a.pin && !known.has(a.pin))
        unlisted.set(a.pin, [...(unlisted.get(a.pin) ?? []), toUse(a, true)]);
    for (const [fingerprint, usedBy] of unlisted)
      entries.push({ fingerprint, listed: false, usedBy });
    return entries;
  }

  /**
   * Stops trusting a certificate (#277): it leaves the list, and its pins at addresses go with it, so no call
   * reaches an address with it any more unless a public CA signed it. A line in the history of every package
   * whose pin went.
   */
  async untrustCertificate(fingerprint: string, by: Actor): Promise<TrustedCertificateEntry[]> {
    const fp = normalFingerprint(fingerprint);
    if (!fp) this.fail(422, "certificates.fingerprint");
    const list = await this.certificateList();
    const addresses = await this.httpsAddresses();
    const pinnedAt = addresses.filter((a) => a.pin === fp);
    if (!list.some((c) => c.fingerprint === fp) && !pinnedAt.length)
      this.fail(404, "certificates.unknown", { fingerprint: fp });
    await this.o.store.set<TrustedCertificate[]>(
      CERTIFICATES_KEY,
      list.filter((c) => c.fingerprint !== fp),
    );
    for (const a of pinnedAt) {
      const k = settingsKey(a.package, a.instance);
      const stored = await this.o.store.get<StoredSettings>(k);
      if (!stored?.pins) continue;
      const { pins: old, ...rest } = stored;
      const pins = Object.fromEntries(Object.entries(old).filter(([, v]) => v !== fp));
      await this.o.store.set<StoredSettings>(k, {
        ...rest,
        ...(Object.keys(pins).length ? { pins } : {}),
      });
    }
    for (const a of pinnedAt.filter(
      (x, n) =>
        pinnedAt.findIndex((y) => y.package === x.package && y.instance === x.instance) === n,
    ))
      await this.note({
        at: this.iso(),
        id: a.package,
        name: a.name,
        action: "settings",
        ...(a.instance === DEFAULT_INSTANCE ? {} : { instance: a.instance }),
        from: null,
        to: null,
        by: who(by),
      });
    await this.loadRunner();
    this.o.logger.info(
      "Certificate no longer trusted",
      {
        fingerprint: fp,
        addresses: pinnedAt.length,
        by: who(by),
      },
      "workbench.log.line.certificate-untrusted",
    );
    return this.trustedCertificates();
  }

  /** The values the package's code gets (#176): defaults until saved, secrets opened. */
  async settingValues(
    id: string,
    instance: string = DEFAULT_INSTANCE,
  ): Promise<Record<string, SettingValue>> {
    const p = (await this.installedMap())[id];
    const fields = p?.code?.settings ?? p?.settings ?? [];
    if (!fields.length) return {};
    const stored = await this.o.store.get<StoredSettings>(settingsKey(id, instance));
    if (!stored) return settingDefaults(fields);
    const values = { ...stored.values };
    for (const f of fields) {
      const v = values[f.key];
      if (f.type !== "secret" || typeof v !== "string") continue;
      try {
        values[f.key] = this.o.secrets?.unseal(v) ?? "";
      } catch {
        delete values[f.key];
        this.o.logger.warn(
          "Package secret not readable",
          {
            package: id,
            instance,
            setting: f.key,
          },
          "workbench.log.line.package-value-unreadable",
        );
      }
    }
    return values;
  }

  /** The README of an installed package (#331); null for one installed before it was kept, or not installed. */
  async readme(id: string): Promise<PackageReadme | null> {
    return (await this.o.store.get<PackageReadme>(readmeKey(id))) ?? null;
  }

  /** History: installed, updated, removed, by whom. Newest first; optionally of one package. */

  async history(id?: string): Promise<HistoryEntry[]> {
    const all = (await this.o.store.get<HistoryEntry[]>(HISTORY_KEY)) ?? [];
    return all.filter((h) => !id || h.id === id).reverse();
  }

  private async fetchArchive(url: string): Promise<Uint8Array> {
    if (this.o.fetch) return this.o.fetch(url, ARCHIVE_MAX);
    return fetchBytes(url, { max: ARCHIVE_MAX });
  }

  private remember(plan: InstallPlan | RemovePlan, prepared: Prepared[]) {
    const now = this.now();
    for (const [k, p] of this.plans) if (p.until < now) this.plans.delete(k);
    this.plans.set(plan.id, { plan, prepared, until: now + PLAN_TTL_MS });
  }

  // ---------------------------------------------------------------- planning

  /**
   * Plans installing or updating packages from catalogues, with the dependencies that come along. The archives are
   * fetched and checked now; `run` uses exactly these.
   */
  async planInstall(requests: readonly InstallRequest[], by: Actor): Promise<InstallPlan> {
    if (!requests.length) this.fail(422, "plan.empty");
    const installed = await this.installedMap();
    const wanted = new Map<
      string,
      {
        url: string;
        catalogue: Catalogue;
        check: OriginCheck;
        v: CatalogueVersion;
        chosen: boolean;
      }
    >();
    const problems: string[] = [];
    const add = async (
      id: string,
      url: string | undefined,
      version: string | undefined,
      range: string | undefined,
      chosen: boolean,
    ) => {
      const have = wanted.get(id);
      if (have) {
        if (range && !satisfies(have.v.version, range))
          problems.push(this.t("plan.dependencyConflict", { id, version: have.v.version, range }));
        if (chosen) have.chosen = true;
        return;
      }
      const k = await this.o.catalogues.recentCatalogue(url);
      const p = k.catalogue.packages.find((x) => x.id === id);
      if (!p) {
        problems.push(this.t("plan.notInCatalogue", { id }));
        return;
      }
      const fitting = p.versions.filter(
        (v) =>
          (!version || v.version === version) &&
          (!range || satisfies(v.version, range)) &&
          appFits(this.o.app.version, v.app),
      );
      const v = fitting.sort((a, b) => compareVersions(b.version, a.version))[0];
      if (!v) {
        problems.push(
          this.t("plan.noFittingVersion", {
            name: p.name,
            app: this.o.app.version,
            range: range ?? version ?? "",
          }),
        );
        return;
      }
      wanted.set(id, { url: k.url, catalogue: k.catalogue, check: k.check, v, chosen });
      for (const [dep, r] of Object.entries(v.dependencies)) {
        const inst = installed[dep];
        if (inst && satisfies(inst.version, r)) continue;
        await add(dep, k.url, undefined, r, false);
      }
    };
    for (const r of requests) await add(r.id, r.source, r.version, undefined, true);

    const prepared: Prepared[] = [];
    for (const [id, w] of wanted) {
      const name = w.catalogue.packages.find((p) => p.id === id)!.name;
      let data: Uint8Array;
      try {
        data = await this.fetchArchive(new URL(w.v.archive, w.url).href);
      } catch (e) {
        problems.push(this.t("plan.archiveUnreachable", { name, reason: (e as Error).message }));
        continue;
      }
      const origin: Origin = { kind: "catalogue", url: w.url };
      const r = await this.prepare(data, {
        origin,
        check: w.check,
        chosen: w.chosen,
        expected: { id, version: w.v.version, sha256: w.v.sha256, size: w.v.size },
        installed,
        catalogue: w.catalogue,
      });
      if ("problems" in r) problems.push(...r.problems.map((x) => `${name}: ${x}`));
      else prepared.push(r);
    }
    return this.finishInstallPlan(prepared, problems, installed, by);
  }

  /**
   * Plans an uploaded file: one package (zip) or an offline bundle. Unless the checksum stands in the official
   * catalogue (or the bundle's signed catalogue), the origin must be confirmed.
   */
  async planUpload(data: Uint8Array, by: Actor): Promise<InstallPlan> {
    const installed = await this.installedMap();
    const at = this.iso();
    const problems: string[] = [];
    const prepared: Prepared[] = [];
    let bundleFile = false;
    try {
      bundleFile = isBundle(data);
    } catch {
      // Not a ZIP at all: the package check below names it.
    }
    if (bundleFile) {
      let bundle;
      try {
        bundle = readBundle(data, {
          keys: this.o.app.catalogueKeys,
          ...(this.o.catalogues.officialCatalogue()
            ? { official: this.o.catalogues.officialCatalogue()! }
            : {}),
          now: this.now(),
        });
      } catch (e) {
        const reasons = (e as { reasons?: Array<{ key: string; values: Record<string, string> }> })
          .reasons;
        this.fail(
          422,
          "plan.bundleRefused",
          {},
          {
            reasons: reasons?.map((r) => this.t(r.key, r.values)) ?? [(e as Error).message],
          },
        );
      }
      const budget = bundleBudget();
      for (const p of bundle.packages) {
        const r = await this.prepare(p.archive, {
          budget,
          origin: { kind: "bundle", by: who(by), at },
          check: p.check,
          chosen: p.entry.chosen,
          expected: {
            id: p.entry.id,
            version: p.entry.version,
            sha256: p.entry.sha256,
            size: p.entry.size,
          },
          installed,
          ...(bundle.signed ? { catalogue: bundle.signed } : {}),
        });
        if ("problems" in r) problems.push(...r.problems.map((x) => `${p.entry.name}: ${x}`));
        else prepared.push(r);
      }
    } else {
      const official = this.o.catalogues.officialCatalogue();
      const hash = sha256(data);
      const listed = official?.packages.flatMap((p) =>
        p.versions.filter((v) => v.sha256 === hash).map((v) => ({ p, v })),
      )[0];
      const check: OriginCheck = listed
        ? { kind: "file", official: true, catalogueVersion: listed.v.version, confirm: false }
        : { kind: "file", official: false, confirm: true };
      const r = await this.prepare(data, {
        origin: { kind: "upload", by: who(by), at },
        check,
        chosen: true,
        installed,
        ...(listed && official ? { catalogue: official } : {}),
      });
      if ("problems" in r) problems.push(...r.problems);
      else prepared.push(r);
    }
    return this.finishInstallPlan(prepared, problems, installed, by);
  }

  private async prepare(
    data: Uint8Array,
    o: {
      origin: Origin;
      check: OriginCheck;
      chosen: boolean;
      expected?: { id: string; version: string; sha256: string; size: number };
      installed: Record<string, InstalledPackage>;
      catalogue?: Catalogue;
      budget?: { rest: number };
    },
  ): Promise<Prepared | { problems: string[] }> {
    let pkg: CheckedPackage;
    try {
      pkg = checkArchive(data, {
        t: this.t,
        appVersion: this.o.app.version,
        kinds: this.kinds(),
        ...(this.o.runnerApp ? { runner: this.o.runnerApp } : {}),
        ...(this.o.anchors ? { anchors: this.o.anchors } : {}),
        ...(o.expected ? { expected: o.expected } : {}),
        ...(o.budget ? { budget: o.budget } : {}),
      });
    } catch (e) {
      if (e instanceof ArchiveError) return { problems: e.problems };
      throw e;
    }
    const m = pkg.manifest;
    const before =
      o.installed[m.id] ??
      Object.values(o.installed).find((p) => m.replaces?.includes(p.id)) ??
      null;
    const problems: string[] = [];
    const notes: string[] = [];
    const ctx = this.publisherContext;
    const incoming = incomingPublisher(ctx, m.publisher, { origin: o.origin, check: o.check });
    let publisher: string | null = null;
    let publisherChecked = false;
    if ("key" in incoming) problems.push(this.t(incoming.key, incoming.values));
    else ({ publisher, checked: publisherChecked } = incoming);
    let confirmPublisher = false;
    if (before) {
      const refusal = otherPublisher(
        ctx,
        m.publisher,
        {
          id: before.id,
          name: before.name,
          origin: before.origin,
          publisher: before.publisher,
          publisherChecked: before.publisherChecked,
        },
        { origin: o.origin, check: o.check },
      );
      if (refusal) problems.push(this.t(refusal.key, refusal.values));
      if (!before.publisher && publisher) confirmPublisher = true;
    }
    const main = mainPackage(m.id);
    if (main) {
      const refusal = addonPublisher(
        m.id,
        publisher,
        main in o.installed ? (o.installed[main]!.publisher ?? null) : undefined,
      );
      if (refusal) problems.push(this.t(refusal.key, refusal.values));
    }
    if (before && before.id === m.id && compareVersions(m.version, before.version) < 0)
      notes.push(this.t("plan.olderVersion", { installed: before.version, version: m.version }));
    if (
      before &&
      o.catalogue &&
      pinnedWithoutUpdate(o.catalogue, m.id, m.version) &&
      before.version !== m.version
    )
      notes.push(this.t("plan.noUpdatePath", { name: m.name, version: m.version }));
    if (o.check.test) notes.push(this.t("plan.testKeys"));
    if (o.check.old) notes.push(this.t("plan.oldCatalogue"));
    if (problems.length) return { problems };

    const ref: PackageRef = { id: m.id, name: m.name, version: m.version };
    const beforeContents = before ? await this.contents(before.id) : {};
    const contents = this.kinds()
      .filter((k) => k.kind in pkg.contents || k.kind in beforeContents)
      .map((k) => ({
        kind: k.kind,
        label: this.t(k.label),
        ...this.change(k, pkg.contents[k.kind] ?? null, beforeContents[k.kind] ?? null, ref),
      }));
    const missingLanguages = missingTextLanguages(
      [pkg.contents.tours, pkg.contents.tips],
      (await this.o.languages?.()) ?? [],
    );
    const code = pkg.code
      ? {
          level: hasNetwork(pkg.code) ? ("network" as const) : ("local" as const),
          rights: rightsPoints(
            pkg.code,
            this.o.runnerApp ?? { events: {}, rights: {} },
            this.t,
            before?.code ?? null,
          ),
          confirm: needsConfirmation(before?.code ?? null, pkg.code),
        }
      : null;
    const item: PlanItem = {
      id: m.id,
      name: m.name,
      ...(m.de ? { de: m.de } : {}),
      description: m.description,
      version: m.version,
      installed: before?.version ?? null,
      ...(before && before.id !== m.id ? { moves: before.id } : {}),
      action: !before
        ? "install"
        : before.version === m.version && before.id === m.id
          ? "reinstall"
          : "update",
      chosen: o.chosen,
      origin: o.origin,
      check: o.check,
      publisher,
      publisherChecked,
      confirmPublisher,
      size: pkg.size,
      sha256: pkg.sha256,
      licence: m.licence,
      author: m.author,
      dependencies: Object.entries(m.dependencies).map(([id, range]) => ({
        id,
        range,
        installed: o.installed[id]?.version ?? null,
      })),
      contents,
      code: code && { ...code, rights: code.rights as RightsPoint[] },
      readme: pkg.readme,
      changelog: pkg.changelog,
      ...(pkg.de ? { textsDe: pkg.de } : {}),
      notes,
      ...(missingLanguages.length ? { missingLanguages } : {}),
    };
    return { item, pkg };
  }

  private change(
    k: ContentKind,
    content: unknown,
    before: unknown,
    ref: PackageRef,
  ): ContentChange {
    if (k.preview) return k.preview(content, before, ref);
    const now = content === null ? [] : defaultContentNames(k.kind, content);
    const was = before === null ? [] : defaultContentNames(k.kind, before);
    const key = (n: { key: string }) => n.key;
    const wasKeys = new Map(was.map((n) => [key(n), n]));
    const nowKeys = new Set(now.map(key));
    return {
      added: now.filter((n) => !wasKeys.has(n.key)).map((n) => n.name),
      changed: now.filter((n) => wasKeys.has(n.key)).map((n) => n.name),
      removed: was.filter((n) => !nowKeys.has(n.key)).map((n) => n.name),
    };
  }

  private finishInstallPlan(
    prepared: Prepared[],
    problems: string[],
    installed: Record<string, InstalledPackage>,
    by: Actor,
  ): InstallPlan {
    const ordered = byDependencies(
      prepared.map((p) => ({ ...p, id: p.item.id, dependencies: p.pkg.manifest.dependencies })),
    );
    if (!ordered) problems.push(this.t("plan.cycle"));
    const list =
      ordered ??
      prepared.map((p) => ({ ...p, id: p.item.id, dependencies: p.pkg.manifest.dependencies }));
    // Dependencies that neither are installed in a fitting version nor come along.
    for (const p of list)
      for (const [dep, range] of Object.entries(p.pkg.manifest.dependencies)) {
        const coming = list.find((x) => x.item.id === dep);
        const inst = installed[dep];
        if (
          coming ? !satisfies(coming.item.version, range) : !inst || !satisfies(inst.version, range)
        )
          problems.push(this.t("plan.dependencyMissing", { name: p.item.name, id: dep, range }));
      }
    const plan: InstallPlan = {
      id: randomUUID(),
      kind: "install",
      created: this.iso(),
      by: who(by),
      items: list.map((p) => p.item),
      problems,
      confirm: {
        origin: list.filter((p) => p.item.check.confirm).map((p) => p.item.id),
        rights: list.filter((p) => p.item.code?.confirm).map((p) => p.item.id),
        publisher: list.filter((p) => p.item.confirmPublisher).map((p) => p.item.id),
      },
      size: list.reduce((n, p) => n + p.item.size, 0),
    };
    this.remember(
      plan,
      list.map(({ item, pkg }) => ({ item, pkg })),
    );
    return plan;
  }

  /**
   * Plans removing packages: what goes, what stays (data made with the package is kept unless the person chooses
   * otherwise), and packages that need them.
   */
  async planRemove(ids: readonly string[], by: Actor): Promise<RemovePlan> {
    const installed = await this.installedMap();
    const problems: string[] = [];
    const items: RemoveItem[] = [];
    for (const id of ids) {
      const p = installed[id];
      if (!p) {
        problems.push(this.t("remove.notInstalled", { id }));
        continue;
      }
      const ref: PackageRef = { id: p.id, name: p.name, version: p.version };
      const c = await this.contents(id);
      const dependents = Object.values(installed)
        .filter((x) => !ids.includes(x.id) && id in x.dependencies)
        .map((x) => x.name);
      if (dependents.length)
        problems.push(this.t("remove.needed", { name: p.name, by: dependents.join(", ") }));
      items.push({
        id,
        name: p.name,
        version: p.version,
        contents: this.kinds()
          .filter((k) => k.kind in c)
          .map((k) => ({
            kind: k.kind,
            label: this.t(k.label),
            removed: this.change(k, null, c[k.kind], ref).removed,
            kept: k.kept?.(c[k.kind], ref) ?? [],
          })),
        code: !!p.code,
        dependents,
      });
    }
    const plan: RemovePlan = {
      id: randomUUID(),
      kind: "remove",
      created: this.iso(),
      by: who(by),
      items,
      problems,
    };
    this.remember(plan, []);
    return plan;
  }

  // ---------------------------------------------------------------- running

  private locked<T>(f: () => Promise<T>): Promise<T> {
    const run = () => (this.o.lock ? this.o.lock(f) : f());
    const next = this.queue.then(run, run);
    this.queue = next.catch(() => undefined);
    return next;
  }

  /** Runs a plan made before, after the confirmations it asked for. */
  async run(
    planId: string,
    given: Confirmations & { keepData?: boolean },
    by: Actor,
  ): Promise<RunResult> {
    const stored = this.plans.get(planId);
    if (!stored || stored.until < this.now()) this.fail(410, "run.planGone");
    const { plan } = stored;
    if (plan.problems.length)
      this.fail(409, "run.planHasProblems", {}, { problems: plan.problems });
    if (plan.kind === "install") {
      const missing = (["origin", "rights", "publisher"] as const).filter(
        (k) => plan.confirm[k].length && given[k] !== true,
      );
      if (missing.length) this.fail(409, "run.confirm", {}, { confirm: missing });
    }
    this.plans.delete(planId);
    return this.locked(() =>
      plan.kind === "install"
        ? this.runInstall(stored.prepared, by)
        : this.runRemove(plan, given.keepData !== false, by),
    );
  }

  private async runInstall(prepared: Prepared[], by: Actor): Promise<RunResult> {
    const done: RunResult["packages"] = [];
    const failed = new Set<string>();
    for (const { item, pkg } of prepared) {
      const blocked = Object.keys(pkg.manifest.dependencies).find((d) => failed.has(d));
      if (blocked) {
        failed.add(item.id);
        done.push({
          id: item.id,
          name: item.name,
          ok: false,
          skipped: true,
          message: this.t("run.skipped", { name: blocked }),
        });
        continue;
      }
      try {
        await this.applyOne(item, pkg, by);
        done.push({ id: item.id, name: item.name, ok: true, version: item.version });
      } catch (e) {
        failed.add(item.id);
        this.o.logger.error(
          "Package step failed, nothing changed",
          {
            package: item.id,
            version: item.version,
            error: (e as Error).message,
            by: who(by),
          },
          "workbench.log.line.package-nothing-changed",
        );
        done.push({
          id: item.id,
          name: item.name,
          ok: false,
          message: this.t("run.failed", { name: item.name, reason: (e as Error).message }),
        });
      }
    }
    await this.loadRunner();
    return { packages: done };
  }

  /** One package, all or nothing. */
  private async applyOne(item: PlanItem, pkg: CheckedPackage, by: Actor) {
    const m = pkg.manifest;
    const ref: PackageRef = { id: m.id, name: m.name, version: m.version };
    const all = await this.installedMap();
    const beforeId = item.moves ?? m.id;
    const before = all[beforeId] ?? null;
    const beforeContents = before ? await this.contents(beforeId) : {};
    const beforeModule = before?.code ? await this.o.blobs.get(moduleKey(beforeId)) : undefined;
    const applied: ContentKind[] = [];
    const step = async () => {
      for (const k of this.kinds()) {
        const next = pkg.contents[k.kind] ?? null;
        const was = beforeContents[k.kind] ?? null;
        if (next === null && was === null) continue;
        if (k.apply) {
          applied.push(k);
          await k.apply(ref, next, was, { keepData: true });
        }
      }
      if (pkg.module) await this.o.blobs.set(moduleKey(m.id), pkg.module);
      else if (before?.code) await this.o.blobs.delete(moduleKey(beforeId));
      if (beforeId !== m.id) {
        await this.o.blobs.delete(moduleKey(beforeId));
        await this.o.store.set(contentsKey(beforeId), undefined);
      }
      await this.o.store.set(contentsKey(m.id), pkg.contents);
      await this.o.store.set<PackageReadme>(readmeKey(m.id), {
        readme: pkg.readme,
        ...(pkg.de?.readme ? { de: pkg.de.readme } : {}),
      });
      if (beforeId !== m.id) await this.o.store.set(readmeKey(beforeId), undefined);
      const record: InstalledPackage = {
        id: m.id,
        name: m.name,
        ...(m.de ? { de: m.de } : {}),
        version: m.version,
        origin: item.origin,
        publisher: item.publisher,
        publisherChecked: item.publisherChecked,
        sha256: pkg.sha256,
        installed: before?.installed ?? this.iso(),
        updated: this.iso(),
        by: who(by),
        dependencies: m.dependencies,
        code: pkg.code,
        ...(m.settings ? { settings: m.settings } : {}),
        ...(m.instances ? { instances: m.instances } : {}),
        replaces: [
          ...new Set([
            ...(before?.replaces ?? []),
            ...(beforeId !== m.id ? [beforeId] : []),
            ...(m.replaces ?? []),
          ]),
        ],
        chosen: item.chosen || (before?.chosen ?? false),
      };
      const next = { ...(await this.installedMap()) };
      delete next[beforeId];
      next[m.id] = record;
      await this.o.store.set(INSTALLED_KEY, next);
    };
    const rollback = async () => {
      for (const k of applied.reverse())
        try {
          await k.apply!(ref, beforeContents[k.kind] ?? null, pkg.contents[k.kind] ?? null, {
            keepData: true,
          });
        } catch (e) {
          this.o.logger.error(
            "Content not rolled back",
            {
              package: m.id,
              kind: k.kind,
              error: (e as Error).message,
            },
            "workbench.log.line.package-not-rolled-back",
          );
        }
      await this.o.store.set(INSTALLED_KEY, all);
      await this.o.store.set(contentsKey(beforeId), before ? beforeContents : undefined);
      if (beforeId !== m.id) await this.o.store.set(contentsKey(m.id), undefined);
      if (beforeModule) await this.o.blobs.set(moduleKey(beforeId), beforeModule);
      else await this.o.blobs.delete(moduleKey(m.id));
    };
    if (this.o.transaction) await this.o.transaction(step);
    else
      try {
        await step();
      } catch (e) {
        await rollback();
        throw e;
      }
    const action =
      item.action === "install"
        ? "installed"
        : item.action === "update"
          ? "updated"
          : "reinstalled";
    await this.note({
      at: this.iso(),
      id: m.id,
      name: m.name,
      action,
      from: before?.version ?? null,
      to: m.version,
      by: who(by),
    });
    this.o.logger.info(
      `Package ${action}`,
      {
        package: m.id,
        version: m.version,
        from: before?.version,
        by: who(by),
      },
      `workbench.log.line.package-${action}`,
    );
  }

  private async runRemove(plan: RemovePlan, keepData: boolean, by: Actor): Promise<RunResult> {
    const done: RunResult["packages"] = [];
    // Dependents first, then what they needed.
    const all = await this.installedMap();
    const order =
      byDependencies(
        plan.items.map((i) => ({ ...i, dependencies: all[i.id]?.dependencies ?? {} })),
      )?.reverse() ?? plan.items;
    for (const item of order) {
      try {
        await this.removeOne(item.id, keepData, by);
        done.push({ id: item.id, name: item.name, ok: true });
      } catch (e) {
        this.o.logger.error(
          "Package not removed, nothing changed",
          {
            package: item.id,
            error: (e as Error).message,
            by: who(by),
          },
          "workbench.log.line.package-not-removed",
        );
        done.push({
          id: item.id,
          name: item.name,
          ok: false,
          message: this.t("run.failed", { name: item.name, reason: (e as Error).message }),
        });
      }
    }
    await this.loadRunner();
    return { packages: done };
  }

  private async removeOne(id: string, keepData: boolean, by: Actor) {
    const all = await this.installedMap();
    const p = all[id];
    if (!p) return;
    const ref: PackageRef = { id, name: p.name, version: p.version };
    const contents = await this.contents(id);
    const module = p.code ? await this.o.blobs.get(moduleKey(id)) : undefined;
    const applied: ContentKind[] = [];
    const step = async () => {
      for (const k of this.kinds())
        if (k.kind in contents && k.apply) {
          applied.push(k);
          await k.apply(ref, null, contents[k.kind], { keepData });
        }
      const next = { ...(await this.installedMap()) };
      delete next[id];
      await this.o.store.set(INSTALLED_KEY, next);
      await this.o.store.set(contentsKey(id), undefined);
      await this.o.store.set(readmeKey(id), undefined);
      if (!keepData) {
        for (const i of await this.instancesOf(p))
          await this.o.store.set(settingsKey(id, i.id), undefined);
        await this.o.store.set(settingsKey(id), undefined);
        await this.o.store.set(instancesKey(id), undefined);
        await this.o.store.set(homeHostsKey(id), undefined);
      }
      await this.o.blobs.delete(moduleKey(id));
    };
    if (this.o.transaction) await this.o.transaction(step);
    else
      try {
        await step();
      } catch (e) {
        for (const k of applied.reverse())
          await k.apply!(ref, contents[k.kind], null, { keepData: true }).catch((x: Error) =>
            this.o.logger.error(
              "Content not rolled back",
              {
                package: id,
                kind: k.kind,
                error: x.message,
              },
              "workbench.log.line.package-not-rolled-back",
            ),
          );
        await this.o.store.set(INSTALLED_KEY, all);
        await this.o.store.set(contentsKey(id), contents);
        if (module) await this.o.blobs.set(moduleKey(id), module);
        throw e;
      }
    if (p.code) await this.o.runner?.unload(id);
    await this.note({
      at: this.iso(),
      id,
      name: p.name,
      action: "removed",
      from: p.version,
      to: null,
      by: who(by),
      keepData,
    });
    this.o.logger.info(
      "Package removed",
      {
        package: id,
        version: p.version,
        keepData,
        by: who(by),
      },
      "workbench.log.line.package-removed",
    );
  }

  private async note(h: HistoryEntry) {
    const all = (await this.o.store.get<HistoryEntry[]>(HISTORY_KEY)) ?? [];
    all.push(h);
    await this.o.store.set(HISTORY_KEY, all.slice(-HISTORY_MAX));
  }

  /** The addresses a user entered (#396), each with whether the admin allowed its host in the home network. */
  private async userAddresses(p: InstalledPackage, instance: string, home: ReadonlySet<string>) {
    const values = await this.settingValues(p.id, instance);
    return publicAddresses(p.code)
      .map((k) => values[k])
      .filter((v): v is string => typeof v === "string" && v.startsWith("https://"))
      .map((address) => ({
        address,
        home: home.has(new URL(address).hostname.replace(/^\[|\]$/gu, "").toLowerCase()),
      }));
  }

  /** Hands every installed package with code to the runner. */
  async loadRunner(): Promise<void> {
    if (!this.o.runner) return;
    const trusted = (await this.certificateList()).map((c) => ({
      fingerprint: c.fingerprint,
      names: c.names,
    }));
    const list = [];
    for (const p of await this.installed()) {
      if (!p.code) continue;
      const module = await this.o.blobs.get(moduleKey(p.id));
      if (!module) continue;
      // Per instance (ADR 0004): service addresses in settings named by code.addresses count as confirmed
      // by the admin (#176), with their confirmed certificates (#193) by origin.
      const instances: RunnableInstance[] = [];
      const home = perUser(p)
        ? new Set((await this.o.store.get<string[]>(homeHostsKey(p.id))) ?? [])
        : new Set<string>();
      for (const i of await this.connectionsOf(p)) {
        const values = p.code.addresses.length ? await this.settingValues(p.id, i.id) : {};
        const confirmed = p.code.addresses
          .map((a) => values[a])
          .filter((v): v is string => typeof v === "string" && v !== "");
        const pins = (await this.o.store.get<StoredSettings>(settingsKey(p.id, i.id)))?.pins ?? {};
        const pinned: Record<string, string> = {};
        for (const [key, fp] of Object.entries(pins)) {
          const v = values[key];
          if (typeof v === "string" && v.startsWith("https://"))
            try {
              pinned[new URL(v).origin] = fp;
            } catch {
              /* not an address */
            }
        }
        instances.push({
          id: i.id,
          name: i.name,
          ...(confirmed.length ? { confirmed } : {}),
          ...(Object.keys(pinned).length ? { pinned } : {}),
          ...(i.owner ? { user: await this.userAddresses(p, i.id, home) } : {}),
          ...(i.disabled ? { disabled: true } : {}),
        });
      }
      const first = instances[0];
      list.push({
        id: p.id,
        name: p.name,
        version: p.version,
        code: p.code,
        module,
        ...(first?.confirmed ? { confirmed: first.confirmed } : {}),
        ...(first?.pinned ? { pinned: first.pinned } : {}),
        ...(trusted.length ? { trusted } : {}),
        ...(p.code.instances ? { instances } : !first || first.disabled ? { disabled: true } : {}),
      });
    }
    await this.o.runner.load(list);
  }
}
