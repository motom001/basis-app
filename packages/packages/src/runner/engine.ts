/**
 * Where the code of packages runs: in a process of its own with few rights (`ProcessEngine`, the default), or in
 * worker threads of the app (`LocalEngine`). From Ablago (motom001/dms), path server/src/laeufer.
 */
import { existsSync, readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import type { Logger } from "../ports.js";
import { IsolatedProcess, type ProcessExit } from "./isolated.js";
import { loadModule, ModuleError, type ModuleCheck, type ModuleCheckOptions } from "./module.js";
import type { FromProcess, ToProcess } from "./process.js";
import {
  CallStopped,
  DEFAULT_LIMITS,
  runInWorker,
  type CallOptions,
  type CallResult,
} from "./run.js";
import type { HostAnswer } from "./worker.js";

/** One call of a loaded module; the engine knows the rest. */
export type EngineCall = Omit<CallOptions, "module" | "check" | "workerUrl" | "execArgv">;

export interface CallEngine {
  /** Checks a module and keeps it under `id`, in place of the one before. Throws a `ModuleError`. */
  load(id: string, bytes: Uint8Array, options?: ModuleCheckOptions): Promise<ModuleCheck>;
  unload(id: string): void;
  /** Runs one call. Never throws: what fails gives `ok: false` with the reason. */
  run(id: string, call: EngineCall): Promise<CallResult>;
  /** Ends everything for good: later modules and calls are refused. */
  stop(): void;
}

const failed = (error: string, key: string, values: Record<string, string>): CallResult => ({
  ok: false,
  rc: null,
  result: "",
  ms: 0,
  memoryMB: 0,
  error,
  reason: { key, values },
});
const notStarted = (reason: string) =>
  failed(`the call could not be started: ${reason}`, "call.notStarted", { reason });

/** Runs calls in worker threads of the app itself. */
export class LocalEngine implements CallEngine {
  private readonly modules = new Map<string, ReturnType<typeof loadModule>>();
  private stopped = false;

  async load(id: string, bytes: Uint8Array, options?: ModuleCheckOptions): Promise<ModuleCheck> {
    if (this.stopped) throw new Error("the app is stopping");
    this.modules.delete(id);
    const loaded = loadModule(bytes, options);
    this.modules.set(id, loaded);
    return loaded.check;
  }
  unload(id: string): void {
    this.modules.delete(id);
  }
  async run(id: string, call: EngineCall): Promise<CallResult> {
    const loaded = this.modules.get(id);
    return loaded ? runInWorker({ ...call, ...loaded }) : notStarted("the module is not loaded");
  }
  stop(): void {
    this.stopped = true;
    this.modules.clear();
  }
}

export interface ProcessEngineOptions {
  /** The file of the process: `process.js` of this package, or an app's own bundle of it. */
  file: URL;
  /** What the process may read. Default: the folder of the file. */
  read?: readonly string[];
  logger: Logger;
  /** The process started, e.g. to lower its priority. */
  started?: (pid: number) => void;
  /** How long the process may be silent after the time limit of a call before it is replaced (ms). */
  graceMs?: number;
  /** How long starting the process and checking a module may take (ms). */
  loadMs?: number;
}

/** The process answers this long after the time limit of a call at the latest (ms). */
export const GRACE_MS = 10_000;
/** Starting the process and checking a module take this long at most (ms). */
export const LOAD_MS = 30_000;
/** After so many failed starts in a row waiting modules are refused. */
const STARTS_MAX = 2;

interface Module {
  id: string;
  bytes: Uint8Array;
  options: ModuleCheckOptions;
  /** Number of the attempt in the running process, 0 without one; answers to others do not count. */
  load: number;
  /** Waiting for the first check; a module that passed it is only loaded again after a restart. */
  first: {
    resolve: (c: ModuleCheck) => void;
    reject: (e: Error) => void;
    clock: ReturnType<typeof setTimeout>;
  } | null;
  answered: boolean;
  /** The process ended during its check while calls were running, so either may be the reason. */
  suspect: boolean;
}

interface Running {
  id: string;
  call: EngineCall;
  sent: boolean;
  clock: ReturnType<typeof setTimeout>;
  resolve: (r: CallResult) => void;
}

/**
 * Runs calls in a process of its own. It starts with the first module and ends with the last. When it crashes, the
 * calls in it fail, it starts again with the same modules, and calls that come meanwhile wait for it.
 */
export class ProcessEngine implements CallEngine {
  private readonly modules = new Map<string, Module>();
  private readonly calls = new Map<number, Running>();
  private readonly child: IsolatedProcess<ToProcess, FromProcess>;
  private ready = false;
  private stopped = false;
  private failedStarts = 0;
  /** Replaced because of a module that is already refused, so no other one is to blame. */
  private replaced = false;
  private next = 1;

  constructor(private readonly o: ProcessEngineOptions) {
    this.child = new IsolatedProcess({
      file: o.file,
      ...(o.read ? { read: o.read } : {}),
      ...(o.started ? { started: o.started } : {}),
      message: (m: FromProcess) => this.take(m),
      crashed: (exit) => this.crashed(exit),
      restart: () => this.modules.size > 0,
      output: (text, stream) =>
        o.logger.warn(
          "Package process",
          { stream, text: text.trim().slice(0, 500) },
          "workbench.log.line.package-process",
        ),
    });
  }

  get pid(): number | null {
    return this.child.pid;
  }

  load(id: string, bytes: Uint8Array, options: ModuleCheckOptions = {}): Promise<ModuleCheck> {
    if (this.stopped) return Promise.reject(new Error("the app is stopping"));
    this.drop(id);
    return new Promise((resolve, reject) => {
      const clock = setTimeout(() => this.unanswered(m), this.o.loadMs ?? LOAD_MS);
      const m: Module = {
        ...{ id, bytes, options, load: 0, answered: false, suspect: false },
        first: { resolve, reject, clock },
      };
      this.modules.set(id, m);
      if (this.ready) this.sendModule(m);
      else if (this.child.pid === null) this.child.start();
    });
  }

  unload(id: string): void {
    this.drop(id);
    if (this.modules.size) this.child.send({ kind: "unload", id });
    else this.end("the package was removed");
  }

  run(id: string, call: EngineCall): Promise<CallResult> {
    if (!this.modules.has(id)) return Promise.resolve(notStarted("the module is not loaded"));
    return new Promise((resolve) => {
      const nr = this.next++;
      this.calls.set(nr, { id, call, sent: false, clock: this.clock(nr, call), resolve });
      if (this.ready) this.sendCall(nr);
    });
  }

  stop(): void {
    this.stopped = true;
    for (const id of [...this.modules.keys()]) this.drop(id);
    this.end("the app is stopping");
  }

  /** Ends the process; calls still open fail with the reason. */
  private end(reason: string): void {
    this.ready = false;
    this.child.stop();
    for (const nr of [...this.calls.keys()]) this.finish(nr, notStarted(reason));
  }

  private drop(id: string): void {
    const m = this.modules.get(id);
    if (m) this.refuse(m, new Error("the module was replaced or removed"));
  }

  private refuse(m: Module, reason: Error): void {
    if (this.modules.get(m.id) === m) this.modules.delete(m.id);
    if (!m.first) return;
    clearTimeout(m.first.clock);
    m.first.reject(reason);
    m.first = null;
  }

  /** The process did not start, or it hangs in the check: the module is refused and the process replaced. */
  private unanswered(m: Module): void {
    this.refuse(m, new ModuleError("module.noProcess"));
    if (this.modules.size) {
      this.replaced = this.ready;
      this.child.kill();
    } else this.end("the process for packages does not answer");
  }

  /** A call has its time limit and the grace, once for waiting and again for running. */
  private clock(nr: number, call: EngineCall): ReturnType<typeof setTimeout> {
    const seconds = call.limits?.seconds ?? DEFAULT_LIMITS.seconds;
    return setTimeout(() => this.overdue(nr), seconds * 1000 + (this.o.graceMs ?? GRACE_MS));
  }

  private sendModule(m: Module): void {
    m.load = this.next++;
    m.answered = false;
    this.child.send({
      kind: "load",
      load: m.load,
      id: m.id,
      bytes: m.bytes,
      options: m.options,
    });
  }

  private sendCall(nr: number): void {
    const c = this.calls.get(nr)!;
    c.sent = true;
    clearTimeout(c.clock);
    c.clock = this.clock(nr, c.call);
    this.child.send({
      kind: "call",
      call: nr,
      id: c.id,
      input: c.call.input,
      limits: c.call.limits ?? {},
      ...(c.call.waitMs === undefined ? {} : { waitMs: c.call.waitMs }),
    });
  }

  private finish(nr: number, result: CallResult): void {
    const c = this.calls.get(nr);
    if (!c) return;
    this.calls.delete(nr);
    clearTimeout(c.clock);
    c.resolve(result);
  }

  /** No end long after the time limit: the process hangs or never came up, and is replaced. */
  private overdue(nr: number): void {
    if (!this.calls.get(nr)?.sent)
      this.finish(nr, notStarted("the process for packages does not start"));
    this.child.kill();
  }

  private crashed(exit: ProcessExit): void {
    const wasReady = this.ready;
    this.ready = false;
    const { code, signal, restarts } = exit;
    const reason = String(signal ?? code ?? exit.output);
    this.o.logger.error(
      "Package process ended, it starts again",
      {
        ...{ code, signal, restarts },
        output: exit.output.slice(-300),
      },
      "workbench.log.line.package-process-ended",
    );
    const running = [...this.calls].filter(([, c]) => c.sent);
    for (const [nr] of running)
      this.finish(
        nr,
        failed(`the process for packages ended: ${reason}`, "call.processEnded", { reason }),
      );
    if (wasReady) {
      if (!this.replaced) this.blame(running.length > 0);
    } else if (++this.failedStarts >= STARTS_MAX)
      for (const m of [...this.modules.values()])
        if (m.first) this.refuse(m, new ModuleError("module.noProcess"));
    this.replaced = false;
    for (const m of this.modules.values()) m.load = 0;
  }

  /**
   * Modules are checked in order: the first without an answer ended the process and is not tried again. When calls
   * were running, one of them may have done it, so the module gets a second try.
   */
  private blame(callsRunning: boolean): void {
    const open = [...this.modules.values()].filter((m) => m.load > 0 && !m.answered);
    const guilty = open.find((m) => m.load === Math.min(...open.map((x) => x.load)));
    if (!guilty?.first) return;
    if (callsRunning && !guilty.suspect) guilty.suspect = true;
    else this.refuse(guilty, new ModuleError("module.processEnded"));
  }

  private take(m: FromProcess): void {
    switch (m.kind) {
      case "ready":
        this.ready = true;
        this.failedStarts = 0;
        for (const x of this.modules.values()) this.sendModule(x);
        for (const nr of this.calls.keys()) this.sendCall(nr);
        return;
      case "loaded":
      case "refused":
        this.checked(m);
        return;
      case "end":
        this.child.settled();
        this.finish(m.call, m.result);
        return;
      case "log":
        this.calls.get(m.call)?.call.log?.(m.level, m.text, m.reason);
        return;
      case "part":
        this.calls.get(m.call)?.call.part?.(m.text);
        return;
      case "ask":
        void this.answer(m);
    }
  }

  private checked(m: Extract<FromProcess, { kind: "loaded" | "refused" }>): void {
    const x = [...this.modules.values()].find((y) => y.load === m.load);
    if (!x) return;
    x.answered = true;
    if (m.kind === "refused") {
      if (!x.first)
        this.o.logger.error(
          "Package code refused after a restart",
          { module: x.id, key: m.key },
          "workbench.log.line.package-code-refused",
        );
      this.refuse(x, new ModuleError(m.key, m.values));
      if (!this.modules.size) this.end("the module was refused");
      return;
    }
    if (x.first) clearTimeout(x.first.clock);
    x.first?.resolve(m.check);
    x.first = null;
  }

  private async answer({ call, ask, request }: Extract<FromProcess, { kind: "ask" }>) {
    const c = this.calls.get(call);
    if (!c) return;
    // The call may have ended meanwhile, with its process.
    const reply = (answer: HostAnswer) => {
      if (this.calls.has(call)) this.child.send({ kind: "answer", call, ask, answer });
    };
    try {
      const { status, body } = await c.call.host(request);
      // Throws when the answer cannot be copied to the process.
      reply({ status, body });
    } catch (e) {
      if (e instanceof CallStopped)
        this.child.send({ kind: "stop", call, ask, message: e.message });
      else {
        const text = e instanceof Error ? e.message : String(e);
        reply({ status: 500, body: new TextEncoder().encode(text) });
      }
    }
  }
}

/** The engine of `PackageRunner`: a process of its own where its file is found, else the app itself. */
export function defaultEngine(logger: Logger): CallEngine {
  // From source (tests) there is no built file to start.
  if (import.meta.url.endsWith(".ts")) return new LocalEngine();
  const file = new URL("./process.js", import.meta.url);
  const pkg = new URL("../../package.json", import.meta.url);
  if (existsSync(file) && isThisPackage(pkg))
    return new ProcessEngine({
      file,
      read: [fileURLToPath(new URL(".", file)), fileURLToPath(pkg)],
      logger,
    });
  logger.error(
    "Package code cannot run: the server is bundled without the files of the package process (see README of @basis-app/packages)",
    undefined,
    "workbench.log.line.package-code-unavailable",
  );
  return new LocalEngine();
}

/** In a bundle the same paths may lead to files of the app. */
function isThisPackage(file: URL): boolean {
  try {
    const { name } = JSON.parse(readFileSync(file, "utf8")) as { name?: unknown };
    return name === "@basis-app/packages";
  } catch {
    return false;
  }
}
