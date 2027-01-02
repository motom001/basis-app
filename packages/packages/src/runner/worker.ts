/**
 * Package runner: runs one call of a package in its own worker thread.
 * From Ablago (motom001/dms), paths server/src/laeufer/arbeiter.ts and wasi.ts.
 *
 * The module calls host functions synchronously (`basis.api` …). The worker posts the request to the runner and
 * waits with Atomics.wait until the answer is there (receiveMessageOnPort). If the call does not end in time, the
 * runner ends the whole worker (terminate).
 *
 * This file runs on its own in the worker: it imports nothing but Node's modules (types only from elsewhere), and
 * uses only syntax Node can strip, so the tests run it from source.
 */
import { randomFillSync } from "node:crypto";
import {
  parentPort,
  receiveMessageOnPort,
  workerData,
  type MessagePort,
} from "node:worker_threads";
import type { HostFunction, ModuleCheck } from "./module.js";

const PAGE = 65536;

export interface WorkerData {
  module: WebAssembly.Module;
  check: ModuleCheck;
  /** Upper limit of the memory in pages. */
  memoryPages: number;
  input: { kind: "event" | "action"; json: string };
  signal: SharedArrayBuffer;
  port: MessagePort;
  /** How long to wait for an answer of the runner (ms). */
  waitMs: number;
}

/** A request of the module to the runner; the answer comes back as { status, body }. */
export type HostRequest =
  | { kind: "api"; json: string; body?: Uint8Array }
  | { kind: "net"; json: string; body?: Uint8Array; stream?: boolean }
  /** Next piece of an answer opened with net_stream. */
  | { kind: "net_next" }
  /** One header of the last net answer (#225). */
  | { kind: "net_header"; name: string }
  /** A WebSocket snapshot: open, send the body once, collect messages until quiet, close. */
  | { kind: "net_ws"; json: string; body?: Uint8Array }
  /** A TLS snapshot: open, send the body once, collect bytes until quiet, close. */
  | { kind: "net_tls"; json: string; body?: Uint8Array }
  /** The one connection of a call, for protocols in which both sides take turns: open, send, receive. */
  | { kind: "net_open"; json: string }
  | { kind: "net_send"; body: Uint8Array }
  | { kind: "net_receive"; ms: number }
  | { kind: "file"; name: string }
  | { kind: "store_read"; key: string }
  | { kind: "store_write"; key: string; value: Uint8Array };

export interface HostAnswer {
  status: number;
  body: Uint8Array;
}

export type WorkerMessage =
  | { kind: "ask"; request: HostRequest }
  /** `reason` only on a line of the runner itself. */
  | { kind: "log"; level: number; text: string; reason?: CallReason }
  | { kind: "part"; text: string }
  | {
      kind: "end";
      rc: number | null;
      result: string;
      memory: number;
      error?: string;
      reason?: CallReason;
    };

/** Why a call failed: a key of `packageTexts` with its values, so the app can word its own message. */
export interface CallReason {
  key: string;
  values: Record<string, string>;
}

/** Raised while a call runs: the English message and its reason. */
class CallError extends Error {
  key: string;
  values: Record<string, string>;
  constructor(key: string, message: string, values: Record<string, string> = {}) {
    super(message);
    this.key = key;
    this.values = values;
  }
}

/** Result of a call (characters): enough for a vector as JSON. */
export const RESULT_MAX = 64_000;
/** Parts of an answer: each and together at most this many characters. */
export const PART_MAX = 8_000;
/** Lines of stdout and stderr per call, and characters per line. */
export const OUTPUT_LINES_MAX = 200;
export const OUTPUT_LINE_MAX = 2_000;
/** Lines a call may log, `log` and WASI together. */
export const LOG_LINES_MAX = 1_000;

/* ---------- WASI ---------- */

const SUCCESS = 0;
const EBADF = 8;
const ENOSYS = 52;
const ESPIPE = 70;
const ENOTCAPABLE = 76;

/** Raised by proc_exit: the call ends with this code. */
export class WasiExit extends Error {
  code: number;
  constructor(code: number) {
    super(`module exited with code ${code}`);
    this.code = code;
  }
}

/**
 * A very small WASI (preview1): enough for modules built with wasi-sdk, but without file system, network and
 * environment. Anything more a module needs comes only through the host module. Unknown WASI functions answer
 * ENOSYS; `path_*` and `sock_*` answer ENOTCAPABLE. stdout and stderr go line by line to `output`, capped.
 */
