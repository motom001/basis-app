/**
 * Package runner: checks a WebAssembly module before it runs.
 * From Ablago (motom001/dms), path server/src/laeufer/modul.ts.
 *
 * "basis-app package ABI 1" (see ABI.md), compatible with Ablago's "DMS-Paket-ABI 1":
 * - Memory is imported (`env.memory`; wasi-sdk: `-Wl,--import-memory`), so the runner sets its upper limit. A module
 *   with its own memory is refused.
 * - Imports only from `env` (only memory), `wasi_snapshot_preview1` (no file system, no network, no environment) and
 *   the host module `basis` (Ablago's packages: `dms` with the German names).
 * - Exports: `buffer(length) → pointer`, `event(pointer, length) → 0|error`, optional `action(pointer, length)`,
 *   optional `_initialize` (reactor model of wasi-sdk). Ablago's packages: `dms_puffer`, `dms_ereignis`, `dms_aktion`.
 */

/** One WebAssembly page. */
export const PAGE = 65536;

/** Functions of the host module `basis`. */
export const HOST_FUNCTIONS = [
  "api",
  "api_binary",
  "net",
  "net_stream",
  "net_next",
  "net_header",
  "net_ws",
  "net_tls",
  "part",
  "file",
  "answer_length",
  "answer_read",
  "result",
  "log",
  "store_read",
  "store_write",
] as const;
export type HostFunction = (typeof HOST_FUNCTIONS)[number];

/** Ablago's host module `dms`: German name → function of ABI 1. Same signatures. */
export const DMS_HOST_FUNCTIONS: Readonly<Record<string, HostFunction>> = {
  api: "api",
  api_binaer: "api_binary",
  netz: "net",
  netz_strom: "net_stream",
  netz_weiter: "net_next",
  netz_kopf: "net_header",
  teil: "part",
  datei: "file",
  antwort_laenge: "answer_length",
  antwort_lesen: "answer_read",
  ergebnis: "result",
  log: "log",
  speicher_lesen: "store_read",
  speicher_schreiben: "store_write",
};

/** Export names: ABI 1, then Ablago's. */
export const EXPORTS = {
  buffer: ["buffer", "dms_puffer"],
  event: ["event", "dms_ereignis"],
  action: ["action", "dms_aktion"],
} as const;

/** Names of one ABI only: ABI 1 (`basis`) or Ablago's (`dms`). */
export type Abi = "basis" | "dms";

export interface ModuleCheckOptions {
  /** Accept only modules of this ABI. Default: both. */
  abi?: Abi;
}

export interface ModuleCheck {
  /** Smallest size of the imported memory in pages. */
  memoryMin: number;
  /** Largest size, if the module names one. */
  memoryMax: number | null;
  /** WASI functions the module imports. */
  wasi: string[];
  /** Host imports: module name and import name → function of ABI 1. */
  host: Array<{ module: "basis" | "dms"; name: string; fn: HostFunction }>;
  exports: { buffer: string; event: string; action: string | null };
}

/** Why a module is refused; the caller translates `key`. */
export class ModuleError extends Error {
  constructor(
    readonly key: string,
    readonly values: Record<string, string> = {},
  ) {
    super(`${key} ${JSON.stringify(values)}`);
  }
}

/** Limits of the imported memory, read from the binary (the JS API does not tell them). */
export function memoryImport(
  bytes: Uint8Array,
): { min: number; max: number | null; shared: boolean; bit64: boolean } | null {
  let p = 8;
  const at = (i: number) => {
    if (i >= bytes.length) throw new ModuleError("module.broken");
    return bytes[i]!;
  };
  const leb = () => {
    let r = 0;
    let s = 0;
    let b: number;
    do {
      b = at(p++);
      r |= (b & 0x7f) << s;
      s += 7;
    } while (b & 0x80 && s < 35);
    return r >>> 0;
  };
  const name = () => {
    const n = leb();
    const t = new TextDecoder().decode(bytes.subarray(p, p + n));
    p += n;
    return t;
  };
  while (p < bytes.length) {
    const id = at(p++);
    const size = leb();
    const end = p + size;
    if (id === 2) {
      const count = leb();
      for (let i = 0; i < count; i++) {
        const mod = name();
        const field = name();
        const kind = at(p++);
        if (kind === 0) leb();
        else if (kind === 1) {
          p++;
          const f = at(p++);
          leb();
          if (f & 1) leb();
        } else if (kind === 2) {
          const f = at(p++);
          const min = leb();
          const max = f & 1 ? leb() : null;
          if (mod === "env" && field === "memory")
            return { min, max, shared: !!(f & 2), bit64: !!(f & 4) };
        } else if (kind === 3) {
          p += 2;
        } else return null;
      }
      return null;
    }
    p = end;
  }
  return null;
}

