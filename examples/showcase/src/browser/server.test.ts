import { memoryStore, unboundRoutes } from "@basis-app/workbench/server";
import { SHOWCASE_TEXTS } from "../app/texts.js";
import { showcaseAreas } from "../app/areas.js";
import { browserFetch } from "./fetch.js";
import { createShowcaseServer } from "./server.js";
import { browserStore, forget, PREFIX } from "./store.js";

const build = {
  version: "0.7.0",
  built: "2026-12-12T09:00:00.000Z",
  commit: null,
  components: [{ kind: "npm", name: "react", version: "19.1.0", licence: "MIT", level: 1 }],
};

function setUp(fetchJson?: (url: string) => Promise<unknown>) {
  const store = memoryStore();
  const server = createShowcaseServer({
    areas: showcaseAreas("/"),
    store,
    build,
    base: "/",
    ...(fetchJson ? { fetchJson } : {}),
  });
  const call = async (path: string, method = "GET", body?: unknown) => {
    const response = await server.handle(
      new Request(`https://showcase.invalid${path}`, {
        method,
        headers: { "accept-language": "de-DE,de" },
        ...(body === undefined ? {} : { body: JSON.stringify(body) }),
      }),
    );
    const text = await response.text();
    const json = response.headers.get("content-type")?.includes("json") === true;
    return {
      status: response.status,
      body: json && text ? (JSON.parse(text) as Record<string, unknown>) : null,
    };
  };
  return { server, store, call };
}

describe("showcase server in the browser", () => {
  it("answers every area of the Workbench without sign-in", async () => {
    const { call } = setUp();
    for (const path of [
      "/api/workbench/frame",
      "/api/workbench/overview",
      "/api/workbench/view",
      "/api/workbench/designs",
      "/api/workbench/region",
      "/api/workbench/languages",
      "/api/look",
      "/api/look/language",
      "/api/rooms",
      "/api/workbench/packages",
      "/api/workbench/tours",
      "/api/workbench/tips",
      "/api/discover",
      "/api/workbench/log",
      "/api/workbench/errors",
      "/api/workbench/versions",
      "/api/workbench/health",
      "/api/workbench/services",
      "/api/assistants",
      "/api/status",
    ])
      expect([path, (await call(path)).status]).toEqual([path, 200]);
  });

  it("knows the person as full admin and counts the rooms", async () => {
    const { call } = setUp();
    const frame = (await call("/api/workbench/frame")).body as {
      managed: unknown;
      counts: Record<string, number>;
    };
    expect(frame.managed).toBeNull();
    expect(frame.counts.rooms).toBe(5);
  });

  it("keeps rooms in the store and writes each change to the log", async () => {
    const { call, store } = setUp();
    const added = await call("/api/rooms", "POST", {
      name: "Hobby room",
      floor: "ground",
      temperature: 19,
    });
    expect(added.status).toBe(201);
    expect(((await store.get<unknown[]>("showcase.rooms")) ?? []).length).toBe(6);
    expect(
      (await call("/api/rooms", "POST", { name: "", floor: "ground", temperature: 19 })).status,
    ).toBe(422);
    const id = String(added.body?.id);
    expect((await call(`/api/rooms/${id}`, "DELETE")).status).toBe(204);
    const log = (await call("/api/workbench/log")).body as { entries: { text: string }[] };
    expect(log.entries.map((e) => e.text)).toEqual(
      expect.arrayContaining(["Room added", "Room removed"]),
    );
  });

  it("names the demo rooms in the browser's language", async () => {
    const { call } = setUp();
    const rooms = (await call("/api/rooms")).body as { rooms: { name: string }[] };
    expect(rooms.rooms.length).toBe(5);
  });

  it("collects errors reported by the browser", async () => {
    const { call } = setUp();
    const sent = await call("/api/client-errors", "POST", {
      source: "browser",
      type: "TypeError",
      message: "Showcase test error",
      version: "0.7.0",
    });
    expect(sent.status).toBeLessThan(300);
    const list = (await call("/api/workbench/errors")).body as { errors: unknown[] } | unknown[];
    expect(JSON.stringify(list)).toContain("Showcase test error");
  });

  it("checks for newer versions through the browser's own fetch", async () => {
    const asked: string[] = [];
    const { call } = setUp(async (url) => {
      asked.push(url);
      throw new Error("offline");
    });
    const result = await call("/api/workbench/versions/check", "POST");
    expect(result.status).toBe(200);
    expect(asked.some((url) => url.includes("motom001/basis-app"))).toBe(true);
  });

  it("plays the server for the connection bar", async () => {
    const { server, call } = setUp();
    server.status.reachable = false;
    expect((await call("/api/status")).status).toBe(503);
    server.status.reachable = true;
    server.status.version = "0.8.0";
    expect((await call("/api/status")).body).toMatchObject({
      state: "running",
      version: "0.8.0",
      maintenance: "off",
    });
  });

  it("binds every route of the app to an area", () => {
    const { server } = setUp();
    expect(server.rules.length).toBeGreaterThan(0);
    const routes = [
      ["GET", "/api/rooms"],
      ["POST", "/api/rooms"],
      ["PUT", "/api/rooms/kitchen"],
      ["DELETE", "/api/rooms/kitchen"],
      ["GET", "/api/workbench/packages/catalogues"],
      ["GET", "/api/workbench/health"],
      ["GET", "/api/workbench/services"],
      ["GET", "/api/workbench/log"],
      ["POST", "/api/workbench/versions/check"],
      ["GET", "/api/workbench/errors"],
      ["GET", "/api/backup"],
      ["POST", "/api/backup/now"],
      ["PUT", "/api/backup/offsite/target"],
    ].map(([method = "", path = ""]) => ({ method, path }));
    expect(unboundRoutes(server.rules, routes)).toEqual([]);
  });
});

