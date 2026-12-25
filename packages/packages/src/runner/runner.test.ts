import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import type { ModuleError } from "./module.js";
import { checkModule, loadModule, memoryImport as readMemoryImport } from "./module.js";
import { packageTexts, TEXTS_DE } from "../texts.js";
import { CallStopped, runInWorker, type HostRequest } from "./run.js";
import { buildModule, I, memoryImport, op, uleb } from "./wasm-builder.js";
import { wasiImports } from "./worker.js";

const BUF = 1024;
/** buffer(len) → 1024 */
const buffer = { type: I(1), body: op.i32(BUF), export: "buffer" };
const result = { module: "basis", name: "result", kind: "func" as const, type: I(2) };

/** event(p, l): result(p, l); return 0 — echoes the input. */
function echo(host = "basis", names = { buffer: "buffer", event: "event", result: "result" }) {
  return buildModule({
    imports: [memoryImport(), { ...result, module: host, name: names.result }],
    funcs: [
      { ...buffer, export: names.buffer },
      {
        type: I(2),
        body: [...op.get(0), ...op.get(1), ...op.call(0), ...op.drop, ...op.i32(0)],
        export: names.event,
      },
    ],
  });
}

const run = (bytes: Uint8Array, extra: Partial<Parameters<typeof runInWorker>[0]> = {}) => {
  const { module, check } = loadModule(bytes);
  return runInWorker({
    module,
    check,
    input: { kind: "event", json: '{"event":"door.opened"}' },
    host: async () => ({ status: 404, body: new Uint8Array() }),
    ...extra,
  });
};

const refused = (bytes: Uint8Array) => {
  try {
    loadModule(bytes);
  } catch (e) {
    return (e as ModuleError).key;
  }
  return null;
};

