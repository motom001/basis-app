import { describe, expect, it } from "vitest";
import { PackageError } from "../errors.js";
import { buildBundle } from "../registry/bundle-build.js";
import { admin, archive, enc, OFFICIAL, setup } from "./test-fixtures.js";
import { instancesKey, needsSettings, settingsKey } from "./manager.js";

describe("installing from the catalogue", () => {
  it("plans a package with the dependency that comes along, then installs both", async () => {
    const s = setup();
    s.publish([
      { id: "herbs", version: "1.0.0", plants: ["basil"] },
      { id: "garden", version: "1.0.0", deps: { herbs: "^1.0.0" }, plants: ["rose", "tulip"] },
    ]);
    const plan = await s.manager.planInstall([{ id: "garden" }], admin);
    expect(plan.problems).toEqual([]);
    expect(plan.items.map((i) => [i.id, i.action, i.chosen])).toEqual([
      ["herbs", "install", false],
      ["garden", "install", true],
    ]);
    expect(plan.confirm).toEqual({ origin: [], rights: [], publisher: [] });
    const garden = plan.items[1]!;
    expect(garden.publisher).toBe("app.example");
    expect(garden.contents).toEqual([
      { kind: "plants", label: "Plants", added: ["rose", "tulip"], changed: [], removed: [] },
      { kind: "tips", label: "Tips", added: ["water"], changed: [], removed: [] },
    ]);
    const r = await s.manager.run(plan.id, {}, admin);
    expect(r.packages.map((p) => [p.id, p.ok])).toEqual([
      ["herbs", true],
      ["garden", true],
    ]);
    expect(s.applied).toEqual(["herbs:->basil", "garden:->rose,tulip"]);
    expect(
      (await s.manager.installed()).map((p) => [p.id, p.version, p.chosen, p.origin.kind]),
    ).toEqual([
      ["garden", "1.0.0", true, "catalogue"],
      ["herbs", "1.0.0", false, "catalogue"],
    ]);
    expect(Object.keys(await s.manager.contents("garden"))).toEqual(["plants", "tips"]);
    expect((await s.manager.history()).map((h) => `${h.action} ${h.id} ${h.by}`)).toEqual([
      "installed garden admin@example.org",
      "installed herbs admin@example.org",
    ]);
    // A plan runs once.
    await expect(s.manager.run(plan.id, {}, admin)).rejects.toMatchObject({ status: 410 });
  });

  it("shows what an update adds, changes and removes, and keeps a dependency that still fits", async () => {
    const s = setup();
    s.publish([
      { id: "herbs", version: "1.0.0" },
      { id: "garden", version: "1.0.0", deps: { herbs: "^1.0.0" }, plants: ["rose", "tulip"] },
    ]);
    await s.manager.run((await s.manager.planInstall([{ id: "garden" }], admin)).id, {}, admin);
    s.publish([
      { id: "garden", version: "1.1.0", deps: { herbs: "^1.0.0" }, plants: ["rose", "lily"] },
    ]);
    await s.catalogues.fetchCatalogue();
    const plan = await s.manager.planInstall([{ id: "garden" }], admin);
    expect(plan.items.map((i) => [i.id, i.action, i.installed, i.version])).toEqual([
      ["garden", "update", "1.0.0", "1.1.0"],
    ]);
    expect(plan.items[0]!.contents[0]).toEqual({
      kind: "plants",
      label: "Plants",
      added: ["lily"],
      changed: ["rose"],
      removed: ["tulip"],
    });
    await s.manager.run(plan.id, {}, admin);
    expect(s.applied.at(-1)).toBe("garden:rose,tulip>rose,lily");
    expect((await s.manager.history("garden"))[0]).toMatchObject({
      action: "updated",
      from: "1.0.0",
      to: "1.1.0",
    });
  });

  it("answers in the language of the person asking (#261)", async () => {
    const s = setup({ ownTexts: true });
    s.publish([{ id: "herbs", version: "1.0.0" }]);
    const plan = (language: string) =>
      s.manager.speaking(language, () => s.manager.planInstall([{ id: "nothing" }], admin));
    expect((await plan("de-DE")).problems).toEqual(["nothing steht nicht im Katalog."]);
    expect((await plan("en")).problems).toEqual(["nothing is not in the catalogue."]);
    expect((await s.manager.planInstall([{ id: "nothing" }], admin)).problems).toEqual([
      "nothing is not in the catalogue.",
    ]);
  });

  it("refuses an archive that differs from the catalogue, an app too old, and a missing package", async () => {
    const s = setup({ appVersion: "0.1.5" });
    s.publish([
      { id: "herbs", version: "1.0.0" },
      { id: "garden", version: "1.0.0", app: ">=0.2.0" },
    ]);
    s.web.files["https://catalogue.example.org/archives/herbs-1.0.0.zip"] = archive({
      id: "herbs",
      version: "1.0.0",
      plants: ["x"],
    });
    const plan = await s.manager.planInstall(
      [{ id: "herbs" }, { id: "garden" }, { id: "nothing" }],
      admin,
    );
    expect(plan.problems).toEqual([
      "No version of Garden fits app version 0.1.5 .",
      "nothing is not in the catalogue.",
      "Herbs: The archive of herbs 1.0.0 differs from the catalogue (size or checksum). It was not installed.",
    ]);
    await expect(s.manager.run(plan.id, {}, admin)).rejects.toMatchObject({ status: 409 });
  });

  it("leaves everything as it was when a step fails, and skips what depends on it", async () => {
    const s = setup({ failKind: "herbs" });
    s.publish([
      { id: "herbs", version: "1.0.0", plants: ["basil"] },
      { id: "garden", version: "1.0.0", deps: { herbs: "^1.0.0" }, plants: ["rose"] },
      { id: "pond", version: "1.0.0", plants: ["lotus"] },
    ]);
    const plan = await s.manager.planInstall([{ id: "garden" }, { id: "pond" }], admin);
    const r = await s.manager.run(plan.id, {}, admin);
    expect(r.packages).toEqual([
      {
        id: "herbs",
        name: "Herbs",
        ok: false,
        message: "Herbs: the made-up database is full Nothing was changed.",
      },
      {
        id: "garden",
        name: "Garden",
        ok: false,
        skipped: true,
        message: "Skipped, because herbs failed.",
      },
      { id: "pond", name: "Pond", ok: true, version: "1.0.0" },
    ]);
    // The failed content was applied again with the earlier state (none), so it undid itself.
    expect(s.applied).toEqual(["herbs:->basil", "herbs:basil>-", "pond:->lotus"]);
    expect((await s.manager.installed()).map((p) => p.id)).toEqual(["pond"]);
    expect(await s.manager.contents("herbs")).toEqual({});
  });
});

