import { describe, expect, it } from "vitest";
import { memoryLogger, memoryStore } from "../memory.js";
import type { ServiceAccounts } from "../ports.js";
import { packageTexts } from "../texts.js";
import type { Resolve } from "./addresses.js";
import { Bundler, type Timers } from "./bundler.js";
import { hasNetwork, needsConfirmation, publicAddresses, readCode, rightsPoints } from "./code.js";
import { PackageRunner, type RunnableInstance, type RunnablePackage } from "./manager.js";
import { netTarget, packageNetwork, userTarget } from "./network.js";
import { publicSuffix, registrableDomain } from "./public-suffix.js";
import { checkSettings, readSettings, type SettingProblem } from "./settings.js";
import { buildModule, I, memoryImport, op } from "./wasm-builder.js";

/** Instances of users (#396): their settings, the addresses they enter, and bundled calls. */
const app = { events: { "item.changed": "Item changed" }, rights: {} };
const settings = [
  { key: "address", name: "Address", type: "address", scope: "public", required: true },
  { key: "password", name: "App password", type: "secret" },
];
const base = { module: "code/main.wasm", events: ["item.changed"], instances: "user", settings };

describe("manifest of a package with instances of users", () => {
  it("reads instances: user and an address with scope public", () => {
    const r = readCode(base, app);
    expect(r.problems).toEqual([]);
    expect(r.code).toMatchObject({ instances: "user" });
    expect(publicAddresses(r.code)).toEqual(["address"]);
    expect(hasNetwork(r.code)).toBe(true);
  });

  it("keeps scope public to addresses of users' instances, and service addresses out of them", () => {
    const keys = (x: unknown) => readCode(x, app).problems.map((p) => p.key);
    expect(keys({ ...base, addresses: ["address"] })).toContain("instances.userAddresses");
    expect(keys({ ...base, instances: "many" })).toContain("settings.publicOnlyUser");
    expect(keys({ ...base, instances: "all" })).toContain("instances.kind");
    const problems: SettingProblem[] = [];
    readSettings([{ key: "name", name: "Name", type: "text", scope: "public" }], problems);
    expect(problems.map((p) => p.key)).toEqual(["settings.scope"]);
  });

  it("names the address in the preview and asks again when an update adds one", () => {
    const code = readCode(base, app).code!;
    const t = packageTexts("en");
    expect(rightsPoints(code, app, t)).toContainEqual(
      expect.objectContaining({
        kind: "address",
        key: "address",
        text: "Reaches the address each user enters for themselves in “Address” (https, public internet only)",
      }),
    );
    const without = readCode({ ...base, settings: [settings[1]] }, app).code!;
    expect(needsConfirmation(without, code)).toBe(true);
    expect(needsConfirmation(code, code)).toBe(false);
  });

  it("checks an address of a user: https, without credentials, query or fragment", () => {
    const fields = readSettings(settings, []);
    const check = (address: string) => checkSettings(fields, { address }).problems.address?.key;
    expect(check("https://cloud.example.org/remote.php/dav/")).toBeUndefined();
    for (const bad of [
      "http://cloud.example.org/",
      "https://anna:pw@cloud.example.org/",
      "https://cloud.example.org/?x=1",
      "ftp://cloud.example.org/",
    ])
      expect(check(bad), bad).toBe("setting.publicAddress");
  });
});

describe("registrable domain after the Public Suffix List", () => {
  it("follows the rules of publicsuffix.org", () => {
    expect(registrableDomain("p42-caldav.icloud.com")).toBe("icloud.com");
    expect(registrableDomain("caldav.icloud.com.")).toBe("icloud.com");
    expect(registrableDomain("cloud.example.co.uk")).toBe("example.co.uk");
    expect(registrableDomain("CLOUD.Example.DE")).toBe("example.de");
    expect(registrableDomain("www.ck")).toBe("www.ck");
    expect(registrableDomain("foo.bar.ck")).toBe("foo.bar.ck");
    expect(registrableDomain("city.kawasaki.jp")).toBe("city.kawasaki.jp");
  });

  it("has none for IP addresses, suffixes themselves and private suffixes", () => {
    for (const h of ["co.uk", "com", "1.2.3.4", "[::1]", "", "a..b", "someone.github.io"])
      expect(registrableDomain(h), h).toBeNull();
    expect(publicSuffix("someone.github.io")?.kind).toBe("private");
    expect(publicSuffix("thing.unknown")?.suffix).toBe("unknown");
  });
});

