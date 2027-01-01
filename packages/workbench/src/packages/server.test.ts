import { describe, expect, it } from "vitest";
import type { Catalogues, InstalledPackage } from "@basis-app/packages";
import { createPackagesServer, type PackagesServerOptions } from "./server.js";
import {
  DEMO_CATALOGUES,
  DEMO_CERTIFICATE,
  DEMO_WILDCARD,
  DEMO_HISTORY,
  DEMO_INSTALLED,
  DEMO_PLAN,
  DEMO_REMOVE_PLAN,
  DEMO_RESULT,
  DEMO_LOOKUP,
  DEMO_SETTINGS,
  DEMO_SOURCES,
  DEMO_UPDATES,
  DEMO_USAGE,
} from "./demo.js";
import { areasOfRoute } from "../server/routes.js";
import type { InstancesAnswer } from "./packages.js";

class PackageError extends Error {
  constructor(
    readonly status: number,
    message: string,
    readonly details?: Record<string, unknown>,
  ) {
    super(message);
    this.name = "PackageError";
  }
}

const admin = { id: "demo-anna", name: "demo-anna" };

function setup(extra: Partial<PackagesServerOptions> = {}, without: readonly string[] = []) {
  const calls: string[] = [];
  const data = new Map<string, unknown>([
    ["packages.data.weather", { today: Buffer.from('{"high":4}').toString("base64") }],
  ]);
  const log = (name: string, ...args: unknown[]) => {
    calls.push(`${name} ${JSON.stringify(args)}`);
  };
  const options: PackagesServerOptions = {
    actor: async () => admin,
    manager: {
      installed: async () => [...DEMO_INSTALLED],
      history: async (id?: string) => DEMO_HISTORY.filter((h) => !id || h.id === id),
      settings: async () => DEMO_SETTINGS,
      saveSettings: async (id, values, by) => {
        log("saveSettings", id, values, by.id);
        return { ...DEMO_SETTINGS, values: values as typeof DEMO_SETTINGS.values };
      },
      certificate: async (id, key) => {
        log("certificate", id, key);
        return DEMO_CERTIFICATE;
      },
      pinCertificate: async (id, key, fingerprint, by) => {
        log("pinCertificate", id, key, fingerprint, by.id);
        return { ...DEMO_SETTINGS, pins: fingerprint ? { [key]: fingerprint } : {} };
      },
      pairingDevice: async (id, address, instance) => {
        log("pairingDevice", id, address, instance ?? null);
        return {
          address: "https://192.0.2.10",
          device: "aabbccfffe00d3e0",
          fingerprint: DEMO_CERTIFICATE.fingerprint,
          verified: true,
          confirm: false,
        };
      },
      pair: async (id, input, by, instance) => {
        log("pair", id, input, by.id, instance ?? null);
        return { paired: false, waiting: true };
      },
      trustedCertificates: async () => {
        log("trustedCertificates");
        return [{ ...DEMO_WILDCARD, listed: true as const, usedBy: [] }];
      },
      untrustCertificate: async (fingerprint, by) => {
        log("untrustCertificate", fingerprint, by.id);
        return [];
      },
      newerIn: async (catalogues) => {
        log("newerIn", catalogues.length);
        return DEMO_UPDATES.updates;
      },
      planInstall: async (requests, by) => {
        log("planInstall", requests, by.id);
        return DEMO_PLAN;
      },
      planUpload: async (bytes, by) => {
        log("planUpload", bytes.byteLength, by.id);
        return DEMO_PLAN;
      },
      planRemove: async (ids, by) => {
        log("planRemove", ids, by.id);
        return DEMO_REMOVE_PLAN;
      },
      run: async (plan, given, by) => {
        log("run", plan, given, by.id);
        if (!given.rights) throw new PackageError(409, "Please confirm.", { confirm: ["rights"] });
        return DEMO_RESULT;
      },
    },
    catalogues: {
      sources: async () => [...DEMO_SOURCES],
      addSource: async (e) => {
        log("addSource", e);
        return [...DEMO_SOURCES];
      },
      confirmSourceKey: async (e) => {
        log("confirmSourceKey", e);
        return [...DEMO_SOURCES];
      },
      switchSource: async (e) => {
        log("switchSource", e);
        return [...DEMO_SOURCES];
      },
      removeSource: async (url) => {
        log("removeSource", url);
        return [...DEMO_SOURCES];
      },
      fetchAll: async (all) => {
        log("fetchAll", all);
        return { catalogues: [...DEMO_CATALOGUES], fetched: "2026-12-12T10:00:00Z" };
      },
    },
    updates: {
      settings: async () => ({ daily: true }),
      setDaily: async (daily) => ({ daily }),
      search: async () => DEMO_UPDATES,
      planAll: async (_by, ids) => {
        log("planAll", ids);
        return DEMO_PLAN;
      },
      notice: async () => DEMO_UPDATES,
    },
    runner: {
      states: () => [
        {
          id: "weather",
          name: "Weather forecast",
          version: "1.2.0",
          loaded: true,
          error: null,
          account: null,
          events: [],
          calls: 1,
          failures: 0,
          lastCall: null,
          history: [{ at: "2026-12-12T06:00:00Z", kind: "call", text: "event", ok: true }],
        },
      ],
      usage: (_id, days = 7) => ({ ...DEMO_USAGE, days }),
      action: async (id, action, d) => {
        log("action", id, action, d);
        return { ok: true, rc: 0, result: "done", ms: 3, memoryMB: 1, error: null };
      },
      checkConnection: async (id, instance) => {
        log("checkConnection", id, instance ?? "");
        return { ok: true, ms: 12, tool: "forecast" };
      },
      lookUp: async (id, setting, values, instance) => {
        log("lookUp", id, setting, values, instance ?? "");
        return DEMO_LOOKUP;
      },
    },
    store: {
      get: async <T>(key: string) => data.get(key) as T | undefined,
      set: async (key, value) => {
        if (value === undefined) data.delete(key);
        else data.set(key, value);
      },
    },
    ...extra,
  };
  const kept = Object.fromEntries(
    Object.entries(options).filter(([key]) => !without.includes(key)),
  ) as unknown as PackagesServerOptions;
  return { server: createPackagesServer(kept), calls, options };
}

