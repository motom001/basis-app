import { describe, expect, it } from "vitest";
import { demoAreaList } from "../demo/demo.js";
import { memoryStore, type AppInfo, type Rights } from "../ports.js";
import { createWorkbenchServer, type FrameAnswer } from "./handler.js";

const rights: Rights = {
  async managedAreas(request) {
    const areas = request.headers.get("x-areas");
    if (areas === null) return false;
    return areas === "all" ? null : areas.split(",").filter(Boolean);
  },
};

const app: AppInfo = {
  name: "Demo",
  version: "1.2.0",
  manualUrl: "https://manual.demo.invalid/{version}/admin/",
  manualOffline: "/help/admin/",
  sponsorUrl: "javascript:alert(1)",
};

const call = (
  server: ReturnType<typeof createWorkbenchServer>,
  method: string,
  path: string,
  areas: string,
  body?: unknown,
) =>
  server.handle(
    new Request(`http://demo.invalid${path}`, {
      method,
      headers: { "x-areas": areas, "content-type": "application/json" },
      ...(body === undefined ? {} : { body: JSON.stringify(body) }),
    }),
  );

describe("help online or offline", () => {
  it("sends the help in the frame, offline by default when the app ships a manual", async () => {
    const server = createWorkbenchServer({
      areas: demoAreaList(),
      rights,
      app,
      store: memoryStore(),
    });
    const response = await call(server, "GET", "/api/workbench/frame", "log");
    const answer = (await response?.json()) as FrameAnswer;
    expect(answer.help).toEqual({
      mode: "offline",
      version: "1.2.0",
      online: "https://manual.demo.invalid/{version}/admin/",
      offline: "/help/admin/",
    });
  });

  it("has no help without app info", async () => {
    const server = createWorkbenchServer({ areas: demoAreaList(), rights });
    const answer = (await (
      await call(server, "GET", "/api/workbench/frame", "all")
    )?.json()) as FrameAnswer;
    expect(answer.help).toBeNull();
  });

  it("lets only full admins switch, and only to online or offline", async () => {
    const store = memoryStore();
    const server = createWorkbenchServer({ areas: demoAreaList(), rights, app, store });
    expect(
      (await call(server, "PUT", "/api/workbench/help", "log", { mode: "online" }))?.status,
    ).toBe(403);
    expect((await call(server, "PUT", "/api/workbench/help", "all", { mode: "web" }))?.status).toBe(
      422,
    );
    const response = await call(server, "PUT", "/api/workbench/help", "all", { mode: "online" });
    expect(response?.status).toBe(200);
    expect(((await response?.json()) as { mode: string }).mode).toBe("online");
    expect(await store.get("workbench.help")).toEqual({ mode: "online" });
  });
});