describe("module check", () => {
  it("accepts a module of ABI 1", () => {
    const { check } = loadModule(echo());
    expect(check).toMatchObject({
      memoryMin: 1,
      memoryMax: null,
      host: [{ module: "basis", name: "result", fn: "result" }],
      exports: { buffer: "buffer", event: "event", action: null },
    });
  });

  it("accepts Ablago's packages (DMS-Paket-ABI 1)", () => {
    const { check } = loadModule(
      echo("dms", { buffer: "dms_puffer", event: "dms_ereignis", result: "ergebnis" }),
    );
    expect(check.host).toEqual([{ module: "dms", name: "ergebnis", fn: "result" }]);
    expect(check.exports).toEqual({ buffer: "dms_puffer", event: "dms_ereignis", action: null });
  });

  it("calls Ablago's packages through Ablago's names, whatever else they export", () => {
    const returns = (rc: number, name: string) => ({
      type: I(2),
      body: op.i32(rc),
      export: name,
    });
    const m = buildModule({
      imports: [memoryImport(), { ...result, module: "dms", name: "ergebnis" }],
      funcs: [
        { ...buffer, export: "dms_puffer" },
        returns(0, "dms_ereignis"),
        returns(1, "event"),
        returns(1, "action"),
        { ...buffer, export: "buffer" },
      ],
    });
    const names = { buffer: "dms_puffer", event: "dms_ereignis" };
    expect(loadModule(m).check.exports).toEqual({ ...names, action: "action" });
    expect(loadModule(m, { abi: "dms" }).check.exports).toEqual({ ...names, action: null });
  });

  it("accepts one ABI only when asked to", () => {
    const names = { buffer: "dms_puffer", event: "dms_ereignis", result: "ergebnis" };
    expect(loadModule(echo("dms", names), { abi: "dms" }).check.host).toHaveLength(1);
    expect(() => loadModule(echo(), { abi: "dms" })).toThrow("module.unknownImports");
    expect(() => loadModule(echo("dms", names), { abi: "basis" })).toThrow("module.unknownImports");
    const wrongExports = echo("dms", { ...names, event: "event" });
    expect(() => loadModule(wrongExports, { abi: "dms" })).toThrow("dms_ereignis");
  });

  it("refuses imports from anywhere else", () => {
    const m = buildModule({
      imports: [memoryImport(), { module: "env", name: "fetch", kind: "func", type: I(0) }],
      funcs: [buffer, { type: I(2), body: op.i32(0), export: "event" }],
    });
    expect(refused(m)).toBe("module.unknownImports");
    const unknownHost = buildModule({
      imports: [memoryImport(), { module: "basis", name: "spawn", kind: "func", type: I(0) }],
      funcs: [buffer, { type: I(2), body: op.i32(0), export: "event" }],
    });
    expect(refused(unknownHost)).toBe("module.unknownImports");
  });

  it("refuses its own memory, missing memory and missing exports", () => {
    expect(
      refused(
        buildModule({
          ownMemory: { min: 1 },
          funcs: [buffer, { type: I(2), body: op.i32(0), export: "event" }],
        }),
      ),
    ).toBe("module.ownMemory");
    expect(
      refused(buildModule({ funcs: [buffer, { type: I(2), body: op.i32(0), export: "event" }] })),
    ).toBe("module.noMemoryImport");
    expect(refused(buildModule({ imports: [memoryImport()], funcs: [buffer] }))).toBe(
      "module.missingExport",
    );
    expect(refused(new Uint8Array([1, 2, 3]))).toBe("module.notWasm");
  });

  it("accepts tables with a maximum only, and one memory", () => {
    const base = {
      imports: [memoryImport()],
      funcs: [buffer, { type: I(2), body: op.i32(0), export: "event" }],
    };
    expect(refused(buildModule({ ...base, tables: [{ min: 971, max: 971 }] }))).toBeNull();
    expect(refused(buildModule({ ...base, tables: [{ min: 1 }] }))).toBe("module.tables");
    const half = { min: 1, max: 60_000 };
    expect(refused(buildModule({ ...base, tables: [half] }))).toBeNull();
    expect(refused(buildModule({ ...base, tables: [half, half] }))).toBe("module.tables");
    const many = Array.from({ length: 5 }, () => ({ min: 1, max: 1 }));
    expect(refused(buildModule({ ...base, tables: many }))).toBe("module.tables");
    const two = { ...base, imports: [memoryImport(), memoryImport()] };
    expect(refused(buildModule(two))).toBe("module.ownMemory");
  });

  it("knows C++ exceptions, but no other extensions", () => {
    const base = {
      imports: [memoryImport()],
      funcs: [buffer, { type: I(2), body: op.i32(0), export: "event" }],
    };
    const carrying = (n: number) => [0x60, n, ...Array<number>(n).fill(0x7f), 0];
    expect(
      refused(buildModule({ ...base, extraTypes: [carrying(1)], exceptions: [0] })),
    ).toBeNull();
    expect(refused(buildModule({ ...base, extraTypes: [carrying(9)], exceptions: [0] }))).toBe(
      "module.extension",
    );
    expect(refused(buildModule({ ...base, extraTypes: [[0x5e, 0x7f, 1]] }))).toBe(
      "module.extension",
    );
  });

  it("takes lists of functions up to 1 MB", () => {
    const listing = (n: number) =>
      buildModule({
        imports: [memoryImport()],
        funcs: [buffer, { type: I(2), body: op.i32(0), export: "event" }],
        lists: [1, 1, 0, ...uleb(n), ...Array<number>(n).fill(0)],
      });
    expect(refused(listing(1000))).toBeNull();
    expect(refused(listing(1024 * 1024))).toBe("module.lists");
  });

  it("knows only the names of the ABI", () => {
    const m = buildModule({
      imports: [memoryImport(), { module: "dms", name: "toString", kind: "func", type: I(0) }],
      funcs: [buffer, { type: I(2), body: op.i32(0), export: "event" }],
    });
    expect(refused(m)).toBe("module.unknownImports");
  });

  it("reads the memory limits from the binary", () => {
    const m = buildModule({
      imports: [memoryImport(3, 10)],
      funcs: [buffer, { type: I(2), body: op.i32(0), export: "event" }],
    });
    expect(readMemoryImport(m)).toEqual({ min: 3, max: 10, shared: false, bit64: false });
    expect(checkModule(new WebAssembly.Module(m), m).memoryMax).toBe(10);
  });
});

