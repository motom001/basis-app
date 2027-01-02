/**
 * The package runner as the app sees it: holds the checked modules of installed packages with code, delivers the
 * app's events to the packages that asked for them, starts actions, and keeps a short history per package. Calls
 * run one per fresh worker thread (limits on memory and time), at most `parallel` at once; one slow package does
 * not hold up the others beyond that. Every call acts through the package's service account.
 * From Ablago (motom001/dms), paths server/src/laeufer/verwaltung*.ts, without Ablago's own interfaces (vectors,
 * answers, OCR, translation), which come back through the app's events and actions.
 */
import type { Actor, Logger, RunnerApp, ServiceAccounts, Store } from "../ports.js";
import { fileTypeFits, type PackageCode } from "./code.js";
import { packageHost } from "./host.js";
import { defaultEngine, type CallEngine } from "./engine.js";
import { readLookup, type LookupResult } from "./lookup.js";
import { ModuleError, type ModuleCheck } from "./module.js";
import type { NetLogEntry, TrustedName } from "./network.js";
import { checkValue } from "./settings.js";
import { DEFAULT_LIMITS, type CallResult, type Limits } from "./run.js";
import { BUNDLE_TIMES, Bundler, type BundleTimes, type Timers } from "./bundler.js";
import {
  type PackageTool,
  PreviewRefused,
  type ToolAnswer,
  ToolFailed,
  toolAnswer,
} from "./tools.js";

/** One instance of a package with several (ADR 0004): its name and what its own settings confirmed. */
export interface RunnableInstance {
  id: string;
  name: string;
  /** Service addresses the admin confirmed in the settings of this instance. */
  confirmed?: string[];
  /** Pinned certificates of this instance's confirmed HTTPS addresses: origin → SHA-256 fingerprint. */
  pinned?: Record<string, string>;
  /**
   * An instance of a user (#396, `code.instances: user`): the addresses that user entered (`scope: public`), and for
   * each whether the admin allowed its host in the home network. A call reaches only these and the manifest's.
   */
  user?: Array<{ address: string; home: boolean }>;
  /** Disabled by a person for a while (#653): it offers no tools and nothing calls it. */
  disabled?: boolean;
}

/** A package with code, as the install step hands it to the runner. */
export interface RunnablePackage {
  id: string;
  name: string;
  version: string;
  code: PackageCode;
  /** Bytes of `code.module`. */
  module: Uint8Array;
  /** Service addresses the admin confirmed, from the settings named in `code.addresses`. */
  confirmed?: string[];
  /** Pinned certificates of confirmed HTTPS addresses: origin → SHA-256 fingerprint (#193). */
  pinned?: Record<string, string>;
  /** Certificates trusted for every confirmed HTTPS address whose host they name (#277), for all instances. */
  trusted?: TrustedName[];
  /**
   * The instances of a package with `code.instances: many` (ADR 0004), in order. A call names one; it gets the
   * settings of that instance, may reach only its addresses, and its JSON carries `instance: { id, name }`. For
   * `code.instances: user` (#396) the instances of the users who connected; none is called without one. Empty: the
   * package has no connection yet (#657), so it offers no tools and gets no events.
   */
  instances?: RunnableInstance[];
  /** The only connection of a package without `instances` is disabled by a person (#653), or there is none (#657). */
  disabled?: boolean;
}

/** One line of a package's history: a call or a log line of its code. */
export interface HistoryLine {
  at: string;
  kind: "call" | "log" | "test";
  text: string;
  level?: number;
  ok?: boolean;
  /** A call: event or action, and its name. */
  call?: "event" | "action";
  name?: string;
  ms?: number;
  memoryMB?: number;
  /** A call that ended because it reached a limit of the runner. */
  limit?: "time" | "memory";
  /** A failed call: why. */
  error?: string;
  /**
   * The package ran, but its answer says it could not do what was asked with this input ("failed" of the ABI, #657),
   * e.g. no device of that name. That says nothing about the connection, so `ok` stays true.
   */
  refused?: true;
  /** What the call was about, from `item` of the event's or action's data (an id, never content). */
  item?: string;
  /** The instance of a package with several (ADR 0004). */
  instance?: string;
}

/** A sample file for a test (#178). */
export interface TestFile {
  name: string;
  type: string;
  bytes: Uint8Array;
}

/** What a test on a sample file gave (#178). Nothing of it is kept. */
export interface TestResult {
  ok: boolean;
  ms: number;
  memoryMB: number;
  error: string | null;
  /** Log lines of the package during the test. */
  lines: string[];
  /** Notes of its result, with an optional page. */
  notes: Array<{ page?: number; text: string }>;
  /** Files it made, as base64. */
  files: Array<{ name: string; type: string; data: string }>;
}

/** Largest sample file for a test. */
export const TEST_FILE_MAX = 32 * 1048576;

/** How much a package ran in a period (#177). */
export interface PackageUsage {
  days: number;
  calls: number;
  perDay: number;
  failures: number;
  /** Mean and longest duration of a call in ms, null without calls. */
  msMean: number | null;
  msMax: number | null;
  memoryMaxMB: number | null;
  limitTime: number;
  limitMemory: number;
  /** The same for all packages, not changeable per package. */
  limits: Limits & { parallel: number };
  events: { delivered: number; open: number };
}

export interface PackageState {
  id: string;
  name: string;
  version: string;
  loaded: boolean;
  error: string | null;
  account: Actor | null;
  events: string[];
  calls: number;
  failures: number;
  lastCall: string | null;
  history: HistoryLine[];
}

export interface RunnerOptions {
  app: RunnerApp;
  accounts: ServiceAccounts;
  store: Store;
  logger: Logger;
  limits?: Partial<Limits>;
  /** Days a line of history is kept (#177), default 30. */
  keepDays?: number;
  /** Calls at once over all packages. */
  parallel?: number;
  /**
   * Where the code runs. Default: a process of its own with few rights (`ProcessEngine`). An app that bundles its
   * server passes one with its own file, else the code runs in worker threads of the app and a warning is logged.
   */
  engine?: CallEngine;
  /**
   * When a connection switches itself off (#325): refused `limit` times (its device answered 401 or 403) within
   * `minutes`. Default 10 in 60.
   */
  refusals?: { limit?: number; minutes?: number };
  /** Bundled calls per instance (#396, `request`): earliest after the last request, at most once per interval. */
  bundle?: Partial<BundleTimes>;
  /** For tests. */
  fetch?: typeof globalThis.fetch;
  now?: () => string;
  timers?: Timers;
}