describe("uploads", () => {
  it("needs the origin confirmed for a file that is not in the official catalogue", async () => {
    const s = setup();
    s.publish([{ id: "herbs", version: "1.0.0" }]);
    const plan = await s.manager.planUpload(
      archive({ id: "pond", version: "2.0.0", plants: ["lotus"], publisher: "org.example.ponds" }),
      admin,
    );
    expect(plan.problems).toEqual([]);
    expect(plan.confirm.origin).toEqual(["pond"]);
    expect(plan.items[0]).toMatchObject({
      publisher: "org.example.ponds",
      publisherChecked: false,
      check: { kind: "file", official: false },
    });
    await expect(s.manager.run(plan.id, {}, admin)).rejects.toMatchObject({
      status: 409,
      details: { confirm: ["origin"] },
    });
    // A refused run keeps the plan.
    await s.manager.run(plan.id, { origin: true }, admin);
    expect((await s.manager.installed())[0]).toMatchObject({
      id: "pond",
      origin: { kind: "upload", by: "admin@example.org" },
    });
  });

  it("accepts an upload whose checksum stands in the fetched official catalogue", async () => {
    const s = setup();
    s.publish([{ id: "herbs", version: "1.0.0" }]);
    await s.catalogues.fetchCatalogue();
    const plan = await s.manager.planUpload(
      s.web.files["https://catalogue.example.org/archives/herbs-1.0.0.zip"] as Uint8Array,
      admin,
    );
    expect(plan.confirm.origin).toEqual([]);
    expect(plan.items[0]).toMatchObject({
      publisher: "app.example",
      check: { catalogueVersion: "1.0.0" },
    });
  });

  it("installs an offline bundle with its signed catalogue, dependencies first", async () => {
    const s = setup();
    s.publish([
      { id: "herbs", version: "1.0.0", plants: ["basil"] },
      { id: "garden", version: "1.0.0", deps: { herbs: "^1.0.0" }, plants: ["rose"] },
    ]);
    const files = s.web.files as Record<string, Uint8Array>;
    const data = buildBundle({
      catalogue: files[OFFICIAL]!,
      signature: files["https://catalogue.example.org/catalogue.sig"]!,
      archive: (name) => files[`https://catalogue.example.org/archives/${name}`] ?? null,
      ids: ["garden"],
      created: "2026-12-02T00:00:00Z",
    });
    const plan = await s.manager.planUpload(data, admin);
    expect(plan.problems).toEqual([]);
    expect(plan.confirm.origin).toEqual([]);
    expect(plan.items.map((i) => [i.id, i.chosen, i.origin.kind, i.publisher])).toEqual([
      ["herbs", false, "bundle", "app.example"],
      ["garden", true, "bundle", "app.example"],
    ]);
    await s.manager.run(plan.id, {}, admin);
    expect((await s.manager.installed()).map((p) => p.id)).toEqual(["garden", "herbs"]);
  });

  it("limits what the packages of a bundle unpack to together", async () => {
    const s = setup();
    const ids = [..."abcdefghi"].map((x) => `bed${x}`);
    const large: Array<[string, Uint8Array]> = [["code/data.bin", new Uint8Array(60 * 1048576)]];
    s.publish(ids.map((id) => ({ id, version: "1.0.0", files: large })));
    const files = s.web.files as Record<string, Uint8Array>;
    const data = buildBundle({
      catalogue: files[OFFICIAL]!,
      signature: files["https://catalogue.example.org/catalogue.sig"]!,
      archive: (name) => files[`https://catalogue.example.org/archives/${name}`] ?? null,
      ids,
      created: "2026-12-02T00:00:00Z",
    });
    const { problems } = await s.manager.planUpload(data, admin);
    // Eight packages of 60 MB fit into 512 MB, the ninth does not.
    expect(problems).toHaveLength(1);
    expect(problems[0]).toContain("unpack to too much together");
  }, 30_000);

  it("limits code/ of a package without a code section too", async () => {
    const files: Array<[string, Uint8Array]> = [["code/data.bin", new Uint8Array(65 * 1048576)]];
    const plan = await setup().manager.planUpload(
      archive({ id: "garden", version: "1.0.0", files }),
      admin,
    );
    expect(plan.problems).toHaveLength(1);
    expect(plan.problems[0]).toContain("65.0 MB");
  });

  it("refuses an upload that claims the app's own publisher", async () => {
    const s = setup();
    const plan = await s.manager.planUpload(
      archive({ id: "pond", version: "1.0.0", publisher: "app.example" }),
      admin,
    );
    expect(plan.problems).toHaveLength(1);
  });

  it("names every problem of a broken package", async () => {
    const s = setup();
    const plan = await s.manager.planUpload(enc("not a zip"), admin);
    expect(plan.problems).toEqual(["The archive is not a valid ZIP file."]);
  });
});

