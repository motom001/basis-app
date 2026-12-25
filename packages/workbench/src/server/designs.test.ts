import { describe, expect, it } from "vitest";
import { demoAreaList } from "../demo/demo.js";
import { memoryStore, type Rights } from "../ports.js";
import type { Design } from "../designs.js";
import { createWorkbenchServer } from "./handler.js";

/** "x-areas": areas or "all"; "x-person": the signed-in person. */
const rights: Rights = {
  async managedAreas(request) {
    const areas = request.headers.get("x-areas");
    if (areas === null) return false;
    return areas === "all" ? null : areas.split(",").filter(Boolean);
  },
  async actor(request) {
    return request.headers.get("x-person") ?? "unknown";
  },
  async person(request) {
    return request.headers.get("x-person");
  },
};

const setup = () => {
  const store = memoryStore();
  const server = createWorkbenchServer({ areas: demoAreaList(), rights, store });
  const call = async (
    method: string,
    path: string,
    {
      areas = "designs",
      person = "sam",
      body,
    }: { areas?: string | null; person?: string | null; body?: unknown } = {},
  ) => {
    const headers: Record<string, string> = {};
    if (areas !== null) headers["x-areas"] = areas;
    if (person !== null) headers["x-person"] = person;
    const init: RequestInit = { method, headers };
    if (body instanceof Uint8Array) init.body = body as Uint8Array<ArrayBuffer>;
    else if (body !== undefined) {
      headers["content-type"] = "application/json";
      init.body = JSON.stringify(body);
    }
    const response = (await server.handle(
      new Request(`http://demo.invalid${path}`, init),
    )) as Response;
    const isJson = response.headers.get("content-type")?.startsWith("application/json") === true;
    const text = isJson ? await response.text() : "";
    return { status: response.status, body: text ? (JSON.parse(text) as unknown) : null, response };
  };
  return { call, store };
};

const forest = {
  name: "Forest",
  base: "light",
  primary: "#2B7656",
  secondary: "#1F4E79",
  css: "",
  wordmark: "Demo house",
};
const png = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 1, 2, 3]);

describe("designs on the server", () => {
  it("starts with the four built-in designs, automatic as the default", async () => {
    const { call } = setup();
    const { body } = await call("GET", "/api/workbench/designs");
    const list = body as { designs: Design[]; standard: string };
    expect(list.designs.map((d) => d.id)).toEqual(["automatic", "light", "dark", "contrast"]);
    expect(list.standard).toBe("automatic");
  });

  it("is only for people with the area designs", async () => {
    const { call } = setup();
    expect((await call("GET", "/api/workbench/designs", { areas: "log" })).status).toBe(403);
    expect(
      (await call("POST", "/api/workbench/designs", { areas: null, body: forest })).status,
    ).toBe(401);
  });

  it("creates, changes, refuses bad input and names taken", async () => {
    const { call } = setup();
    const created = await call("POST", "/api/workbench/designs", { body: forest });
    expect(created.status).toBe(201);
    const id = (created.body as Design).id;
    expect(
      (await call("POST", "/api/workbench/designs", { body: { ...forest, name: "forest" } }))
        .status,
    ).toBe(409);
    const bad = await call("PUT", `/api/workbench/designs/${id}`, {
      body: { ...forest, primary: "green" },
    });
    expect(bad.status).toBe(422);
    expect((bad.body as { problems: string[] }).problems).toEqual(["primary-invalid"]);
    const changed = await call("PUT", `/api/workbench/designs/${id}`, {
      body: { ...forest, base: "dark" },
    });
    expect((changed.body as Design).base).toBe("dark");
    // A built-in design keeps working without a name.
    expect(
      (await call("PUT", "/api/workbench/designs/light", { body: { ...forest, name: "" } })).status,
    ).toBe(200);
  });

  it("sets the default, which cannot be deleted", async () => {
    const { call } = setup();
    const id = ((await call("POST", "/api/workbench/designs", { body: forest })).body as Design).id;
    expect(
      ((await call("PUT", `/api/workbench/designs/${id}/default`)).body as { standard: string })
        .standard,
    ).toBe(id);
    expect((await call("DELETE", `/api/workbench/designs/${id}`)).status).toBe(409);
    expect((await call("DELETE", "/api/workbench/designs/dark")).status).toBe(204);
    expect((await call("DELETE", "/api/workbench/designs/dark")).status).toBe(404);
  });

  it("keeps logos; before sign-in only the default design's", async () => {
    const { call, store } = setup();
    expect(
      (
        await call("PUT", "/api/workbench/designs/dark/logo", {
          body: new TextEncoder().encode("<svg onload=x>"),
        })
      ).status,
    ).toBe(422);
    const set = await call("PUT", "/api/workbench/designs/dark/logo", { body: png });
    const logo = (set.body as Design).logo;
    expect(logo).toMatchObject({ mime: "image/png", size: png.length });
    const own = await call("GET", "/api/look/logo/dark", { areas: null });
    expect(own.response.headers.get("content-type")).toBe("image/png");
    expect((await call("GET", "/api/look/logo/dark", { areas: null, person: null })).status).toBe(
      404,
    );
    expect((await call("GET", "/api/look/logo/automatic", { areas: null })).status).toBe(404);
    await call("DELETE", "/api/workbench/designs/dark/logo");
    expect(await store.get(`workbench.designs.logo:${logo?.sha256 ?? ""}`)).toBeNull();
  });

  it("gives every page its look, and each person their own choice", async () => {
    const { call } = setup();
    const anonymous = await call("GET", "/api/look", { areas: null, person: null });
    expect(anonymous.body).toMatchObject({
      design: { id: "automatic" },
      standard: "automatic",
      brand: { wordmark: null, logo: null },
    });
    expect(anonymous.body).not.toHaveProperty("choices");
    expect(
      (await call("PUT", "/api/look", { areas: null, person: null, body: { id: "dark" } })).status,
    ).toBe(401);
    expect((await call("PUT", "/api/look", { areas: null, body: { id: "pink" } })).status).toBe(
      422,
    );
    const chosen = await call("PUT", "/api/look", { areas: null, body: { id: "dark" } });
    expect(chosen.body).toMatchObject({ design: { id: "dark" }, mine: "dark" });
    expect((chosen.body as { choices: unknown[] }).choices).toHaveLength(4);
    // Another person still sees the default.
    expect((await call("GET", "/api/look", { areas: null, person: "alex" })).body).toMatchObject({
      design: { id: "automatic" },
      mine: null,
    });
    // A removed design falls back to the default.
    await call("DELETE", "/api/workbench/designs/dark");
    expect((await call("GET", "/api/look", { areas: null })).body).toMatchObject({
      design: { id: "automatic" },
      mine: null,
    });
  });
});

