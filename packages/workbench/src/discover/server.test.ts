// @vitest-environment node
import { describe, expect, it } from "vitest";
import { createAreaList } from "../areas.js";
import { DEMO_AREAS } from "../demo/demo.js";
import { memoryStore, type Rights } from "../ports.js";
import { areasOfRoute } from "../server/routes.js";
import { checkTourFile } from "./check.js";
import { DEMO_ANCHORS, DEMO_APP_TIPS, DEMO_APP_TOURS, DEMO_PACKAGE } from "./demo.js";
import type { DiscoverState, TipsAnswer, ToursAnswer } from "./discover.js";
import { createDiscoverServer, type PackageSource } from "./server.js";

/** Who is asking: `x-who` names the person, `x-areas` their areas ("*" = full admin, "" = none). */
const rights: Rights = {
  async managedAreas(request) {
    const areas = request.headers.get("x-areas");
    if (areas === null || areas === "") return false;
    return areas === "*" ? null : areas.split(",");
  },
  async person(request) {
    return request.headers.get("x-who");
  },
  async actor(request) {
    return request.headers.get("x-who") ?? "?";
  },
};

function setup(o: { packages?: PackageSource[]; tips?: unknown; now?: string } = {}) {
  const store = memoryStore();
  let tick = 0;
  const server = createDiscoverServer({
    areas: createAreaList({
      areas: DEMO_AREAS,
      groups: ["build", "home", "accounts", "data", "settings", "maintenance"],
    }),
    rights,
    store,
    app: { version: "0.8.0", tours: DEMO_APP_TOURS, tips: o.tips ?? DEMO_APP_TIPS },
    anchors: DEMO_ANCHORS,
    packages: async () => o.packages ?? [DEMO_PACKAGE],
    clock: () => new Date(Date.parse(o.now ?? "2026-12-12T10:00:00Z") + (tick += 1000)),
  });
  const ask = async (
    path: string,
    who: { name?: string; areas?: string; lang?: string } = {},
    method = "GET",
    body?: unknown,
  ) => {
    const response = await server.handle(
      new Request(`http://demo.invalid${path}`, {
        method,
        headers: {
          ...(who.name ? { "x-who": who.name } : {}),
          ...(who.areas !== undefined ? { "x-areas": who.areas } : {}),
          "accept-language": who.lang ?? "en",
          ...(body === undefined ? {} : { "content-type": "application/json" }),
        },
        ...(body === undefined ? {} : { body: JSON.stringify(body) }),
      }),
    );
    if (!response) throw new Error(`no route ${method} ${path}`);
    const text = await response.text();
    return { status: response.status, body: text ? (JSON.parse(text) as unknown) : null };
  };
  return { server, store, ask };
}

const ADMIN = { name: "anna", areas: "*" };
const LEA = { name: "lea", areas: "" };

