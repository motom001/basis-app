/**
 * The package runner as the app sees it: holds the checked modules of installed packages with code, delivers the
 * app's events to the packages that asked for them, starts actions, and keeps a short history per package. Calls
 * run one per fresh worker thread (limits on memory and time), at most `parallel` at once; one slow package does
 * not hold up the others beyond that. Every call acts through the package's service account.
 * From Ablago (motom001/dms), paths server/src/laeufer/verwaltung*.ts, without Ablago's own interfaces (vectors,
 * answers, OCR, translation), which come back through the app's events and actions.
 */
import type { Actor, Logger, RunnerApp, ServiceAccounts, Store } from "../ports.js";
import type { PackageCode } from "./code.js";
import { packageHost } from "./host.js";
import { loadModule, ModuleError, type ModuleCheck } from "./module.js";
import { DEFAULT_LIMITS, runInWorker, type CallResult, type Limits } from "./run.js";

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
}

/** One line of a package's history: a call or a log line of its code. */
export interface HistoryLine {
  at: string;
  kind: "call" | "log";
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
  /** What the call was about, from `item` of the event's or action's data (an id, never content). */
  item?: string;
}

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
  /** For tests. */
  fetch?: typeof globalThis.fetch;
  now?: () => string;
}

/** Lines of history kept per package at most, besides `keepDays`. */
export const HISTORY_LINES = 2000;
/** Days a line of history is kept unless the app says otherwise. */
export const HISTORY_DAYS = 30;
/** Store key of a package's history, so it survives a restart. */
export const historyKey = (packageId: string) => `packages.history.${packageId}`;

interface Loaded {
  pkg: RunnablePackage;
  module: WebAssembly.Module | null;
  check: ModuleCheck | null;
  error: string | null;
  account: Actor | null;
  calls: number;
  failures: number;
  lastCall: string | null;
  history: HistoryLine[];
  /** Calls waiting for a free slot. */
  open: number;
}

export interface CallInput {
  kind: "event" | "action";
  /** The JSON the module gets: `{ "event": name, ... }` or `{ "action": name, ... }`. */
  json: string;
  files?: ReadonlyMap<string, Uint8Array>;
}

export class PackageRunner {
  private readonly packages = new Map<string, Loaded>();
  private running = 0;
  private readonly waiting: Array<() => void> = [];
  readonly limits: Limits;
  private readonly parallel: number;
  private saving: Promise<void> = Promise.resolve();

  constructor(private readonly o: RunnerOptions) {
    this.limits = { ...DEFAULT_LIMITS, ...o.limits };
    this.parallel = Math.max(1, o.parallel ?? 2);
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
        this.o.logger.warn("Package history not saved", { package: id, error: String(e) });
      });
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
    for (const id of [...this.packages.keys()]) if (!ids.has(id)) this.packages.delete(id);
    for (const pkg of list) {
      const before = this.packages.get(pkg.id);
      if (before && before.pkg.version === pkg.version && before.module) {
        before.pkg = pkg;
        continue;
      }
      let module: WebAssembly.Module | null = null;
      let check: ModuleCheck | null = null;
      let error: string | null = null;
      try {
        ({ module, check } = loadModule(pkg.module));
      } catch (e) {
        error =
          e instanceof ModuleError ? `${e.key} ${JSON.stringify(e.values)}` : (e as Error).message;
        this.o.logger.warn("Package code not loaded", { package: pkg.id, error });
      }
      let account: Actor | null = null;
      if (module) {
        try {
          account = await this.o.accounts.ensure({ id: pkg.id, name: pkg.name }, pkg.code.rights);
        } catch (e) {
          error = `service account: ${(e as Error).message}`;
          module = null;
        }
      }
      const history =
        before?.history ?? (await this.o.store.get<HistoryLine[]>(historyKey(pkg.id))) ?? [];
      const loaded: Loaded = {
        pkg,
        module,
        check,
        error,
        account,
        calls: before?.calls ?? 0,
        failures: before?.failures ?? 0,
        lastCall: before?.lastCall ?? null,
        history: Array.isArray(history) ? history : [],
        open: before?.open ?? 0,
      };
      this.trim(loaded);
      this.packages.set(pkg.id, loaded);
    }
    return this.states();
  }

  /** Unloads a package (it was removed); its service account and its history go with it. */
  async unload(id: string): Promise<void> {
    this.packages.delete(id);
    await this.o.accounts.remove(id);
    await this.saving;
    await this.o.store.set(historyKey(id), []);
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
      loaded: !!l.module,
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
      .filter((l) => l.module && l.pkg.code.events.includes(event))
      .map((l) => l.pkg.id);
  }

  /** Delivers an event of the app to every package that asked for it; one failure does not stop the others. */
  async event(
    event: string,
    data: Record<string, unknown> = {},
    files?: ReadonlyMap<string, Uint8Array>,
  ): Promise<Array<{ package: string } & CallResult>> {
    const json = JSON.stringify({ ...data, event });
    return Promise.all(
      this.subscribers(event).map(async (id) => ({
        package: id,
        ...(await this.call(id, { kind: "event", json, ...(files ? { files } : {}) })),
      })),
    );
  }

  /** Starts an action of a package. */
  action(id: string, action: string, data: Record<string, unknown> = {}): Promise<CallResult> {
    const l = this.packages.get(id);
    if (!l?.module || !l.pkg.code.actions || !l.check?.exports.action)
      return Promise.resolve(this.failed(`package ${id} offers no actions`));
    return this.call(id, { kind: "action", json: JSON.stringify({ ...data, action }) });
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
    if (!l?.module || !l.check || !l.account)
      return this.failed(l?.error ?? `package ${id} is not loaded`);
    if (await this.o.accounts.paused(id))
      return this.failed(`the service account of ${id} is paused`);
    l.open++;
    const free = await this.slot();
    l.open--;
    const host = await packageHost({
      pkg: { id, name: l.pkg.name },
      account: l.account,
      accounts: this.o.accounts,
      store: this.o.store,
      logger: this.o.logger,
      network: { manifest: l.pkg.code.network, confirmed: l.pkg.confirmed ?? [] },
      ...(input.files ? { files: input.files } : {}),
      callMs: this.limits.seconds * 1000,
      ...(this.o.fetch ? { fetch: this.o.fetch } : {}),
    });
    try {
      const r = await runInWorker({
        module: l.module,
        check: l.check,
        input: { kind: input.kind, json: input.json },
        limits: this.limits,
        host,
        log: (level, text) => this.note(l, { kind: "log", level, text }),
      });
      l.calls++;
      l.lastCall = this.now();
      if (!r.ok) l.failures++;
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
        ok: r.ok,
        call: input.kind,
        ...(about.name ? { name: about.name } : {}),
        ms: r.ms,
        memoryMB: r.memoryMB,
        ...(limit ? { limit } : {}),
        ...(r.ok ? {} : { error: r.error ?? `rc ${r.rc}` }),
        ...(about.item ? { item: about.item } : {}),
        text: `${input.kind} ${r.ok ? "ok" : `failed: ${r.error ?? `rc ${r.rc}`}`} in ${r.ms} ms`,
      });
      this.o.logger[r.ok ? "debug" : "warn"]("Package call", {
        package: id,
        by: l.account.name ?? l.account.id,
        kind: input.kind,
        ok: r.ok,
        ms: r.ms,
        ...(r.error ? { error: r.error } : {}),
      });
      return r;
    } finally {
      host.close();
      free();
    }
  }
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
