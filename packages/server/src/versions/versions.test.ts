import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { memoryVersionsRepo, type VersionsRepo } from "./repo.js";
import { versionsRoutes } from "./routes.js";
import { describeFields } from "./rules.js";
import { VERSIONS_MIGRATION, sqliteVersionsRepo } from "./sqlite.js";
import { RestoreRefused, type VersionAuthor, type VersionsActor } from "./types.js";
import { Versions } from "./versions.js";

const MINUTE = 60_000;
const admin: VersionsActor = { id: "admin", role: "admin" };
const lea: VersionsActor = { id: "lea", role: "member" };
const person = (id: string): VersionAuthor => ({ kind: "person", id });

interface Room {
  name: string;
  heated: boolean;
  tags?: string[];
}

function setup(repo: VersionsRepo = memoryVersionsRepo(), maxPerItem?: number) {
  let now = 1_000_000;
  const rooms = new Map<string, Room>();
  const log: unknown[] = [];
  const settings = new Map<string, unknown>();
  const versions = new Versions({
    repo,
    clock: () => now,
    personName: (id) => ({ admin: "Alex Admin", lea: "Lea Muster" })[id] ?? null,
    log: { record: (event) => void log.push(event) },
    settings: {
      get: async <T>(key: string) => (settings.get(key) as T | undefined) ?? null,
      set: async (key, value) => void settings.set(key, value),
    },
    ...(maxPerItem ? { maxPerItem } : {}),
    kinds: [
      {
        kind: "room",
        read: async (id) => {
          const room = rooms.get(id);
          return room ? { name: room.name, data: room } : null;
        },
        restore: async (id, data, { confirmed }) => {
          const room = data as Room;
          if (room.name === "Never") throw new RestoreRefused("This name is taken.");
          if (!room.heated && !confirmed)
            throw new RestoreRefused("Switch the heating off?", { ask: true });
          rooms.set(id, room);
          await versions.keep("room", id);
        },
        describe: describeFields([
          { key: "name", label: () => "Name" },
          { key: "heated", label: (locale) => (locale === "de" ? "Beheizt" : "Heated") },
          { key: "tags", label: () => "Tags" },
        ]),
        warnings: async (_id, _now, target) => ((target as Room).heated ? [] : ["It gets cold."]),
        all: async () => [...rooms.keys()],
      },
    ],
  });
  const save = (id: string, room: Room, author = person("admin"), operation?: string) =>
    versions.as({ author, ...(operation ? { operation } : {}) }, async () => {
      rooms.set(id, room);
      await versions.keep("room", id);
    });
  const list = (id = "hall") => versions.list("room", id, admin);
  const later = (minutes: number) => {
    now += minutes * MINUTE;
  };
  return { versions, rooms, save, list, later, log };
}

const hall: Room = { name: "Hall", heated: true };

const repos: [string, () => VersionsRepo][] = [
  ["memory", memoryVersionsRepo],
  [
    "sqlite",
    () => {
      const db = new DatabaseSync(":memory:");
      db.exec(VERSIONS_MIGRATION);
      return sqliteVersionsRepo(db);
    },
  ],
];

