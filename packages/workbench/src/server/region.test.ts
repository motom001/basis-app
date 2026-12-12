import { describe, expect, it } from "vitest";
import { demoAreaList } from "../demo/demo.js";
import { memoryStore, type Rights } from "../ports.js";
import { DEFAULT_REGION, type Region } from "../region.js";
import { createWorkbenchServer } from "./handler.js";
import type { RegionAnswer } from "./region.js";

const rights: Rights = {
  async managedAreas(request) {
    const areas = request.headers.get("x-areas");
    if (areas === null) return false;
    return areas === "all" ? null : areas.split(",").filter(Boolean);
  },
};

const setup = () => {
  const server = createWorkbenchServer({ areas: demoAreaList(), rights, store: memoryStore() });
  const call = async (
    method: string,
    path: string,
    areas: string | null = "region",
    body?: unknown,
  ) => {
    const headers: Record<string, string> = { "content-type": "application/json" };
    if (areas !== null) headers["x-areas"] = areas;
    const response = (await server.handle(
      new Request(`http://demo.invalid${path}`, {
        method,
        headers,
        ...(body === undefined ? {} : { body: JSON.stringify(body) }),
      }),
    )) as Response;
    return { status: response.status, body: (await response.json()) as unknown };
  };
  return { server, call };
};

const saxony: Region = {
  ...DEFAULT_REGION,
  state: "SN",
  timeZone: "Europe/Vienna",
  formats: { ...DEFAULT_REGION.formats, date: "yyyy-mm-dd" },
};

describe("region on the server", () => {
  it("answers the region with countries, states and time zones in the language", async () => {
    const { call } = setup();
    const { body } = await call("GET", "/api/workbench/region?lang=en");
    const answer = body as RegionAnswer;
    expect(answer.region).toEqual(DEFAULT_REGION);
    expect(answer.countries).toEqual({ DE: "Germany" });
    expect(answer.states.BY).toBe("Bavaria");
    expect(answer.timeZones[0]).toBe("Europe/Berlin");
    expect(answer.holidays).toEqual([]);
  });

  it("saves a region and lists its holidays; only with the area region", async () => {
    const { call, server } = setup();
    expect((await call("PUT", "/api/workbench/region", "log", saxony)).status).toBe(403);
    const { status, body } = await call("PUT", "/api/workbench/region?lang=de", "region", saxony);
    expect(status).toBe(200);
    const answer = body as RegionAnswer;
    expect(answer.region).toEqual(saxony);
    expect(answer.holidays.some((h) => h.name === "Buß- und Bettag")).toBe(true);
    expect(await server.region()).toEqual(saxony);
  });

  it("refuses what does not fit, naming every problem", async () => {
    const { call } = setup();
    const { status, body } = await call("PUT", "/api/workbench/region", "region", {
      country: "FR",
      state: "SN",
      timeZone: "Mars/Base",
      formats: { currency: "euro", callingCode: "+49", workingDays: [] },
    });
    expect(status).toBe(422);
    expect((body as { problems: string[] }).problems).toEqual([
      "country-unknown",
      "state-unknown",
      "time-zone-unknown",
      "currency-invalid",
      "calling-code-invalid",
      "no-working-days",
    ]);
  });

  it("gives every page the region, without sign-in", async () => {
    const { call } = setup();
    await call("PUT", "/api/workbench/region", "region", saxony);
    expect((await call("GET", "/api/look/region", null)).body).toEqual(saxony);
  });
});
