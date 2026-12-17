import { describe, expect, it } from "vitest";
import { Catalogues, CREATED_KEY, SOURCES_KEY } from "./catalogues.js";
import type { PackageError } from "./errors.js";
import { memoryLogger, memoryStore } from "./memory.js";
import type { AppInfo } from "./ports.js";
import {
  bytes,
  demoCatalogue,
  fakeWeb,
  signatureFile,
  testKey,
  type TestKey,
} from "./test-support.js";
import { packageTexts } from "./texts.js";

const OFFICIAL = "https://catalogue.example.org/catalogue.json";
const OWN = "https://own.example.org/catalogue.json";
const actor = { id: "admin-1", name: "admin@example.org" };

function setup(project: TestKey[] = [testKey()]) {
  const web = fakeWeb();
  const store = memoryStore();
  const logger = memoryLogger();
  let clock = Date.parse("2026-12-12T10:00:00Z");
  const app: AppInfo = {
    name: "Demo",
    version: "0.2.0",
    catalogueUrl: OFFICIAL,
    publisher: "app.example",
    catalogueKeys: project.map((k, i) => ({
      role: i ? "reserve" : "signing",
      pem: k.pem,
      test: true,
    })),
  };
  const catalogues = new Catalogues({
    store,
    logger,
    app,
    fetch: web.fetch,
    now: () => clock,
    texts: packageTexts("en"),
  });
  const publish = (url: string, json: unknown, key?: TestKey) => {
    const data = bytes(json);
    web.files[url] = data;
    const sig = new URL(url.endsWith("katalog.json") ? "katalog.sig" : "catalogue.sig", url).href;
    if (key) web.files[sig] = signatureFile(data, key);
    else delete web.files[sig];
  };
  return {
    web,
    store,
    logger,
    catalogues,
    publish,
    tick: (ms: number) => (clock += ms),
    project,
  };
}

const status = async (p: Promise<unknown>) => {
  try {
    await p;
  } catch (e) {
    return {
      status: (e as PackageError).status,
      message: (e as Error).message,
      details: (e as PackageError).details,
    };
  }
  throw new Error("did not fail");
};