describe.each(repos)("versions in %s", (_name, open) => {
  it("keeps who changed what, and goes on while the same person works", async () => {
    const { save, list, later } = setup(open());
    await save("hall", hall);
    later(1);
    await save("hall", { ...hall, name: "Entrance" }, person("lea"));
    later(9);
    await save("hall", { name: "Entrance", heated: false, tags: ["a", "b"] }, person("lea"));
    await save("hall", { tags: ["a", "b"], heated: false, name: "Entrance" }, person("admin"));
    const { versions } = await list();
    expect(versions.map((v) => [v.number, v.who, v.changes, v.current])).toEqual([
      [
        2,
        "Lea Muster",
        ["Name: “Hall” → “Entrance”", "Heated: yes → no", "Tags: empty → “a, b”"],
        true,
      ],
      [1, "Alex Admin", ["Created"], false],
    ]);
    expect(versions[0]!.endedAt - versions[0]!.startedAt).toBe(9 * MINUTE);
    later(1);
    await save("hall", hall, person("lea"));
    expect((await list()).versions).toHaveLength(3);
  });

  it("drops a version that changed nothing in the end, and merges one operation of several authors", async () => {
    const { save, list, later } = setup(open());
    await save("hall", hall);
    later(20);
    await save("hall", { ...hall, name: "Oops" });
    later(1);
    await save("hall", hall);
    expect((await list()).versions).toHaveLength(1);
    await save("hall", { ...hall, name: "A" }, person("lea"), "install");
    await save("hall", { ...hall, name: "B" }, { kind: "package", id: "p" }, "install");
    expect((await list()).versions).toHaveLength(2);
  });

  it("never gives two saves at once the same number", async () => {
    const { save, list, rooms } = setup(open());
    let reads = 0;
    rooms.get = () => ({ ...hall, name: String(reads++) });
    await Promise.all(["a", "b", "c"].map((who) => save("hall", hall, person(who))));
    expect((await list()).versions.map((v) => v.number)).toEqual([3, 2, 1]);
  });

  it("restores through the normal save, as a version of its own", async () => {
    const { save, list, later, rooms, versions, log } = setup(open());
    await save("hall", hall);
    later(1);
    await save("hall", { ...hall, name: "Entrance" }, person("lea"));
    const preview = await versions.preview("room", "hall", 1, admin);
    expect(preview.changes).toEqual(["Name: “Entrance” → “Hall”"]);
    await versions.restore("room", "hall", 1, admin, { state: preview.state });
    expect(rooms.get("hall")).toEqual(hall);
    const after = await list();
    expect(after.versions.map((v) => [v.number, v.restoredFrom])).toEqual([
      [3, 1],
      [2, null],
      [1, null],
    ]);
    expect(after.versions[0]!.changes[0]).toBe("Version 1 restored");
    expect(log).toEqual([
      {
        action: "version.restored",
        actor: "admin",
        details: { kind: "room", item: "hall", number: 1 },
      },
    ]);
    await expect(
      versions.restore("room", "hall", 2, admin, { state: preview.state }),
    ).rejects.toMatchObject({ status: 409, key: "conflict" });
    await expect(
      versions.restore("room", "hall", 1, admin, { state: after.state }),
    ).rejects.toMatchObject({ key: "alreadyCurrent" });
  });

  it("keeps what was saved behind its back before it restores", async () => {
    const { save, list, rooms, versions } = setup(open());
    await save("hall", hall);
    rooms.set("hall", { ...hall, name: "Behind" });
    await versions.restore("room", "hall", 1, admin, { state: (await list()).state });
    expect((await list()).versions.map((v) => [v.name, v.who])).toEqual([
      ["Hall", "Alex Admin"],
      ["Behind", "The app"],
      ["Hall", "Alex Admin"],
    ]);
  });

  it("keeps only the last version of a deleted item, and forgets on demand", async () => {
    const { save, list, later, rooms, versions } = setup(open());
    await save("hall", hall);
    later(20);
    await save("hall", { ...hall, name: "Entrance" });
    await save("bath", { ...hall, name: "Bath" });
    await versions.as({ author: person("lea") }, () =>
      versions.remove("room", "hall", async () => void rooms.delete("hall")),
    );
    expect(await versions.deleted(admin)).toMatchObject([
      { kind: "room", item: "hall", name: "Entrance", number: 2, who: "Lea Muster" },
    ]);
    expect((await list()).versions).toHaveLength(1);
    await expect(versions.preview("room", "hall", 2, admin)).rejects.toMatchObject({ key: "gone" });
    // One that may not go keeps its versions.
    await versions.remove("room", "bath", async () => {});
    expect(await versions.deleted(admin)).toHaveLength(1);
    await versions.forget("room", "hall");
    expect(await versions.deleted(admin)).toEqual([]);
  });

  it("keeps so many versions and no more", async () => {
    const { save, list, later } = setup(open(), 2);
    for (const name of ["a", "b", "c"]) {
      await save("hall", { ...hall, name });
      later(11);
    }
    const { versions } = await list();
    expect(versions.map((v) => v.number)).toEqual([3, 2]);
    expect(versions[1]!.changes).toEqual(["First version"]);
  });

  it("notes what an update changed, once", async () => {
    const { save, list, rooms, versions } = setup(open());
    await save("hall", hall);
    await save("bath", hall);
    rooms.set("hall", { ...hall, heated: false });
    rooms.set("new", hall);
    rooms.delete("bath");
    await versions.reconcile("0.9.0");
    expect((await list()).versions[0]).toMatchObject({ who: "Update to 0.9.0" });
    expect((await list("new")).versions[0]!.changes).toEqual(["First version"]);
    expect((await versions.deleted(admin)).map((d) => d.item)).toEqual(["bath"]);
    rooms.set("hall", hall);
    await versions.reconcile("0.9.0");
    expect((await list()).versions).toHaveLength(2);
  });
});

