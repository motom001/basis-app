import { describe, expect, it } from "vitest";
import type { Actor, PackageSettings } from "@basis-app/packages";
import { accountPackagesRoutes, type AccountPackagesOptions } from "./packages-server.js";

class PackageError extends Error {
  constructor(
    readonly status: number,
    message: string,
    readonly details?: Record<string, unknown>,
  ) {
    super(message);
    this.name = "PackageError";
  }
}

const sam = { id: "demo-sam", name: "Sam Demo" };
const empty: PackageSettings = {
  fields: [{ key: "address", type: "address", name: "Address", scope: "public" }],
  values: {},
  secretsSet: [],
  saved: null,
  by: null,
  pins: {},
};

function setup(extra: Partial<AccountPackagesOptions> = {}) {
  const calls: string[] = [];
  const mine = new Map<string, Record<string, unknown>>();
  const options: AccountPackagesOptions = {
    actor: async () => sam,
    manager: {
      installed: async () =>
        [
          {
            id: "calendar",
            name: "Calendar",
            de: { name: "Kalender", description: "" },
            code: { instances: "user" },
          },
          { id: "weather", name: "Weather", code: {} },
        ] as never,
      userSettings: async (id: string, user: Actor) => {
        const v = mine.get(`${id}:${user.id}`);
        return { ...empty, values: (v ?? {}) as PackageSettings["values"], connected: !!v };
      },
      saveUserSettings: async (
        id: string,
        values: Readonly<Record<string, unknown>>,
        user: Actor,
      ) => {
        if (String(values["address"]).startsWith("http:"))
          throw new PackageError(422, "Only https", { fields: { address: "Only https" } });
        calls.push(`save ${id} ${user.id}`);
        mine.set(`${id}:${user.id}`, { ...values });
        return { ...empty, values: values as PackageSettings["values"], connected: true };
      },
      disconnectUser: async (id: string, user: string) => {
        calls.push(`disconnect ${id} ${user}`);
        mine.delete(`${id}:${user}`);
      },
    },
    saved: (id, user) => calls.push(`saved ${id} ${user.id}`),
    disconnected: (id, user) => calls.push(`disconnected ${id} ${user.id}`),
    ...extra,
  };
  const routes = accountPackagesRoutes(options);
  const ask = (path: string, init?: RequestInit) =>
    routes.handle(new Request(`http://app.example${path}`, init));
  return { ask, calls };
}

const put = (values: unknown): RequestInit => ({
  method: "PUT",
  headers: { "content-type": "application/json" },
  body: JSON.stringify({ values }),
});

describe("account packages (#396)", () => {
  it("lists only packages of users, connects with the first save and disconnects", async () => {
    const { ask, calls } = setup();
    expect(await ask("/api/other")).toBeNull();
    const list = (await (await ask("/api/account/packages"))!.json()) as {
      id: string;
      connected: boolean;
    }[];
    expect(list.map((p) => [p.id, p.connected])).toEqual([["calendar", false]]);

    const saved = await ask(
      "/api/account/packages/calendar",
      put({ address: "https://cal.example" }),
    );
    expect(saved!.status).toBe(200);
    expect(((await saved!.json()) as { connected: boolean }).connected).toBe(true);

    const gone = await ask("/api/account/packages/calendar", { method: "DELETE" });
    expect(((await gone!.json()) as { connected: boolean }).connected).toBe(false);
    expect(calls).toEqual([
      "save calendar demo-sam",
      "saved calendar demo-sam",
      "disconnect calendar demo-sam",
      "disconnected calendar demo-sam",
    ]);
  });

  it("passes the problem of a field on and refuses what is not allowed", async () => {
    const { ask } = setup({ mayUse: (id) => id !== "calendar" });
    expect(await (await ask("/api/account/packages"))!.json()).toEqual([]);
    expect((await ask("/api/account/packages/calendar", put({})))!.status).toBe(403);

    const open = setup();
    const refused = await open.ask(
      "/api/account/packages/calendar",
      put({ address: "http://cal.example" }),
    );
    expect(refused!.status).toBe(422);
    expect(await refused!.json()).toEqual({
      error: "Only https",
      details: { fields: { address: "Only https" } },
    });
    expect((await open.ask("/api/account/packages/calendar", put([])))!.status).toBe(422);
    expect((await open.ask("/api/account/packages/Bad Id", put({})))!.status).toBe(404);
    expect((await open.ask("/api/account/packages", { method: "POST" }))!.status).toBe(405);
  });
});