describe("the app's own look (#356)", () => {
  const mark = (colour: string) =>
    `<svg xmlns="http://www.w3.org/2000/svg"><style>.a { fill: ${colour}; }</style><rect class="a"/></svg>`;
  const start = (store = memoryStore(), logo: string | undefined = mark("green")) => {
    const server = createWorkbenchServer({
      areas: demoAreaList(),
      rights,
      store,
      brand: { primary: "#2f6f4f", ...(logo ? { logo } : {}) },
    });
    const call = (method: string, path: string, body?: unknown) =>
      server.handle(
        new Request(`http://demo.invalid${path}`, {
          method,
          headers: { "x-areas": "all", "x-person": "sam" },
          ...(body ? { body: JSON.stringify(body) } : {}),
        }),
      ) as Promise<Response>;
    const designs = async () =>
      ((await (await call("GET", "/api/workbench/designs")).json()) as { designs: Design[] })
        .designs;
    return { call, designs, store };
  };

  it("fills every built-in design, and its mark is served before sign-in", async () => {
    const { designs, call } = start();
    for (const design of await designs())
      expect(design).toMatchObject({
        primary: "#2F6F4F",
        secondary: expect.stringMatching(/^#/u),
        logo: { mime: "image/svg+xml", app: true },
      });
    const look = (await (await call("GET", "/api/look")).json()) as { brand: { logo: string } };
    const response = await call("GET", look.brand.logo);
    expect(await response.text()).toBe(mark("green"));
    expect(response.headers.get("content-security-policy")).toContain("sandbox");
  });

  it("follows an update of the app, also in designs somebody changed", async () => {
    const { store, call } = start();
    await call("POST", "/api/workbench/designs", forest);
    const later = start(store, mark("blue"));
    const all = await later.designs();
    expect(all).toHaveLength(5);
    const own = all[4] as Design;
    expect(await (await later.call("GET", `/api/look/logo/${own.id}`)).text()).toBe(mark("blue"));
    await later.call("DELETE", `/api/workbench/designs/${own.id}/logo`);
    expect((await later.designs())[4]?.logo).toBeNull();
  });

  it("refuses a wrong colour or mark at the start", () => {
    expect(() => start(memoryStore(), "no picture")).toThrow(/logo-type/u);
    expect(() =>
      createWorkbenchServer({ areas: demoAreaList(), rights, brand: { primary: "green" } }),
    ).toThrow(/green/u);
  });
});
