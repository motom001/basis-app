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
  "net_open",
  "net_send",
  "net_receive",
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

/** What a package may put into tables (function pointers), all tables together. The largest package has 971. */
export const TABLES_MAX = 4;
export const TABLE_ENTRIES_MAX = 100_000;

/** Reads numbers and names of a WebAssembly binary. */
class Reader {
  p = 8;
  constructor(readonly bytes: Uint8Array) {}
  get more(): boolean {
    return this.p < this.bytes.length;
  }
  byte(): number {
    const b = this.bytes[this.p++];
    if (b === undefined) throw new ModuleError("module.broken");
    return b;
  }
  leb(): number {
    let r = 0;
    let s = 0;
    let b: number;
    do {
      b = this.byte();
      r |= (b & 0x7f) << s;
      s += 7;
    } while (b & 0x80 && s < 35);
    return r >>> 0;
  }
  name(): string {
    const n = this.leb();
    this.p += n;
    return new TextDecoder().decode(this.bytes.subarray(this.p - n, this.p));
  }
  /** Flags, minimum and maximum of a memory or table. */
  limits(): { flags: number; min: number; max: number | null } {
    const flags = this.byte();
    return { flags, min: this.leb(), max: flags & 1 ? this.leb() : null };
  }
}

/** Calls `read` at the start of every section with its id and size. */
function eachSection(bytes: Uint8Array, read: (id: number, r: Reader, size: number) => void): void {
  const r = new Reader(bytes);
  while (r.more) {
    const id = r.byte();
    const size = r.leb();
    const end = r.p + size;
    read(id, r, size);
    r.p = end;
  }
}

/** Limits of the imported memory, read from the binary (the JS API does not tell them). */
export function memoryImport(
  bytes: Uint8Array,
): { min: number; max: number | null; shared: boolean; bit64: boolean } | null {
  let found: ReturnType<typeof memoryImport> = null;
  eachSection(bytes, (id, r) => {
    if (id !== 2) return;
    for (let count = r.leb(); count > 0 && !found; count--) {
      const mod = r.name();
      const field = r.name();
      const kind = r.byte();
      if (kind === 0) r.leb();
      else if (kind === 1) {
        r.byte();
        r.limits();
      } else if (kind === 2) {
        const { flags, min, max } = r.limits();
        if (mod === "env" && field === "memory")
          found = { min, max, shared: !!(flags & 2), bit64: !!(flags & 4) };
      } else if (kind === 3) r.p += 2;
      else return;
    }
  });
  return found;
}

/** Lists of functions for the tables, in bytes (at least one per entry). The largest package has 2 kB. */
const LISTS_MAX = 1024 * 1024;
/** Values per exception; C++ needs one. */
const EXCEPTION_VALUES_MAX = 8;
/** Plain tables and references: functions and host values. */
const PLAIN_REFERENCES = [0x70, 0x6f];
/** Numbers and vectors (0x7b–0x7f), plain references and caught exceptions (0x69, C++). */
const plain = (type: number) =>
  (type >= 0x7b && type <= 0x7f) || type === 0x69 || PLAIN_REFERENCES.includes(type);

/**
 * ABI 1: what C, C++ and Rust produce for `wasm32-wasi`: function types with plain values, tables with a maximum and
 * C++ exceptions, and no memory besides the imported one.
 */
function checkSections(bytes: Uint8Array): void {
  const tables = new ModuleError("module.tables", { max: String(TABLE_ENTRIES_MAX) });
  const extension = new ModuleError("module.extension");
  /** Number of parameters per function type. */
  const parameters: number[] = [];
  const values = (r: Reader): number => {
    const count = r.leb();
    for (let i = 0; i < count; i++) if (!plain(r.byte())) throw extension;
    return count;
  };
  const sections: Record<number, (r: Reader, size: number) => void> = {
    1: (r) => {
      for (let count = r.leb(); count > 0; count--) {
        if (r.byte() !== 0x60) throw extension;
        parameters.push(values(r));
        values(r);
      }
    },
    4: (r) => {
      const count = r.leb();
      if (count > TABLES_MAX) throw tables;
      let entries = 0;
      for (let i = 0; i < count; i++) {
        if (!PLAIN_REFERENCES.includes(r.byte())) throw tables;
        const { flags, max } = r.limits();
        if (flags !== 1 || max === null) throw tables;
        entries += max;
      }
      if (entries > TABLE_ENTRIES_MAX) throw tables;
    },
    5: (r) => {
      if (r.leb() > 0) throw new ModuleError("module.ownMemory");
    },
    9: (_r, size) => {
      if (size > LISTS_MAX) throw new ModuleError("module.lists");
    },
    13: (r) => {
      for (let count = r.leb(); count > 0; count--) {
        const attribute = r.byte();
        const carried = parameters[r.leb()] ?? Infinity;
        if (attribute !== 0 || carried > EXCEPTION_VALUES_MAX) throw extension;
      }
    },
  };
  eachSection(bytes, (id, r, size) => sections[id]?.(r, size));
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
    if (i.module === "dms" && Object.hasOwn(DMS_HOST_FUNCTIONS, i.name))
      return DMS_HOST_FUNCTIONS[i.name]!;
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
  if (imports.filter((i) => i.kind === "memory").length > 1)
    throw new ModuleError("module.ownMemory");
  checkSections(bytes);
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