/** A connection that switched itself off after being refused again and again (#325). */
export interface SwitchedOff {
  /** The instance; none for a package with one connection. */
  instance?: string;
  at: string;
  /** Refusals within the window that switched it off. */
  count: number;
  /** The last answer: host and status. */
  host: string;
  status: number;
}

/** Store key of the connections of a package that are switched off (#325). */
export const switchedOffKey = (packageId: string) => `packages.off.${packageId}`;
/** Default: refused this often within `REFUSAL_MINUTES`, a connection switches itself off. */
export const REFUSAL_LIMIT = 10;
export const REFUSAL_MINUTES = 60;

/** Lines of history kept per package at most, besides `keepDays`. */
export const HISTORY_LINES = 2000;
/** Days a line of history is kept unless the app says otherwise. */
export const HISTORY_DAYS = 30;
/** Store key of a package's history, so it survives a restart. */
export const historyKey = (packageId: string) => `packages.history.${packageId}`;

interface Loaded {
  pkg: RunnablePackage;
  /** Name of its code in the engine, new with every load: until everything is replaced, calls run the old code. */
  code: string;
  /** Calls that have begun, waiting ones included. */
  active: number;
  /** Replaced or removed; its code goes with the last call. */
  retired: boolean;
  /** The checked module; null when it was refused or has no account, then `error` says why. */
  check: ModuleCheck | null;
  error: string | null;
  account: Actor | null;
  calls: number;
  failures: number;
  lastCall: string | null;
  history: HistoryLine[];
  /** Calls waiting for a free slot. */
  open: number;
  /** Connections switched off after refusals (#325), stored. */
  off: SwitchedOff[];
  /** Times of recent refusals per instance ("" for the package's only connection). */
  refused: Map<string, string[]>;
}

export interface CallInput {
  kind: "event" | "action";
  /** The JSON the module gets: `{ "event": name, ... }` or `{ "action": name, ... }`. */
  json: string;
  files?: ReadonlyMap<string, Uint8Array>;
  /** A test on a sample file (#178): read-only host, log lines go to `lines`, one "test" line in the history. */
  test?: { lines: string[] };
  /** Read-only host without a test (the preview of a write tool, #192). */
  readOnly?: boolean;
  /** The instance of a package with several (ADR 0004); default: its first. */
  instance?: string;
  /** Takes the steps of the call for the log of requests (#322): its network calls per host, then the run. */
  trace?: (step: CallStep) => void;
  /** Also gets the log lines of the call (a connection test shows them); they still go into the history. */
  log?: string[];
}

/**
 * A step of a call, in the shape `ToolStep` of `@basis-app/server` takes: the calls to one host with one method and
 * status, summed, with the requests raw (masked and cut, #411), or the run with its time and memory.
 */
export type CallStep =
  | ({ kind: "net" } & Omit<NetLogEntry, "from" | "until">)
  | { kind: "run"; ms: number; memoryMB?: number; ok: boolean; error?: string };

/**
 * A tool of a loaded package as the app offers it (#192), in the shape `McpTools.add` of `@basis-app/server`
 * takes: full name `<package>.<tool>`, titles, description, kind, input schema, `run` and, for write tools,
 * `preview`. A failing call throws `ToolFailed`, a preview that says `failed` throws `PreviewRefused`.
 */
export interface PackageToolHandle {
  name: string;
  package: string;
  title: { en: string; de: string };
  description: string;
  /** In German, for people; pass it on to `McpTool.descriptionDe`. */
  descriptionDe?: string;
  kind: "read" | "write";
  level?: PackageTool["level"];
  /** Default level for AI assistants (#344); pass it on to `McpTool.assistant`. */
  assistant?: PackageTool["assistant"];
  /** The rights a call needs (#481); pass it on to `McpTool.rights`. */
  rights?: PackageTool["rights"];
  inputSchema?: PackageTool["input"];
  /**
   * The instances of a package with several (ADR 0004). The input schema then has `instance` with their ids;
   * the app may narrow it per connection (rights path `<package>.@<instance>.<tool>`).
   */
  instances?: Array<{ id: string; name: string }>;
  /** `context.trace` takes the steps of the call for the log of requests (#322). */
  run(
    input: Record<string, unknown>,
    context?: { trace?: ((step: CallStep) => void) | undefined },
  ): Promise<ToolAnswer>;
  preview?(input: Record<string, unknown>): Promise<string>;
}

/** What `checkConnection` found: did the package reach its device, how long it took, with which tool. */
export interface ConnectionCheck {
  ok: boolean;
  ms: number;
  tool: string | null;
  error?: string;
  /** What the test sent: the tool's input (empty, or the instance). */
  input?: Record<string, unknown>;
  /** What the tool answered, its text for the assistant, cut at `CHECK_ANSWER_MAX` characters. */
  answer?: string;
  /** What the package logged during the call, at most `CHECK_LOG_MAX` lines. */
  log?: string[];
  /** Its network calls, per host. */
  net?: Array<{ method: string; host: string; status: number | null; count: number }>;
}

/** The answer of a connection test shown in the form, in characters, and its log lines. */
export const CHECK_ANSWER_MAX = 4000;
export const CHECK_LOG_MAX = 50;
/** The first line of an answer marked as failed, shown as the reason, in characters. */
export const CHECK_ERROR_MAX = 300;

export class PackageRunner {
  private readonly packages = new Map<string, Loaded>();
  private running = 0;
  private readonly waiting: Array<() => void> = [];
  readonly limits: Limits;
  private readonly parallel: number;
  private readonly engine: CallEngine;
  /** Modules loaded so far. */
  private loads = 0;
  private saving: Promise<void> = Promise.resolve();
  private settingsOf: ((id: string, instance?: string) => Promise<Record<string, unknown>>) | null =
    null;
  private readonly toolListeners = new Set<(tools: PackageToolHandle[]) => void>();