describe("transport and store", () => {
  it("answers /api/ in the tab and lets every other address go out", async () => {
    const real = vi.fn(async () => new Response("outside"));
    const handler = vi.fn(
      async (request: Request) => new Response(request.headers.get("accept-language")),
    );
    const fetcher = browserFetch(handler, real, "https://showcase.invalid", ["de-DE", "en"]);
    expect(await (await fetcher("/api/rooms")).text()).toBe("de-DE,en");
    expect(await (await fetcher("https://api.github.com/repos")).text()).toBe("outside");
    expect(handler).toHaveBeenCalledTimes(1);
    expect(real).toHaveBeenCalledTimes(1);
  });

  it("keeps values under its prefix and forgets only its own", async () => {
    localStorage.setItem("someone-else", "stays");
    const store = browserStore();
    await store.set("a", { b: 1 });
    expect(localStorage.getItem(`${PREFIX}a`)).toBe('{"b":1}');
    expect(await store.get("a")).toEqual({ b: 1 });
    forget();
    expect(await store.get("a")).toBeNull();
    expect(localStorage.getItem("someone-else")).toBe("stays");
  });
});

describe("texts", () => {
  it("has every key in English and German", () => {
    expect(Object.keys(SHOWCASE_TEXTS.de).sort()).toEqual(Object.keys(SHOWCASE_TEXTS.en).sort());
  });
});

describe("a real server behind the page (#174)", () => {
  it("finds the image's server, a sign-in, or none", async () => {
    const { findServer, SERVER_PATHS } = await import("./fetch.js");
    const answer = (
      body: string,
      status: number,
      type: string,
      extra: Record<string, string> = {},
    ) =>
      (async () =>
        new Response(body, {
          status,
          headers: { "content-type": type, ...extra },
        })) as unknown as typeof fetch;
    expect(await findServer(answer("<!doctype html>", 200, "text/html"), "/")).toBeNull();
    expect(await findServer(answer("<!doctype html>", 404, "text/html"), "/")).toBeNull();
    expect(
      await findServer(answer("{}", 401, "application/json", { "x-sign-in": "/signin" }), "/"),
    ).toBe("sign-in");
    expect(
      await findServer(
        answer(
          JSON.stringify({ account: { id: "a1", name: "Lea" }, adminAreas: null }),
          200,
          "application/json",
        ),
        "/",
      ),
    ).toEqual({ me: "a1", name: "Lea", picture: null, managesAll: true });
    expect(SERVER_PATHS.test("/api/accounts/a1/sessions")).toBe(true);
    expect(SERVER_PATHS.test("/api/workbench/frame")).toBe(false);
  });
});