export function wasiImports(
  memory: () => WebAssembly.Memory,
  output: (line: string, fd: 1 | 2) => void,
  names: readonly string[],
): Record<string, (...a: number[]) => number> {
  const dv = () => new DataView(memory().buffer);
  const u8 = () => new Uint8Array(memory().buffer);
  const pending: Record<1 | 2, string> = { 1: "", 2: "" };
  let lines = 0;
  const emit = (line: string, fd: 1 | 2) => {
    if (lines++ < OUTPUT_LINES_MAX) output(line.slice(0, OUTPUT_LINE_MAX), fd);
  };
  const write = (fd: 1 | 2, text: string) => {
    pending[fd] += text;
    let i: number;
    while ((i = pending[fd].indexOf("\n")) >= 0) {
      emit(pending[fd].slice(0, i), fd);
      pending[fd] = pending[fd].slice(i + 1);
    }
    if (pending[fd].length > 2 * OUTPUT_LINE_MAX) {
      emit(pending[fd], fd);
      pending[fd] = "";
    }
  };
  const dec = new TextDecoder();
  const zero = (a: number, b: number) => {
    dv().setUint32(a, 0, true);
    dv().setUint32(b, 0, true);
    return SUCCESS;
  };
  const f: Record<string, (...a: number[]) => number> = {
    args_sizes_get: zero,
    args_get: () => SUCCESS,
    environ_sizes_get: zero,
    environ_get: () => SUCCESS,
    clock_res_get: (_id, out) => {
      dv().setBigUint64(out!, 1000n, true);
      return SUCCESS;
    },
    clock_time_get: (id, _precision, out) => {
      const ns = id === 0 ? BigInt(Date.now()) * 1_000_000n : process.hrtime.bigint();
      dv().setBigUint64(out!, ns, true);
      return SUCCESS;
    },
    random_get: (ptr, len) => {
      randomFillSync(u8(), ptr, len);
      return SUCCESS;
    },
    sched_yield: () => SUCCESS,
    fd_write: (fd, iovs, count, written) => {
      if (fd !== 1 && fd !== 2) return EBADF;
      let n = 0;
      for (let i = 0; i < count!; i++) {
        const p = dv().getUint32(iovs! + i * 8, true);
        const l = dv().getUint32(iovs! + i * 8 + 4, true);
        write(fd, dec.decode(u8().subarray(p, p + l)));
        n += l;
      }
      dv().setUint32(written!, n, true);
      return SUCCESS;
    },
    fd_read: (fd, _iovs, _count, read) => {
      if (fd !== 0) return EBADF;
      dv().setUint32(read!, 0, true);
      return SUCCESS;
    },
    fd_close: (fd) => (fd! <= 2 ? SUCCESS : EBADF),
    fd_seek: (fd) => (fd! <= 2 ? ESPIPE : EBADF),
    fd_sync: (fd) => (fd! <= 2 ? SUCCESS : EBADF),
    fd_fdstat_get: (fd, out) => {
      if (fd! > 2) return EBADF;
      const d = dv();
      d.setUint8(out!, 2); // character device
      d.setUint16(out! + 2, 0, true);
      d.setBigUint64(out! + 8, 0n, true);
      d.setBigUint64(out! + 16, 0n, true);
      return SUCCESS;
    },
    fd_fdstat_set_flags: (fd) => (fd! <= 2 ? SUCCESS : EBADF),
    // No preopened directories: wasi-libc stops looking at EBADF.
    fd_prestat_get: () => EBADF,
    fd_prestat_dir_name: () => EBADF,
    poll_oneoff: () => ENOSYS,
    proc_raise: () => ENOSYS,
    proc_exit: (code) => {
      throw new WasiExit(code ?? 0);
    },
  };
  const out: Record<string, (...a: number[]) => number> = {};
  for (const n of names)
    out[n] =
      (Object.hasOwn(f, n) ? f[n] : undefined) ??
      (n.startsWith("path_") || n.startsWith("sock_")
        ? () => ENOTCAPABLE
        : n.startsWith("fd_")
          ? () => EBADF
          : () => ENOSYS);
  return out;
}

/* ---------- One call ---------- */

