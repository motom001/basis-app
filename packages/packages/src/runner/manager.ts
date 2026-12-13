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
  /** Pinned certificates of confirmed HTTPS addresses: origin → SHA-256 fingerprint (#193). */
  pinned?: Record<string, string>;
}

/** One line of a package's history: a call or a log line of its code. */
export interface HistoryLine {
  at: string;
  kind: "call" | "log";
  text: string;
  level?: number;
  ok?: boolean;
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
  /** Calls at once over all packages. */
  parallel?: number;
  /** For tests. */
  fetch?: typeof globalThis.fetch;
  now?: () => string;
}

/** Lines of history kept per package. */
export const HISTORY_LINES = 200;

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

  constructor(private readonly o: RunnerOptions) {
    this.limits = { ...DEFAULT_LIMITS, ...o.limits };
    this.parallel = Math.max(1, o.parallel ?? 2);
  }

  private now() {
    return this.o.now?.() ?? new Date().toISOString();
  }

  private note(l: Loaded, line: Omit<HistoryLine, "at">) {
    l.history.push({ at: this.now(), ...line });
    if (l.history.length > HISTORY_LINES) l.history.splice(0, l.history.length - HISTORY_LINES);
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
      this.packages.set(pkg.id, {
        pkg,
        module,
        check,
        error,
        account,
        calls: before?.calls ?? 0,
        failures: before?.failures ?? 0,
        lastCall: before?.lastCall ?? null,
        history: before?.history ?? [],
      });
    }
    return this.states();
  }

  /** Unloads a package (it was removed); its service account goes with it. */
  async unload(id: string): Promise<void> {
    this.packages.delete(id);
    await this.o.accounts.remove(id);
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
    const free = await this.slot();
    const host = await packageHost({
      pkg: { id, name: l.pkg.name },
      account: l.account,
      accounts: this.o.accounts,
      store: this.o.store,
      logger: this.o.logger,
      network: {
        manifest: l.pkg.code.network,
        confirmed: l.pkg.confirmed ?? [],
        ...(l.pkg.pinned ? { pinned: l.pkg.pinned } : {}),
      },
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
      this.note(l, {
        kind: "call",
        ok: r.ok,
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