describe("code", () => {
  it("asks for the rights of package code to be confirmed, and keeps the module", async () => {
    const s = setup();
    s.publish([
      {
        id: "sensor",
        version: "1.0.0",
        code: "code:\n  module: code/package.wasm\n  actions: true\n  rights: [devices.read]",
      },
    ]);
    const plan = await s.manager.planInstall([{ id: "sensor" }], admin);
    expect(plan.problems).toEqual([]);
    expect(plan.confirm.rights).toEqual(["sensor"]);
    expect(plan.items[0]!.code).toMatchObject({ level: "local", confirm: true });
    expect(plan.items[0]!.code!.rights.map((r) => r.key)).toContain("devices.read");
    await s.manager.run(plan.id, { rights: true }, admin);
    expect(s.blobs.data.has("packages.module.sensor")).toBe(true);
    // The same rights again: no new confirmation.
    const again = await s.manager.planInstall([{ id: "sensor" }], admin);
    expect(again.items[0]).toMatchObject({ action: "reinstall" });
    expect(again.confirm.rights).toEqual([]);
  });
});

describe("settings (#176)", () => {
  const code = [
    "code:",
    "  module: code/package.wasm",
    "  actions: true",
    "  rights: [devices.read]",
    "  settings:",
    "    - { key: city, name: City, type: text, required: true, de: { name: Stadt } }",
    "    - { key: days, name: Days, type: number, min: 1, max: 7, step: 1, default: 3 }",
    "    - { key: api_key, name: API key, type: secret }",
  ].join("\n");
  const secrets = {
    seal: (plain: string) => `sealed:${Buffer.from(plain).toString("base64")}`,
    unseal: (sealed: string) => Buffer.from(sealed.slice(7), "base64").toString(),
  };

  it("offers the networks the app knows under a setting of type ranges (#403)", async () => {
    const asked: string[] = [];
    const s = setup({
      networks: (id, instance) => {
        asked.push(`${id}/${instance}`);
        return [
          { range: "192.168.178.7/24", label: "Home network", labelDe: "Heimnetz" },
          { range: "192.168.178.0/24", label: "Twice" },
          { range: "203.0.113.0/24", label: "Public" },
          { range: "nonsense", label: "Typo" },
          { range: "10.20.0.0/24", label: "Omada: IoT" },
        ];
      },
    });
    const scan = [
      "code:",
      "  module: code/package.wasm",
      "  actions: true",
      "  settings:",
      "    - { key: ranges, name: Allowed ranges, type: ranges }",
    ].join("\n");
    s.publish([
      { id: "scan", version: "1.0.0", code: scan },
      { id: "weather", version: "1.0.0", code },
    ]);
    const plan = await s.manager.planInstall([{ id: "scan" }, { id: "weather" }], admin);
    await s.manager.run(plan.id, { rights: true }, admin);
    expect((await s.manager.settings("scan")).networks).toEqual([
      { range: "192.168.178.0/24", label: "Home network", labelDe: "Heimnetz" },
      { range: "10.20.0.0/24", label: "Omada: IoT" },
    ]);
    // Only asked where a field takes ranges.
    expect((await s.manager.settings("weather")).networks).toBeUndefined();
    expect(asked).toEqual(["scan/default"]);
  });

  it("shows defaults, refuses wrong values per field, seals secrets and notes the change", async () => {
    const s = setup({ secrets });
    s.publish([{ id: "weather", version: "1.0.0", code }]);
    const plan = await s.manager.planInstall([{ id: "weather" }], admin);
    await s.manager.run(plan.id, { rights: true }, admin);
    const first = await s.manager.settings("weather");
    expect(first.fields.map((f) => f.key)).toEqual(["city", "days", "api_key"]);
    expect(first.values).toEqual({ days: 3 });
    expect(first.saved).toBeNull();

    const wrong = await s.manager
      .saveSettings("weather", { days: 9 }, admin)
      .catch((e: { status: number; details: unknown }) => e);
    expect(wrong).toMatchObject({
      status: 422,
      details: { fields: { city: "Please fill this in.", days: "At most 7." } },
    });

    const saved = await s.manager.saveSettings(
      "weather",
      { city: " Musterstadt ", days: 2, api_key: "demo-key-123", unknown: 1 },
      admin,
    );
    expect(saved.values).toEqual({ city: "Musterstadt", days: 2 });
    expect(saved.secretsSet).toEqual(["api_key"]);
    expect(JSON.stringify(await s.store.get(settingsKey("weather")))).not.toContain("demo-key-123");
    expect(await s.manager.settingValues("weather")).toEqual({
      city: "Musterstadt",
      days: 2,
      api_key: "demo-key-123",
    });
    // An empty secret keeps the stored one.
    await s.manager.saveSettings("weather", { city: "Musterstadt", days: 4, api_key: "" }, admin);
    expect((await s.manager.settingValues("weather")).api_key).toBe("demo-key-123");
    expect((await s.manager.history("weather"))[0]).toMatchObject({ action: "settings" }); // Removing the only connection forgets the settings and the sealed secret, the package stays (#315).
    const cleared = await s.manager.clearSettings("weather", admin);
    expect(cleared.saved).toBeNull();
    expect(cleared.secretsSet).toEqual([]);
    expect(await s.store.get(settingsKey("weather"))).toBeUndefined();
    expect((await s.manager.installed()).some((p) => p.id === "weather")).toBe(true);
  });

  it("gives a package without code its settings too, and tells the app when they change (#223)", async () => {
    const s = setup({ secrets });
    const extra = [
      "settings:",
      "  - { key: url, name: Address, type: address, required: true, de: { name: Adresse } }",
      "  - { key: token, name: Token, type: secret, required: true }",
    ].join("\n");
    s.publish([{ id: "upstream", version: "1.0.0", extra }]);
    const plan = await s.manager.planInstall([{ id: "upstream" }], admin);
    await s.manager.run(plan.id, {}, admin);
    expect((await s.manager.settings("upstream")).fields.map((f) => f.key)).toEqual([
      "url",
      "token",
    ]);
    const saved: string[] = [];
    const stop = s.manager.onSettings((id) => saved.push(id));
    await s.manager.saveSettings(
      "upstream",
      { url: "http://homeassistant.demo.invalid:8123", token: "demo-token-123" },
      admin,
    );
    expect(saved).toEqual(["upstream"]);
    expect(JSON.stringify(await s.store.get(settingsKey("upstream")))).not.toContain(
      "demo-token-123",
    );
    expect(await s.manager.settingValues("upstream")).toEqual({
      url: "http://homeassistant.demo.invalid:8123",
      token: "demo-token-123",
    });
    stop();
    await s.manager.saveSettings("upstream", { url: "http://other.demo.invalid" }, admin);
    expect(saved).toEqual(["upstream"]);
  });

  it("refuses a secret without a way to seal it, and a package that is not installed", async () => {
    const s = setup();
    s.publish([{ id: "weather", version: "1.0.0", code }]);
    const plan = await s.manager.planInstall([{ id: "weather" }], admin);
    await s.manager.run(plan.id, { rights: true }, admin);
    await expect(
      s.manager.saveSettings("weather", { city: "Musterstadt", api_key: "x" }, admin),
    ).rejects.toMatchObject({ status: 501 });
    await expect(s.manager.settings("nothing")).rejects.toMatchObject({ status: 404 });
  });
});

