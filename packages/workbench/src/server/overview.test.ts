import { describe, expect, it } from "vitest";
import { createAreaList } from "../areas.js";
import { demoAreaList } from "../demo/demo.js";
import { memoryStore, type Rights } from "../ports.js";
import { createWorkbenchServer } from "./handler.js";
import type { OverviewAnswer } from "./overview.js";

const rights: Rights = {
  async managedAreas(request) {
    const areas = request.headers.get("x-areas");
    if (areas === null) return false;
    return areas === "all" ? null : areas.split(",").filter(Boolean);
  },
  async actor(request) {
    return request.headers.get("x-name") ?? "someone";
  },
};

let backupOld = true;
let looks = 0;
let sensorAway = false;
const server = createWorkbenchServer({
  areas: demoAreaList(),
  rights,
  store: memoryStore(),
  app: { name: "Demo", version: "1.2.0", latestVersion: async () => "1.3.0" },
  overview: [
    {
      area: "backup",
      async notices() {
        return backupOld
          ? [
              {
                key: "backup.old",
                level: "warn",
                area: "backup",
                text: { key: "demo.backup.old", values: { days: 9 } },
                action: { label: { key: "demo.backup.open" }, href: "/workbench/backup" },
              },
            ]
          : [];
      },
      async cards() {
        return [
          { id: "backup", area: "backup", title: { key: "demo.backup" }, value: 3 },
          { id: "looks", area: "backup", title: { key: "demo.looks" }, value: looks, reload: true },
        ];
      },
      async reload(_request, card) {
        if (sensorAway) throw new Error("secret address 10.0.0.1");
        if (card === "looks") looks++;
      },
    },
    {
      area: "log",
      async notices() {
        return [
          { key: "log.errors", level: "bad", area: "log", text: { key: "demo.log.errors" } },
          // A source speaks only for its own area: this one is dropped.
          { key: "sneaky", level: "info", area: "backup", text: { key: "demo.x" } },
        ];
      },
    },
    {
      area: "health",
      async notices() {
        throw new Error("sensor away");
      },
    },
    {
      area: "packages",
      async notices() {
        return [
          {
            key: "packages.tour",
            level: "info",
            area: "packages",
            text: { key: "demo.tour" },
            done: { key: "demo.no-thanks" },
          },
        ];
      },
      async suggestions() {
        const one = (id: string) => ({
          key: `suggest:${id}`,
          area: "packages",
          entry: id,
          name: id,
          description: `About ${id}`,
          because: { key: "demo.because" },
        });
        // A source speaks only for its own area: the last one is dropped.
        return [
          one("heating"),
          one("heating"),
          one("solar"),
          one("pond"),
          one("lights"),
          { ...one("sneaky"), area: "backup" },
        ];
      },
    },
  ],
});

const call = async (method: string, path: string, areas: string, body?: unknown, name = "Sam") => {
  const answer = await server.handle(
    new Request(`http://demo.invalid/api/workbench/overview${path}`, {
      method,
      headers: { "x-areas": areas, "x-name": name, "content-type": "application/json" },
      ...(body === undefined ? {} : { body: JSON.stringify(body) }),
    }),
  );
  if (!answer) throw new Error("not handled");
  return answer;
};
const load = async (areas: string) =>
  (await (await call("GET", "", areas)).json()) as OverviewAnswer;

