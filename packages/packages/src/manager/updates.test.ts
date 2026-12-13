import { describe, expect, it } from "vitest";
import { PackageUpdates } from "./updates.js";
import { admin, APP, OFFICIAL, setup } from "./test-fixtures.js";

describe("updates", () => {
  const withUpdates = (s: ReturnType<typeof setup>) =>
    new PackageUpdates({
      manager: s.manager,
      catalogues: s.catalogues,
      store: s.store,
      logger: s.logger,
      app: { ...APP, version: "0.3.0" },
      now: () => Date.parse("2026-12-12T10:00:00Z"),
    });

  it("finds new versions, plans them in one preview and updates all; one failure does not stop the rest", async () => {
    const s = setup({ failKind: "pond" });
    s.publish([
      { id: "herbs", version: "1.0.0" },
      { id: "garden", version: "1.0.0", deps: { herbs: "^1.0.0" } },
      { id: "pond", version: "1.0.0" },
    ]);
    await s.manager.run(
      (await s.manager.planInstall([{ id: "garden" }, { id: "pond" }], admin)).id,
      {},
      admin,
    );
    s.publish([
      { id: "herbs", version: "1.1.0" },
      { id: "garden", version: "1.1.0", deps: { herbs: "^1.1.0" } },
      { id: "pond", version: "1.1.0", plants: ["lotus"] },
      { id: "pond", version: "2.0.0", app: ">=9.0.0" },
    ]);
    const u = withUpdates(s);
    const found = await u.search();
    expect(found.updates.map((x) => `${x.id} ${x.installed}>${x.available}`)).toEqual([
      "garden 1.0.0>1.1.0",
      "herbs 1.0.0>1.1.0",
      "pond 1.0.0>1.1.0",
    ]);
    const plan = await u.planAll(admin);
    expect(plan.problems).toEqual([]);
    expect(plan.items.map((i) => i.id)).toEqual(["herbs", "garden", "pond"]);
    const r = await s.manager.run(plan.id, {}, admin);
    expect(r.packages.map((p) => [p.id, p.ok])).toEqual([
      ["herbs", true],
      ["garden", true],
      ["pond", false],
    ]);
    expect((await s.manager.installed()).map((p) => `${p.id} ${p.version}`)).toEqual([
      "garden 1.1.0",
      "herbs 1.1.0",
      "pond 1.0.0",
    ]);
  });

  it("names the newer versions in catalogues just fetched, without the search (newerIn)", async () => {
    const s = setup();
    s.publish([{ id: "herbs", version: "1.0.0" }]);
    await s.manager.run((await s.manager.planInstall([{ id: "herbs" }], admin)).id, {}, admin);
    s.publish([
      { id: "herbs", version: "1.1.0" },
      { id: "herbs", version: "9.0.0", app: ">=999.0.0" },
    ]);
    const { catalogues } = await s.catalogues.fetchAll(true);
    expect(
      (await s.manager.newerIn(catalogues)).map((x) => `${x.id} ${x.installed}>${x.available}`),
    ).toEqual(["herbs 1.0.0>1.1.0"]);
  });

  it("never offers a version pinned without an update path", async () => {
    const s = setup();
    s.publish([{ id: "herbs", version: "1.0.0" }]);
    await s.manager.run((await s.manager.planInstall([{ id: "herbs" }], admin)).id, {}, admin);
    s.publish([{ id: "herbs", version: "2.0.0" }]);
    const k = JSON.parse(Buffer.from(s.web.files[OFFICIAL] as Uint8Array).toString());
    k.no_update = ["herbs-v2.0.0"];
    s.republish(k);
    const found = await withUpdates(s).search();
    expect(found.errors).toEqual([]);
    expect(found.updates).toEqual([]);
  });

  it("checks daily only when switched on, and only leaves a notice", async () => {
    const s = setup();
    s.publish([{ id: "herbs", version: "1.0.0" }]);
    await s.manager.run((await s.manager.planInstall([{ id: "herbs" }], admin)).id, {}, admin);
    s.publish([{ id: "herbs", version: "1.1.0" }]);
    const u = withUpdates(s);
    expect(await u.settings()).toEqual({ daily: false });
    expect(await u.dailyCheck()).toBeNull();
    expect(await u.notice()).toBeNull();
    await u.setDaily(true, admin);
    expect((await u.dailyCheck())!.updates).toHaveLength(1);
    expect((await u.notice())!.updates[0]).toMatchObject({ id: "herbs", available: "1.1.0" });
    expect((await s.manager.installed())[0]!.version).toBe("1.0.0");
    await u.setDaily(false, admin);
    expect(await u.notice()).toBeNull();
    const stop = u.startDaily(60_000);
    stop();
  });
});