describe("certificate pins of service addresses (#193)", () => {
  const code = [
    "code:",
    "  module: code/package.wasm",
    "  actions: true",
    "  rights: [devices.read]",
    "  settings:",
    "    - { key: station, name: Station, type: address }",
    "    - { key: city, name: City, type: text }",
    "  addresses: [station]",
  ].join("\n");
  const FP = Array.from({ length: 32 }, (_, i) => i.toString(16).padStart(2, "0")).join(":");
  const OTHER = FP.replace(/^00/, "ff").toUpperCase();
  const station = "https://station.example:8443";

  async function installed() {
    const loads: { id: string; pinned?: Record<string, string> }[][] = [];
    const probed: string[] = [];
    let seen = FP.toUpperCase();
    const s = setup({
      runner: {
        load: async (list: { id: string; pinned?: Record<string, string> }[]) => {
          loads.push(list);
        },
        useSettings: () => {},
      } as never,
      probe: async (url) => {
        probed.push(url);
        return {
          fingerprint: seen,
          subject: "CN=station.example",
          issuer: "CN=station.example",
          validFrom: "2026-01-01T00:00:00.000Z",
          validTo: "2036-01-01T00:00:00.000Z",
          selfSigned: true,
          trusted: false,
        };
      },
    });
    s.publish([{ id: "weather", version: "1.0.0", code }]);
    const plan = await s.manager.planInstall([{ id: "weather" }], admin);
    await s.manager.run(plan.id, { rights: true }, admin);
    return {
      s,
      loads,
      probed,
      show: (fp: string) => {
        seen = fp;
      },
    };
  }

  it("shows the certificate of a saved https address and pins exactly the confirmed one", async () => {
    const { s, loads, probed, show } = await installed();
    await expect(s.manager.certificate("weather", "station")).rejects.toMatchObject({
      status: 422,
    });
    await expect(s.manager.certificate("weather", "city")).rejects.toMatchObject({ status: 404 });
    await s.manager.saveSettings("weather", { station }, admin);
    const first = await s.manager.certificate("weather", "station");
    expect(probed).toEqual([station]);
    expect(first).toMatchObject({
      address: station,
      pinned: null,
      matches: false,
      selfSigned: true,
    });

    await expect(
      s.manager.pinCertificate("weather", "station", "not-a-fingerprint", admin),
    ).rejects.toMatchObject({ status: 422 });
    const pinned = await s.manager.pinCertificate("weather", "station", FP, admin);
    expect(pinned.pins).toEqual({ station: FP.toUpperCase() });
    expect(loads.at(-1)?.[0]?.pinned).toEqual({ "https://station.example:8443": FP.toUpperCase() });
    expect(await s.manager.certificate("weather", "station")).toMatchObject({ matches: true });
    expect((await s.manager.history("weather"))[0]).toMatchObject({ action: "settings" });

    // The device shows another certificate: the page says so, the pin stays until the admin decides.
    show(OTHER);
    expect(await s.manager.certificate("weather", "station")).toMatchObject({
      pinned: FP.toUpperCase(),
      matches: false,
    });

    // Another field changes: the pin stays; the address changes: it must be confirmed again.
    expect(
      (await s.manager.saveSettings("weather", { station, city: "Musterstadt" }, admin)).pins,
    ).toEqual({
      station: FP.toUpperCase(),
    });
    const moved = await s.manager.saveSettings(
      "weather",
      { station: "https://station.example:9443" },
      admin,
    );
    expect(moved.pins).toEqual({});
    expect(loads.at(-1)?.[0]?.pinned).toBeUndefined();
  });

  it("trusts none again, and says so when the device cannot be reached", async () => {
    const { s, loads } = await installed();
    await s.manager.saveSettings("weather", { station }, admin);
    await s.manager.pinCertificate("weather", "station", FP, admin);
    const none = await s.manager.pinCertificate("weather", "station", null, admin);
    expect(none.pins).toEqual({});
    expect(loads.at(-1)?.[0]?.pinned).toBeUndefined();
    expect(s.logger.lines.some((e) => e.message === "Certificate no longer trusted")).toBe(true);

    const down = setup({
      probe: async () => {
        throw new Error("connect ECONNREFUSED");
      },
    });
    down.publish([{ id: "weather", version: "1.0.0", code }]);
    const plan = await down.manager.planInstall([{ id: "weather" }], admin);
    await down.manager.run(plan.id, { rights: true }, admin);
    await down.manager.saveSettings("weather", { station }, admin);
    await expect(down.manager.certificate("weather", "station")).rejects.toMatchObject({
      status: 502,
    });
  });
});