describe("official catalogue", () => {
  it("is official with a valid signature of a project key", async () => {
    const s = setup();
    s.publish(OFFICIAL, demoCatalogue(), s.project[0]);
    const r = await s.catalogues.fetchCatalogue();
    expect(r.check).toMatchObject({ kind: "project", official: true, test: true, confirm: false });
    expect(r.catalogue.packages).toHaveLength(2);
    expect(s.catalogues.officialCatalogue()).toBeDefined();
    expect(s.store.data.get(CREATED_KEY)).toEqual({ [OFFICIAL]: "2026-12-01T00:00:00Z" });
  });

  it("suggests packages only from the official catalogue it fetched (#311)", async () => {
    const s = setup();
    expect(s.catalogues.suggest({ installed: [], hints: [{ package: "garden" }] })).toEqual([]);
    s.publish(OFFICIAL, demoCatalogue(), s.project[0]);
    await s.catalogues.fetchCatalogue();
    const got = s.catalogues.suggest({ installed: [], hints: [{ package: "garden" }] });
    expect(got.map((x) => x.package.id)).toEqual(["garden"]);
  });

  it("accepts the reserve key", async () => {
    const s = setup([testKey(), testKey()]);
    s.publish(OFFICIAL, demoCatalogue(), s.project[1]);
    expect((await s.catalogues.fetchCatalogue()).check.kind).toBe("project");
  });

  it("is not official when tampered, signed with a wrong key, or unsigned", async () => {
    const s = setup();
    s.publish(OFFICIAL, demoCatalogue(), s.project[0]);
    s.web.files[OFFICIAL] = bytes({ ...demoCatalogue(), source: "https://evil.example.org" });
    expect((await s.catalogues.fetchCatalogue()).check).toMatchObject({
      kind: "invalid",
      confirm: true,
    });
    expect(s.catalogues.officialCatalogue()).toBeUndefined();

    s.publish(OFFICIAL, demoCatalogue(), testKey());
    expect((await s.catalogues.fetchCatalogue()).check.kind).toBe("invalid");

    s.publish(OFFICIAL, demoCatalogue());
    expect((await s.catalogues.fetchCatalogue()).check).toMatchObject({
      kind: "unsigned",
      official: false,
    });

    s.web.files[new URL("catalogue.sig", OFFICIAL).href] = 503;
    expect((await s.catalogues.fetchCatalogue()).check.kind).toBe("unchecked");
  });

  it("refuses an older signed catalogue than the newest seen", async () => {
    const s = setup();
    s.publish(OFFICIAL, demoCatalogue("2026-12-05T00:00:00Z"), s.project[0]);
    await s.catalogues.fetchCatalogue();
    s.publish(OFFICIAL, demoCatalogue("2026-12-01T00:00:00Z"), s.project[0]);
    const e = await status(s.catalogues.fetchCatalogue());
    expect(e.status).toBe(502);
    expect(e.message).toContain("older");
  });

  it("fetches nothing by itself", async () => {
    const s = setup();
    await s.catalogues.sources();
    expect(s.web.asked).toEqual([]);
  });

  it("reuses a fetched catalogue for 15 minutes", async () => {
    const s = setup();
    s.publish(OFFICIAL, demoCatalogue(), s.project[0]);
    await s.catalogues.fetchCatalogue();
    const n = s.web.asked.length;
    await s.catalogues.recentCatalogue();
    expect(s.web.asked.length).toBe(n);
    s.tick(16 * 60_000);
    await s.catalogues.recentCatalogue();
    expect(s.web.asked.length).toBeGreaterThan(n);
  });

  it("reports an unreadable catalogue in words", async () => {
    const s = setup();
    s.web.files[OFFICIAL] = bytes({ format: 7, packages: [] });
    const e = await status(s.catalogues.fetchCatalogue());
    expect(e.message).toContain("format 7");
  });
});