/** Error and reason of what a call threw; nothing for `proc_exit(0)`. */
function failure(e: unknown): { error?: string; reason?: CallReason } {
  const message = (e as Error).message;
  const of = (error: string, key: string, values: Record<string, string>) => ({
    error,
    reason: { key, values },
  });
  if (e instanceof WasiExit)
    return e.code === 0 ? {} : of(message, "call.exited", { code: String(e.code) });
  if (e instanceof CallError) return of(message, e.key, e.values);
  if (e instanceof RangeError && /memory|stack/i.test(message))
    return of(`memory limit reached: ${message}`, "call.memoryLimit", { reason: message });
  if (e instanceof WebAssembly.RuntimeError)
    return of(`stopped in the module: ${message}`, "call.trap", { reason: message });
  return of(message, "call.failed", { reason: message });
}

/** Runs one call; posts log lines, parts and the end to the port. */
export function runCall(d: WorkerData): void {
  const sig = new Int32Array(d.signal);
  const enc = new TextEncoder();
  const dec = new TextDecoder();
  let memory: WebAssembly.Memory | null = null;
  let answer: Uint8Array = new Uint8Array(0);
  let result = "";
  let parts = 0;
  const post = (m: WorkerMessage) => d.port.postMessage(m);
  let lines = 0;
  const log = (level: number, line: () => string) => {
    if (++lines <= LOG_LINES_MAX) post({ kind: "log", level, text: line() });
    else if (lines === LOG_LINES_MAX + 1)
      post({
        kind: "log",
        level: 2,
        text: `more than ${LOG_LINES_MAX} lines, the rest is left out`,
        reason: { key: "call.logLines", values: { max: String(LOG_LINES_MAX) } },
      });
  };
  const bytes = (p: number, l: number) => {
    if (!memory || p < 0 || l < 0 || p + l > memory.buffer.byteLength)
      throw new CallError("call.pointer", "pointer outside the memory");
    return new Uint8Array(memory.buffer, p, l);
  };
  const text = (p: number, l: number) => dec.decode(bytes(p, l));
  const copy = (p: number, l: number) => new Uint8Array(bytes(p, l));
  /** Asks the runner synchronously. */
  const ask = (request: HostRequest): HostAnswer => {
    Atomics.store(sig, 0, 0);
    post({ kind: "ask", request });
    if (Atomics.wait(sig, 0, 0, d.waitMs) === "timed-out")
      throw new CallError("call.noAnswer", "no answer from the app");
    const m = receiveMessageOnPort(d.port);
    if (!m) throw new CallError("call.noAnswer", "answer of the app missing");
    return m.message as HostAnswer;
  };
  const keep = (r: HostAnswer) => {
    answer = r.body;
    return r.status;
  };
  const host: Record<HostFunction, (...a: number[]) => number> = {
    api: (p, l) => keep(ask({ kind: "api", json: text(p!, l!) })),
    api_binary: (p, l, bp, bl) =>
      keep(ask({ kind: "api", json: text(p!, l!), body: copy(bp!, bl!) })),
    net: (p, l, bp, bl) =>
      keep(ask({ kind: "net", json: text(p!, l!), ...(bl! > 0 ? { body: copy(bp!, bl!) } : {}) })),
    // Answer piece by piece: net_stream gives the status, net_next the next piece per call
    // (length; 0 = end, < 0 = error), readable with answer_read.
    net_stream: (p, l, bp, bl) =>
      keep(
        ask({
          kind: "net",
          stream: true,
          json: text(p!, l!),
          ...(bl! > 0 ? { body: copy(bp!, bl!) } : {}),
        }),
      ),
    net_next: () => {
      const r = ask({ kind: "net_next" });
      answer = r.body;
      return r.status === 200 ? r.body.length : r.status === 0 ? 0 : r.status < 0 ? r.status : -1;
    },
    // One header of the last net answer (#225): its length, -1 if there is none; readable with answer_read.
    net_header: (p, l) => {
      const r = ask({ kind: "net_header", name: text(p!, Math.min(l!, 200)) });
      answer = r.body;
      return r.status === 200 ? r.body.length : -1;
    },
    // A WebSocket snapshot: status 101 when it was open, the collected messages as JSON in the answer.
    net_ws: (p, l, bp, bl) =>
      keep(
        ask({ kind: "net_ws", json: text(p!, l!), ...(bl! > 0 ? { body: copy(bp!, bl!) } : {}) }),
      ),
    // A TLS snapshot: status 200 when it was open, the bytes the service sent in the answer.
    net_tls: (p, l, bp, bl) =>
      keep(
        ask({ kind: "net_tls", json: text(p!, l!), ...(bl! > 0 ? { body: copy(bp!, bl!) } : {}) }),
      ),
    // A connection that stays open: 200 when it stands; net_send 0 when the bytes are out; net_receive the length of
    // what came (0 = nothing yet, < 0 = over), readable with answer_read.
    net_open: (p, l) => keep(ask({ kind: "net_open", json: text(p!, l!) })),
    net_send: (p, l) => {
      const status = keep(ask({ kind: "net_send", body: copy(p!, l!) }));
      return status === 200 ? 0 : status;
    },
    net_receive: (ms) => {
      const status = keep(ask({ kind: "net_receive", ms: ms! }));
      return status === 200 ? answer.length : status;
    },
    // A part of the answer for the app (e.g. to show while writing); the result stays what counts.
    part: (p, l) => {
      const t = text(p!, Math.min(l!, PART_MAX * 4)).slice(0, PART_MAX);
      if (parts + t.length > RESULT_MAX) return -1;
      parts += t.length;
      if (t) post({ kind: "part", text: t });
      return 0;
    },
    file: (p, l) => {
      const r = ask({ kind: "file", name: text(p!, l!) });
      answer = r.body;
      return r.status === 200 ? r.body.length : -1;
    },
    answer_length: () => answer.length,
    answer_read: (p, max) => {
      const n = Math.min(answer.length, max!);
      bytes(p!, n).set(answer.subarray(0, n));
      return n;
    },
    result: (p, l) => {
      result = text(p!, Math.min(l!, RESULT_MAX * 4)).slice(0, RESULT_MAX);
      return 0;
    },
    log: (level, p, l) => {
      log(level!, () => text(p!, Math.min(l!, 8000)).slice(0, OUTPUT_LINE_MAX));
      return 0;
    },
    store_read: (p, l) => {
      const r = ask({ kind: "store_read", key: text(p!, l!) });
      answer = r.body;
      return r.status === 200 ? r.body.length : -1;
    },
    store_write: (p, l, vp, vl) =>
      ask({ kind: "store_write", key: text(p!, l!), value: copy(vp!, vl!) }).status === 200
        ? 0
        : -1,
  };
  try {
    const max = Math.min(d.memoryPages, d.check.memoryMax ?? d.memoryPages);
    if (d.check.memoryMin > max) {
      const needed = String(Math.ceil((d.check.memoryMin * PAGE) / 1048576));
      const allowed = String(Math.floor((max * PAGE) / 1048576));
      throw new CallError(
        "call.memoryNeeded",
        `the module needs at least ${needed} MB of memory, ${allowed} MB are allowed`,
        { needed, allowed },
      );
    }
    memory = new WebAssembly.Memory({ initial: d.check.memoryMin, maximum: max });
    const wasi = wasiImports(
      () => memory!,
      (line, fd) => log(fd === 2 ? 2 : 1, () => line),
      d.check.wasi,
    );
    const hostModules = new Map<string, Array<[string, (...a: number[]) => number]>>();
    for (const h of d.check.host)
      hostModules.set(h.module, [...(hostModules.get(h.module) ?? []), [h.name, host[h.fn]]]);
    const inst = new WebAssembly.Instance(d.module, {
      env: { memory },
      wasi_snapshot_preview1: wasi,
      ...Object.fromEntries([...hostModules].map(([m, fns]) => [m, Object.fromEntries(fns)])),
    });
    const x = inst.exports as Record<string, (...a: number[]) => number>;
    x._initialize?.();
    const input = enc.encode(d.input.json);
    const ptr = x[d.check.exports.buffer]!(input.length);
    if (!ptr) throw new CallError("call.noRoom", "buffer gave no room");
    bytes(ptr, input.length).set(input);
    const name = d.input.kind === "action" ? d.check.exports.action : d.check.exports.event;
    if (!name)
      throw new CallError("call.noActions", "the package has no actions (export action missing)");
    const rc = x[name]!(ptr, input.length);
    post({ kind: "end", rc, result, memory: memory.buffer.byteLength });
  } catch (e) {
    const failed = failure(e);
    post({
      kind: "end",
      rc: e instanceof WasiExit ? e.code : null,
      result,
      memory: memory?.buffer.byteLength ?? 0,
      ...failed,
    });
  }
}

if (parentPort && workerData) runCall(workerData as WorkerData);