describe("trusted certificates (#277)", () => {
  const code = [
    "code:",
    "  module: code/package.wasm",
    "  actions: true",
    "  rights: [devices.read]",
    "  instances: many",
    "  addresses: [address]",
    "  settings:",
    "    - { key: address, name: Address, type: address }",
  ].join("\n");
  const WILD = Array.from({ length: 32 }, (_, i) => (i + 16).toString(16).padStart(2, "0"))
    .join(":")
    .toUpperCase();
  const DEVICE = WILD.replace(/^10/, "EE");
  const cert = (fingerprint: string, names: string[]) => ({
    fingerprint,
    subject: `CN=${names[0]}`,
    issuer: "CN=Home CA",
    names,
    validFrom: "2026-01-01T00:00:00.000Z",
    validTo: "2027-01-01T00:00:00.000Z",
    selfSigned: false,
    trusted: false,
  });

  async function installed() {
    const loads: { id: string; trusted?: unknown }[][] = [];
    const s = setup({
      runner: {
        load: async (list: { id: string; trusted?: unknown }[]) => {
          loads.push(list);
        },
        useSettings: () => {},
      } as never,
      // Every name under home.example shows the wildcard certificate; the IP address its own one.
      probe: async (url) =>
        new URL(url).hostname.endsWith("home.example")
          ? cert(WILD, ["*.home.example", "home.example"])
          : cert(DEVICE, ["printer"]),
    });
    s.publish([{ id: "proxy", version: "1.0.0", code }]);
    const plan = await s.manager.planInstall([{ id: "proxy" }], admin);
    await s.manager.run(plan.id, { rights: true }, admin);
    await s.manager.saveSettings("proxy", { address: "https://nas.home.example:5001" }, admin);
    await s.manager.addInstance("proxy", "Media", admin);
    await s.manager.saveSettings(
      "proxy",
      { address: "https://media.home.example" },
      admin,
      "media",
    );
    await s.manager.addInstance("proxy", "Printer", admin);
    await s.manager.saveSettings("proxy", { address: "https://192.0.2.30" }, admin, "printer");
    return { s, loads };
  }

  it("trusts a certificate once for every address it names", async () => {
    const { s, loads } = await installed();
    expect(await s.manager.certificate("proxy", "address", "media")).toMatchObject({
      listed: false,
      covers: true,
      matches: false,
    });
    await s.manager.pinCertificate("proxy", "address", WILD, admin);
    expect(loads.at(-1)?.[0]?.trusted).toEqual([
      { fingerprint: WILD, names: ["*.home.example", "home.example"] },
    ]);
    // The second connection under the same domain asks nothing.
    expect(await s.manager.certificate("proxy", "address", "media")).toMatchObject({
      fingerprint: WILD,
      pinned: null,
      listed: true,
      covers: true,
      matches: true,
    });
    // The device at an IP address has its own certificate: still a question there.
    expect(await s.manager.certificate("proxy", "address", "printer")).toMatchObject({
      listed: false,
      matches: false,
    });

    const list = await s.manager.trustedCertificates();
    expect(list).toHaveLength(1);
    expect(list[0]).toMatchObject({
      fingerprint: WILD,
      listed: true,
      names: ["*.home.example", "home.example"],
      issuer: "CN=Home CA",
      by: admin.name,
    });
    expect(list[0]!.usedBy.map((u) => [u.instance, u.address, u.pinned])).toEqual([
      ["default", "https://nas.home.example:5001", true],
      ["media", "https://media.home.example", false],
    ]);
  });

  it("stops trusting a certificate in the list and at every address", async () => {
    const { s, loads } = await installed();
    await s.manager.pinCertificate("proxy", "address", WILD, admin);
    await s.manager.pinCertificate("proxy", "address", DEVICE, admin, "printer");
    expect((await s.manager.trustedCertificates()).map((c) => c.fingerprint).sort()).toEqual(
      [WILD, DEVICE].sort(),
    );
    await expect(s.manager.untrustCertificate("nope", admin)).rejects.toMatchObject({
      status: 422,
    });
    await expect(s.manager.untrustCertificate("ab".repeat(32), admin)).rejects.toMatchObject({
      status: 404,
    });

    const left = await s.manager.untrustCertificate(WILD.replace(/:/g, "").toLowerCase(), admin);
    expect(left.map((c) => c.fingerprint)).toEqual([DEVICE]);
    expect((await s.manager.settings("proxy")).pins).toEqual({});
    expect((await s.manager.settings("proxy", "printer")).pins).toEqual({ address: DEVICE });
    expect(loads.at(-1)?.[0]?.trusted).toEqual([{ fingerprint: DEVICE, names: ["printer"] }]);
    expect(await s.manager.certificate("proxy", "address", "media")).toMatchObject({
      listed: false,
      matches: false,
    });
    expect(s.logger.lines.some((e) => e.message === "Certificate no longer trusted")).toBe(true);
  });

  it("lists a pin of the time before the list, and takes it in once its address is checked", async () => {
    const { s } = await installed();
    const key = settingsKey("proxy");
    const stored = (await s.store.get<Record<string, unknown>>(key))!;
    await s.store.set(key, { ...stored, pins: { address: WILD } });
    expect(await s.manager.trustedCertificates()).toEqual([
      {
        fingerprint: WILD,
        listed: false,
        usedBy: [expect.objectContaining({ instance: "default", pinned: true })],
      },
    ]);
    expect(await s.manager.certificate("proxy", "address")).toMatchObject({ matches: true });
    expect(await s.manager.certificate("proxy", "address", "media")).toMatchObject({
      listed: true,
      matches: true,
    });
    expect((await s.manager.trustedCertificates())[0]).toMatchObject({ listed: true });
  });
});

