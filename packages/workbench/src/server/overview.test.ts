import { describe, expect, it } from "vitest";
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
        return [{ id: "backup", area: "backup", title: { key: "demo.backup" }, value: 3 }];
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
    expect(mine.cards.map((x) => x.id)).toEqual(["version", "backup"]);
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