describe("own catalogues", () => {
  const ownKey = (s: ReturnType<typeof setup>, key: TestKey) => {
    s.web.files[new URL("catalogue.key", OWN).href] = bytes(key.pem);
  };

  it("needs the fingerprint confirmed before adding a catalogue with a key", async () => {
    const s = setup();
    const key = testKey();
    ownKey(s, key);
    const e = await status(s.catalogues.addSource({ url: OWN }, actor));
    expect(e.status).toBe(409);
    expect(e.details).toEqual({ key: true, fingerprint: key.fingerprint });
    const list = await s.catalogues.addSource({ url: OWN, fingerprint: key.fingerprint }, actor);
    expect(list[1]).toMatchObject({ url: OWN, active: true, fingerprint: key.fingerprint });
    expect(s.logger.lines.at(-1)).toMatchObject({ message: "Package source added" });
  });

  it("refuses plain HTTP, duplicates and the official address", async () => {
    const s = setup();
    expect(
      (await status(s.catalogues.addSource({ url: "http://own.example.org/c.json" }, actor)))
        .status,
    ).toBe(422);
    expect((await status(s.catalogues.addSource({ url: OFFICIAL }, actor))).status).toBe(409);
    expect((await status(s.catalogues.addSource({ url: "not a url" }, actor))).status).toBe(422);
  });

  it("checks the signature with the confirmed key", async () => {
    const s = setup();
    const key = testKey();
    ownKey(s, key);
    await s.catalogues.addSource({ url: OWN, fingerprint: key.fingerprint }, actor);
    s.publish(OWN, demoCatalogue(), key);
    expect((await s.catalogues.fetchCatalogue(OWN)).check).toMatchObject({
      kind: "provider",
      fingerprint: key.fingerprint,
    });
    s.web.files[OWN] = bytes({ ...demoCatalogue(), source: "tampered" });
    expect((await status(s.catalogues.fetchCatalogue(OWN))).status).toBe(502);
  });

  it("takes an ordered key change signed by the previous key", async () => {
    const s = setup();
    const before = testKey();
    const next = testKey();
    ownKey(s, before);
    await s.catalogues.addSource({ url: OWN, fingerprint: before.fingerprint }, actor);
    ownKey(s, next);
    s.web.files[new URL("catalogue.key.sig", OWN).href] = signatureFile(bytes(next.pem), before);
    s.publish(OWN, demoCatalogue(), next);
    const r = await s.catalogues.fetchCatalogue(OWN);
    expect(r.check).toMatchObject({
      kind: "provider",
      keyChange: true,
      fingerprint: next.fingerprint,
    });
    expect((await s.catalogues.sources())[1]?.fingerprint).toBe(next.fingerprint);
  });

  it("locks a catalogue whose key changed without the previous key's signature", async () => {
    const s = setup();
    const before = testKey();
    const next = testKey();
    ownKey(s, before);
    await s.catalogues.addSource({ url: OWN, fingerprint: before.fingerprint }, actor);
    ownKey(s, next);
    s.publish(OWN, demoCatalogue(), next);
    const e = await status(s.catalogues.fetchCatalogue(OWN));
    expect(e).toMatchObject({ status: 409, details: { locked: true } });
    expect((await s.catalogues.sources())[1]?.locked?.fingerprint).toBe(next.fingerprint);
    // Still locked on the next fetch, until an admin confirms.
    expect((await status(s.catalogues.fetchCatalogue(OWN))).status).toBe(409);
    await s.catalogues.confirmSourceKey({ url: OWN, fingerprint: next.fingerprint }, actor);
    expect((await s.catalogues.fetchCatalogue(OWN)).check.kind).toBe("provider");
  });

  it("treats a catalogue without key as unsigned, to be confirmed", async () => {
    const s = setup();
    await s.catalogues.addSource({ url: OWN }, actor);
    s.publish(OWN, demoCatalogue());
    expect((await s.catalogues.fetchCatalogue(OWN)).check).toEqual({
      kind: "unsigned",
      official: false,
      confirm: true,
    });
  });

  it("asks only switched-on sources", async () => {
    const s = setup();
    await s.catalogues.addSource({ url: OWN }, actor);
    await s.catalogues.switchSource({ url: OWN, active: false }, actor);
    expect((await status(s.catalogues.fetchCatalogue(OWN))).status).toBe(422);
    s.publish(OFFICIAL, demoCatalogue(), s.project[0]);
    const all = await s.catalogues.fetchAll(true);
    expect(all.catalogues.map((k) => k.url)).toEqual([OFFICIAL]);
    await s.catalogues.removeSource(OWN, actor);
    expect(s.store.data.get(SOURCES_KEY)).toEqual([]);
  });

  it("reports a failing source without failing the others", async () => {
    const s = setup();
    await s.catalogues.addSource({ url: OWN }, actor);
    s.publish(OFFICIAL, demoCatalogue(), s.project[0]);
    const all = await s.catalogues.fetchAll(true);
    expect(all.catalogues[0]?.error).toBeNull();
    expect(all.catalogues[1]?.error).toContain("cannot be read");
  });
});

describe("texts", () => {
  it("speaks German", async () => {
    const s = setup();
    const c = new Catalogues({
      store: s.store,
      logger: s.logger,
      app: {
        name: "Demo",
        version: "1.0.0",
        catalogueUrl: OFFICIAL,
        catalogueKeys: [],
        publisher: "app.example",
      },
      fetch: s.web.fetch,
      texts: packageTexts("de"),
    });
    expect((await status(c.addSource({ url: "x" }, actor))).message).toContain(
      "vollständige Adresse",
    );
  });
});
