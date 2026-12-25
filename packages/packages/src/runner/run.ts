/**
 * Package runner: runs one call of a checked module in a fresh worker thread with limits on memory and time, and
 * answers the module's requests through a host the caller passes in.
 * From Ablago (motom001/dms), path server/src/laeufer/prozess.ts (starteWorker).
 *
 * The host decides everything the package may do (API with its service account, network to confirmed hosts,
 * files of the event, its key-value store). The runner itself grants nothing.
 */
import { MessageChannel, Worker } from "node:worker_threads";
import type { ModuleCheck } from "./module.js";
import type { CallReason, HostAnswer, HostRequest, WorkerData, WorkerMessage } from "./worker.js";

export type { CallReason, HostAnswer, HostRequest } from "./worker.js";

export interface Limits {
  /** Memory of the module in MB. */
  memoryMB: number;
  /** Time for one call in seconds. */
  seconds: number;
  /** Stack of the worker in MB; deep recursion (e.g. text recognition) needs more. Default 4. */
  stackMB?: number;
}

export const DEFAULT_LIMITS: Limits = { memoryMB: 256, seconds: 120 };
/** How long a module waits for one answer of the host. */
export const HOST_WAIT_MS = 60_000;

/**
 * Answers the module's requests; called on the main thread while the worker waits. A rejection is answered to the
 * module with status 500; a `CallStopped` ends the call with its message.
 */
export type RunnerHost = (request: HostRequest) => Promise<HostAnswer>;

/** Thrown by the host: the call ends, the module gets no answer. */
export class CallStopped extends Error {}

export interface CallResult {
  ok: boolean;
  /** Return code of `event`/`action`, or of proc_exit. */
  rc: number | null;
  result: string;
  ms: number;
  memoryMB: number;
  error: string | null;
  /** The same as key and values of `packageTexts`; none without an error or when the host stopped the call. */
  reason?: CallReason | null;
}

export interface CallOptions {
  module: WebAssembly.Module;
  check: ModuleCheck;
  input: { kind: "event" | "action"; json: string };
  limits?: Partial<Limits>;
  host: RunnerHost;
  /** Log lines of the package: 1 stdout or info, 2 stderr or warning, other levels as the module names them. */
  /** A line the package logs; a line of the runner itself also has a `reason`. */
  log?: (level: number, text: string, reason?: CallReason) => void;
  /** Parts of the answer while it is being written. */
  part?: (text: string) => void;
  /** How long the module waits for one answer of the host (ms). Default `HOST_WAIT_MS`. */
  waitMs?: number;
  /**
   * The worker file, for an app that bundles its server: a bundle whose entry imports `@basis-app/packages/worker`.
   * Default: the file of this package.
   */
  workerUrl?: URL;
  /** Node options of the worker. Default, and right for almost every app: those of the process. */
  execArgv?: string[];
}

const PAGE = 65536;
const workerUrl = new URL(
  import.meta.url.endsWith(".ts") ? "./worker.ts" : "./worker.js",
  import.meta.url,
);

const answerOf = (status: number, text: string): HostAnswer => ({
  status,
  body: new TextEncoder().encode(text),
});

const MB = 1048576;
/** The end comes over its own channel and may arrive after the worker is gone (ms). */
const EXIT_WAIT_MS = 250;

type Outcome = Pick<CallResult, "rc" | "result" | "memoryMB" | "error" | "reason">;

const failed = (error: string, key: string, values: Record<string, string> = {}): Outcome => ({
  rc: null,
  result: "",
  memoryMB: 0,
  error,
  reason: { key, values },
});

function startWorker(o: CallOptions, limits: Limits, data: WorkerData): Worker {
  return new Worker(o.workerUrl ?? workerUrl, {
    workerData: data,
    transferList: [data.port],
    // The heap of the worker itself stays small; the module's memory is limited by `memoryPages`.
    resourceLimits: {
      maxOldGenerationSizeMb: 64,
      maxYoungGenerationSizeMb: 16,
      stackSizeMb: limits.stackMB ?? 4,
    },
    ...(o.execArgv ? { execArgv: o.execArgv } : {}),
    stdout: true,
    stderr: true,
  });
}

/** Runs one call. Never throws: a failing module gives `ok: false` with the reason. */
export function runInWorker(o: CallOptions): Promise<CallResult> {
  const limits = { ...DEFAULT_LIMITS, ...o.limits };
  const start = performance.now();
  const channel = new MessageChannel();
  const signal = new SharedArrayBuffer(4);
  const sig = new Int32Array(signal);
  return new Promise((resolve) => {
    let done = false;
    let clock: ReturnType<typeof setTimeout> | undefined = undefined;
    let worker: Worker | undefined;
    const finish = (r: Outcome) => {
      if (done) return;
      done = true;
      clearTimeout(clock);
      channel.port1.close();
      void worker?.terminate();
      resolve({
        ok: r.error === null && r.rc === 0,
        ms: Math.round(performance.now() - start),
        ...r,
      });
    };
    try {
      worker = startWorker(o, limits, {
        module: o.module,
        check: o.check,
        memoryPages: Math.floor((limits.memoryMB * MB) / PAGE),
        input: o.input,
        signal,
        port: channel.port2,
        waitMs: o.waitMs ?? HOST_WAIT_MS,
      });
    } catch (e) {
      const reason = (e as Error).message;
      finish(failed(`the call could not be started: ${reason}`, "call.notStarted", { reason }));
      return;
    }
    const seconds = String(limits.seconds);
    clock = setTimeout(
      () => finish(failed(`time limit of ${seconds} s reached`, "call.timeLimit", { seconds })),
      limits.seconds * 1000,
    );
    const answer = (a: HostAnswer) => {
      if (done) return;
      channel.port1.postMessage(a);
      Atomics.store(sig, 0, 1);
      Atomics.notify(sig, 0);
    };
    const refuse = (e: unknown) => {
      if (e instanceof CallStopped) finish({ ...failed(e.message, ""), reason: null });
      else answer(answerOf(500, e instanceof Error ? e.message : String(e)));
    };
    channel.port1.on("message", (m: WorkerMessage) => {
      // A call that has ended says nothing more.
      if (done) return;
      if (m.kind === "log") o.log?.(m.level, m.text, m.reason);
      else if (m.kind === "part") o.part?.(m.text);
      else if (m.kind === "end")
        finish({
          rc: m.rc,
          result: m.result,
          memoryMB: Math.round((m.memory / MB) * 10) / 10,
          error: m.error ?? null,
          reason: m.reason ?? null,
        });
      // Whatever the host does wrong (throws at once, answers with something that cannot be sent) is answered too.
      else if (m.kind === "ask")
        Promise.resolve()
          .then(() => o.host(m.request))
          .then(answer)
          .catch(refuse);
    });
    worker.on("error", (e: Error) => {
      const reason = e.message;
      finish(
        /memory|heap/i.test(`${(e as NodeJS.ErrnoException).code} ${reason}`)
          ? failed(`memory limit reached: ${reason}`, "call.memoryLimit", { reason })
          : failed(reason, "call.failed", { reason }),
      );
    });
    // Messages still on their way are read first.
    worker.on("exit", (code) =>
      setTimeout(
        () =>
          finish(
            failed("the worker ended without a result", "call.noResult", { code: String(code) }),
          ),
        EXIT_WAIT_MS,
      ),
    );
  });
}