describe("network of a user's instance", () => {
  const A = "https://caldav.example.org/123/calendars/";

  it("reaches the host with its port, or another host of the same domain and port", () => {
    expect(userTarget("https://caldav.example.org/.well-known/caldav", A)).toBe("exact");
    expect(userTarget("https://caldav.example.org:443/x", A)).toBe("exact");
    expect(userTarget("https://p42-caldav.example.org/123/", A)).toBe("domain");
    expect(userTarget("https://p42-caldav.example.org:8443/", A)).toBeNull();
    expect(userTarget("https://evil.example.net/", A)).toBeNull();
    expect(userTarget("https://example.org.evil.example.net/", A)).toBeNull();
    expect(userTarget("http://caldav.example.org/", A)).toBeNull();
    expect(userTarget("https://user:pw@caldav.example.org/", A)).toBeNull();
    expect(userTarget("https://caldav.example.org/a/..%2Fb", A)).toBeNull();
    expect(userTarget("https://caldav.example.org/", null)).toBeNull();
    expect(userTarget("https://someone-else.github.io/", "https://someone.github.io/")).toBeNull();
    expect(userTarget("https://93.184.215.15/", "https://93.184.215.14/")).toBeNull();
  });

  it("is a target of its own, home only for the exact host the admin allowed", () => {
    const grant = (home: boolean) => ({ manifest: [], user: [{ address: A, home }] });
    expect(netTarget("https://caldav.example.org/x", grant(false))).toBe("user");
    expect(netTarget("https://caldav.example.org/x", grant(true))).toBe("userHome");
    expect(netTarget("https://p42.example.org/x", grant(true))).toBe("user");
    expect(netTarget("https://caldav.example.org/x", { manifest: [] })).toBeNull();
  });

  const ok = (async () => new Response("ok", { status: 200 })) as typeof fetch;
  const call = (address: string, home: boolean, url = address, resolve?: Resolve) =>
    packageNetwork({
      grant: { manifest: [], user: [{ address, home }] },
      callMs: 5000,
      fetch: ok,
      ...(resolve ? { resolve } : {}),
    }).net(JSON.stringify({ url }), undefined, false);

  it("does not reach an IP address in the home network unless the admin allowed the host", async () => {
    expect((await call("https://192.168.1.20/dav/", false)).status).toBe(-2);
    expect((await call("https://192.168.1.20/dav/", true)).status).toBe(200);
    expect((await call("https://169.254.169.254/", true)).status).toBe(-2);
    expect((await call("https://93.184.216.34/dav/", false)).status).toBe(200);
  });
});

describe("bundled calls", () => {
  function clock() {
    let now = 0;
    const timers: Array<{ at: number; f: () => void; on: boolean }> = [];
    const t: Timers = {
      now: () => now,
      set: (f, ms) => {
        const x = { at: now + ms, f, on: true };
        timers.push(x);
        return x;
      },
      clear: (h) => {
        (h as { on: boolean }).on = false;
      },
    };
    const run = async (until: number) => {
      for (;;) {
        const next = timers.filter((x) => x.on && x.at <= until).sort((a, b) => a.at - b.at)[0];
        if (!next) break;
        next.on = false;
        now = next.at;
        next.f();
        await Promise.resolve();
      }
      now = until;
    };
    return { t, run };
  }
  const MIN = 60_000;

  it("gives one call for a series, at the earliest after the last request", async () => {
    const c = clock();
    const calls: Array<[number, string, string[]]> = [];
    const b = new Bundler(
      async (key, reasons) => {
        calls.push([c.t.now(), key, reasons]);
      },
      { earliestMs: 2 * MIN, everyMs: 10 * MIN },
      c.t,
    );
    b.request("anna", "items");
    await c.run(1 * MIN);
    b.request("anna", "tasks");
    b.request("anna", "items");
    b.request("ben", "settings");
    await c.run(30 * MIN);
    expect(calls).toEqual([
      [3 * MIN, "anna", ["items", "tasks"]],
      [3 * MIN, "ben", ["settings"]],
    ]);
  });

  it("calls at most once per interval, and at the latest an interval after the first request", async () => {
    const c = clock();
    const at: number[] = [];
    const b = new Bundler(
      async () => {
        at.push(c.t.now());
      },
      { earliestMs: 2 * MIN, everyMs: 10 * MIN },
      c.t,
    );
    // A request every minute for 25 minutes: steady changes still get through.
    for (let m = 0; m < 25; m++) {
      b.request("anna", "items");
      await c.run((m + 1) * MIN);
    }
    await c.run(60 * MIN);
    expect(at).toEqual([10 * MIN, 20 * MIN, 30 * MIN]);
  });

  it("forgets what waits for a key", async () => {
    const c = clock();
    const calls: string[] = [];
    const b = new Bundler(async (k) => void calls.push(k), undefined, c.t);
    b.request("anna", "items");
    b.request("ben", "items");
    b.forget((k) => k === "anna");
    expect(b.isWaiting("anna")).toBe(false);
    await c.run(60 * MIN);
    expect(calls).toEqual(["ben"]);
  });
});

