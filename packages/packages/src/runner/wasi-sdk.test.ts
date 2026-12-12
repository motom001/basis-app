/**
 * The runner with modules built from C by the WASI SDK (test-modules/). CI builds them in the workflow
 * "Runner modules" and sets WASI_TEST_MODULES; without it these tests are skipped.
 */
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { loadModule, ModuleError } from "./module.js";
import { runInWorker } from "./run.js";

const dir = process.env.WASI_TEST_MODULES;
const read = (name: string) => new Uint8Array(readFileSync(join(dir ?? "", `${name}.wasm`)));
const nobody = async () => ({ status: 404, body: new Uint8Array() });

describe.skipIf(!dir)("modules built with the WASI SDK", () => {
  it("runs a module and collects its output", async () => {
    const { module, check } = loadModule(read("echo"));
    const lines: Array<[number, string]> = [];
    const r = await runInWorker({
      module,
      check,
      input: { kind: "event", json: '{"event":"door.opened"}' },
      host: nobody,
      log: (level, text) => lines.push([level, text]),
    });
    expect(r).toMatchObject({ ok: true, rc: 0, result: '{"event":"door.opened"}' });
    expect(lines).toContainEqual([1, "event of 23 bytes"]);
    expect(lines).toContainEqual([1, "hello from echo"]);
  });

  it("answers an API call", async () => {
    const { module, check } = loadModule(read("api"));
    const r = await runInWorker({
      module,
      check,
      input: { kind: "event", json: "{}" },
      host: async (q) => ({
        status: 200,
        body: new TextEncoder().encode(
          q.kind === "api" ? `{"asked":${JSON.stringify(q.json)}}` : "",
        ),
      }),
    });
    expect(JSON.parse(r.result)).toEqual({ asked: '{"method":"GET","path":"/devices"}' });
  });

  it("refuses a module that asks for a function the runner does not offer", () => {
    expect(() => loadModule(read("forbidden"))).toThrow(ModuleError);
    try {
      loadModule(read("forbidden"));
    } catch (e) {
      expect((e as ModuleError).values.imports).toContain("env.system");
    }
  });

  it("stops an endless loop", async () => {
    const { module, check } = loadModule(read("loop"));
    const r = await runInWorker({
      module,
      check,
      input: { kind: "event", json: "{}" },
      host: nobody,
      limits: { seconds: 1 },
    });
    expect(r.ok).toBe(false);
    expect(r.error).toContain("time limit");
  });

  it("keeps memory under the limit", async () => {
    const { module, check } = loadModule(read("memory"));
    const r = await runInWorker({
      module,
      check,
      input: { kind: "event", json: "{}" },
      host: nobody,
      limits: { memoryMB: 64 },
    });
    expect(r.rc).toBe(2);
    expect(r.memoryMB).toBeLessThanOrEqual(64);
  });
});
