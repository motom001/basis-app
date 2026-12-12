import { describe, expect, it } from "vitest";
import { demoAreaList } from "../demo/demo.js";
import { memoryStore, type Rights } from "../ports.js";
import type { ViewAnswer } from "../customise.js";
import { createWorkbenchServer } from "./handler.js";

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

const server = createWorkbenchServer({
  areas: demoAreaList(),
  rights,
  store: memoryStore(),
  defaultLevel: "household",
  setUp: { rooms: async () => true, log: async () => false },
});

const call = async (method: string, areas: string, name: string, body?: unknown) => {
  const answer = await server.handle(
    new Request("http://demo.invalid/api/workbench/view", {
      method,
      headers: { "x-areas": areas, "x-name": name, "content-type": "application/json" },
      ...(body === undefined ? {} : { body: JSON.stringify(body) }),
    }),
  );
  if (!answer) throw new Error("not handled");
  return answer;
};

describe("view on the server", () => {
  it("starts with the app's default level and says which areas are set up", async () => {
    const view = (await (await call("GET", "all", "Sam")).json()) as ViewAnswer;
    expect(view).toEqual({
      installation: { level: "household", on: [], off: [] },
      configured: false,
      own: { on: [] },
      setUp: ["rooms"],
      mayChangeAll: true,
    });
    const limited = (await (await call("GET", "log", "Dana")).json()) as ViewAnswer;
    expect(limited.setUp).toEqual([]);
    expect(limited.mayChangeAll).toBe(false);
  });

  it("lets only full admins change the view for everyone", async () => {
    const refused = await call("PUT", "log", "Dana", {
      installation: { level: "start", on: [], off: [] },
    });
    expect(refused.status).toBe(403);
    const saved = (await (
      await call("PUT", "all", "Sam", { installation: { level: "start", on: ["log"], off: [] } })
    ).json()) as ViewAnswer;
    expect(saved.configured).toBe(true);
    expect(saved.installation).toEqual({ level: "start", on: ["log"], off: [] });
    expect((await call("PUT", "all", "Sam", { installation: { level: "x" } })).status).toBe(422);
  });

  it("keeps each person's own view apart", async () => {
    await call("PUT", "log", "Dana", { own: { on: ["tours"], level: "business" } });
    const dana = (await (await call("GET", "log", "Dana")).json()) as ViewAnswer;
    const sam = (await (await call("GET", "all", "Sam")).json()) as ViewAnswer;
    expect(dana.own).toEqual({ on: ["tours"], level: "business" });
    expect(sam.own).toEqual({ on: [] });
    await call("PUT", "log", "Dana", { own: { on: [] } });
    expect(((await (await call("GET", "log", "Dana")).json()) as ViewAnswer).own).toEqual({
      on: [],
    });
  });

  it("refuses other methods", async () => {
    expect((await call("POST", "all", "Sam", {})).status).toBe(405);
  });
});