  constructor(private readonly o: RunnerOptions) {
    this.limits = { ...DEFAULT_LIMITS, ...o.limits };
    this.parallel = Math.max(1, o.parallel ?? 2);
    this.engine = o.engine ?? defaultEngine(o.logger);
    this.bundler = new Bundler(
      async (key, reasons) => {
        const [id, instance, event] = JSON.parse(key) as [string, string, string];
        const l = this.packages.get(id);
        if (!l || (instance && !l.pkg.instances?.some((i) => i.id === instance))) return;
        await this.call(id, {
          kind: "event",
          json: JSON.stringify({ event, reasons }),
          ...(instance ? { instance } : {}),
        });
      },
      { ...BUNDLE_TIMES, ...o.bundle },
      o.timers,
      (key, e) =>
        this.o.logger.warn(
          "Bundled package call failed",
          { key, error: String(e) },
          "workbench.log.line.package-call-failed",
        ),
    );
  }

  private now() {
    return this.o.now?.() ?? new Date().toISOString();
  }

  private note(l: Loaded, line: Omit<HistoryLine, "at">) {
    l.history.push({ at: this.now(), ...line });
    this.trim(l);
    this.save(l);
  }

  /** Drops lines older than `keepDays` and beyond `HISTORY_LINES`. */
  private trim(l: Loaded) {
    const days = this.o.keepDays ?? HISTORY_DAYS;
    const oldest = new Date(Date.parse(this.now()) - days * 86_400_000).toISOString();
    const first = l.history.findIndex((h) => h.at >= oldest);
    if (first !== 0) l.history.splice(0, first < 0 ? l.history.length : first);
    if (l.history.length > HISTORY_LINES) l.history.splice(0, l.history.length - HISTORY_LINES);
  }

  /** Writes the history in order; a failing store is logged, never thrown into a call. */
  private save(l: Loaded) {
    const id = l.pkg.id;
    const lines = [...l.history];
    this.saving = this.saving
      .then(() => this.o.store.set(historyKey(id), lines))
      .catch((e: unknown) => {
        this.o.logger.warn(
          "Package history not saved",
          { package: id, error: String(e) },
          "workbench.log.line.package-history-unsaved",
        );
      });
  }

  /** Where the settings of a package come from (#176); the package manager sets it. */
  useSettings(f: (id: string, instance?: string) => Promise<Record<string, unknown>>): void {
    this.settingsOf = f;
  }

  /**
   * Adds the settings to the JSON of a call, of the instance for a package with several (ADR 0004), and then
   * `instance: { id, name }` too; settings already there (a test) win over stored ones.
   */
  private async withSettings(
    id: string,
    json: string,
    instance: RunnableInstance | null,
  ): Promise<{ json: string; secrets: string[] }> {
    if (!this.settingsOf && !instance) return { json, secrets: [] };
    try {
      const x = JSON.parse(json) as Record<string, unknown>;
      const given =
        x.settings && typeof x.settings === "object" && !Array.isArray(x.settings)
          ? (x.settings as Record<string, unknown>)
          : {};
      const saved = this.settingsOf
        ? await (instance ? this.settingsOf(id, instance.id) : this.settingsOf(id))
        : {};
      // The secret settings, so that the raw requests of a traced call mask them (#411).
      const fields = this.packages.get(id)?.pkg.code.settings ?? [];
      const secrets = fields
        .filter((f) => f.type === "secret")
        .map((f) => saved[f.key])
        .filter((v): v is string => typeof v === "string" && v !== "");
      return {
        json: JSON.stringify({
          ...x,
          settings: { ...saved, ...given },
          ...(instance ? { instance: { id: instance.id, name: instance.name } } : {}),
        }),
        secrets,
      };
    } catch (e) {
      this.o.logger.warn(
        "Package settings not added",
        { package: id, error: String(e) },
        "workbench.log.line.package-settings-missing",
      );
      return { json, secrets: [] };
    }
  }

  /**
   * The instances an event goes to: each one of a package with several (ADR 0004) or of users (#396, none while no
   * user connected), else the package once. Those a person disabled (#653) get none.
   */
  private instanceIds(id: string): Array<string | undefined> {
    const pkg = this.packages.get(id)?.pkg;
    const list = pkg?.instances;
    if (pkg?.code.instances === "user" || list)
      return (list ?? []).filter((i) => !i.disabled).map((i) => i.id);
    return pkg?.disabled ? [] : [undefined];
  }

  /**
   * Asks for a call of one instance (#396), bundled: the event goes to that instance once, at the earliest
   * `earliestMs` after the last request and at most once per `everyMs`, with the reasons of all requests in
   * between (`reasons`). Ten changes in a row give one call. Only an event the package asked for.
   */
  request(id: string, instance: string | undefined, event: string, reason: string): void {
    const l = this.packages.get(id);
    if (!l?.pkg.code.events.includes(event)) return;
    this.bundler.request(JSON.stringify([id, instance ?? "", event]), reason);
  }

  /** Drops what is waiting for an instance (#396), e.g. when its user disconnected. */
  forget(id: string, instance?: string): void {
    this.bundler.forget((key) => {
      const [p, i] = JSON.parse(key) as [string, string];
      return p === id && (instance === undefined || i === instance);
    });
  }

  private readonly bundler: Bundler;

  /** Stops the timers of bundled calls and the process of the packages (a clean stop). */
  stop(): void {
    this.bundler.stop();
    this.engine.stop();
  }

  /** Waits until the history is written (for tests and a clean stop). */
  flush(): Promise<void> {
    return this.saving;
  }

