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
import type { HostAnswer, HostRequest, WorkerData, WorkerMessage } from "./worker.js";

export type { HostAnswer, HostRequest } from "./worker.js";

export interface Limits {
  /** Memory of the module in MB. */
  memoryMB: number;
  /** Time for one call in seconds. */
  seconds: number;
}

export const DEFAULT_LIMITS: Limits = { memoryMB: 256, seconds: 120 };
/** How long a module waits for one answer of the host. */
export const HOST_WAIT_MS = 60_000;

/** Answers the module's requests; called on the main thread while the worker waits. */
export type RunnerHost = (request: HostRequest) => Promise<HostAnswer>;

export interface CallResult {
  ok: boolean;
  /** Return code of `event`/`action`, or of proc_exit. */
  rc: number | null;
  result: string;
  ms: number;
  memoryMB: number;
  error: string | null;
}

export interface CallOptions {
  module: WebAssembly.Module;
  check: ModuleCheck;
  input: { kind: "event" | "action"; json: string };
  limits?: Partial<Limits>;
  host: RunnerHost;
  /** Log lines of the package: 1 stdout or info, 2 stderr or warning, other levels as the module names them. */
  log?: (level: number, text: string) => void;
  /** Parts of the answer while it is being written. */
  part?: (text: string) => void;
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

/** Runs one call. Never throws: a failing module gives `ok: false` with the reason. */
export function runInWorker(o: CallOptions): Promise<CallResult> {
  const limits = { ...DEFAULT_LIMITS, ...o.limits };
  const start = performance.now();
  const channel = new MessageChannel();
  const signal = new SharedArrayBuffer(4);
  const sig = new Int32Array(signal);
  const data: WorkerData = {
    module: o.module,
    check: o.check,
    memoryPages: Math.floor((limits.memoryMB * 1048576) / PAGE),
    input: o.input,
    signal,
    port: channel.port2,
    waitMs: HOST_WAIT_MS,
  };
  return new Promise((resolve) => {
    let done = false;
    const worker = new Worker(workerUrl, {
      workerData: data,
      transferList: [channel.port2],
      // The heap of the worker itself stays small; the module's memory is limited above.
      resourceLimits: { maxOldGenerationSizeMb: 64, maxYoungGenerationSizeMb: 16, stackSizeMb: 4 },
      stdout: true,
      stderr: true,
    });
    const finish = (r: Omit<CallResult, "ms" | "ok"> & { ok?: boolean }) => {
      if (done) return;
      done = true;
      clearTimeout(clock);
      channel.port1.close();
      void worker.terminate();
      resolve({
        ok: r.ok ?? (r.error === null && r.rc === 0),
        ms: Math.round(performance.now() - start),
        ...r,
      } as CallResult);
    };
    const clock = setTimeout(
      () =>
        finish({
          rc: null,
          result: "",
          memoryMB: 0,
          error: `time limit of ${limits.seconds} s reached`,
        }),
      limits.seconds * 1000,
    );
    channel.port1.on("message", (m: WorkerMessage) => {
      if (m.kind === "log") o.log?.(m.level, m.text);
      else if (m.kind === "part") o.part?.(m.text);
      else if (m.kind === "end")
        finish({
          rc: m.rc,
          result: m.result,
          memoryMB: Math.round((m.memory / 1048576) * 10) / 10,
          error: m.error ?? null,
        });
      else if (m.kind === "ask")
        void o
          .host(m.request)
          .catch((e: unknown) => answerOf(500, (e as Error).message))
          .then((a) => {
            if (done) return;
            channel.port1.postMessage(a);
            Atomics.store(sig, 0, 1);
            Atomics.notify(sig, 0);
          });
    });
    worker.on("error", (e: Error) =>
      finish({
        rc: null,
        result: "",
        memoryMB: 0,
        error: /memory/i.test(e.message) ? `memory limit reached: ${e.message}` : e.message,
      }),
    );
    // Messages still on their way are read first.
    worker.on("exit", () =>
      setTimeout(
        () =>
          finish({ rc: null, result: "", memoryMB: 0, error: "the worker ended without a result" }),
        50,
      ),
    );
  });
}
