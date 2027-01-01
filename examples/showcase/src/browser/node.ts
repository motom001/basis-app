/**
 * The few Node.js modules the server parts of the Workbench import, for the browser (#166). The
 * showcase never calls them: it passes its own ports (store, clock, runtime, log output) instead.
 * A call that still reaches one fails loudly, so a missing port shows at once.
 */
const missing = (name: string) => () => {
  throw new Error(`${name} is not available in the browser; pass a port instead`);
};

/** `node:async_hooks`: the browser has one call stack per task, so the store of `run` is enough. */
export class AsyncLocalStorage<T> {
  #store: T | undefined;
  getStore(): T | undefined {
    return this.#store;
  }
  run<R>(store: T, work: () => R): R {
    const before = this.#store;
    this.#store = store;
    try {
      return work();
    } finally {
      this.#store = before;
    }
  }
}

export const performance = globalThis.performance;
export const webcrypto = globalThis.crypto;
export const randomUUID = () => globalThis.crypto.randomUUID();
export const randomFillSync = <T extends ArrayBufferView>(buffer: T) =>
  globalThis.crypto.getRandomValues(buffer as never) as T;

// Everything else is named only so the bundle links.
export const arch = () => "browser";
export const platform = () => "browser";
export const tmpdir = () => "/tmp";
export const availableParallelism = () => globalThis.navigator?.hardwareConcurrency ?? 1;
export const cpus = () => [];
export const loadavg = () => [0, 0, 0];
export const totalmem = () => 0;
export const sep = "/";
export const join = (...parts: string[]) => parts.join("/").replace(/\/+/gu, "/");
export const resolve = join;
export const relative = (_from: string, to: string) => to;
export const basename = (path: string) => path.split("/").pop() ?? "";
export const dirname = (path: string) => path.split("/").slice(0, -1).join("/") || "/";
export const fileURLToPath = (url: string | URL) => new URL(url).pathname;
export const pathToFileURL = (path: string) => new URL(`file://${path}`);
export const isIP = (value: string) =>
  /^\d{1,3}(\.\d{1,3}){3}$/u.test(value) ? 4 : value.includes(":") ? 6 : 0;
export class BlockList {
  addAddress() {}
  addRange() {}
  addSubnet() {}
  check() {
    return false;
  }
}
/** Reads certificates of a package that pairs by a button; the showcase has none. */
export class X509Certificate {
  constructor() {
    missing("X509Certificate")();
  }
}
export class DatabaseSync {
  constructor() {
    throw new Error("node:sqlite is not available in the browser; use a memory store");
  }
}
export class Worker {
  constructor() {
    throw new Error("node:worker_threads is not available in the browser");
  }
}
export class MessageChannel {
  constructor() {
    throw new Error("node:worker_threads is not available in the browser");
  }
}
export const hostname = () => "browser";
export const appendFileSync = missing("appendFileSync");
export const readFile = missing("readFile");
export const connect = missing("connect");
export const createSocket = missing("createSocket");
export const execFileSync = missing("execFileSync");
export const createHash = missing("createHash");
export const createPublicKey = missing("createPublicKey");
export const createPrivateKey = missing("createPrivateKey");
export const generateKeyPairSync = missing("generateKeyPairSync");
export const sign = missing("sign");
export const verify = missing("verify");
export const existsSync = () => false;
export const readFileSync = missing("readFileSync");
export const writeFileSync = missing("writeFileSync");
export const readdirSync = missing("readdirSync");
export const statSync = missing("statSync");
export const cpSync = missing("cpSync");
export const mkdtempSync = missing("mkdtempSync");
export const rmSync = missing("rmSync");
export const mkdirSync = missing("mkdirSync");
export const realpathSync = missing("realpathSync");
export const renameSync = missing("renameSync");
export const stat = missing("stat");
export const statfs = missing("statfs");
export const lookup = missing("lookup");
export const parseArgs = missing("parseArgs");
export const runInNewContext = missing("runInNewContext");
export const spawnSync = missing("spawnSync");
export default { constants: {} };