describe("removing", () => {
  it("shows what goes and stays, refuses while another package needs it, and keeps data unless told", async () => {
    const s = setup();
    s.publish([
      { id: "herbs", version: "1.0.0", plants: ["basil"] },
      { id: "garden", version: "1.0.0", deps: { herbs: "^1.0.0" }, plants: ["rose"] },
    ]);
    await s.manager.run((await s.manager.planInstall([{ id: "garden" }], admin)).id, {}, admin);
    const alone = await s.manager.planRemove(["herbs"], admin);
    expect(alone.problems).toEqual(["Herbs is needed by Garden; remove those first or together."]);
    const both = await s.manager.planRemove(["herbs", "garden"], admin);
    expect(both.problems).toEqual([]);
    expect(both.items[0]!.contents[0]).toEqual({
      kind: "plants",
      label: "Plants",
      removed: ["basil"],
      kept: ["1 plants planted"],
    });
    await s.manager.run(both.id, { keepData: false }, admin);
    expect(s.applied.slice(-2)).toEqual(["garden:rose>- drop", "herbs:basil>- drop"]);
    expect(await s.manager.installed()).toEqual([]);
    expect((await s.manager.history())[0]).toMatchObject({
      action: "removed",
      id: "herbs",
      keepData: false,
    });
  });

  it("names a package that is not installed", async () => {
    const s = setup();
    const p = await s.manager.planRemove(["nothing"], admin);
    expect(p.problems).toEqual(["nothing is not installed."]);
    await expect(s.manager.run("no-such-plan", {}, admin)).rejects.toBeInstanceOf(PackageError);
  });
});

