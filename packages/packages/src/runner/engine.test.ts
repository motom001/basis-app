import { copyFileSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { rolldown } from "rolldown";
import { afterAll, beforeAll, afterEach, describe, expect, it } from "vitest";
import { memoryLogger } from "../memory.js";
import { LocalEngine, ProcessEngine, type CallEngine, type EngineCall } from "./engine.js";
import { IsolatedProcess, restrictedArgv, type ProcessExit } from "./isolated.js";
import { CallStopped } from "./run.js";
import { buildModule, I, memoryImport, op } from "./wasm-builder.js";

const INPUT = '{"event":"x"}';
const fn = (name: string, params: number) => ({
  module: "basis",
  name,
  kind: "func" as const,
  type: I(params),
});
const buffer = { type: I(1), body: op.i32(1024), export: "buffer" };
const event = (imports: ReturnType<typeof fn>[], body: number[]) =>
  buildModule({
    imports: [memoryImport(), ...imports],
    funcs: [buffer, { type: I(2), body, export: "event" }],
  });

/** Logs its input, sends it as an API request and as the result; returns 0 when the API answered 200. */
const ECHO = event(
  [fn("log", 3), fn("api", 2), fn("result", 2)],
  [
    ...[...op.i32(1), ...op.get(0), ...op.get(1), ...op.call(0), ...op.drop],
    ...[...op.get(0), ...op.get(1), ...op.call(2), ...op.drop],
    ...[...op.get(0), ...op.get(1), ...op.call(1), ...op.i32(200), 0x47],
  ],
);
const LOOP = event([], [...op.loopForever, ...op.i32(0)]);
/** Asks the API and waits for its answer. */
const ASK = event([fn("api", 2)], [...op.get(0), ...op.get(1), ...op.call(0)]);

const call = (extra: Partial<EngineCall> = {}): EngineCall => ({
  input: { kind: "event", json: INPUT },
  host: async () => ({ status: 200, body: new Uint8Array() }),
  ...extra,
});

let dir = "";
let file: URL;
beforeAll(async () => {
  dir = mkdtempSync(join(tmpdir(), "basis-engine-"));
  for (const [name, entry] of [
    ["process", "./process.ts"],
    ["worker", "./worker.ts"],
  ] as const) {
    const bundle = await rolldown({
      input: fileURLToPath(new URL(entry, import.meta.url)),
      platform: "node",
      // Specifiers say .js, the files are .ts.
      resolve: { extensionAlias: { ".js": [".ts", ".js"] } },
    });
    await bundle.write({ file: join(dir, `${name}.mjs`), format: "esm" });
  }
  file = pathToFileURL(join(dir, "process.mjs"));
}, 30_000);
afterAll(() => rmSync(dir, { recursive: true, force: true }));

const engines: CallEngine[] = [];
afterEach(() => {
  for (const e of engines.splice(0)) e.stop();
});
const start = (extra: { graceMs?: number; loadMs?: number; file?: URL } = {}) => {
  const logger = memoryLogger();
  const engine = new ProcessEngine({ file, logger, ...extra });
  engines.push(engine);
  return { engine, logger };
};

describe.each(["process", "local"] as const)("engine: %s", (kind) => {
  const make = () => (kind === "process" ? start().engine : new LocalEngine());

  it("checks a module and runs calls, with log, requests and result", async () => {
    const engine = make();
    const check = await engine.load("a", ECHO);
    expect(check.exports).toEqual({ buffer: "buffer", event: "event", action: null });
    const lines: string[] = [];
    const asked: string[] = [];
    const r = await engine.run(
      "a",
      call({
        log: (_level, text) => lines.push(text),
        host: async (q) => {
          asked.push(q.kind);
          return { status: 200, body: new Uint8Array() };
        },
      }),
    );
    expect(r).toMatchObject({ ok: true, rc: 0, result: INPUT, error: null });
    expect(lines).toEqual([INPUT]);
    expect(asked).toEqual(["api"]);
  });

  it("refuses a module with its reason", async () => {
    await expect(make().load("a", new Uint8Array([1, 2]))).rejects.toMatchObject({
      key: "module.notWasm",
    });
    const own = buildModule({ ownMemory: { min: 1 }, funcs: [buffer] });
    await expect(make().load("a", own)).rejects.toMatchObject({ key: "module.ownMemory" });
  });

  it("ends a call at its time limit, and one the app stops", async () => {
    const engine = make();
    await engine.load("loop", LOOP);
    const late = await engine.run("loop", call({ limits: { seconds: 0.3 } }));
    expect(late.reason?.key).toBe("call.timeLimit");
    await engine.load("ask", ASK);
    const stopped = await engine.run(
      "ask",
      call({ host: () => Promise.reject(new CallStopped("not today")) }),
    );
    expect(stopped).toMatchObject({ ok: false, error: "not today", reason: null });
  });

  it("answers a failing host with 500, and knows only loaded modules", async () => {
    const engine = make();
    await engine.load("ask", ASK);
    const r = await engine.run("ask", call({ host: () => Promise.reject(new Error("broken")) }));
    expect(r.rc).toBe(500);
    engine.unload("ask");
    expect((await engine.run("ask", call())).reason?.key).toBe("call.notStarted");
  });
});

it("the engine without a process takes no module once it is stopped", async () => {
  const engine = new LocalEngine();
  engine.stop();
  await expect(engine.load("a", ECHO)).rejects.toThrow("stopping");
});

describe("process of the packages", () => {
  it("starts with the first module and ends with the last", async () => {
    const { engine } = start();
    expect(engine.pid).toBeNull();
    await engine.load("a", ECHO);
    expect(engine.pid).toBeGreaterThan(0);
    engine.unload("a");
    expect(engine.pid).toBeNull();
  });

  it("fails running calls when it ends, starts again and runs the next call", async () => {
    const { engine, logger } = start();
    await engine.load("a", ECHO);
    const before = engine.pid!;
    let answered = () => {};
    const open = engine.run(
      "a",
      call({
        host: () => {
          process.kill(before, "SIGKILL");
          return new Promise((ok) => {
            answered = () => ok({ status: 200, body: new Uint8Array() });
          });
        },
      }),
    );
    expect((await open).reason).toEqual({
      key: "call.processEnded",
      values: { reason: "SIGKILL" },
    });
    answered();
    // Waits for the new process.
    expect(await engine.run("a", call())).toMatchObject({ ok: true });
    expect(engine.pid).not.toBe(before);
    expect(logger.lines.some((l) => l.message.startsWith("Package process ended"))).toBe(true);
  });

  it("replaces a process that hangs", async () => {
    const { engine } = start({ graceMs: 100 });
    await engine.load("a", ECHO);
    const r = await engine.run(
      "a",
      call({
        limits: { seconds: 0.4 },
        host: () => {
          process.kill(engine.pid!, "SIGSTOP");
          return new Promise(() => {});
        },
      }),
    );
    expect(r.reason?.key).toBe("call.processEnded");
  });

  it("lets a call that waited for the process run its full time", async () => {
    const { engine } = start({ graceMs: 100 });
    const loaded = engine.load("ask", ASK);
    // Waits for the start of the process, then runs nearly as long as it may.
    const r = engine.run(
      "ask",
      call({
        limits: { seconds: 0.6 },
        host: () => new Promise((ok) => setTimeout(ok, 450, { status: 0, body: new Uint8Array() })),
      }),
    );
    await loaded;
    expect(await r).toMatchObject({ ok: true });
  });

  it("answers 500 when the app's answer cannot be copied", async () => {
    const { engine } = start();
    await engine.load("ask", ASK);
    const body = (() => 1) as unknown as Uint8Array;
    const r = await engine.run("ask", call({ host: async () => ({ status: 200, body }) }));
    expect(r.rc).toBe(500);
  });

  it("refuses modules when the process does not start or says nothing", async () => {
    const write = (name: string, code: string) => {
      writeFileSync(join(dir, name), code);
      return pathToFileURL(join(dir, name));
    };
    const broken = start({ file: write("broken.mjs", "process.exit(1);") });
    const refused = { key: "module.noProcess" };
    await expect(broken.engine.load("a", ECHO)).rejects.toMatchObject(refused);
    await expect(broken.engine.load("b", ECHO)).rejects.toMatchObject(refused);
    const mute = start({ file: write("mute.mjs", "setInterval(() => {}, 1e3);"), loadMs: 300 });
    await expect(mute.engine.load("a", ECHO)).rejects.toMatchObject(refused);
    expect(mute.engine.pid).toBeNull();
  });

  it("tries a module again when a running call may have ended the process", async () => {
    const { engine } = start();
    await engine.load("ask", ASK);
    let asked = () => {};
    const waiting = new Promise<void>((ok) => (asked = ok));
    const host = () => {
      asked();
      return new Promise<never>(() => {});
    };
    const open = engine.run("ask", call({ host }));
    await waiting;
    const second = engine.load("a", ECHO);
    process.kill(engine.pid!, "SIGKILL");
    expect((await open).reason?.key).toBe("call.processEnded");
    expect((await second).exports.event).toBe("event");
  });

  it("refuses a module that ends the process on its own", async () => {
    const { engine } = start();
    await engine.load("a", ECHO);
    // Stopped first: otherwise the process may answer before the signal reaches it.
    process.kill(engine.pid!, "SIGSTOP");
    const second = engine.load("b", ECHO);
    process.kill(engine.pid!, "SIGKILL");
    await expect(second).rejects.toMatchObject({ key: "module.processEnded" });
    expect(await engine.run("a", call())).toMatchObject({ ok: true });
  });

  it("replaces a process that says nothing after a restart", async () => {
    const copy = join(dir, "copy.mjs");
    copyFileSync(file, copy);
    const { engine } = start({ file: pathToFileURL(copy), graceMs: 1000 });
    await engine.load("a", ECHO);
    writeFileSync(copy, "setInterval(() => {}, 1e3);");
    process.kill(engine.pid!, "SIGKILL");
    await expect.poll(() => engine.pid).toBeNull();
    const mute = await engine.run("a", call({ limits: { seconds: 1 } }));
    expect(mute.reason?.key).toBe("call.notStarted");
    copyFileSync(file, copy);
    expect(await engine.run("a", call())).toMatchObject({ ok: true });
  });

  it("starts nothing more once it is stopped", async () => {
    const { engine } = start();
    const first = engine.load("a", ECHO);
    engine.stop();
    await expect(first).rejects.toThrow();
    await expect(engine.load("b", ECHO)).rejects.toThrow("stopping");
    expect(engine.pid).toBeNull();
  });

  it("reads only its folder and does nothing else", async () => {
    const probe = join(dir, "probe.mjs");
    writeFileSync(
      probe,
      `import { readFileSync, writeFileSync } from "node:fs";
import { spawnSync } from "node:child_process";
import { Worker, isMainThread, parentPort } from "node:worker_threads";
const code = (f) => { try { f(); return "ok"; } catch (e) { return e.code; } };
const seen = {
  own: code(() => readFileSync(new URL(import.meta.url))),
  // The working directory of the app, and a file elsewhere.
  app: code(() => readFileSync("${join(process.cwd(), "package.json")}")),
  other: code(() => readFileSync("/etc/hostname")),
  write: code(() => writeFileSync(new URL("./x", import.meta.url), "")),
  spawn: code(() => spawnSync("true")),
  env: Object.keys(process.env).sort(),
};
if (isMainThread)
  new Worker(new URL(import.meta.url)).on("message", (worker) => process.send({ ...seen, worker }));
else parentPort.postMessage(seen);`,
    );
    const seen = await new Promise<Record<string, unknown>>((resolve) => {
      const p = new IsolatedProcess<object, Record<string, unknown>>({
        file: pathToFileURL(probe),
        restart: () => false,
        message: (m) => {
          p.stop();
          resolve(m);
        },
      });
      p.start();
    });
    const denied = "ERR_ACCESS_DENIED";
    const rights = { own: "ok", app: denied, other: denied, write: denied, spawn: denied };
    expect(seen).toMatchObject({ ...rights, worker: rights });
    expect(seen.env).not.toContain("HOME");
  });

  it("reports a crash with its last output", async () => {
    const bad = join(dir, "bad.mjs");
    writeFileSync(bad, `console.error("out of paper"); process.exit(3);`);
    const exit = await new Promise<ProcessExit>((crashed) => {
      new IsolatedProcess<object, never>({
        file: pathToFileURL(bad),
        restart: () => false,
        message: () => {},
        crashed,
      }).start();
    });
    expect(exit).toMatchObject({ code: 3, restarts: 0 });
  });

  it("opens the network only when asked to, where Node knows the option", () => {
    const flags = new Set(["--permission", "--allow-net"]);
    expect(restrictedArgv(["/app"], {}, flags)).not.toContain("--allow-net");
    expect(restrictedArgv(["/app"], { network: true }, flags)).toContain("--allow-net");
    expect(restrictedArgv(["/app"], { network: true }, new Set())).not.toContain("--allow-net");
  });
});
