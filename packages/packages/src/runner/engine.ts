/**
 * Where the code of packages runs: in a process of its own with few rights (`ProcessEngine`, the default), or in
 * worker threads of the app (`LocalEngine`). From Ablago (motom001/dms), path server/src/laeufer.
 */
import { existsSync } from "node:fs";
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

  async load(id: string, bytes: Uint8Array, options?: ModuleCheckOptions): Promise<ModuleCheck> {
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
}

/** The process answers this long after the time limit of a call at the latest (ms). */
export const GRACE_MS = 10_000;

interface Module {
  id: string;
  bytes: Uint8Array;
  options: ModuleCheckOptions;
  /** Number of the last attempt; answers to earlier ones no longer count. */
  load: number;
  /** Waiting for the first check; a module that passed it is only loaded again after a restart. */
  first: { resolve: (c: ModuleCheck) => void; reject: (e: Error) => void } | null;
  answered: boolean;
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
        o.logger.warn("Package process", { stream, text: text.trim().slice(0, 500) }),
    });
  }

  get pid(): number | null {
    return this.child.pid;
  }

  load(id: string, bytes: Uint8Array, options: ModuleCheckOptions = {}): Promise<ModuleCheck> {
    this.drop(id);
    return new Promise((resolve, reject) => {
      const m: Module = {
        ...{ id, bytes, options, load: 0, answered: false },
        first: { resolve, reject },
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
      const seconds = call.limits?.seconds ?? DEFAULT_LIMITS.seconds;
      const clock = setTimeout(
        () => this.overdue(nr),
        seconds * 1000 + (this.o.graceMs ?? GRACE_MS),
      );
      this.calls.set(nr, { id, call, sent: false, clock, resolve });
      if (this.ready) this.sendCall(nr);
    });
  }

  stop(): void {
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
    this.modules.delete(id);
    m?.first?.reject(new Error("the module was replaced or removed"));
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

  /** No end long after the time limit: the process hangs and is replaced, or it never came up. */
  private overdue(nr: number): void {
    if (this.calls.get(nr)?.sent) this.child.kill();
    else this.finish(nr, notStarted("the process for packages does not start"));
  }

  private crashed(exit: ProcessExit): void {
    this.ready = false;
    const { code, signal, restarts } = exit;
    const reason = String(signal ?? code ?? exit.output);
    this.o.logger.error("Package process ended, it starts again", {
      ...{ code, signal, restarts },
      output: exit.output.slice(-300),
    });
    for (const [nr, c] of [...this.calls])
      if (c.sent)
        this.finish(
          nr,
          failed(`the process for packages ended: ${reason}`, "call.processEnded", { reason }),
        );
    // Modules are checked in order: the first without an answer ended the process. It is not tried again.
    const open = [...this.modules.values()].filter((m) => m.load > 0 && !m.answered);
    const guilty = open.find((m) => m.load === Math.min(...open.map((x) => x.load)));
    if (guilty?.first) {
      this.modules.delete(guilty.id);
      guilty.first.reject(new ModuleError("module.processEnded"));
    }
  }

  private take(m: FromProcess): void {
    switch (m.kind) {
      case "ready":
        this.ready = true;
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
    const { first } = x;
    x.first = null;
    if (m.kind === "loaded") {
      first?.resolve(m.check);
      return;
    }
    this.modules.delete(x.id);
    first?.reject(new ModuleError(m.key, m.values));
    if (!this.modules.size) this.end("the module was refused");
  }

  private async answer({ call, ask, request }: Extract<FromProcess, { kind: "ask" }>) {
    const c = this.calls.get(call);
    if (!c) return;
    let answer: HostAnswer;
    try {
      const { status, body } = await c.call.host(request);
      answer = { status, body };
    } catch (e) {
      if (e instanceof CallStopped) {
        this.child.send({ kind: "stop", call, ask, message: e.message });
        return;
      }
      const text = e instanceof Error ? e.message : String(e);
      answer = { status: 500, body: new TextEncoder().encode(text) };
    }
    // The call may have ended meanwhile, with its process.
    if (this.calls.has(call)) this.child.send({ kind: "answer", call, ask, answer });
  }
}

/** The engine of `PackageRunner`: a process of its own where its file is found, else the app itself. */
export function defaultEngine(logger: Logger): CallEngine {
  // From source (tests) there is no built file to start.
  if (import.meta.url.endsWith(".ts")) return new LocalEngine();
  const file = new URL("./process.js", import.meta.url);
  const pkg = new URL("../../package.json", import.meta.url);
  if (existsSync(file) && existsSync(pkg))
    return new ProcessEngine({
      file,
      read: [fileURLToPath(new URL(".", file)), fileURLToPath(pkg)],
      logger,
    });
  logger.warn(
    "Package code runs inside the app: the file of its own process is missing (bundled server?)",
  );
  return new LocalEngine();
}