describe("what a person sees", () => {
  it("gives admins the app's tour on the first visit, the package's tour as an offer and tips in their language", async () => {
    const { ask } = setup();
    const s = (await ask("/api/discover", { ...ADMIN, lang: "de-DE" })).body as DiscoverState;
    expect(s.tours.map((t) => t.key)).toEqual(["workbench", "rooms-plus:rooms"]);
    expect(s.tours[0]?.title).toBe("Die Werkbank");
    expect(s.firstVisit).toEqual([{ key: "workbench", page: "/workbench" }]);
    const offer = s.tips.find((t) => t.key === "offer:rooms-plus:rooms");
    expect(offer).toMatchObject({ isNew: true, tour: "rooms-plus:rooms" });
    expect(offer?.text).toBe("Räume im Überblick: kurzer Rundgang.");
    expect(s.tips.find((t) => t.key === "trial_restore")?.target).toEqual({
      anchor: "backup.trial",
      page: "/workbench/backup",
    });
    // The new tip comes first as tip of the day.
    expect(s.tip).toMatchObject({ key: "offer:rooms-plus:rooms", seen: false });
  });

  it("shows a person without admin rights only what is for everyone", async () => {
    const { ask } = setup();
    const s = (await ask("/api/discover", LEA)).body as DiscoverState;
    expect(s.tours.map((t) => t.key)).toEqual(["rooms-plus:rooms"]);
    expect(s.firstVisit).toEqual([]);
    expect(s.tips.map((t) => t.key)).toEqual(["rooms-plus:tour", "offer:rooms-plus:rooms"]);
  });

  it("shows a tip only to people who may open its target", async () => {
    const { ask } = setup();
    const rooms = (await ask("/api/discover", { name: "rita", areas: "rooms" }))
      .body as DiscoverState;
    expect(rooms.tips.map((t) => t.key)).not.toContain("trial_restore");
    expect(rooms.tips.map((t) => t.key)).toContain("search_areas");
    const backup = (await ask("/api/discover", { name: "bea", areas: "backup" }))
      .body as DiscoverState;
    expect(backup.tips.map((t) => t.key)).toContain("trial_restore");
  });

  it("needs a sign-in", async () => {
    const { ask } = setup();
    expect((await ask("/api/discover")).status).toBe(401);
  });

  it("remembers hidden tips, the tip of the day and the switch per person", async () => {
    const { ask } = setup();
    expect(
      (
        await ask("/api/discover/tips/offer%3Arooms-plus%3Arooms", ADMIN, "POST", {
          action: "shown",
        })
      ).status,
    ).toBe(204);
    let s = (await ask("/api/discover", ADMIN)).body as DiscoverState;
    expect(s.tip).toMatchObject({ key: "offer:rooms-plus:rooms", seen: true });
    await ask("/api/discover/tips/offer%3Arooms-plus%3Arooms", ADMIN, "POST", { action: "hide" });
    s = (await ask("/api/discover", ADMIN)).body as DiscoverState;
    expect(s.tip).toBeNull();
    expect(s.tips.find((t) => t.key === "offer:rooms-plus:rooms")?.hidden).toBe(true);
    expect((await ask("/api/discover/settings", ADMIN, "PUT", { tipsOn: false })).status).toBe(204);
    s = (await ask("/api/discover", ADMIN)).body as DiscoverState;
    expect(s.tipsOn).toBe(false);
    // Another person is untouched.
    expect(((await ask("/api/discover", LEA)).body as DiscoverState).tipsOn).toBe(true);
    expect((await ask("/api/discover/tips/nope", ADMIN, "POST", { action: "hide" })).status).toBe(
      404,
    );
    expect(
      (await ask("/api/discover/tips/search_areas", ADMIN, "POST", { action: "eat" })).status,
    ).toBe(422);
  });

  it("does not start a tour again once seen, and keeps seen over later", async () => {
    const { ask } = setup();
    await ask("/api/discover/tours/workbench", ADMIN, "POST", { state: "seen" });
    await ask("/api/discover/tours/workbench", ADMIN, "POST", { state: "later" });
    expect(((await ask("/api/discover", ADMIN)).body as DiscoverState).firstVisit).toEqual([]);
  });

  it("offers a package's tour only for some days after installing, and marks tips new after an update", async () => {
    const late = setup({ now: "2027-02-01T10:00:00Z" });
    const s = (await late.ask("/api/discover", LEA)).body as DiscoverState;
    expect(s.tips.map((t) => t.key)).toEqual(["rooms-plus:tour"]);
    const updated = setup({
      packages: [
        {
          ...DEMO_PACKAGE,
          version: "1.3.0",
          updated: "2026-12-11T09:00:00Z",
          previous: "1.2.0",
          tips: [
            {
              key: "tour",
              text: { en: "Take the tour.", de: "Mach den Rundgang." },
              tour: "rooms",
              since: "1.3.0",
            },
          ],
        },
      ],
    });
    const u = (await updated.ask("/api/discover", LEA)).body as DiscoverState;
    expect(u.tips).toEqual([expect.objectContaining({ key: "rooms-plus:tour", isNew: true })]);
  });
});

