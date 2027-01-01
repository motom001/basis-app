import { describe, expect, it, vi } from "vitest";
import { createAreaList } from "../areas.js";
import { demoAreaList } from "../demo/demo.js";
import { SILENT, type Rights } from "../ports.js";
import { createReportsServer } from "../report/server.js";
import { createWorkbenchServer, logReportHints, type FrameAnswer } from "./handler.js";
import {
  areasOfRoute,
  areasWithoutRoute,
  EVERYONE,
  FULL_ADMIN,
  mayUseRoute,
  pageRule,
  rule,
  unboundRoutes,
  unknownAreasInRules,
} from "./routes.js";

const list = demoAreaList();

/** The app's rules for the demo areas, as an app would write them. */
const RULES = [
  rule("GET", "/api/workbench/settings", EVERYONE),
  rule("PUT", "/api/workbench/settings", FULL_ADMIN),
  rule("*", "/api/workbench/packages*", "packages"),
  rule("*", "/api/workbench/tours*", "tours"),
  rule("*", "/api/workbench/rooms*", "rooms"),
  rule("GET", "/api/accounts", "accounts", "rooms"),
  rule("*", "/api/accounts*", "accounts"),
  rule("*", "/api/workbench/sign-in*", "sign-in"),
  rule("*", "/api/workbench/backup*", "backup"),
  rule("*", "/api/workbench/region", "region"),
  rule("*", "/api/workbench/log", "log"),
  rule("*", "/api/workbench/health*", "health"),
];

/** Rights fake: the header "x-areas" names the areas, "all" = full admin, none = not signed in. */
const rights: Rights = {
  async managedAreas(request) {
    const areas = request.headers.get("x-areas");
    if (areas === null) return false;
    return areas === "all" ? null : areas.split(",").filter(Boolean);
  },
};

const request = (method: string, path: string, areas?: string) =>
  new Request(`http://demo.invalid${path}`, {
    method,
    headers: areas === undefined ? {} : { "x-areas": areas },
  });

describe("routes and areas", () => {
  it("takes the first rule that fits, with * for the start of a path", () => {
    expect(areasOfRoute(RULES, "GET", "/api/accounts")).toEqual(["accounts", "rooms"]);
    expect(areasOfRoute(RULES, "POST", "/api/accounts/7")).toEqual(["accounts"]);
    expect(areasOfRoute(RULES, "head", "/api/workbench/settings")).toEqual([EVERYONE]);
    expect(areasOfRoute(RULES, "GET", "/api/workbench/unknown")).toBeNull();
  });

  it("opens a route without an area to full admins only", () => {
    expect(mayUseRoute(null, null)).toBe(true);
    expect(mayUseRoute(["log"], null)).toBe(false);
    expect(mayUseRoute(["log"], [FULL_ADMIN])).toBe(false);
    expect(mayUseRoute([], [EVERYONE])).toBe(true);
    expect(mayUseRoute(["log"], ["log", "health"])).toBe(true);
  });

  it("binds every route of the demo app to an area, and every area has a route", () => {
    const routes = [
      { method: "GET", path: "/api/workbench/packages" },
      { method: "POST", path: "/api/workbench/backup/run" },
      { method: "DELETE", path: "/api/accounts/:id" },
    ];
    expect(unboundRoutes(RULES, routes)).toEqual([]);
    expect(unboundRoutes(RULES, [{ method: "post", path: "/api/forgotten" }])).toEqual([
      "POST /api/forgotten",
    ]);
    // The Workbench brings the routes of its own areas (designs).
    const all = createWorkbenchServer({ areas: list, rights, rules: RULES }).rules;
    expect(areasWithoutRoute(list, all)).toEqual([]);
    expect(unknownAreasInRules(list, [...RULES, rule("GET", "/x", "lgo")])).toEqual(["lgo"]);
  });

  it("lets a page rule carry the rights of alsoWith", () => {
    const withLog = demoAreaList();
    withLog.add({ path: "deletion-log", group: "data", alsoWith: ["backup"] });
    expect(pageRule(withLog, "GET", "/api/workbench/deletion-log", "deletion-log")).toEqual([
      "GET",
      "/api/workbench/deletion-log",
      ["backup", "deletion-log"],
    ]);
  });
});

describe("reports need the form and the area", () => {
  const areas = (...paths: string[]) =>
    createAreaList({ areas: paths.map((path) => ({ path, group: "maintenance" })) });
  const reports = createReportsServer({ account: async () => null }).rules;

  it("hints at the missing side, and says nothing with both or neither", () => {
    const hints = (...given: [ReturnType<typeof areas>, typeof reports]) => {
      const info = vi.fn();
      logReportHints({ ...SILENT, info }, ...given);
      return info.mock.calls.map(([text]) => String(text));
    };
    expect(hints(areas("errors"), reports)).toEqual([]);
    expect(hints(areas("log"), [])).toEqual([]);
    expect(hints(areas("errors"), [])[0]).toContain("createReportsServer");
    expect(hints(areas("log"), reports)[0]).toContain("add the area errors");
  });

  it("writes the hint into the log on start", () => {
    const info = vi.fn();
    createWorkbenchServer({
      areas: areas("errors"),
      rights,
      logger: { ...SILENT, info },
    });
    expect(info).toHaveBeenCalledOnce();
  });
});

describe("workbench server", () => {
  const server = createWorkbenchServer({
    areas: list,
    rights,
    rules: RULES,
    counters: {
      packages: async () => 5,
      rooms: async () => ["kitchen", "hall", "attic"],
      accounts: async () => {
        throw new Error("store down");
      },
    },
  });

  it("guards the app's routes: 401 without rights, 403 without the area", async () => {
    expect((await server.guard(request("GET", "/api/workbench/log")))?.status).toBe(401);
    expect((await server.guard(request("GET", "/api/workbench/log", "rooms")))?.status).toBe(403);
    expect(await server.guard(request("GET", "/api/workbench/log", "log"))).toBeNull();
    expect((await server.guard(request("GET", "/api/forgotten", "log")))?.status).toBe(403);
    expect(await server.guard(request("GET", "/api/forgotten", "all"))).toBeNull();
  });

  it("answers the frame with rights and the counts of areas the person may open", async () => {
    const answer = await server.handle(request("GET", "/api/workbench/frame", "rooms,accounts"));
    expect(answer?.status).toBe(200);
    const body = (await answer?.json()) as FrameAnswer;
    expect(body.managed).toEqual(["rooms", "accounts"]);
    expect(body.counts).toEqual({ rooms: 3, accounts: null });
  });

  it("counts everything for full admins, and gives no number for a missing source", async () => {
    const answer = await server.handle(request("GET", "/api/workbench/counts", "all"));
    expect(await answer?.json()).toEqual({ packages: 5, tours: null, rooms: 3, accounts: null });
  });

  it("leaves other requests to the app and refuses writing the frame", async () => {
    expect(await server.handle(request("GET", "/api/workbench/log", "all"))).toBeNull();
    expect((await server.handle(request("POST", "/api/workbench/frame", "all")))?.status).toBe(405);
    expect((await server.handle(request("GET", "/api/workbench/frame")))?.status).toBe(401);
  });
});
