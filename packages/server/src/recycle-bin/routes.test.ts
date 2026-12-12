import { RecycleBin } from "./recycle-bin.js";
import { memoryRecycleBinRepo } from "./repo.js";
import { recycleBinRoutes } from "./routes.js";
import { memorySettings } from "./settings.js";
import type { Actor, ItemKind } from "./types.js";

const people: Record<string, Actor> = {
  lea: { id: "lea", email: "lea@example.org", role: "member" },
  admin: { id: "admin", email: "admin@example.org", role: "admin" },
};

function setup() {
  const hidden = new Set<string>();
  const notes: ItemKind = {
    kind: "note",
    moveToBin: async (ids) => ids.forEach((id) => hidden.add(id)),
    restore: async (ids) => ids.forEach((id) => hidden.delete(id)),
    purge: async (ids) => ids.forEach((id) => hidden.delete(id)),
    describe: async (ids) => new Map(ids.map((id) => [id, { title: `Note ${id}` }])),
  };
  const bin = new RecycleBin({
    repo: memoryRecycleBinRepo(),
    settings: memorySettings(),
    kinds: [notes],
  });
  const routes = recycleBinRoutes({
    bin,
    authenticate: async (r) => people[r.headers.get("x-who") ?? ""] ?? null,
  });
  const call = async (method: string, path: string, who?: string, body?: unknown, lang = "en") => {
    const res = await routes.handle(
      new Request(`http://example.org${path}`, {
        method,
        headers: {
          "x-who": who ?? "",
          "accept-language": lang,
          "content-type": "application/json",
        },
        ...(body === undefined ? {} : { body: JSON.stringify(body) }),
      }),
    );
    return res
      ? { status: res.status, body: (await res.json()) as Record<string, any> }
      : undefined;
  };
  return { bin, call, hidden };
}

describe("recycle bin routes", () => {
  it("answers only under its prefix and only to signed-in people", async () => {
    const { call } = setup();
    expect(await call("GET", "/api/other")).toBeUndefined();
    expect(await call("GET", "/api/recycle-binx")).toBeUndefined();
    expect(await call("GET", "/api/recycle-bin")).toEqual({
      status: 401,
      body: { error: "Please sign in." },
    });
    expect((await call("GET", "/api/recycle-bin", undefined, undefined, "de-DE"))?.body.error).toBe(
      "Bitte melde dich an.",
    );
    expect((await call("PATCH", "/api/recycle-bin", "lea"))?.status).toBe(404);
  });

  it("lists, restores, deletes for good and empties", async () => {
    const { bin, call, hidden } = setup();
    await bin.delete([{ kind: "note", id: "n1" }], people.lea!);
    await bin.delete([{ kind: "note", id: "n2" }], people.lea!);
    const list = await call("GET", "/api/recycle-bin?search=n1", "lea");
    expect(list?.body.retentionDays).toBe(30);
    expect(list?.body.entries.map((e: { title: string }) => e.title)).toEqual(["Note n1"]);
    expect((await call("GET", "/api/recycle-bin?all=1", "lea"))?.status).toBe(403);
    expect((await call("GET", "/api/recycle-bin?all=1", "admin"))?.body.entries.length).toBe(2);
    const id = list?.body.entries[0].id as string;
    expect((await call("GET", `/api/recycle-bin/${id}`, "lea"))?.body.itemId).toBe("n1");
    expect((await call("GET", `/api/recycle-bin/${id}`, "admin"))?.status).toBe(404);

    const r = await call("POST", "/api/recycle-bin/restore", "lea", { ids: [id, "gone"] });
    expect(r?.body.done).toEqual([{ kind: "note", id: "n1" }]);
    expect(r?.body.failed).toEqual([
      {
        id: "gone",
        status: 404,
        key: "notInBin",
        values: {},
        error: "This entry isn’t in the recycle bin (any more).",
      },
    ]);
    expect(hidden.has("n1")).toBe(false);
    expect((await call("POST", "/api/recycle-bin/purge", "lea", { ids: "x" }))?.status).toBe(422);
    expect((await call("POST", "/api/recycle-bin/purge", "lea", "x"))?.status).toBe(400);
    expect(await call("DELETE", "/api/recycle-bin", "lea")).toEqual({
      status: 200,
      body: { purged: 1 },
    });
  });

  it("changes the settings: admins the retention, everyone their own sign-out choice", async () => {
    const { bin, call } = setup();
    await bin.delete([{ kind: "note", id: "n1" }], people.lea!);
    expect((await call("GET", "/api/recycle-bin/settings", "lea"))?.status).toBe(403);
    expect((await call("GET", "/api/recycle-bin/settings", "admin"))?.body).toMatchObject({
      retentionDays: 30,
      count: 1,
    });
    const refused = await call(
      "PUT",
      "/api/recycle-bin/settings",
      "admin",
      { retentionDays: 0 },
      "de",
    );
    expect(refused).toEqual({
      status: 409,
      body: {
        error: "Was darin liegt, wird sofort endgültig gelöscht.",
        code: "confirm",
        count: 1,
      },
    });
    expect(
      (await call("PUT", "/api/recycle-bin/settings", "admin", { retentionDays: 0, confirm: true }))
        ?.body,
    ).toEqual({ retentionDays: 0, purged: 1 });

    expect((await call("GET", "/api/recycle-bin/me", "lea"))?.body).toEqual({
      emptyOnSignOut: false,
      retentionDays: 0,
    });
    expect(
      (await call("PUT", "/api/recycle-bin/me", "lea", { emptyOnSignOut: true }))?.body,
    ).toEqual({
      emptyOnSignOut: true,
    });
    expect(await bin.emptyOnSignOut("lea")).toBe(true);
  });
});