describe("Workbench: tours", () => {
  it("binds its routes to the areas tours and tips", () => {
    const { server } = setup();
    expect(areasOfRoute(server.rules, "GET", "/api/workbench/tours")).toEqual(["tours"]);
    expect(areasOfRoute(server.rules, "PUT", "/api/workbench/tips/item")).toEqual(["tips"]);
  });

  it("lists every tour with origin and marks one whose anchor has gone", async () => {
    const broken = {
      ...DEMO_PACKAGE,
      tours: [
        {
          ...(DEMO_PACKAGE.tours as object[])[0],
          key: "old",
          start: "manual",
          steps: [
            {
              key: "a",
              title: { en: "A", de: "A" },
              text: { en: "B.", de: "B." },
              target: "gone.anchor",
              place: { en: "x", de: "x" },
            },
          ],
        },
      ],
      tips: [],
    };
    const { ask } = setup({ packages: [broken] });
    const list = (await ask("/api/workbench/tours", ADMIN)).body as ToursAnswer;
    expect(list.tours.map((t) => [t.key, t.origin, t.errors?.length ?? 0])).toEqual([
      ["workbench", "app", 0],
      ["rooms-plus:old", "package:rooms-plus", 1],
    ]);
    expect(list.tours[1]?.errors?.[0]).toContain('unknown anchor "gone.anchor"');
    // A faulty tour does not run.
    const s = (await ask("/api/discover", ADMIN)).body as DiscoverState;
    expect(s.tours.map((t) => t.key)).toEqual(["workbench"]);
  });

  it("checks an own tour with line and cause, saves it, and does not overwrite a colleague's edit", async () => {
    const { ask } = setup();
    const bad =
      "key: holiday\ntitle: Holiday\ndescription: Where to set it.\nsteps:\n  - key: a\n    title: Plan\n    text: Here.\n    target: nowhere\n";
    const c = (await ask("/api/workbench/tours/check", ADMIN, "POST", { yaml: bad })).body as {
      errors: { line: number; text: string }[];
    };
    expect(c.errors).toEqual([
      { line: 8, text: 'step "a": unknown anchor "nowhere"' },
      expect.objectContaining({ line: 5 }),
    ]);
    expect((await ask("/api/workbench/tours", ADMIN, "POST", { yaml: bad })).status).toBe(422);
    const good = bad.replace("target: nowhere", "target: backup.plan\n    place: At the top.");
    const made = await ask("/api/workbench/tours", ADMIN, "POST", { yaml: good });
    expect(made).toMatchObject({ status: 201, body: { key: "own:holiday" } });
    const changed = (made.body as { changed: string }).changed;
    const s = (await ask("/api/discover", LEA)).body as DiscoverState;
    expect(s.tours.find((t) => t.key === "own:holiday")?.steps[0]).toMatchObject({
      title: "Plan",
      target: ["backup.plan"],
    });
    // Lea may not open the backup page: the step's target is not there for her; the browser leaves it out.
    expect(
      (await ask("/api/workbench/tours/own/holiday", ADMIN, "PUT", { yaml: good, changed })).status,
    ).toBe(200);
    const stale = await ask(
      "/api/workbench/tours/own/holiday",
      { name: "ben", areas: "*" },
      "PUT",
      { yaml: good, changed },
    );
    expect(stale).toMatchObject({
      status: 409,
      body: { error: "workbench.discover.problem.conflict", by: "anna" },
    });
    // Switched off for everyone.
    await ask("/api/workbench/tours/on", ADMIN, "PUT", { key: "own:holiday", on: false });
    expect(
      ((await ask("/api/discover", LEA)).body as DiscoverState).tours.map((t) => t.key),
    ).not.toContain("own:holiday");
    const list = (await ask("/api/workbench/tours", ADMIN)).body as ToursAnswer;
    expect(list.tours.find((t) => t.key === "own:holiday")).toMatchObject({
      on: false,
      by: "anna",
      origin: "own",
    });
    expect((await ask("/api/workbench/tours/own/holiday", ADMIN, "DELETE")).status).toBe(204);
  });

  it("refuses starts that do not belong to the source", () => {
    const own = checkTourFile(
      "key: x\nstart: firstVisit\npage: /rooms\ntitle: X\ndescription: Y.\nsteps:\n  - key: a\n    title: A\n    text: B.\n",
      { anchors: DEMO_ANCHORS },
    );
    expect(own.tour).toBeNull();
    expect(own.errors.map((e) => e.text)).toEqual([
      "start: firstVisit is for the app's own tours only",
    ]);
    const app = checkTourFile(
      "key: x\nstart: firstVisit\npage: /rooms\ntitle: {en: X, de: X}\ndescription: {en: Y., de: Y.}\nsteps:\n  - key: a\n    title: {en: A, de: A}\n    text: {en: B., de: B.}\n",
      { anchors: DEMO_ANCHORS, origin: "app" },
    );
    expect(app.errors).toEqual([]);
    expect(app.tour?.start).toBe("firstVisit");
  });
});

