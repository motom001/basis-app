import { describe, expect, it } from "vitest";
import { createAreaList } from "../areas.js";
import { newerVersionCounter } from "../versions/server.js";
import { workbenchCounts } from "./counts.js";

const list = createAreaList({
  areas: [
    { path: "packages", group: "build", counter: "packages" },
    { path: "connections", group: "build", counter: "todo" },
    { path: "versions", group: "maintenance", counter: "versions" },
  ],
  overviewCount: { counter: "found", area: "packages" },
});

describe("workbench counts", () => {
  it("gives amounts, things to do and hints; nothing to do and nothing new give no count", async () => {
    const counts = await workbenchCounts(
      list,
      {
        packages: async () => 4,
        todo: async () => ({ todo: 0 }),
        versions: async () => ({ hint: true }),
        found: async () => ({ todo: 2 }),
      },
      null,
    );
    expect(counts).toEqual({
      packages: 4,
      connections: null,
      versions: { hint: true },
      overview: { todo: 2 },
    });
  });

  it("counts the overview only for people who may open its area", async () => {
    const counters = { found: async () => ({ todo: 2 }), versions: async () => ({ hint: false }) };
    expect(await workbenchCounts(list, counters, ["versions"])).toEqual({ versions: null });
    expect((await workbenchCounts(list, counters, ["packages"])).overview).toEqual({ todo: 2 });
  });

  it("shows a dot beside Versions only while a newer version is out", async () => {
    expect(await newerVersionCounter("1.2.0", async () => "1.3.0")()).toEqual({ hint: true });
    expect(await newerVersionCounter("1.2.0", async () => "1.2.0")()).toEqual({ hint: false });
    expect(await newerVersionCounter("1.2.0", async () => null)()).toEqual({ hint: false });
  });
});