  /**
   * Loads or replaces the packages with code. Unchanged ones (same id and version) keep their compiled module;
   * packages not in the list are unloaded. A module that fails its check is kept with its error and never runs.
   */
  async load(list: readonly RunnablePackage[]): Promise<PackageState[]> {
    const ids = new Set(list.map((p) => p.id));
    for (const id of [...this.packages.keys()]) if (!ids.has(id)) this.forgetCode(id);
    for (const pkg of list) {
      const before = this.packages.get(pkg.id);
      if (before && before.pkg.version === pkg.version && before.check) {
        before.pkg = pkg;
        await this.forgetRemoved(before);
        continue;
      }
      const code = `${pkg.id}@${pkg.version}#${++this.loads}`;
      let check: ModuleCheck | null = null;
      let error: string | null = null;
      try {
        check = await this.engine.load(code, pkg.module);
      } catch (e) {
        error =
          e instanceof ModuleError ? `${e.key} ${JSON.stringify(e.values)}` : (e as Error).message;
        this.o.logger.warn(
          "Package code not loaded",
          { package: pkg.id, error },
          "workbench.log.line.package-code-unloaded",
        );
      }
      let account: Actor | null = null;
      if (check) {
        try {
          account = await this.o.accounts.ensure({ id: pkg.id, name: pkg.name }, pkg.code.rights);
        } catch (e) {
          error = `service account: ${(e as Error).message}`;
          check = null;
          this.engine.unload(code);
        }
      }
      const history =
        before?.history ?? (await this.o.store.get<HistoryLine[]>(historyKey(pkg.id))) ?? [];
      const loaded: Loaded = {
        pkg,
        code,
        active: 0,
        retired: false,
        check,
        error,
        account,
        calls: before?.calls ?? 0,
        failures: before?.failures ?? 0,
        lastCall: before?.lastCall ?? null,
        history: Array.isArray(history) ? history : [],
        open: before?.open ?? 0,
        off: before?.off ?? (await this.o.store.get<SwitchedOff[]>(switchedOffKey(pkg.id))) ?? [],
        refused: before?.refused ?? new Map(),
      };
      this.trim(loaded);
      await this.forgetRemoved(loaded);
      this.packages.set(pkg.id, loaded);
      if (before) this.retire(before);
    }
    this.toolsChanged();
    return this.states();
  }

  /** A removed connection takes its switch-off (#325) with it: one added later under the same short name starts anew. */
  private async forgetRemoved(l: Loaded): Promise<void> {
    if (!l.pkg.instances) return;
    const there = new Set(l.pkg.instances.map((i) => i.id));
    for (const id of l.refused.keys()) if (id && !there.has(id)) l.refused.delete(id);
    const off = l.off.filter((o) => !o.instance || there.has(o.instance));
    if (off.length === l.off.length) return;
    l.off = off;
    await this.o.store.set(switchedOffKey(l.pkg.id), off.length ? off : undefined);
  }

  private forgetCode(id: string): void {
    const l = this.packages.get(id);
    this.packages.delete(id);
    if (l) this.retire(l);
  }

  private retire(l: Loaded): void {
    l.retired = true;
    if (!l.active) this.engine.unload(l.code);
  }

  /** Unloads a package (it was removed); its service account and its history go with it. */
  async unload(id: string): Promise<void> {
    this.forgetCode(id);
    this.toolsChanged();
    await this.o.accounts.remove(id);
    await this.saving;
    await this.o.store.set(historyKey(id), []);
    await this.o.store.set(switchedOffKey(id), undefined);
  }

  /** How much a package ran in the last `days` days (#177), from its history. */
  usage(id: string, days = 7): PackageUsage | null {
    const l = this.packages.get(id);
    if (!l) return null;
    const from = new Date(Date.parse(this.now()) - days * 86_400_000).toISOString();
    const calls = l.history.filter((h) => h.kind === "call" && h.at >= from);
    const ms = calls.map((c) => c.ms ?? 0);
    const memory = calls.map((c) => c.memoryMB ?? 0);
    return {
      days,
      calls: calls.length,
      perDay: Math.round((calls.length / days) * 10) / 10,
      failures: calls.filter((c) => c.ok === false).length,
      msMean: ms.length ? Math.round(ms.reduce((a, b) => a + b, 0) / ms.length) : null,
      msMax: ms.length ? Math.max(...ms) : null,
      memoryMaxMB: memory.length ? Math.max(...memory) : null,
      limitTime: calls.filter((c) => c.limit === "time").length,
      limitMemory: calls.filter((c) => c.limit === "memory").length,
      limits: { ...this.limits, parallel: this.parallel },
      events: {
        delivered: calls.filter((c) => c.call === "event" && c.ok !== false).length,
        open: l.open,
      },
    };
  }

  states(): PackageState[] {
    return [...this.packages.values()].map((l) => ({
      id: l.pkg.id,
      name: l.pkg.name,
      version: l.pkg.version,
      loaded: !!l.check,
      error: l.error,
      account: l.account,
      events: l.pkg.code.events,
      calls: l.calls,
      failures: l.failures,
      lastCall: l.lastCall,
      history: [...l.history],
    }));
  }

  /** Packages that react to an event. Unknown events of the app are refused. */
  subscribers(event: string): string[] {
    if (!(event in this.o.app.events)) return [];
    return [...this.packages.values()]
      .filter((l) => l.check && l.pkg.code.events.includes(event))
      .map((l) => l.pkg.id);
  }

  /** Delivers an event of the app to every package that asked for it; one failure does not stop the others. */
  async event(
    event: string,
    data: Record<string, unknown> = {},
    files?: ReadonlyMap<string, Uint8Array>,
  ): Promise<Array<{ package: string; instance?: string } & CallResult>> {
    const json = JSON.stringify({ ...data, event });
    return Promise.all(
      this.subscribers(event).flatMap((id) =>
        this.instanceIds(id).map(async (instance) => ({
          package: id,
          ...(instance ? { instance } : {}),
          ...(await this.call(id, {
            kind: "event",
            json,
            ...(files ? { files } : {}),
            ...(instance ? { instance } : {}),
          })),
        })),
      ),
    );
  }