const at = (path: string, init?: RequestInit) =>
  new Request(`https://demo.invalid/api/workbench/packages${path}`, init);
const post = (path: string, body: unknown) =>
  at(path, {
    method: "POST",
    body: JSON.stringify(body),
    headers: { "content-type": "application/json" },
  });
const read = async (response: Response | null) => {
  expect(response).not.toBeNull();
  return { status: response!.status, body: (await response!.json()) as Record<string, unknown> };
};

describe("packages server", () => {
  it("binds every route to the packages area and leaves others alone", async () => {
    const { server } = setup();
    expect(areasOfRoute(server.rules, "POST", "/api/workbench/packages/run")).toEqual(["packages"]);
    expect(await server.handle(new Request("https://demo.invalid/api/workbench/log"))).toBeNull();
    expect(await server.counter()).toBe(2);
  });

  it("answers the overview without the code history lines", async () => {
    const { server } = setup();
    const { body } = await read(await server.handle(at("")));
    expect((body.installed as unknown[]).length).toBe(5);
    expect(body.canUpdate).toBe(true);
    expect((body.states as Record<string, unknown>[])[0]).not.toHaveProperty("history");
  });

  it("fetches catalogues only on POST and passes whether all are wanted", async () => {
    const { server, calls } = setup();
    expect((await server.handle(at("/catalogues")))?.status).toBe(405);
    const { body } = await read(await server.handle(post("/catalogues", { all: true })));
    expect(calls).toEqual(["fetchAll [true]", `newerIn [${DEMO_CATALOGUES.length}]`]);
    // With the newer versions of installed packages in them (#56).
    expect(body.updates).toEqual(DEMO_UPDATES.updates);
  });

  it("pairs a device by its button, for a package and for one of its connections (#563)", async () => {
    const { server, calls } = setup();
    const send = (path: string, method: string, body: unknown) =>
      server.handle(at(path, { method, body: JSON.stringify(body) }));
    const path = "/item/weather/settings/pairing";
    expect(await read(await send(path, "POST", { address: "192.0.2.10" }))).toMatchObject({
      status: 200,
      body: { verified: true },
    });
    const press = { address: "https://192.0.2.10", fingerprint: "AB", confirmed: "yes" };
    expect(await read(await send(path, "PUT", press))).toEqual({
      status: 200,
      body: { paired: false, waiting: true },
    });
    expect(calls).toEqual([
      'pairingDevice ["weather","192.0.2.10",null]',
      'pair ["weather",{"address":"https://192.0.2.10","fingerprint":"AB","confirmed":false,"values":{}},"demo-anna",null]',
    ]);
    expect((await send(path, "POST", {}))?.status).toBe(422);
    expect((await send(path, "DELETE", {}))?.status).toBe(405);
  });

  it("plans updates from the catalogues when the app has no search for new versions", async () => {
    const { server, calls } = setup({}, ["updates"]);
    await read(await server.handle(post("/plan", { kind: "updates", ids: ["weather"] })));
    expect(calls).toEqual([
      "fetchAll [true]",
      `newerIn [${DEMO_CATALOGUES.length}]`,
      `planInstall [[{"id":"weather","version":"1.3.0","source":"${DEMO_UPDATES.updates[0]!.source}"}],"${admin.id}"]`,
    ]);
  });

  it("plans install, remove and updates, and runs with the confirmations given", async () => {
    const { server, calls } = setup();
    await read(
      await server.handle(
        post("/plan", { kind: "install", requests: [{ id: "heating", source: "x", bad: 1 }, 7] }),
      ),
    );
    await read(await server.handle(post("/plan", { kind: "remove", ids: ["plants"] })));
    await read(await server.handle(post("/plan", { kind: "updates" })));
    expect((await server.handle(post("/plan", { kind: "nothing" })))?.status).toBe(422);
    const refused = await read(await server.handle(post("/run", { plan: "p1" })));
    expect(refused).toEqual({
      status: 409,
      body: { error: "Please confirm.", details: { confirm: ["rights"] } },
    });
    const done = await read(
      await server.handle(post("/run", { plan: "p1", rights: true, origin: "yes" })),
    );
    expect(done.status).toBe(200);
    expect(calls).toEqual([
      'planInstall [[{"id":"heating","source":"x"}],"demo-anna"]',
      'planRemove [["plants"],"demo-anna"]',
      "planAll [null]",
      'run ["p1",{},"demo-anna"]',
      'run ["p1",{"rights":true},"demo-anna"]',
    ]);
  });

  it("answers in the language of the person asking (#261)", async () => {
    const { options } = setup();
    const heard: string[] = [];
    const speaking = async <T>(language: string, fn: () => Promise<T>) => {
      heard.push(language);
      return fn();
    };
    const browser = createPackagesServer({ ...options, manager: { ...options.manager, speaking } });
    const ask = (headers: Record<string, string>) =>
      at("/plan", {
        method: "POST",
        headers,
        body: JSON.stringify({ kind: "remove", ids: ["plants"] }),
      });
    expect(
      (await browser.handle(ask({ "accept-language": "de-DE,de;q=0.9,en;q=0.5" })))?.status,
    ).toBe(200);
    expect((await browser.handle(ask({})))?.status).toBe(200);
    const chosen = createPackagesServer({
      ...options,
      manager: { ...options.manager, speaking },
      language: () => "fr",
    });
    await chosen.handle(ask({ "accept-language": "de" }));
    expect(heard).toEqual(["de-DE", "en", "fr"]);
  });

  it("checks an upload's size before planning it", async () => {
    const { server, calls } = setup({ uploadMax: 8 });
    const big = await server.handle(
      at("/plan/upload", { method: "POST", body: new Uint8Array(9) }),
    );
    expect(big?.status).toBe(413);
    const fine = await server.handle(
      at("/plan/upload", { method: "POST", body: new Uint8Array(4) }),
    );
    expect(fine?.status).toBe(200);
    expect(calls).toEqual(['planUpload [4,"demo-anna"]']);
  });

  it("manages catalogue sources", async () => {
    const { server, calls } = setup();
    await read(await server.handle(at("/sources")));
    await read(await server.handle(post("/sources", { url: "https://x.invalid/c.json" })));
    await read(
      await server.handle(
        at("/sources", { method: "PATCH", body: JSON.stringify({ url: "u", active: false }) }),
      ),
    );
    await read(await server.handle(post("/sources/key", { url: "u", fingerprint: "f" })));
    await read(await server.handle(at("/sources?url=u", { method: "DELETE" })));
    expect(calls.map((c) => c.split(" ")[0])).toEqual([
      "addSource",
      "switchSource",
      "confirmSourceKey",
      "removeSource",
    ]);
  });

  it("shows one package with its code lines and data, starts actions and clears data", async () => {
    const { server, calls } = setup();
    const { body } = await read(await server.handle(at("/item/weather")));
    expect(body.data).toEqual([{ key: "today", size: 10, preview: '{"high":4}' }]);
    expect((body.state as { history: unknown[] }).history).toHaveLength(1);
    expect((body.history as unknown[]).length).toBe(1);
    expect((await server.handle(at("/item/Not%20an%20id")))?.status).toBe(404);
    const action = await read(
      await server.handle(post("/item/weather/action", { action: " refresh ", data: { a: 1 } })),
    );
    expect(action.body.ok).toBe(true);
    expect(calls).toEqual(['action ["weather","refresh",{"a":1}]']);
    const cleared = await read(await server.handle(at("/item/weather/data", { method: "DELETE" })));
    expect(cleared.body.data).toEqual([]);
    expect((await read(await server.handle(at("/item/weather/usage?days=30")))).body.days).toBe(30);
    expect((await read(await server.handle(at("/item/weather/settings")))).body.secretsSet).toEqual(
      ["api_key"],
    );
    const put = await server.handle(
      at("/item/weather/settings", {
        method: "PUT",
        body: JSON.stringify({ values: { days: 2 } }),
      }),
    );
    expect(put?.status).toBe(200);
    expect(calls.at(-1)).toBe('saveSettings ["weather",{"days":2},"demo-anna"]');
    expect((await read(await server.handle(at("/item/weather/usage?days=9")))).body.days).toBe(7);
  });

  it("names connections in trouble on the overview, each with the way to it", async () => {
    const wallbox = {
      ...DEMO_INSTALLED[0]!,
      id: "wallbox",
      name: "Wallbox",
      de: { name: "Ladestation", description: "" },
      code: null,
      instances: "many" as const,
    };
    const one = (id: string, name: string, more = {}) => ({
      id,
      name,
      created: "2026-12-12T09:00:00Z",
      by: "demo-anna",
      ...more,
    });
    const at = "2099-12-12T10:00:00Z";
    const line = (instance: string, ok: boolean, error?: string) => ({
      at,
      kind: "call" as const,
      ok,
      instance,
      ...(error ? { error } : {}),
    });
    const { options } = setup();
    const { server } = setup({
      language: () => "de",
      manager: {
        ...options.manager,
        installed: async () => [wallbox],
        instances: async () => [
          one("garage", "Garage"),
          one("carport", "Carport"),
          one("yard", "Ladestation Hof"),
          one("works", "Works"),
          one("new", "New"),
          one("paused", "Paused", { disabled: { at, by: "demo-anna" } }),
        ],
        settings: async () => ({ ...DEMO_SETTINGS, fields: [] }),
      },
      runner: {
        ...options.runner!,
        states: () =>
          [
            {
              id: "wallbox",
              history: [
                line("carport", false, "x".repeat(300)),
                line("yard", false),
                line("works", true),
                line("paused", false),
              ],
            },
          ] as never,
        switchedOff: () => [
          { instance: "garage", at, count: 10, host: "garage.home.example", status: 401 },
        ],
      },
    });
    const source = server.connectionsOverview;
    expect(source.area).toBe("connections");
    const notices = await source.notices!(new Request("http://x/"));
    expect(notices.map((n) => [n.key, n.level, n.text.key, n.text.values?.name])).toEqual([
      [
        "connections.trouble:wallbox.garage",
        "bad",
        "workbench.connections.notice.off",
        "Garage (Ladestation)",
      ],
      [
        "connections.trouble:wallbox.carport",
        "warn",
        "workbench.connections.notice.failed",
        "Carport (Ladestation)",
      ],
      [
        "connections.trouble:wallbox.yard",
        "warn",
        "workbench.connections.notice.failed-bare",
        "Ladestation Hof",
      ],
    ]);
    expect(notices[0]).toMatchObject({
      date: at,
      text: { values: { host: "garage.home.example", count: 10, status: 401 } },
      action: { href: "/workbench/connections/wallbox%3Agarage" },
    });
    expect(notices[1]!.text.values!.error).toBe(`${"x".repeat(200)} …`);
  });

  it("lists, adds, renames and removes instances and keeps their settings apart (ADR 0004)", async () => {
    const wallbox = {
      ...DEMO_INSTALLED[0]!,
      id: "wallbox",
      name: "Wallbox",
      code: null,
      instances: "many" as const,
    };
    const garage = {
      id: "garage",
      name: "Garage",
      created: "2026-12-12T09:00:00Z",
      by: "demo-anna",
    };
    const { server, calls } = setup({
      manager: {
        ...setup().options.manager,
        installed: async () => [...DEMO_INSTALLED, wallbox],
        instances: async () => [garage],
        addInstance: async (id, name, by) => {
          calls.push(`addInstance ${id} ${name} ${by.id}`);
          return { ...garage, id: "carport", name };
        },
        renameInstance: async (id, instance, name) => {
          calls.push(`renameInstance ${id} ${instance} ${name}`);
          return { ...garage, name };
        },
        removeInstance: async (id, instance) => {
          calls.push(`removeInstance ${id} ${instance}`);
          return [garage];
        },
        settings: async (id, instance) => {
          calls.push(`settings ${id} ${instance ?? ""}`);
          return DEMO_SETTINGS;
        },
        saveSettings: async (id, values, _by, instance) => {
          calls.push(`saveSettings ${id} ${JSON.stringify(values)} ${instance ?? ""}`);
          return DEMO_SETTINGS;
        },
      },
    });
    const list = await read(await server.handle(at("/instances")));
    // Packages with settings have one connection, the same as on their page; packages without none.
    const packages = (list.body as unknown as InstancesAnswer).packages;
    expect(packages.map((p) => [p.id, p.many])).toEqual(
      DEMO_INSTALLED.filter((p) => (p.code?.settings ?? p.settings ?? []).length)
        .map((p) => [p.id, false])
        .concat([["wallbox", true]]),
    );
    expect(packages.at(-1)).toEqual({
      id: "wallbox",
      name: "Wallbox",
      de: wallbox.de,
      many: true,
      // Its mark: settings complete, never called yet.
      instances: [{ ...garage, state: { kind: "todo", reason: "untested" } }],
    });
    expect(await server.installedCounter()).toBe(DEMO_INSTALLED.length + 1);
    expect(await server.connectionsCounter()).toBe(packages.length);
    const added = await server.handle(
      at("/item/wallbox/instances", { method: "POST", body: JSON.stringify({ name: "Carport" }) }),
    );
    expect(added?.status).toBe(201);
    await server.handle(
      at("/item/wallbox/instances/garage", {
        method: "PATCH",
        body: JSON.stringify({ name: "Nord" }),
      }),
    );
    await server.handle(at("/item/wallbox/instances/garage/settings"));
    await server.handle(
      at("/item/wallbox/instances/garage/settings", {
        method: "PUT",
        body: JSON.stringify({ values: { address: "http://192.0.2.21" } }),
      }),
    );
    await server.handle(at("/item/wallbox/instances/garage/check", { method: "POST" }));
    await server.handle(at("/item/wallbox/instances/garage", { method: "DELETE" }));
    expect(calls.filter((c) => !c.startsWith("GET"))).toEqual([
      // The list reads each connection's settings for its mark.
      "settings weather ",
      "settings wallbox garage",
      "addInstance wallbox Carport demo-anna",
      "renameInstance wallbox garage Nord",
      "settings wallbox garage",
      'saveSettings wallbox {"address":"http://192.0.2.21"} garage',
      'checkConnection ["wallbox","garage"]',
      "removeInstance wallbox garage",
    ]);
    expect((await server.handle(at("/item/wallbox/instances/Bad")))?.status).not.toBe(200);
  });

  it("asks the package for the list of a setting with the values of the form (#805)", async () => {
    const { server, calls } = setup();
    const { body } = await read(
      await server.handle(
        post("/item/weather/settings/lookup/warnings", { values: { place: "Musterstadt" } }),
      ),
    );
    expect(body).toEqual(DEMO_LOOKUP);
    await server.handle(post("/item/wallbox/instances/garage/settings/lookup/warnings", {}));
    expect(calls.filter((c) => c.startsWith("lookUp"))).toEqual([
      'lookUp ["weather","warnings",{"place":"Musterstadt"},""]',
      'lookUp ["wallbox","warnings",{},"garage"]',
    ]);
    const get = await server.handle(at("/item/weather/settings/lookup/warnings"));
    expect(get?.status).toBe(405);
  });

  it("lists a package that needs settings without a connection (#657)", async () => {
    const field = { key: "address", name: "Address", type: "address" as const };
    const of = (id: string, required: boolean) =>
      ({
        ...DEMO_INSTALLED[0]!,
        id,
        name: id,
        code: null,
        settings: [{ ...field, required }],
      }) as InstalledPackage;
    const { server } = setup({
      manager: {
        ...setup().options.manager,
        installed: async () => [of("station", true), of("socket", false)],
        instances: async () => [],
      },
    });
    const { body } = await read(await server.handle(at("/instances")));
    const { packages } = body as unknown as InstancesAnswer;
    expect(packages).toMatchObject([
      { id: "station", needsSettings: true, instances: [] },
      { id: "socket", instances: [] },
    ]);
    expect(packages[1]).not.toHaveProperty("needsSettings");
  });

  it("marks a connection that switched itself off and switches it on again (#325)", async () => {
    const { server, options } = setup({
      manager: {
        ...setup().options.manager,
        instances: async () => [
          { id: "default", name: "Weather", created: "2026-12-12T09:00:00Z", by: "demo-anna" },
        ],
        settings: async () => DEMO_SETTINGS,
        saveSettings: async () => DEMO_SETTINGS,
      },
    });
    let off = [{ at: "2026-12-14T10:00:00Z", count: 10, host: "weather.example", status: 401 }];
    const switched: string[] = [];
    Object.assign(options.runner!, {
      switchedOff: (id: string) => (id === "weather" ? off : []),
      switchOn: async (id: string, instance?: string) => {
        switched.push(`${id} ${instance ?? ""}`.trim());
        off = [];
      },
    });
    const list = (await read(await server.handle(at("/instances"))))
      .body as unknown as InstancesAnswer;
    expect(list.packages.find((p) => p.id === "weather")?.instances[0]?.state).toEqual({
      kind: "off",
      reason: "off",
      at: "2026-12-14T10:00:00Z",
      refused: { host: "weather.example", status: 401, count: 10 },
    });
    expect((await server.handle(at("/item/weather/switch-on")))?.status).toBe(405);
    expect((await server.handle(at("/item/weather/switch-on", { method: "POST" })))?.status).toBe(
      200,
    );
    expect(switched).toEqual(["weather"]);
  });

  it("disables a connection for a while and enables it again (#653)", async () => {
    let disabled: { at: string; by: string } | undefined;
    const asked: string[] = [];
    const base = setup();
    const { server, calls } = setup({
      manager: {
        ...base.options.manager,
        instances: async () => [
          {
            id: "default",
            name: "Weather",
            created: "2026-12-12T09:00:00Z",
            by: "demo-anna",
            ...(disabled ? { disabled } : {}),
          },
        ],
        addInstance: async () => Promise.reject(new Error("not asked")),
        renameInstance: async () => Promise.reject(new Error("not asked")),
        removeInstance: async () => [],
        enableInstance: async (id, instance, enabled, by) => {
          asked.push(`${id} ${instance} ${enabled}`);
          disabled = enabled ? undefined : { at: "2026-12-14T10:00:00Z", by: by.id };
          return { id: instance, name: "Weather", created: "2026-12-12T09:00:00Z", by: by.id };
        },
      },
    });
    const post = { method: "POST" };
    expect((await server.handle(at("/item/weather/disable")))?.status).toBe(405);
    expect((await server.handle(at("/item/weather/disable", post)))?.status).toBe(200);
    const list = (await read(await server.handle(at("/instances"))))
      .body as unknown as InstancesAnswer;
    expect(list.packages.find((p) => p.id === "weather")?.instances[0]?.state).toEqual({
      kind: "disabled",
      reason: "disabled",
      at: "2026-12-14T10:00:00Z",
      by: "demo-anna",
    });
    // A test does not reach the device either.
    const test = await read(await server.handle(at("/item/weather/check", post)));
    expect(test.body).toMatchObject({ ok: false, error: expect.stringContaining("disabled") });
    expect(calls.some((c) => c.startsWith("checkConnection"))).toBe(false);
    await server.handle(at("/item/weather/enable", post));
    await server.handle(at("/item/wallbox/instances/garage/disable", post));
    expect(asked).toEqual([
      "weather default false",
      "weather default true",
      "wallbox garage false",
    ]);
  });

  it("shows and pins the certificate of a service address (#193)", async () => {
    const { server, calls } = setup();
    const path = "/item/weather/settings/certificate/station";
    expect((await read(await server.handle(at(path)))).body.fingerprint).toBe(
      DEMO_CERTIFICATE.fingerprint,
    );
    expect(calls.at(-1)).toBe('certificate ["weather","station"]');
    const put = await read(
      await server.handle(
        at(path, {
          method: "PUT",
          body: JSON.stringify({ fingerprint: DEMO_CERTIFICATE.fingerprint }),
        }),
      ),
    );
    expect(put.body.pins).toEqual({ station: DEMO_CERTIFICATE.fingerprint });
    expect(calls.at(-1)).toBe(
      `pinCertificate ["weather","station","${DEMO_CERTIFICATE.fingerprint}","demo-anna"]`,
    );
    await server.handle(at(path, { method: "DELETE" }));
    expect(calls.at(-1)).toBe('pinCertificate ["weather","station",null,"demo-anna"]');
    expect((await server.handle(at(path, { method: "PUT", body: "{}" })))?.status).toBe(422);
    expect((await server.handle(at(path, { method: "POST", body: "{}" })))?.status).toBe(405);
    expect(
      (await server.handle(at("/item/weather/settings/certificate/Bad-Key")))?.status,
    ).toBeUndefined();
  });

  it("tests the connection of a package and of an instance with POST only", async () => {
    const { server, calls } = setup();
    const own = await read(await server.handle(at("/item/weather/check", { method: "POST" })));
    expect(own.body).toEqual({ ok: true, ms: 12, tool: "forecast" });
    expect(calls).toContain('checkConnection ["weather",""]');
    expect((await server.handle(at("/item/weather/check")))?.status).toBe(405);
  });

  it("lists the trusted certificates and stops trusting one (#277)", async () => {
    const { server, calls } = setup();
    const list = await read(await server.handle(at("/certificates")));
    expect((list.body as unknown as { names: string[] }[])[0]?.names).toEqual([
      "*.home.example",
      "home.example",
    ]);
    const hex = DEMO_WILDCARD.fingerprint.replace(/:/g, "");
    expect((await server.handle(at(`/certificates/${hex}`)))?.status).toBe(405);
    expect((await server.handle(at(`/certificates/${hex}`, { method: "DELETE" })))?.status).toBe(
      200,
    );
    expect(calls.at(-1)).toBe(`untrustCertificate ["${hex}","demo-anna"]`);
    expect((await server.handle(at("/certificates", { method: "POST" })))?.status).toBe(405);
    expect((await server.handle(at("/certificates/xyz", { method: "DELETE" })))?.status).toBe(
      undefined,
    );
  });

  it("leaves out updates and the runner when the app gives none", async () => {
    const { server } = setup({}, ["updates", "runner", "store"]);
    const { body } = await read(await server.handle(at("")));
    expect(body).toMatchObject({ canUpdate: false, canRun: false, settings: null, updates: null });
    expect((await server.handle(post("/updates/search", {})))?.status).toBe(404);
    expect((await server.handle(post("/item/weather/action", { action: "x" })))?.status).toBe(404);
    expect((await server.handle(at("/item/weather/usage")))?.status).toBe(404);
    expect(await server.counter()).toBe(0);
  });

  it("suggests packages of the fetched official catalogue for the overview, never fetching one (#311)", async () => {
    const request = new Request("http://demo.invalid/", { headers: { "accept-language": "de" } });
    const none = setup();
    expect(await none.server.overview.suggestions?.(request)).toEqual([]);
    const catalogue = DEMO_CATALOGUES[0]!.catalogue!;
    const seen: (readonly string[])[] = [];
    const { server, calls } = setup({
      catalogues: {
        ...none.options.catalogues,
        // What `Catalogues.suggest` of @basis-app/packages gives for the demo house.
        suggest: ((o: { installed: readonly string[] }) => {
          seen.push(o.installed);
          const heating = catalogue.packages.find((p) => p.id === "heating")!;
          return [{ package: heating, because: { kind: "goes-with", with: ["weather"] } }];
        }) as Catalogues["suggest"],
      },
      hints: async () => [{ package: "nothing_known" }, { package: "weather" }],
    });
    const got = (await server.overview.suggestions?.(request)) ?? [];
    expect(got).toEqual([
      {
        key: "suggest:heating",
        area: "packages",
        entry: "heating",
        name: "Heating schedule",
        description: "Warm rooms when you are home, cooler when you are not.",
        de: {
          name: "Heizplan",
          description: "Warme Räume, wenn du zu Hause bist, kühlere, wenn nicht.",
        },
        because: {
          key: "workbench.overview.suggestion.goes-with",
          values: { names: "Wettervorhersage" },
        },
      },
    ]);
    expect(seen[0]).toContain("weather");
    expect(calls.some((c) => c.startsWith("fetchAll"))).toBe(false);
  });
  it("shows who connected a package of users and sets the hosts of the home network (#396)", async () => {
    const hosts: string[] = [];
    const base = setup().options.manager;
    const { server } = setup({
      personName: async (id) => (id === "demo-sam" ? "Sam Demo" : null),
      manager: {
        ...base,
        connectedUsers: async () => [
          {
            user: "demo-sam",
            instance: "u_1",
            since: "2026-12-12T10:00:00Z",
            saved: "2026-12-12T10:00:00Z",
          },
        ],
        homeHosts: async () => [...hosts],
        setHomeHosts: async (_id, list) => {
          hosts.splice(0, hosts.length, ...list);
          return [...hosts];
        },
      },
    });
    const first = await read(await server.handle(at("/item/weather/users")));
    expect(first.body).toEqual({
      connected: [
        {
          user: "demo-sam",
          name: "Sam Demo",
          since: "2026-12-12T10:00:00Z",
          saved: "2026-12-12T10:00:00Z",
        },
      ],
      homeHosts: [],
    });
    const put = (body: unknown) =>
      at("/item/weather/users", {
        method: "PUT",
        body: JSON.stringify(body),
        headers: { "content-type": "application/json" },
      });
    expect(
      (await read(await server.handle(put({ homeHosts: ["nas.home.example"] })))).body.homeHosts,
    ).toEqual(["nas.home.example"]);
    expect((await server.handle(put({ homeHosts: [1] })))?.status).toBe(422);
    expect((await setup().server.handle(at("/item/weather/users")))?.status).toBe(404);
  });
});