describe("runner with instances of users", () => {
  const echo = () =>
    buildModule({
      imports: [memoryImport(), { module: "basis", name: "result", kind: "func", type: I(2) }],
      funcs: [
        { type: I(1), body: op.i32(1024), export: "buffer" },
        {
          type: I(2),
          body: [...op.get(0), ...op.get(1), ...op.call(0), ...op.drop, ...op.i32(0)],
          export: "event",
        },
      ],
    });
  const accounts: ServiceAccounts = {
    ensure: async (p) => ({ id: `svc-${p.id}` }),
    remove: async () => {},
    paused: async () => false,
    call: async () => ({ status: 200, body: new Uint8Array() }),
  };
  const calendar = (instances: RunnableInstance[]): RunnablePackage => ({
    id: "calendar",
    name: "Calendar",
    version: "1.0.0",
    module: echo(),
    code: {
      module: "code/main.wasm",
      events: ["item.changed"],
      actions: false,
      rights: [],
      network: [],
      addresses: [],
      instances: "user",
      settings: readSettings(settings, []),
    },
    instances,
  });
  const runner = (timers?: Timers) =>
    new PackageRunner({
      app,
      accounts,
      store: memoryStore(),
      logger: memoryLogger(),
      limits: { seconds: 2 },
      ...(timers ? { timers, bundle: { earliestMs: 1000, everyMs: 5000 } } : {}),
    });

  it("delivers an event to each user's instance and never calls one without its name", async () => {
    const r = runner();
    await r.load([calendar([])]);
    expect(await r.event("item.changed")).toEqual([]);
    await r.load([
      calendar([
        { id: "u_a", name: "u_a", user: [{ address: "https://a.example.org/", home: false }] },
        { id: "u_b", name: "u_b" },
      ]),
    ]);
    const got = await r.event("item.changed");
    expect(got.map((x) => [x.instance, x.ok])).toEqual([
      ["u_a", true],
      ["u_b", true],
    ]);
    expect(JSON.parse(got[0]!.result)).toMatchObject({ instance: { id: "u_a" } });
    expect((await r.call("calendar", { kind: "event", json: '{"event":"item.changed"}' })).ok).toBe(
      false,
    );
  });

  it("bundles requests of an instance into one event with the reasons", async () => {
    let now = 0;
    const waiting: Array<() => void> = [];
    const timers: Timers = {
      now: () => now,
      set: (f) => waiting.push(f),
      clear: () => {},
    };
    const r = runner(timers);
    await r.load([calendar([{ id: "u_a", name: "u_a" }])]);
    r.request("calendar", "u_a", "item.changed", "items");
    r.request("calendar", "u_a", "item.changed", "tasks");
    r.request("calendar", "u_a", "other.event", "x");
    now = 1000;
    for (const f of waiting.splice(0)) f();
    await new Promise((ok) => setTimeout(ok, 1500));
    const calls = r.states()[0]!.history.filter((h) => h.kind === "call");
    expect(calls).toHaveLength(1);
    expect(calls[0]).toMatchObject({ ok: true, instance: "u_a" });
    r.stop();
  });
});