/** Export names to look for. A `dms` module may export a helper named `event`; its entry is `dms_ereignis`. */
function exportNames(kind: keyof typeof EXPORTS, abi: Abi | undefined, dms: boolean): string[] {
  const [basis, ablago] = EXPORTS[kind];
  if (abi) return [abi === "dms" ? ablago : basis];
  return dms ? [ablago, basis] : [basis, ablago];
}

/** Checks imports and exports; throws a ModuleError naming what is wrong. */
export function checkModule(
  module: WebAssembly.Module,
  bytes: Uint8Array,
  { abi }: ModuleCheckOptions = {},
): ModuleCheck {
  const imports = WebAssembly.Module.imports(module);
  const exports = new Map(
    WebAssembly.Module.exports(module).map((e) => [e.name, e.kind as string]),
  );
  const hostFn = (i: WebAssembly.ModuleImportDescriptor): HostFunction | null => {
    if (i.kind !== "function" || (abi && i.module !== abi)) return null;
    if (i.module === "basis")
      return (HOST_FUNCTIONS as readonly string[]).includes(i.name)
        ? (i.name as HostFunction)
        : null;
    if (i.module === "dms") return DMS_HOST_FUNCTIONS[i.name] ?? null;
    return null;
  };
  const foreign = imports.filter(
    (i) =>
      !(i.module === "wasi_snapshot_preview1" && i.kind === "function") &&
      !hostFn(i) &&
      !(i.module === "env" && i.name === "memory" && i.kind === "memory"),
  );
  if (foreign.length)
    throw new ModuleError("module.unknownImports", {
      imports: foreign
        .slice(0, 5)
        .map((i) => `${i.module}.${i.name}`)
        .join(", "),
    });
  if (imports.some((i) => i.module === "basis") && imports.some((i) => i.module === "dms"))
    throw new ModuleError("module.twoHosts");
  if (exports.get("memory") === "memory" && !imports.some((i) => i.kind === "memory"))
    throw new ModuleError("module.ownMemory");
  const mem = memoryImport(bytes);
  if (!mem) throw new ModuleError("module.noMemoryImport");
  if (mem.shared || mem.bit64) throw new ModuleError("module.sharedMemory");
  const dms = imports.some((i) => i.module === "dms");
  const find = (kind: keyof typeof EXPORTS) =>
    exportNames(kind, abi, dms).find((n) => exports.get(n) === "function") ?? null;
  const needed = (kind: keyof typeof EXPORTS) => {
    const name = find(kind);
    if (!name)
      throw new ModuleError("module.missingExport", { name: exportNames(kind, abi, dms)[0]! });
    return name;
  };
  const buffer = needed("buffer");
  const event = needed("event");
  return {
    memoryMin: mem.min,
    memoryMax: mem.max,
    wasi: imports.filter((i) => i.module === "wasi_snapshot_preview1").map((i) => i.name),
    host: imports.flatMap((i) => {
      const fn = hostFn(i);
      return fn ? [{ module: i.module as "basis" | "dms", name: i.name, fn }] : [];
    }),
    exports: { buffer, event, action: find("action") },
  };
}

/** Compiles and checks a module. */
export function loadModule(
  bytes: Uint8Array,
  options?: ModuleCheckOptions,
): { module: WebAssembly.Module; check: ModuleCheck } {
  let module: WebAssembly.Module;
  try {
    module = new WebAssembly.Module(bytes as Uint8Array<ArrayBuffer>);
  } catch (e) {
    throw new ModuleError("module.notWasm", { reason: (e as Error).message });
  }
  return { module, check: checkModule(module, bytes, options) };
}