  /** The tools of every loaded package whose module answers actions (#192). */
  tools(): PackageToolHandle[] {
    const out: PackageToolHandle[] = [];
    for (const [id, l] of this.packages) {
      if (!l.check?.exports.action) continue;
      // Tools of users' own instances (#396) are not offered yet: an assistant would need the caller's instance.
      if (l.pkg.code.instances === "user") continue;
      // A connection switched off after refusals (#325) or disabled by a person (#653) offers no tools; a package without
      // one left, none at all.
      const on = l.pkg.instances?.filter((i) => !this.isOff(l, i.id));
      if (on ? on.length === 0 : this.isOff(l, undefined)) continue;
      for (const tool of l.pkg.code.tools ?? []) {
        const name = `${id}.${tool.name}`;
        const instances = on?.map((i) => ({ id: i.id, name: i.name }));
        const schema = instances ? withInstance(tool.input, instances) : tool.input;
        out.push({
          name,
          package: id,
          title: { en: tool.title, de: tool.titleDe },
          description: tool.description,
          ...(tool.descriptionDe ? { descriptionDe: tool.descriptionDe } : {}),
          kind: tool.kind,
          ...(tool.level ? { level: tool.level } : {}),
          ...(tool.assistant ? { assistant: tool.assistant } : {}),
          ...(tool.rights ? { rights: tool.rights } : {}),
          ...(schema ? { inputSchema: schema } : {}),
          ...(instances ? { instances } : {}),
          run: (input, context) =>
            this.callTool(id, tool.name, input, false, context?.trace).then(toolAnswer),
          ...(tool.kind === "write"
            ? {
                preview: (input: Record<string, unknown>) =>
                  this.callTool(id, tool.name, input, true).then((r) => {
                    const { text, failed } = toolAnswer(r);
                    if (failed) throw new PreviewRefused(text);
                    return text;
                  }),
              }
            : {}),
        });
      }
    }
    return out;
  }

  /**
   * Called with the whole list of tools after every load and unload, so the app can add and remove them, e.g.
   * `syncTools(mcpTools, list)`. Returns a function that ends the subscription.
   */
  onTools(listener: (tools: PackageToolHandle[]) => void): () => void {
    this.toolListeners.add(listener);
    return () => this.toolListeners.delete(listener);
  }

  private toolsChanged(): void {
    const list = this.tools();
    for (const f of this.toolListeners) {
      try {
        f(list);
      } catch (e) {
        this.o.logger.warn(
          "Tool listener failed",
          { error: String(e) },
          "workbench.log.line.tool-listener-failed",
        );
      }
    }
  }

  /** Calls a tool of a package: the action `tool`; a preview runs on a read-only host. */
  private async callTool(
    id: string,
    tool: string,
    input: Record<string, unknown>,
    preview: boolean,
    trace?: (step: CallStep) => void,
    log?: string[],
  ): Promise<string> {
    const l = this.packages.get(id);
    if (!l?.check?.exports.action || !l.pkg.code.tools?.some((t) => t.name === tool))
      throw new ToolFailed(`${id}.${tool}`, "not loaded");
    // A package with several instances: `instance` names one and is not part of the tool's own input.
    let instance: string | undefined;
    let own = input;
    if (l.pkg.instances) {
      const { instance: named, ...rest } = input;
      own = rest;
      if (typeof named === "string" && named) instance = named;
      else {
        // The only one there is, or the only one in use: the schema does not ask for it then.
        const on = l.pkg.instances.filter((i) => !this.isOff(l, i.id));
        const only = l.pkg.instances.length === 1 ? l.pkg.instances : on;
        if (only.length === 1) instance = only[0]!.id;
      }
      if (!instance)
        throw new ToolFailed(`${id}.${tool}`, "instance missing: name one of the instances");
      if (!l.pkg.instances.some((i) => i.id === instance))
        throw new ToolFailed(`${id}.${tool}`, `no instance ${instance}`);
    }
    const r = await this.call(id, {
      kind: "action",
      json: JSON.stringify({ action: "tool", tool, input: own, preview }),
      ...(preview ? { readOnly: true } : {}),
      ...(instance ? { instance } : {}),
      ...(trace ? { trace } : {}),
      ...(log ? { log } : {}),
    });
    if (!r.ok) throw new ToolFailed(`${id}.${tool}`, r.error ?? `rc ${r.rc}`);
    return r.result;
  }

  /**
   * Tests the connection of a package, or of one of its instances (ADR 0004), with the settings as saved: calls
   * its first read tool that needs no input; an answer the package marks `failed` is a failed test (#399). Read
   * tools change nothing; the call goes into the history like any other, so it is logged. `tool` is null when the
   * package has no such tool. The answer says what was tested and what came back: the input, the tool's text, the
   * lines the package logged and its network calls, so that an admin sees what happened, not only that the package
   * answered.
   */
  async checkConnection(id: string, instance?: string): Promise<ConnectionCheck> {
    const l = this.packages.get(id);
    const tool = l?.pkg.code.tools?.find((t) => t.kind === "read" && !t.input?.required?.length);
    if (!l?.check || !tool) return { ok: false, ms: 0, tool: null, error: "no tool to test with" };
    const started = Date.now();
    const input = instance ? { instance } : {};
    const log: string[] = [];
    const net: NonNullable<ConnectionCheck["net"]> = [];
    const trace = (step: CallStep) => {
      if (step.kind === "net")
        net.push({ method: step.method, host: step.host, status: step.status, count: step.count });
    };
    const seen = () => ({
      input,
      ...(log.length ? { log } : {}),
      ...(net.length ? { net } : {}),
    });
    try {
      const result = await this.callTool(id, tool.name, input, false, trace, log);
      const { text, failed } = toolAnswer(result);
      const cut = (x: string, max: number) => (x.length > max ? `${x.slice(0, max)} …` : x);
      return {
        // An answer the package marks as failed (a refusal, an input the service does not take) is no connection.
        ok: !failed,
        ms: Date.now() - started,
        tool: tool.name,
        ...(failed ? { error: cut(text.trim().split("\n")[0] ?? "", CHECK_ERROR_MAX) } : {}),
        ...seen(),
        answer: cut(text, CHECK_ANSWER_MAX),
      };
    } catch (e) {
      const error = e instanceof ToolFailed ? e.reason : String(e);
      return { ok: false, ms: Date.now() - started, tool: tool.name, error, ...seen() };
    }
  }