describe("Workbench: tips", () => {
  it("adapts a tip of the app apart, shows the original changed after an update, and resets", async () => {
    const first = setup();
    const data = {
      text: { en: "Search the Workbench.", de: "Durchsuche die Werkbank." },
      target: "workbench.search",
      for: "admins",
    };
    const saved = await first.ask("/api/workbench/tips/item", ADMIN, "PUT", {
      key: "search_areas",
      data,
      changed: "",
    });
    expect(saved.status).toBe(200);
    let list = (await first.ask("/api/workbench/tips", ADMIN)).body as TipsAnswer;
    let tip = list.tips.find((t) => t.key === "search_areas");
    expect(tip).toMatchObject({ adapted: true, data: { text: data.text } });
    expect(tip?.originalBefore).toBeUndefined();
    const s = (await first.ask("/api/discover", ADMIN)).body as DiscoverState;
    expect(s.tips.find((t) => t.key === "search_areas")?.text).toBe("Search the Workbench.");

    // An update of the app changes the original: the adaptation stays and shows the compare.
    const kept = await first.store.get("workbench.discover");
    const updated = setup({
      tips: [
        {
          ...DEMO_APP_TIPS[0],
          text: { en: "Find any area by typing.", de: "Finde jeden Bereich durch Tippen." },
        },
      ],
    });
    await updated.store.set("workbench.discover", kept);
    list = (await updated.ask("/api/workbench/tips", ADMIN)).body as TipsAnswer;
    tip = list.tips.find((t) => t.key === "search_areas");
    expect(tip?.originalBefore?.text.en).toBe(
      "Type a word in the Workbench search to jump to any area.",
    );
    expect(tip?.original?.text.en).toBe("Find any area by typing.");
    expect(
      (await updated.ask("/api/workbench/tips/item?key=search_areas", ADMIN, "DELETE")).status,
    ).toBe(204);
    list = (await updated.ask("/api/workbench/tips", ADMIN)).body as TipsAnswer;
    expect(list.tips.find((t) => t.key === "search_areas")).toMatchObject({ adapted: false });
  });

  it("writes own tips, checked like a package's, with field errors", async () => {
    const { ask } = setup();
    const bad = await ask("/api/workbench/tips", ADMIN, "POST", {
      data: { text: "One. Two. Three.", target: "rooms.list", tour: "workbench" },
    });
    expect(bad.status).toBe(422);
    expect((bad.body as { errors: { field: string | null }[] }).errors.map((e) => e.field)).toEqual(
      ["text", "text", null],
    );
    const made = await ask("/api/workbench/tips", ADMIN, "POST", {
      data: { text: "Add the cellar.", target: "rooms.new", area: "rooms" },
    });
    expect(made).toMatchObject({ status: 201, body: { key: "own:tip_1" } });
    const s = (await ask("/api/discover", LEA)).body as DiscoverState;
    expect(s.tips.find((t) => t.key === "own:tip_1")).toMatchObject({
      text: "Add the cellar.",
      area: "rooms",
    });
    await ask("/api/workbench/tips/on", ADMIN, "PUT", { key: "own:tip_1", on: false });
    expect(
      ((await ask("/api/discover", LEA)).body as DiscoverState).tips.map((t) => t.key),
    ).not.toContain("own:tip_1");
    expect((await ask("/api/workbench/tips/item?key=own%3Atip_1", ADMIN, "DELETE")).status).toBe(
      204,
    );
  });
});