describe("running a call", () => {
  it("hands the input to the module and returns its result", async () => {
    const r = await run(echo());
    expect(r).toMatchObject({ ok: true, rc: 0, result: '{"event":"door.opened"}', error: null });
  });

  it("keeps the first 1000 lines of a call's log", async () => {
    // Logs once per count, down from the pointer of the input (1024).
    const m = buildModule({
      imports: [memoryImport(), { module: "basis", name: "log", kind: "func", type: I(3) }],
      funcs: [
        buffer,
        {
          type: I(2),
          body: [
            ...[0x03, 0x40, ...op.i32(1), ...op.i32(BUF), ...op.get(1), ...op.call(0), ...op.drop],
            ...[...op.get(0), ...op.i32(1), 0x6b, 0x22, 0, 0x0d, 0, 0x0b],
            ...op.i32(0),
          ],
          export: "event",
        },
      ],
    });
    const lines: Array<[string, string | undefined]> = [];
    await run(m, { log: (_level, text, reason) => lines.push([text, reason?.key]) });
    expect(lines).toHaveLength(1001);
    expect(lines[0]).toEqual(['{"event":"door.opened"}', undefined]);
    expect(lines[1000]![1]).toBe("call.logLines");
  });

  it("runs Ablago's packages", async () => {
    const r = await run(
      echo("dms", { buffer: "dms_puffer", event: "dms_ereignis", result: "ergebnis" }),
    );
    expect(r.result).toBe('{"event":"door.opened"}');
  });

  it("stops an endless loop at the time limit", async () => {
    const m = buildModule({
      imports: [memoryImport()],
      funcs: [buffer, { type: I(2), body: [...op.loopForever, ...op.i32(0)], export: "event" }],
    });
    const r = await run(m, { limits: { seconds: 1 } });
    expect(r.ok).toBe(false);
    expect(r.error).toContain("time limit");
    expect(r.ms).toBeLessThan(5000);
  });

  it("refuses a module that needs more memory than allowed", async () => {
    const m = buildModule({
      imports: [memoryImport(40)],
      funcs: [buffer, { type: I(2), body: op.i32(0), export: "event" }],
    });
    const r = await run(m, { limits: { memoryMB: 1 } });
    expect(r.ok).toBe(false);
    expect(r.error).toContain("needs at least");
  });

  it("does not let memory grow over the limit", async () => {
    // event: return memory.grow(100) — fails (-1) with a limit of 1 MB (16 pages).
    const m = buildModule({
      imports: [memoryImport(1)],
      funcs: [buffer, { type: I(2), body: [...op.i32(100), ...op.grow], export: "event" }],
    });
    const r = await run(m, { limits: { memoryMB: 1 } });
    expect(r.rc).toBe(-1);
  });

  it("reports a trap in the module", async () => {
    const m = buildModule({
      imports: [memoryImport()],
      funcs: [buffer, { type: I(2), body: [0x00], export: "event" }],
    });
    const r = await run(m);
    expect(r.error).toContain("stopped in the module");
  });

  it("answers host requests while the module waits", async () => {
    // event(p, l): api(p, l); n = answer_read(2048, 100); result(2048, n); return 0
    const m = buildModule({
      imports: [
        memoryImport(),
        { module: "basis", name: "api", kind: "func", type: I(2) },
        { module: "basis", name: "answer_read", kind: "func", type: I(2) },
        result,
      ],
      funcs: [
        buffer,
        {
          type: I(2),
          body: [
            ...op.get(0),
            ...op.get(1),
            ...op.call(0),
            ...op.drop,
            ...op.i32(2048),
            ...op.i32(2048),
            ...op.i32(100),
            ...op.call(1),
            ...op.call(2),
            ...op.drop,
            ...op.i32(0),
          ],
          export: "event",
        },
      ],
    });
    const asked: HostRequest[] = [];
    const r = await run(m, {
      host: async (q) => {
        asked.push(q);
        return { status: 200, body: new TextEncoder().encode('{"rooms":2}') };
      },
    });
    expect(asked).toEqual([{ kind: "api", json: '{"event":"door.opened"}' }]);
    expect(r.result).toBe('{"rooms":2}');
  });

  it("reads one header of the last network answer (#225)", async () => {
    // event(p, l): net_header(p, l); n = answer_read(2048, 100); result(2048, n); return 0
    const m = buildModule({
      imports: [
        memoryImport(),
        { module: "basis", name: "net_header", kind: "func", type: I(2) },
        { module: "basis", name: "answer_read", kind: "func", type: I(2) },
        result,
      ],
      funcs: [
        buffer,
        {
          type: I(2),
          body: [
            ...op.get(0),
            ...op.get(1),
            ...op.call(0),
            ...op.drop,
            ...op.i32(2048),
            ...op.i32(2048),
            ...op.i32(100),
            ...op.call(1),
            ...op.call(2),
            ...op.drop,
            ...op.i32(0),
          ],
          export: "event",
        },
      ],
    });
    const asked: HostRequest[] = [];
    const r = await run(m, {
      input: { kind: "event", json: "x-rsa-token" },
      host: async (q) => {
        asked.push(q);
        return { status: 200, body: new TextEncoder().encode("made-up-key") };
      },
    });
    expect(asked).toEqual([{ kind: "net_header", name: "x-rsa-token" }]);
    expect(r.result).toBe("made-up-key");
  });

  it("says when a package has no actions", async () => {
    const { module, check } = loadModule(echo());
    const r = await runInWorker({
      module,
      check,
      input: { kind: "action", json: "{}" },
      host: async () => ({ status: 404, body: new Uint8Array() }),
    });
    expect(r.error).toContain("no actions");
  });
});