  /** Starts an action of a package. */
  action(
    id: string,
    action: string,
    data: Record<string, unknown> = {},
    instance?: string,
  ): Promise<CallResult> {
    const l = this.packages.get(id);
    if (!l?.check?.exports.action || !l.pkg.code.actions)
      return Promise.resolve(this.failed(`package ${id} offers no actions`));
    return this.call(id, {
      kind: "action",
      json: JSON.stringify({ ...data, action }),
      ...(instance ? { instance } : {}),
    });
  }

  /**
   * Tries the package on a sample file (#178) with the settings as they stand in the form: the event or action
   * named in `code.test`, read-only, nothing kept. One line "tried out" goes into the history, without the file.
   */
  async tryOut(
    id: string,
    file: TestFile,
    settings: Record<string, unknown> = {},
    instance?: string,
  ): Promise<TestResult> {
    const l = this.packages.get(id);
    const test = l?.pkg.code.test;
    const empty = { lines: [], notes: [], files: [] };
    const refuse = (error: string): TestResult => ({
      ok: false,
      ms: 0,
      memoryMB: 0,
      error,
      ...empty,
    });
    if (!l?.check || !test) return refuse(`package ${id} offers no test`);
    if (test.action && !l.check?.exports.action) return refuse(`package ${id} offers no actions`);
    if (!fileTypeFits(test.fileTypes, file.type))
      return refuse(`the file type ${file.type || "?"} does not fit ${test.fileTypes.join(", ")}`);
    if (file.bytes.length > TEST_FILE_MAX) return refuse("the file is too large");
    const name = file.name.replace(/[^\w.-]+/g, "_").slice(0, 100) || "sample";
    const base = { test: true, file: name, settings };
    const lines: string[] = [];
    const r = await this.call(id, {
      kind: test.event ? "event" : "action",
      json: JSON.stringify(
        test.event ? { ...base, event: test.event } : { ...base, action: test.action },
      ),
      files: new Map([[name, file.bytes]]),
      test: { lines },
      ...(instance ? { instance } : {}),
    });
    return {
      ok: r.ok,
      ms: r.ms,
      memoryMB: r.memoryMB,
      error: r.error,
      lines,
      ...readTestResult(r.result),
    };
  }

  /**
   * Asks the package what a setting with `lookup` may hold (#805), with the values as they stand in the form; a secret
   * left empty is the stored one. Runs like a test: read-only, one line in the history, and a refused token that
   * somebody is just typing in does not count against the connection.
   */
  async lookUp(
    id: string,
    setting: string,
    values: Readonly<Record<string, unknown>> = {},
    instance?: string,
  ): Promise<LookupResult> {
    const no = (error: string): LookupResult => ({ ok: false, error, entries: [] });
    const l = this.packages.get(id);
    const fields = l?.pkg.code.settings ?? [];
    if (!l?.check?.exports.action || !fields.some((f) => f.key === setting && f.lookup))
      return no(`package ${id} has no list for ${setting}`);
    if (this.isDisabled(l, instance)) return no("the connection is disabled; enable it first");
    // Half a form is fine, but nothing the form could not save reaches the package.
    const settings: Record<string, unknown> = {};
    for (const f of fields) {
      const v = values[f.key];
      if (v === undefined || v === null || (f.type === "secret" && v === "")) continue;
      if (v === "" || checkValue(f, v) === null) settings[f.key] = v;
    }
    const r = await this.call(id, {
      kind: "action",
      json: JSON.stringify({ action: "lookup", setting, settings }),
      test: { lines: [] },
      ...(instance ? { instance } : {}),
    });
    return r.ok ? readLookup(r.result) : no(r.error ?? `rc ${r.rc}`);
  }

  /** Switched itself off after refusals (#325), or disabled by a person (#653). */
  private isOff(l: Loaded, instance: string | undefined): boolean {
    return this.isDisabled(l, instance) || this.isRefused(l, instance);
  }

  private isDisabled(l: Loaded, instance: string | undefined): boolean {
    return (
      (instance ? l.pkg.instances?.find((i) => i.id === instance)?.disabled : l.pkg.disabled) ===
      true
    );
  }

  private isRefused(l: Loaded, instance: string | undefined): boolean {
    return l.off.some((o) => (o.instance ?? "") === (instance ?? ""));
  }

  /**
   * Counts the refusals of one call (its device answered 401 or 403, #325): each is a warning in the system log;
   * `refusals.limit` within `refusals.minutes` switch the connection off, stored, and its tools go away.
   * A host that also answered otherwise in the same call did not refuse: the 401 was a challenge the package
   * answered, as HTTP digest (the FRITZ!Box) does on every call.
   */
  private async refusals(
    l: Loaded,
    instance: string | undefined,
    log: readonly NetLogEntry[],
  ): Promise<void> {
    const no = (e: NetLogEntry) => e.status === 401 || e.status === 403;
    const answered = new Set(log.filter((e) => e.status !== null && !no(e)).map((e) => e.host));
    const refused = log.filter((e) => no(e) && !answered.has(e.host));
    if (!refused.length) return;
    const now = this.now();
    const limit = Math.max(1, this.o.refusals?.limit ?? REFUSAL_LIMIT);
    const minutes = Math.max(1, this.o.refusals?.minutes ?? REFUSAL_MINUTES);
    const since = new Date(Date.parse(now) - minutes * 60_000).toISOString();
    const key = instance ?? "";
    const times = (l.refused.get(key) ?? []).filter((t) => t >= since);
    for (const e of refused) {
      for (let i = 0; i < e.count; i++) times.push(now);
      this.o.logger.warn(
        "Connection refused",
        {
          package: l.pkg.id,
          ...(instance ? { instance } : {}),
          host: e.host,
          status: e.status,
          count: e.count,
        },
        "workbench.log.line.connection-refused",
      );
    }
    l.refused.set(key, times.slice(-limit));
    const last = refused.at(-1)!;
    this.note(l, {
      kind: "log",
      level: 2,
      text: `refused by ${last.host} (${last.status})`,
      ...(instance ? { instance } : {}),
    });
    if (times.length < limit || this.isRefused(l, instance)) return;
    const off: SwitchedOff = {
      ...(instance ? { instance } : {}),
      at: now,
      count: times.length,
      host: last.host,
      status: last.status ?? 0,
    };
    l.off = [...l.off, off];
    l.refused.delete(key);
    await this.o.store.set(switchedOffKey(l.pkg.id), l.off);
    this.o.logger.error(
      "Connection switched off",
      {
        package: l.pkg.id,
        ...(instance ? { instance } : {}),
        refused: times.length,
        minutes,
        host: last.host,
        status: last.status,
      },
      "workbench.log.line.connection-off",
    );
    this.note(l, {
      kind: "log",
      level: 3,
      text: `switched off: refused ${times.length} times within ${minutes} minutes`,
      ...(instance ? { instance } : {}),
    });
    this.toolsChanged();
  }

