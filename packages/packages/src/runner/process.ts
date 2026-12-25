/**
 * Package runner: the process that checks and runs the code of packages, started by `ProcessEngine` (engine.ts).
 * It holds the checked modules and runs every call in a fresh worker. It decides nothing: each request of a module
 * goes to the app, which knows what the package may do.
 *
 * For an app that bundles its server: a bundle whose entry imports `@basis-app/packages/process`, with the worker
 * (`@basis-app/packages/worker`) as `worker.mjs` beside it.
 */
import { existsSync } from "node:fs";
import { loadModule, ModuleError, type ModuleCheck, type ModuleCheckOptions } from "./module.js";
import { CallStopped, runInWorker, type CallResult, type Limits } from "./run.js";
import type { CallReason, HostAnswer, HostRequest } from "./worker.js";

/** App → process. `call` numbers a call, `ask` a request within it, `load` a module to check. */
export type ToProcess =
  | { kind: "load"; load: number; id: string; bytes: Uint8Array; options: ModuleCheckOptions }
  | { kind: "unload"; id: string }
  | {
      kind: "call";
      call: number;
      id: string;
      input: { kind: "event" | "action"; json: string };
      limits: Partial<Limits>;
      waitMs?: number;
    }
  | { kind: "answer"; call: number; ask: number; answer: HostAnswer }
  /** The app ends the call: the module gets no answer. */
  | { kind: "stop"; call: number; ask: number; message: string };

/** Process → app. */
export type FromProcess =
  | { kind: "ready" }
  | { kind: "loaded"; load: number; check: ModuleCheck }
  | { kind: "refused"; load: number; key: string; values: Record<string, string> }
  | { kind: "ask"; call: number; ask: number; request: HostRequest }
  | { kind: "log"; call: number; level: number; text: string; reason?: CallReason }
  | { kind: "part"; call: number; text: string }
  | { kind: "end"; call: number; result: CallResult };

interface Asked {
  resolve: (a: HostAnswer) => void;
  reject: (e: Error) => void;
}

const modules = new Map<string, ReturnType<typeof loadModule>>();
/** Requests without an answer yet, per running call. */
const calls = new Map<number, Map<number, Asked>>();

const send = (m: FromProcess) => {
  process.send?.(m, undefined, undefined, () => {});
};

/** Bundled, the worker lies beside this file; unbundled `runInWorker` finds it itself. */
const beside = new URL("./worker.mjs", import.meta.url);
const workerUrl = existsSync(beside) ? beside : undefined;

function load(m: Extract<ToProcess, { kind: "load" }>): void {
  modules.delete(m.id);
  try {
    const loaded = loadModule(m.bytes, m.options);
    modules.set(m.id, loaded);
    send({ kind: "loaded", load: m.load, check: loaded.check });
  } catch (e) {
    const { key, values } =
      e instanceof ModuleError
        ? e
        : { key: "module.notWasm", values: { reason: (e as Error).message } };
    send({ kind: "refused", load: m.load, key, values });
  }
}

async function call(m: Extract<ToProcess, { kind: "call" }>): Promise<void> {
  const loaded = modules.get(m.id);
  if (!loaded) {
    const reason = "the module is not loaded";
    const result = { ok: false, rc: null, result: "", ms: 0, memoryMB: 0 };
    send({
      kind: "end",
      call: m.call,
      result: { ...result, error: reason, reason: { key: "call.notStarted", values: { reason } } },
    });
    return;
  }
  const asked = new Map<number, Asked>();
  calls.set(m.call, asked);
  let asks = 0;
  const result = await runInWorker({
    ...loaded,
    input: m.input,
    limits: m.limits,
    ...(m.waitMs === undefined ? {} : { waitMs: m.waitMs }),
    ...(workerUrl ? { workerUrl } : {}),
    host: (request) =>
      new Promise<HostAnswer>((resolve, reject) => {
        const ask = asks++;
        asked.set(ask, { resolve, reject });
        send({ kind: "ask", call: m.call, ask, request });
      }),
    log: (level, text, reason) =>
      send({ kind: "log", call: m.call, level, text, ...(reason ? { reason } : {}) }),
    part: (text) => send({ kind: "part", call: m.call, text }),
  });
  calls.delete(m.call);
  send({ kind: "end", call: m.call, result });
}

function take(m: Extract<ToProcess, { kind: "answer" | "stop" }>): void {
  const asked = calls.get(m.call);
  const a = asked?.get(m.ask);
  asked?.delete(m.ask);
  if (m.kind === "answer") a?.resolve(m.answer);
  else a?.reject(new CallStopped(m.message));
}

if (process.send) {
  process.on("message", (m: ToProcess) => {
    if (m.kind === "load") load(m);
    else if (m.kind === "unload") modules.delete(m.id);
    else if (m.kind === "call") void call(m);
    else take(m);
  });
  // Without the app there is nothing to do.
  process.on("disconnect", () => process.exit(0));
  send({ kind: "ready" });
}