it("the store's migrations create the table", async () => {
  const { sqliteStore } = await import("../store/sqlite.js");
  const dir = mkdtempSync(join(tmpdir(), "versions-"));
  const store = await sqliteStore({ path: join(dir, "store.db") });
  await store.close();
  const db = new DatabaseSync(join(dir, "store.db"));
  expect(await sqliteVersionsRepo(db).latest("room")).toEqual([]);
  db.close();
  rmSync(dir, { recursive: true, force: true });
});

describe("routes", () => {
  async function open() {
    const app = setup();
    await app.save("a/b", { name: "Cold", heated: false });
    app.later(20);
    await app.save("a/b", { name: "Never", heated: true });
    app.later(20);
    await app.save("a/b", hall);
    const routes = versionsRoutes({
      versions: app.versions,
      authenticate: async (r) => ({ admin, lea })[r.headers.get("x-who") ?? ""] ?? null,
    });
    const call = async (path: string, who = "admin", body?: unknown, lang = "en") => {
      const answer = await routes.handle(
        new Request(`http://example.org${path}`, {
          headers: { "x-who": who, "accept-language": lang },
          ...(body === undefined ? {} : { method: "POST", body: JSON.stringify(body) }),
        }),
      );
      return (
        answer && { status: answer.status, body: (await answer.json()) as Record<string, any> }
      );
    };
    return { ...app, call };
  }

  it("lists, compares and restores, and passes on the question of the app", async () => {
    const { call, rooms } = await open();
    const at = "/api/versions/room/a%2Fb";
    const list = await call(at);
    expect(list?.body.versions).toHaveLength(3);
    expect((await call(`${at}/compare?from=1&to=3`, "admin", undefined, "de-DE"))?.body).toEqual({
      changes: ["Name: “Cold” → “Hall”", "Beheizt: nein → ja"],
    });
    expect((await call(`${at}/1`))?.body.warnings).toEqual(["It gets cold."]);
    const state = list?.body.state as string;
    expect(await call(`${at}/2/restore`, "admin", { state })).toEqual({
      status: 422,
      body: { error: "This name is taken." },
    });
    expect(await call(`${at}/1/restore`, "admin", { state })).toEqual({
      status: 409,
      body: { question: "Switch the heating off?" },
    });
    const done = await call(`${at}/1/restore`, "admin", { state, confirmed: true });
    expect(done?.body.versions).toHaveLength(4);
    expect(rooms.get("a/b")?.name).toBe("Cold");
  });

  it("lets nobody in who may not", async () => {
    const { call } = await open();
    expect(await call("/api/other")).toBeUndefined();
    expect(await call("/api/versionsx/room/a")).toBeUndefined();
    expect((await call("/api/versions/room/a%2Fb", ""))?.status).toBe(401);
    for (const path of ["", "/1", "/compare?from=1&to=2"])
      expect((await call(`/api/versions/room/a%2Fb${path}`, "lea"))?.status).toBe(403);
    expect((await call("/api/versions/room/a%2Fb/1/restore", "lea", { state: "" }))?.status).toBe(
      403,
    );
    expect((await call("/api/versions/deleted", "lea"))?.body).toEqual({ deleted: [] });
    for (const [path, status] of [
      ["/room/a%2Fb/99", 404],
      ["/room/a%2Fb/x", 400],
      ["/room/%", 400],
      ["/nothing/a", 404],
      ["/room", 404],
      ["/room/a/1/restore/more", 404],
    ] as const)
      expect([path, (await call(`/api/versions${path}`))?.status]).toEqual([path, status]);
    expect((await call("/api/versions/room/a%2Fb/1/restore", "admin", {}))?.status).toBe(400);
  });
});