  /** The connections of a package switched off after refusals (#325). */
  switchedOff(id: string): SwitchedOff[] {
    return [...(this.packages.get(id)?.off ?? [])];
  }

  /**
   * Switches a connection on again that switched itself off (#325); its tools come back. One a person disabled
   * (#653) comes back with `PackageManager.enableInstance`.
   */
  async switchOn(id: string, instance?: string): Promise<void> {
    const l = this.packages.get(id);
    if (!l || !this.isRefused(l, instance)) return;
    l.off = l.off.filter((o) => (o.instance ?? "") !== (instance ?? ""));
    l.refused.delete(instance ?? "");
    await this.o.store.set(switchedOffKey(id), l.off.length ? l.off : undefined);
    this.o.logger.info(
      "Connection switched on",
      {
        package: id,
        ...(instance ? { instance } : {}),
      },
      "workbench.log.line.connection-on",
    );
    this.note(l, {
      kind: "log",
      level: 1,
      text: "switched on again",
      ...(instance ? { instance } : {}),
    });
    this.toolsChanged();
  }

  private failed(error: string): CallResult {
    return { ok: false, rc: null, result: "", ms: 0, memoryMB: 0, error };
  }

  private async slot(): Promise<() => void> {
    if (this.running >= this.parallel) await new Promise<void>((ok) => this.waiting.push(ok));
    this.running++;
    return () => {
      this.running--;
      this.waiting.shift()?.();
    };
  }

  /** One call of one package, queued behind the limit of parallel calls. */
  async call(id: string, input: CallInput): Promise<CallResult> {
    const l = this.packages.get(id);
    if (!l) return this.failed(`package ${id} is not loaded`);
    l.active++;
    try {
      return await this.callLoaded(id, l, input);
    } finally {
      if (--l.active === 0 && l.retired) this.engine.unload(l.code);
    }
  }

  private async callLoaded(id: string, l: Loaded, input: CallInput): Promise<CallResult> {
    if (!l.check || !l.account) return this.failed(l.error ?? `package ${id} is not loaded`);
    if (await this.o.accounts.paused(id))
      return this.failed(`the service account of ${id} is paused`);
    let instance: RunnableInstance | null = null;
    if (l.pkg.instances || l.pkg.code.instances === "user") {
      const list = l.pkg.instances ?? [];
      // An instance of a user (#396) is only ever called by name: the first one is someone else's.
      instance =
        (input.instance
          ? list.find((i) => i.id === input.instance)
          : l.pkg.code.instances === "user"
            ? undefined
            : list[0]) ?? null;
      // A test on a sample file brings its own settings and may run before there is a connection (#657).
      const free = input.test && !input.instance && l.pkg.code.instances !== "user";
      if (!instance && !free)
        return this.failed(`package ${id} has no instance ${input.instance ?? ""}`);
    }
    if (!input.test && this.isOff(l, instance?.id))
      return this.failed(
        `the connection${instance ? ` ${instance.id}` : ""} of ${id} is ${
          this.isDisabled(l, instance?.id)
            ? "disabled; enable it"
            : "switched off: its device refused it again and again; switch it on"
        } under Connections`,
      );
    // A call of an instance reaches only the addresses confirmed in that instance's settings.
    const confirmed = instance ? (instance.confirmed ?? []) : (l.pkg.confirmed ?? []);
    const pinned = instance ? instance.pinned : l.pkg.pinned;
    l.open++;
    const free = await this.slot();
    l.open--;
    const prepared = await this.withSettings(id, input.json, instance);
    const host = await packageHost({
      pkg: { id, name: l.pkg.name },
      account: l.account,
      accounts: this.o.accounts,
      store: this.o.store,
      logger: this.o.logger,
      network: {
        manifest: l.pkg.code.network,
        confirmed,
        ...(pinned ? { pinned } : {}),
        ...(l.pkg.trusted?.length ? { trusted: l.pkg.trusted } : {}),
        ...(instance?.user?.length ? { user: instance.user } : {}),
      },
      ...(input.files ? { files: input.files } : {}),
      callMs: this.limits.seconds * 1000,
      ...(input.test || input.readOnly ? { readOnly: true } : {}),
      ...(this.o.fetch ? { fetch: this.o.fetch } : {}),
      // A traced call takes its requests raw (#411); the request log keeps them only when it is set to.
      ...(input.trace ? { raw: { secrets: prepared.secrets } } : {}),
    });
    try {
      const r = await this.engine.run(l.code, {
        input: { kind: input.kind, json: prepared.json },
        limits: this.limits,
        host,
        log: (level, text) => {
          if (input.test) input.test.lines.push(text);
          else this.note(l, { kind: "log", level, text });
          if (input.log && input.log.length < CHECK_LOG_MAX) input.log.push(text);
        },
      });
      if (input.test) {
        this.note(l, {
          kind: "test",
          ok: r.ok,
          call: input.kind,
          ms: r.ms,
          memoryMB: r.memoryMB,
          ...(r.ok ? {} : { error: r.error ?? `rc ${r.rc}` }),
          text: `test ${r.ok ? "ok" : "failed"} in ${r.ms} ms`,
        });
        return r;
      }
      const said = r.ok ? toolFailure(input.json, r.result) : null;
      // What the history and the marks go by: an answer "could not do it" is no success (#657).
      const ok = r.ok && said?.error === undefined;
      const error = r.ok ? said?.error : (r.error ?? `rc ${r.rc}`);
      l.calls++;
      l.lastCall = this.now();
      if (!ok) l.failures++;
      const net = host.netLog();
      await this.refusals(l, instance?.id, net);
      if (input.trace) {
        for (const { from: _from, until: _until, ...e } of net) input.trace({ kind: "net", ...e });
        input.trace({
          kind: "run",
          ms: r.ms,
          memoryMB: r.memoryMB,
          ok: r.ok,
          ...(r.ok ? {} : { error: r.error ?? `rc ${r.rc}` }),
        });
      }
      const about = aboutOf(input.json);
      const limit = r.ok
        ? undefined
        : r.error?.startsWith("time limit")
          ? ("time" as const)
          : r.error?.startsWith("memory limit")
            ? ("memory" as const)
            : undefined;
      this.note(l, {
        kind: "call",
        ok,
        call: input.kind,
        ...(about.name ? { name: about.name } : {}),
        ms: r.ms,
        memoryMB: r.memoryMB,
        ...(limit ? { limit } : {}),
        ...(error === undefined ? {} : { error }),
        ...(said?.refused ? { refused: true as const } : {}),
        ...(about.item ? { item: about.item } : {}),
        ...(instance ? { instance: instance.id } : {}),
        text: `${input.kind} ${ok ? (said ? "refused" : "ok") : `failed: ${error}`} in ${r.ms} ms`,
      });
      this.o.logger[r.ok ? "debug" : "warn"](
        "Package call",
        {
          package: id,
          by: l.account.name ?? l.account.id,
          ...(instance ? { instance: instance.id } : {}),
          kind: input.kind,
          ok: r.ok,
          ms: r.ms,
          ...(r.error ? { error: r.error } : {}),
        },
        "workbench.log.line.package-call",
      );
      return r;
    } finally {
      host.close();
      free();
    }
  }
}

