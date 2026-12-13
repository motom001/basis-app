import { describe, expect, it } from "vitest";
import { memoryLogger, memoryStore } from "../memory.js";
import type { Actor, ApiRequest, ServiceAccounts } from "../ports.js";
import { dataKey, packageHost } from "./host.js";
import { loadModule } from "./module.js";
import { runInWorker } from "./run.js";
import { buildModule, I, memoryImport, op } from "./wasm-builder.js";

const enc = new TextEncoder();
const dec = (b: Uint8Array) => new TextDecoder().decode(b);

function fakeAccounts(paused = false) {
  const calls: Array<{ by: Actor; request: ApiRequest }> = [];
  const accounts: ServiceAccounts = {
    ensure: async (p) => ({ id: `svc-${p.id}`, name: `package ${p.id}` }),
    remove: async () => {},
    paused: async () => paused,
    call: async (by, request) => {
      calls.push({ by, request });
      return { status: 200, body: enc.encode('{"devices":["hall light"]}') };
    },
  };
  return { accounts, calls };
}

const setup = async (paused = false, readOnly = false) => {
  const { accounts, calls } = fakeAccounts(paused);
  const store = memoryStore();
  const account = await accounts.ensure({ id: "garden", name: "Garden" }, ["devices.read"]);
  const host = await packageHost({
    pkg: { id: "garden", name: "Garden" },
    account,
    accounts,
    store,
    logger: memoryLogger(),
    network: { manifest: [] },
    files: new Map([["photo.jpg", enc.encode("jpeg")]]),
    callMs: 5000,
    ...(readOnly ? { readOnly: true } : {}),
  });
  return { host, calls, store };
};

describe("package host", () => {
  it("calls the API as the package's service account", async () => {
    const s = await setup();
    const r = await s.host({ kind: "api", json: '{"method":"get","path":"/api/devices"}' });
    expect(dec(r.body)).toContain("hall light");
    expect(s.calls).toEqual([
      {
        by: { id: "svc-garden", name: "package garden" },
        request: { method: "GET", path: "/api/devices" },
      },
    ]);
    expect((await s.host({ kind: "api", json: '{"path":"https://evil.example/"}' })).status).toBe(
      400,
    );
  });

  it("stops API calls of a paused service account", async () => {
    const s = await setup(true);
    expect((await s.host({ kind: "api", json: '{"path":"/api/devices"}' })).status).toBe(423);
    expect(s.calls).toEqual([]);
  });

  it("hands over only files of the event", async () => {
    const s = await setup();
    expect(dec((await s.host({ kind: "file", name: "photo.jpg" })).body)).toBe("jpeg");
    expect((await s.host({ kind: "file", name: "../secret" })).status).toBe(404);
  });

  it("keeps a key-value store per package", async () => {
    const s = await setup();
    expect((await s.host({ kind: "store_read", key: "last" })).status).toBe(404);
    expect(
      (await s.host({ kind: "store_write", key: "last", value: enc.encode("2026-12-12") })).status,
    ).toBe(200);
    expect(dec((await s.host({ kind: "store_read", key: "last" })).body)).toBe("2026-12-12");
    expect(s.store.data.has(dataKey("garden"))).toBe(true);
    expect(
      (await s.host({ kind: "store_write", key: "big", value: new Uint8Array(1048577) })).status,
    ).toBe(413);
  });

  it("serves a real module", async () => {
    // event(p, l): api(p, l); n = answer_read(2048, 200); result(2048, n); return 0
    const bytes = buildModule({
      imports: [
        memoryImport(),
        { module: "basis", name: "api", kind: "func", type: I(2) },
        { module: "basis", name: "answer_read", kind: "func", type: I(2) },
        { module: "basis", name: "result", kind: "func", type: I(2) },
      ],
      funcs: [
        { type: I(1), body: op.i32(1024), export: "buffer" },
        {
          type: I(2),
          body: [
            ...op.get(0),
            ...op.get(1),
            ...op.call(0),
            ...op.drop,
            ...op.i32(2048),
            ...op.i32(2048),
            ...op.i32(200),
            ...op.call(1),
            ...op.call(2),
            ...op.drop,
            ...op.i32(0),
          ],
          export: "event",
        },
      ],
    });
    const s = await setup();
    const { module, check } = loadModule(bytes);
    const r = await runInWorker({
      module,
      check,
      input: { kind: "event", json: '{"path":"/api/devices"}' },
      host: s.host,
    });
    expect(r.result).toBe('{"devices":["hall light"]}');
    expect(s.calls[0]?.by.id).toBe("svc-garden");
  });

  it("changes nothing in a test (#178): only GET, store writes stay in the call", async () => {
    const s = await setup(false, true);
    await s.store.set(dataKey("garden"), { kept: Buffer.from("old").toString("base64") });
    expect((await s.host({ kind: "api", json: '{"method":"POST","path":"/api/x"}' })).status).toBe(
      403,
    );
    expect((await s.host({ kind: "api", json: '{"path":"/api/devices"}' })).status).toBe(200);
    await s.host({ kind: "store_write", key: "new", value: enc.encode("v") });
    expect(dec((await s.host({ kind: "store_read", key: "new" })).body)).toBe("v");
    expect(dec((await s.host({ kind: "store_read", key: "kept" })).body)).toBe("old");
    expect(await s.store.get(dataKey("garden"))).toEqual({
      kept: Buffer.from("old").toString("base64"),
    });
  });
});