describe("overview on the server", () => {
  it("shows only notices and cards of areas the person manages, and the version to everyone", async () => {
    const mine = await load("backup");
    expect(mine.notices.map((x) => x.key)).toEqual(["backup.old"]);
    expect(mine.cards.map((x) => x.id)).toEqual(["version", "backup", "looks"]);
    expect(mine.cards[0]?.sub).toEqual({
      key: "workbench.overview.card.version.newer",
      values: { version: "1.3.0" },
    });
    expect(Date.parse(mine.checkedAt)).not.toBeNaN();
  });

  it("turns a failing source into a warning instead of failing the overview", async () => {
    const all = await load("all");
    expect(all.notices.map((x) => x.key)).toEqual([
      "backup.old",
      "log.errors",
      "packages.tour",
      "overview.source-failed:health",
    ]);
  });

  it("fetches one card again, only for who may see it and only where its source can", async () => {
    const card = { area: "backup", id: "looks" };
    const answer = await call("POST", "/reload", "backup", card);
    expect(answer.status).toBe(200);
    const { cards } = (await answer.json()) as OverviewAnswer;
    expect(cards.find((x) => x.id === "looks")?.value).toBe(1);
    expect((await call("POST", "/reload", "log", card)).status).toBe(404);
    expect((await call("POST", "/reload", "backup", { ...card, id: "backup" })).status).toBe(404);
    expect((await call("POST", "/reload", "backup", {})).status).toBe(400);
    expect((await call("GET", "/reload", "backup")).status).toBe(405);
    expect(looks).toBe(1);
    sensorAway = true;
    const failed = await call("POST", "/reload", "backup", card);
    sensorAway = false;
    expect(failed.status).toBe(502);
    expect(await failed.text()).not.toContain("10.0.0.1");
  });

  it("stores who accepted when, refuses red and foreign notices, and lifts again", async () => {
    expect((await call("POST", "/accept", "log", { key: "log.errors", level: "bad" })).status).toBe(
      400,
    );
    expect(
      (await call("POST", "/accept", "log", { key: "backup.old", level: "warn" })).status,
    ).toBe(404);
    const accepted = await (
      await call("POST", "/accept", "backup", {
        key: "backup.old",
        level: "warn",
        reason: " backup runs on the NAS ",
      })
    ).json();
    expect(accepted["backup.old"]).toMatchObject({
      level: "warn",
      by: "Sam",
      reason: "backup runs on the NAS",
    });
    expect((await load("backup")).accepted["backup.old"]?.by).toBe("Sam");
    expect((await load("log")).accepted).toEqual({});
    const lifted = await (
      await call("POST", "/lift", "backup", { keys: ["backup.old"], cause: "shown" })
    ).json();
    expect(lifted).toEqual({});
  });

  it("lets a question go away for good", async () => {
    expect((await call("POST", "/done", "packages", { key: "packages.tour" })).status).toBe(204);
    expect((await load("all")).notices.map((x) => x.key)).not.toContain("packages.tour");
    expect((await call("POST", "/done", "backup", { key: "backup.old" })).status).toBe(404);
  });

  it("suggests at most three of the areas the person manages, and puts one away on 'Not now' (#311)", async () => {
    expect((await load("backup")).suggestions).toEqual([]);
    const shown = (await load("packages")).suggestions ?? [];
    expect(shown.map((x) => x.key)).toEqual(["suggest:heating", "suggest:solar", "suggest:pond"]);
    expect(shown[0]?.href).toBe("/workbench/packages/heating");
    expect((await call("POST", "/done", "backup", { key: "suggest:solar" })).status).toBe(404);
    expect((await call("POST", "/done", "packages", { key: "suggest:solar" })).status).toBe(204);
    expect(((await load("packages")).suggestions ?? []).map((x) => x.key)).toEqual([
      "suggest:heating",
      "suggest:pond",
      "suggest:lights",
    ]);
  });

  it("refuses the wrong method and people without rights", async () => {
    expect((await call("GET", "/accept", "all")).status).toBe(405);
    const anonymous = await server.handle(
      new Request("http://demo.invalid/api/workbench/overview"),
    );
    expect(anonymous?.status).toBe(401);
    backupOld = false;
    expect((await load("backup")).notices).toEqual([]);
  });
});

describe("version card says why the update state is unknown (#153)", () => {
  const sub = async (app: {
    name: string;
    version: string;
    latestVersion?: () => Promise<string | null>;
  }) => {
    const { createOverview } = await import("./overview.js");
    const overview = createOverview({
      areas: demoAreaList(),
      sources: [],
      store: memoryStore(),
      app,
      logger: { info() {}, warn() {}, error() {} } as never,
    });
    const answer = await overview.load(new Request("http://app.test/"), null);
    return answer.cards.find((c) => c.id === "version")?.sub?.key;
  };

  it("tells 'not checked', 'check failed' and 'unknown' apart", async () => {
    expect(await sub({ name: "Demo", version: "1.0.0" })).toBe(
      "workbench.overview.card.version.no-check",
    );
    expect(
      await sub({
        name: "Demo",
        version: "1.0.0",
        latestVersion: async () => {
          throw new Error("offline");
        },
      }),
    ).toBe("workbench.overview.card.version.check-failed");
    expect(await sub({ name: "Demo", version: "1.0.0", latestVersion: async () => null })).toBe(
      "workbench.overview.card.version.unknown",
    );
  });
});

it("leads from the version to the versions, only for those who may open them (#576)", async () => {
  const { createOverview } = await import("./overview.js");
  const href = async (areas: ReturnType<typeof demoAreaList>, managed: string[] | null) =>
    (
      await createOverview({
        areas,
        sources: [],
        store: memoryStore(),
        app: { name: "Demo", version: "1.0.0" },
        logger: { info() {}, warn() {}, error() {} } as never,
      }).load(new Request("http://app.test/"), managed)
    ).cards[0]?.href;
  const areas = createAreaList({
    groups: ["maintenance"],
    areas: [{ path: "versions", group: "maintenance" }],
  });
  expect(await href(areas, null)).toBe("/workbench/versions");
  expect(await href(areas, ["versions"])).toBe("/workbench/versions");
  expect(await href(areas, [])).toBeUndefined();
  // An app without this area has nowhere to lead to.
  expect(await href(demoAreaList(), null)).toBeUndefined();
});