/**
 * Whether a tool's answer says it could not do its job (`failed`, #657). Without an input the reason lies with the
 * connection (address missing, device not reachable): its first line is the error of the call. With an input it may
 * be the input, whose words can come back in the answer: then only the fact is kept.
 */
function toolFailure(json: string, result: string): { error?: string; refused?: true } | null {
  const answer = toolAnswer(result);
  if (!answer.failed) return null;
  try {
    const x = JSON.parse(json) as { action?: unknown; input?: unknown };
    if (x.action !== "tool") return null;
    if (x.input && typeof x.input === "object" && Object.keys(x.input).length)
      return { refused: true };
  } catch {
    return null;
  }
  const line = answer.text.trim().split("\n")[0] ?? "";
  return {
    error:
      line.length > CHECK_ERROR_MAX
        ? `${line.slice(0, CHECK_ERROR_MAX)} …`
        : line || "the package could not do it",
  };
}

/** Name and item of a call from its JSON; only short ids, never content. */
function aboutOf(json: string): { name?: string; item?: string } {
  try {
    const x = JSON.parse(json) as Record<string, unknown>;
    const name =
      typeof x.event === "string" ? x.event : typeof x.action === "string" ? x.action : "";
    const item = typeof x.item === "string" && x.item.length <= 100 ? x.item : "";
    return { ...(name ? { name } : {}), ...(item ? { item } : {}) };
  } catch {
    return {};
  }
}

/** Notes and files of a test's result, if it is JSON in that shape; anything else is one note. */
function readTestResult(result: string): Pick<TestResult, "notes" | "files"> {
  if (!result.trim()) return { notes: [], files: [] };
  let x: unknown;
  try {
    x = JSON.parse(result);
  } catch {
    return { notes: [{ text: result.slice(0, 2000) }], files: [] };
  }
  const o = x && typeof x === "object" && !Array.isArray(x) ? (x as Record<string, unknown>) : {};
  const notes = (Array.isArray(o.notes) ? o.notes : [])
    .filter((n): n is Record<string, unknown> => !!n && typeof n === "object")
    .filter((n) => typeof n.text === "string")
    .slice(0, 200)
    .map((n) => ({
      ...(typeof n.page === "number" && n.page > 0 ? { page: Math.floor(n.page) } : {}),
      text: String(n.text).slice(0, 500),
    }));
  const files = (Array.isArray(o.files) ? o.files : [])
    .filter((f): f is Record<string, unknown> => !!f && typeof f === "object")
    .filter((f) => typeof f.name === "string" && typeof f.data === "string")
    .slice(0, 10)
    .map((f) => ({
      name: String(f.name)
        .replace(/[^\w.-]+/g, "_")
        .slice(0, 100),
      type:
        typeof f.type === "string" && /^[a-z]+\/[\w.+-]+$/.test(f.type)
          ? f.type
          : "application/octet-stream",
      data: String(f.data),
    }));
  if (!notes.length && !files.length && !Object.keys(o).length)
    return { notes: [{ text: result.slice(0, 2000) }], files: [] };
  return { notes, files };
}

/**
 * The input schema of a tool of a package with several instances (ADR 0004): `instance` with the ids and names,
 * required when there is more than one.
 */
export function withInstance(
  input: PackageTool["input"],
  instances: ReadonlyArray<{ id: string; name: string }>,
): NonNullable<PackageTool["input"]> {
  const base = input ?? { type: "object" as const };
  const required = (base.required ?? []).filter((r) => r !== "instance");
  return {
    ...base,
    properties: {
      ...base.properties,
      instance: {
        type: "string",
        enum: instances.map((i) => i.id),
        description: `Which instance: ${instances.map((i) => `${i.id} (${i.name})`).join(", ")}.`,
      },
    },
    ...(instances.length > 1
      ? { required: [...required, "instance"] }
      : required.length
        ? { required }
        : {}),
  };
}