describe("instances (ADR 0004)", () => {
  const code = (many: boolean) =>
    [
      "code:",
      "  module: code/package.wasm",
      "  actions: true",
      "  rights: [devices.read]",
      ...(many ? ["  instances: many"] : []),
      "  addresses: [address]",
      "  settings:",
      "    - { key: address, name: Address, type: address, required: true }",
      "    - { key: password, name: Password, type: secret }",
    ].join("\n");
  const secrets = {
    seal: (plain: string) => `sealed:${Buffer.from(plain).toString("base64")}`,
    unseal: (sealed: string) => Buffer.from(sealed.slice(7), "base64").toString(),
  };
  async function installed(many = true) {
    const loads: { id: string; instances?: unknown }[][] = [];
    const s = Object.assign(
      setup({
        secrets,
        runner: {
          load: async (list: { id: string; instances?: unknown }[]) => {
            loads.push(list);
          },
          useSettings: () => {},
        } as never,
      }),
      { loads },
    );
    s.publish([{ id: "wallbox", version: "1.0.0", code: code(many) }]);
    const plan = await s.manager.planInstall([{ id: "wallbox" }], admin);
    await s.manager.run(plan.id, { rights: true }, admin);
    return s;
  }

  it("has no connection after the install; one with saved settings keeps the key of before (#657)", async () => {
    const s = await installed();
    expect(await s.manager.instances("wallbox")).toEqual([]);
    expect(s.loads.at(-1)?.find((p) => p.id === "wallbox")?.instances).toEqual([]);
    await s.manager.saveSettings("wallbox", { address: "http://192.0.2.21" }, admin);
    expect((await s.manager.instances("wallbox")).map((i) => i.id)).toEqual(["default"]);
    expect(await s.store.get(settingsKey("wallbox"))).toMatchObject({
      values: { address: "http://192.0.2.21" },
    });
    expect(await s.store.get(instancesKey("wallbox"))).toBeUndefined();
  });

  it("replaces a first instance that was never saved, and keeps a saved one (#296)", async () => {
    const fresh = await installed();
    await fresh.manager.addInstance("wallbox", "Garage", admin);
    expect((await fresh.manager.instances("wallbox")).map((i) => i.id)).toEqual(["garage"]);
    // Nobody saw a first instance, so the history names none that went.
    expect((await fresh.manager.history("wallbox")).slice(0, 2)).toMatchObject([
      { action: "instance", instance: "garage", step: "added" },
      { action: "installed" },
    ]);
    const set = await installed();
    await set.manager.saveSettings("wallbox", { address: "http://192.0.2.21" }, admin);
    await set.manager.addInstance("wallbox", "Garage", admin);
    expect((await set.manager.instances("wallbox")).map((i) => i.id)).toEqual([
      "default",
      "garage",
    ]);
  });

  it("adds instances with a fixed short name and their own sealed settings", async () => {
    const s = await installed();
    await s.manager.saveSettings("wallbox", { address: "http://192.0.2.21" }, admin);
    const garage = await s.manager.addInstance("wallbox", " Garage ", admin);
    expect(garage).toMatchObject({ id: "garage", name: "Garage" });
    // One name per package (#332); a name that makes a taken short name gets a number.
    await expect(s.manager.addInstance("wallbox", "garage", admin)).rejects.toMatchObject({
      status: 409,
    });
    expect((await s.manager.addInstance("wallbox", "Garage!", admin)).id).toBe("garage_2");
    expect((await s.manager.addInstance("wallbox", "Einfahrt Süd", admin)).id).toBe("einfahrt_sud");
    await s.manager.saveSettings(
      "wallbox",
      { address: "http://192.0.2.22", password: "demo-pass-1" },
      admin,
      "garage",
    );
    expect(await s.manager.settingValues("wallbox", "garage")).toEqual({
      address: "http://192.0.2.22",
      password: "demo-pass-1",
    });
    expect(await s.manager.settingValues("wallbox")).toEqual({ address: "http://192.0.2.21" });
    expect(JSON.stringify(await s.store.get(settingsKey("wallbox", "garage")))).not.toContain(
      "demo-pass-1",
    );
    const renamed = await s.manager.renameInstance("wallbox", "garage", "Garage Nord", admin);
    expect(renamed).toMatchObject({ id: "garage", name: "Garage Nord" });
    expect((await s.manager.history("wallbox"))[0]).toMatchObject({
      action: "instance",
      instance: "garage",
      step: "renamed",
    });
  });

  it("removes an instance with its settings, the last one too when the package needs settings (#657)", async () => {
    const s = await installed();
    await s.manager.saveSettings("wallbox", { address: "http://192.0.2.21" }, admin);
    await s.manager.addInstance("wallbox", "Garage", admin);
    await s.manager.saveSettings("wallbox", { address: "http://192.0.2.22" }, admin, "garage");
    const rest = await s.manager.removeInstance("wallbox", "garage", admin);
    expect(rest.map((i) => i.id)).toEqual(["default"]);
    expect(await s.store.get(settingsKey("wallbox", "garage"))).toBeUndefined();
    await expect(s.manager.settings("wallbox", "garage")).rejects.toMatchObject({ status: 404 });
    expect(await s.manager.removeInstance("wallbox", "default", admin)).toEqual([]);
    expect(await s.manager.instances("wallbox")).toEqual([]);
    expect(await s.store.get(settingsKey("wallbox"))).toBeUndefined();
    expect(s.loads.at(-1)?.find((p) => p.id === "wallbox")?.instances).toEqual([]);
  });

  it("keeps a connection somebody added or named, also without settings (#657)", async () => {
    const s = await installed();
    await s.manager.addInstance("wallbox", "Garage", admin);
    expect((await s.manager.instances("wallbox")).map((i) => i.id)).toEqual(["garage"]);
    expect(await s.manager.removeInstance("wallbox", "garage", admin)).toEqual([]);
    // Stored before: only a name, no settings.
    await s.store.set(instancesKey("wallbox"), [
      { id: "default", name: "Cellar", created: "2026-12-01T00:00:00.000Z", by: "admin" },
    ]);
    expect((await s.manager.instances("wallbox")).map((i) => i.name)).toEqual(["Cellar"]);
  });

  it("adds and removes the only connection of a package that allows one (#657)", async () => {
    const s = await installed(false);
    expect(await s.manager.instances("wallbox")).toEqual([]);
    expect(s.loads.at(-1)?.find((p) => p.id === "wallbox")).toMatchObject({ disabled: true });
    // What is not there can neither be disabled nor named, and does not come into being by it.
    await expect(
      s.manager.enableInstance("wallbox", "default", false, admin),
    ).rejects.toMatchObject({ status: 404 });
    expect(await s.manager.instances("wallbox")).toEqual([]);
    expect(await s.manager.addInstance("wallbox", "Garage", admin)).toMatchObject({
      id: "default",
      name: "Garage",
    });
    await expect(s.manager.addInstance("wallbox", "Carport", admin)).rejects.toMatchObject({
      status: 409,
    });
    await s.manager.saveSettings("wallbox", { address: "http://192.0.2.21" }, admin);
    expect(s.loads.at(-1)?.find((p) => p.id === "wallbox")).not.toHaveProperty("disabled");
    expect(await s.manager.removeInstance("wallbox", "default", admin)).toEqual([]);
  });

  it("knows which packages need settings (#657)", () => {
    const field = { key: "address", name: "Address", type: "address" as const };
    const of = (f: object) => needsSettings({ settings: [{ ...field, ...f }] } as never);
    expect(of({ required: true })).toBe(true);
    expect(of({ required: true, default: "http://192.0.2.1" })).toBe(false);
    expect(of({})).toBe(false);
    expect(needsSettings({ code: null } as never)).toBe(false);
  });

  it("refuses a second instance of a package that allows one, and an empty name", async () => {
    const one = await installed(false);
    await one.manager.saveSettings("wallbox", { address: "http://192.0.2.21" }, admin);
    await expect(one.manager.addInstance("wallbox", "Garage", admin)).rejects.toMatchObject({
      status: 409,
    });
    const many = await installed();
    await expect(many.manager.addInstance("wallbox", "  ", admin)).rejects.toMatchObject({
      status: 422,
    });
  });

  it("hands each instance with its own confirmed address to the runner", async () => {
    const s = await installed();
    await s.manager.saveSettings("wallbox", { address: "http://192.0.2.21" }, admin);
    await s.manager.addInstance("wallbox", "Garage", admin);
    await s.manager.saveSettings("wallbox", { address: "http://192.0.2.22" }, admin, "garage");
    expect(s.loads.at(-1)?.find((p) => p.id === "wallbox")?.instances).toEqual([
      { id: "default", name: "wallbox", confirmed: ["http://192.0.2.21"] },
      { id: "garage", name: "Garage", confirmed: ["http://192.0.2.22"] },
    ]);
  });

  it("disables an instance for a while and enables it again, with everything it has (#653)", async () => {
    const s = await installed();
    await s.manager.saveSettings("wallbox", { address: "http://192.0.2.21" }, admin);
    await s.manager.addInstance("wallbox", "Garage", admin);
    await s.manager.saveSettings("wallbox", { address: "http://192.0.2.22" }, admin, "garage");
    const told: string[] = [];
    s.manager.onSettings((id) => told.push(id));
    const off = await s.manager.enableInstance("wallbox", "garage", false, admin);
    expect(off.disabled).toMatchObject({ by: admin.name ?? admin.id });
    expect(told).toEqual(["wallbox"]);
    expect(s.loads.at(-1)?.find((p) => p.id === "wallbox")?.instances).toEqual([
      { id: "default", name: "wallbox", confirmed: ["http://192.0.2.21"] },
      { id: "garage", name: "Garage", confirmed: ["http://192.0.2.22"], disabled: true },
    ]);
    // Twice changes nothing; a new name keeps it disabled.
    await s.manager.enableInstance("wallbox", "garage", false, admin);
    expect(told).toHaveLength(1);
    await s.manager.renameInstance("wallbox", "garage", "Garage Nord", admin);
    expect((await s.manager.instances("wallbox"))[1]).toMatchObject({
      name: "Garage Nord",
      disabled: {},
    });
    const on = await s.manager.enableInstance("wallbox", "garage", true, admin);
    expect(on).not.toHaveProperty("disabled");
    expect(await s.manager.settingValues("wallbox", "garage")).toEqual({
      address: "http://192.0.2.22",
    });
    expect((await s.manager.history("wallbox")).slice(0, 3).map((h) => h.step)).toEqual([
      "enabled",
      "renamed",
      "disabled",
    ]);
    await expect(s.manager.enableInstance("wallbox", "cellar", false, admin)).rejects.toMatchObject(
      {
        status: 404,
      },
    );
  });

  it("disables the only connection of a package that allows one (#653)", async () => {
    const s = await installed(false);
    await s.manager.saveSettings("wallbox", { address: "http://192.0.2.21" }, admin);
    await s.manager.enableInstance("wallbox", "default", false, admin);
    expect(s.loads.at(-1)?.find((p) => p.id === "wallbox")).toMatchObject({ disabled: true });
    await s.manager.enableInstance("wallbox", "default", true, admin);
    expect(s.loads.at(-1)?.find((p) => p.id === "wallbox")).not.toHaveProperty("disabled");
  });
});