describe("a failed call", () => {
  const event = (body: number[]) =>
    buildModule({
      imports: [memoryImport(), { module: "basis", name: "file", kind: "func", type: I(2) }],
      funcs: [buffer, { type: I(2), body, export: "event" }],
    });
  const readsFile = event([...op.get(0), ...op.get(1), ...op.call(0)]);

  it("names its reason in English and German", async () => {
    const loop = event([...op.loopForever, ...op.i32(0)]);
    const r = await run(loop, { limits: { seconds: 1 } });
    expect(r.reason).toEqual({ key: "call.timeLimit", values: { seconds: "1" } });
    expect(packageTexts("de")(r.reason!.key, r.reason!.values)).toBe(
      "Zeitgrenze erreicht (1 s), abgebrochen.",
    );
    const trap = await run(event([0x00]));
    expect(trap.reason?.key).toBe("call.trap");
    expect(TEXTS_DE[trap.reason!.key]).toBeDefined();
  });

  it("has no reason when the module itself reports an error", async () => {
    const r = await run(event(op.i32(3)));
    expect(r).toMatchObject({ ok: false, rc: 3, error: null, reason: null });
  });

  it("ends when the host stops it, without an answer to the module", async () => {
    const r = await run(readsFile, {
      host: async () => {
        throw new CallStopped("the file cannot be read");
      },
    });
    expect(r).toMatchObject({ ok: false, rc: null, error: "the file cannot be read" });
  });

  it("goes on when the host fails otherwise", async () => {
    const r = await run(readsFile, {
      host: async () => {
        throw new Error("broken");
      },
    });
    expect(r).toMatchObject({ rc: -1, error: null });
  });

  it("goes on when the host throws at once, rejects with nothing or sends a wrong answer", async () => {
    const hosts = [
      () => {
        throw new Error("broken");
      },
      () => Promise.reject(undefined),
      async () => ({ status: 200, body: (() => {}) as unknown as Uint8Array }),
    ];
    for (const host of hosts)
      expect(await run(readsFile, { host })).toMatchObject({ rc: -1, error: null });
  });

  it("gives up waiting for the host after `waitMs`", async () => {
    const r = await run(readsFile, { waitMs: 50, host: () => new Promise(() => {}) });
    expect(r.reason?.key).toBe("call.noAnswer");
  });

  it("says when the worker cannot be started", async () => {
    const r = await run(readsFile, { execArgv: ["--no-such-option"] });
    expect(r.reason?.key).toBe("call.notStarted");
  });

  it("keeps the worker in an app's bundle: the file starts by itself", () => {
    const pkg = JSON.parse(
      readFileSync(new URL("../../package.json", import.meta.url), "utf8"),
    ) as {
      exports: Record<string, { import: string }>;
      sideEffects: string[];
    };
    expect(pkg.sideEffects).toContain(pkg.exports["./worker"]!.import);
  });

  it("runs a worker file of the app", async () => {
    const workerUrl = new URL("./worker.ts", import.meta.url);
    expect(await run(echo(), { workerUrl, limits: { stackMB: 32 } })).toMatchObject({ ok: true });
  });
});

describe("WASI", () => {
  const mem = () => new WebAssembly.Memory({ initial: 1 });

  it("gives no files, no network and no environment", () => {
    const m = mem();
    const w = wasiImports(
      () => m,
      () => {},
      [
        "path_open",
        "sock_accept",
        "fd_prestat_get",
        "environ_sizes_get",
        "args_sizes_get",
        "made_up",
      ],
    );
    expect(w.path_open!()).toBe(76);
    expect(w.sock_accept!()).toBe(76);
    expect(w.fd_prestat_get!()).toBe(8);
    expect(w.made_up!()).toBe(52);
    expect(w.environ_sizes_get!(0, 4)).toBe(0);
    expect(new DataView(m.buffer).getUint32(0, true)).toBe(0);
  });

  it("writes stdout and stderr line by line, capped", () => {
    const m = mem();
    const lines: Array<[string, number]> = [];
    const w = wasiImports(
      () => m,
      (l, fd) => lines.push([l, fd]),
      ["fd_write"],
    );
    const u8 = new Uint8Array(m.buffer);
    const dv = new DataView(m.buffer);
    const say = (fd: number, text: string) => {
      const b = new TextEncoder().encode(text);
      u8.set(b, 100);
      dv.setUint32(0, 100, true);
      dv.setUint32(4, b.length, true);
      return w.fd_write!(fd, 0, 1, 8);
    };
    say(1, "one\ntw");
    say(1, "o\n");
    say(2, "oops\n");
    expect(lines).toEqual([
      ["one", 1],
      ["two", 1],
      ["oops", 2],
    ]);
    expect(say(5, "x")).toBe(8);
    for (let i = 0; i < 300; i++) say(1, "x\n");
    expect(lines.length).toBe(200);
  });
});
