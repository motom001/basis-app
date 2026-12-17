import { describe, expect, it } from "vitest";
import { admin, setup } from "./test-fixtures.js";
import { homeHostsKey, instancesKey, settingsKey, userInstanceId } from "./manager.js";

/** Connections of users (#396): a package with `code.instances: user`, like Ablago's calendar. */
describe("instances of users (#396)", () => {
  const code = [
    "code:",
    "  module: code/package.wasm",
    "  actions: true",
    "  instances: user",
    "  settings:",
    "    - { key: address, name: Address, type: address, scope: public, required: true }",
    "    - { key: user, name: User name, type: text }",
    "    - { key: password, name: App password, type: secret }",
  ].join("\n");
  const secrets = {
    seal: (plain: string) => `sealed:${Buffer.from(plain).toString("base64")}`,
    unseal: (sealed: string) => Buffer.from(sealed.slice(7), "base64").toString(),
  };
  const anna = { id: "user-anna", name: "anna@example.org" };
  const ben = { id: "user-ben", name: "ben@example.org" };

  async function installed() {
    const loads: { id: string; instances?: unknown }[][] = [];
    const forgotten: unknown[][] = [];
    const s = Object.assign(
      setup({
        secrets,
        runner: {
          load: async (list: { id: string; instances?: unknown }[]) => {
            loads.push(list);
          },
          useSettings: () => {},
          forget: (...a: unknown[]) => forgotten.push(a),
        } as never,
      }),
      { loads, forgotten },
    );
    s.publish([
      { id: "calendar", version: "1.0.0", code },
      {
        id: "wallbox",
        version: "1.0.0",
        code: [
          "code:",
          "  module: code/package.wasm",
          "  actions: true",
          "  settings:",
          "    - { key: token, name: Token, type: secret }",
        ].join("\n"),
      },
    ]);
    const plan = await s.manager.planInstall([{ id: "calendar" }, { id: "wallbox" }], admin);
    await s.manager.run(plan.id, { rights: true }, admin);
    return s;
  }

  it("has no instance until a user saves; then one of theirs, hidden from the admin's lists", async () => {
    const s = await installed();
    expect(await s.manager.instances("calendar")).toEqual([]);
    expect(await s.manager.userSettings("calendar", anna)).toMatchObject({
      connected: false,
      saved: null,
    });
    const saved = await s.manager.saveUserSettings(
      "calendar",
      { address: "https://cloud.example.org/dav/", user: "anna", password: "demo-pass-1" },
      anna,
    );
    expect(saved).toMatchObject({ connected: true, secretsSet: ["password"] });
    expect(saved.values).not.toHaveProperty("password");
    const id = userInstanceId(anna.id);
    expect(id).toMatch(/^u_[0-9a-f]{16}$/);
    expect(await s.manager.instances("calendar")).toEqual([]);
    expect(await s.manager.connectedUsers("calendar")).toMatchObject([
      { user: anna.id, instance: id },
    ]);
    // The admin's paths never reach a user's instance.
    await expect(s.manager.settings("calendar", id)).rejects.toMatchObject({ status: 404 });
    await expect(s.manager.saveSettings("calendar", {}, admin, id)).rejects.toMatchObject({
      status: 404,
    });
    await expect(s.manager.removeInstance("calendar", id, admin)).rejects.toMatchObject({
      status: 404,
    });
    // Another user sees only their own, empty form.
    expect(await s.manager.userSettings("calendar", ben)).toMatchObject({ connected: false });
    expect(JSON.stringify(await s.store.get(settingsKey("calendar", id)))).not.toContain(
      "demo-pass-1",
    );
    // No user name in the stored instance list beyond the owner id, none in the history.
    const history = JSON.stringify(await s.manager.history("calendar"));
    expect(history).not.toContain("anna");
  });

  it("accepts only https addresses and no IP address in the home network unless the admin allows it", async () => {
    const s = await installed();
    await expect(
      s.manager.saveUserSettings("calendar", { address: "http://cloud.example.org/" }, anna),
    ).rejects.toMatchObject({ status: 422 });
    await expect(
      s.manager.saveUserSettings("calendar", { address: "https://192.168.1.20/" }, anna),
    ).rejects.toMatchObject({ status: 422, details: { fields: { address: expect.any(String) } } });
    expect(await s.store.get(instancesKey("calendar"))).toBeUndefined();
    await s.manager.setHomeHosts("calendar", ["192.168.1.20", " NAS.home.example "], admin);
    expect(await s.manager.homeHosts("calendar")).toEqual(["192.168.1.20", "nas.home.example"]);
    await s.manager.saveUserSettings("calendar", { address: "https://192.168.1.20/" }, anna);
    expect(s.loads.at(-1)?.find((p) => p.id === "calendar")?.instances).toEqual([
      {
        id: userInstanceId(anna.id),
        name: userInstanceId(anna.id),
        user: [{ address: "https://192.168.1.20/", home: true }],
      },
    ]);
    await expect(
      s.manager.setHomeHosts("calendar", ["https://nas.home.example:8443"], admin),
    ).rejects.toMatchObject({ status: 422 });
  });

  it("hands each user's instance with their public address to the runner", async () => {
    const s = await installed();
    await s.manager.saveUserSettings("calendar", { address: "https://caldav.example.org/" }, anna);
    await s.manager.saveUserSettings("calendar", { address: "https://dav.example.net/" }, ben);
    expect(s.loads.at(-1)?.find((p) => p.id === "calendar")?.instances).toEqual([
      expect.objectContaining({ user: [{ address: "https://caldav.example.org/", home: false }] }),
      expect.objectContaining({ user: [{ address: "https://dav.example.net/", home: false }] }),
    ]);
  });

  it("disconnects a user with their settings; removing the package forgets the home hosts", async () => {
    const s = await installed();
    await s.manager.saveUserSettings("calendar", { address: "https://caldav.example.org/" }, anna);
    const id = userInstanceId(anna.id);
    await s.manager.disconnectUser("calendar", anna.id);
    expect(await s.manager.connectedUsers("calendar")).toEqual([]);
    expect(await s.store.get(settingsKey("calendar", id))).toBeUndefined();
    expect(s.forgotten).toEqual([["calendar", id]]);
    await s.manager.disconnectUser("calendar", anna.id);
    await s.manager.setHomeHosts("calendar", ["nas.home.example"], admin);
    const plan = await s.manager.planRemove(["calendar"], admin);
    await s.manager.run(plan.id, { keepData: false }, admin);
    expect(await s.store.get(homeHostsKey("calendar"))).toBeUndefined();
  });

  it("refuses the user paths for a package without instances of users", async () => {
    const s = await installed();
    await expect(s.manager.userSettings("wallbox", anna)).rejects.toMatchObject({ status: 409 });
  });
});
