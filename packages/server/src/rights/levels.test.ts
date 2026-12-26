import { beforeEach, describe, expect, it } from "vitest";
import { Accounts, type Actor } from "../accounts/accounts.js";
import { NotFresh } from "../errors.js";
import { AuditLog } from "../log/audit.js";
import { memoryStore } from "../store/memory.js";
import type { Account, Store } from "../store/types.js";
import { type Level, Rights, type RightsColumn } from "./rights.js";

const system: Actor = { account: null, via: "system", viaId: null };

const T = (name: string, kind: "read" | "write", more = {}) => ({
  name,
  kind,
  title: { en: name, de: name },
  ...more,
});
const G1: RightsColumn = { kind: "connection", id: "g1" };

describe.each([false, true])("levels and a fresh sign-in (moved: %s)", (moved) => {
  let store: Store, rights: Rights, stale: Actor, fresh: Actor, lea: Account;
  const set = (actor: Actor, column: RightsColumn, row: string, level: Level | null) =>
    rights.setMany(actor, [{ column, row, level }]);

  beforeEach(async () => {
    store = memoryStore();
    const log = new AuditLog(store, Date.now);
    rights = new Rights(store, log, Date.now, {
      connectionDefault: "read",
      tools: [
        T("d.a.list", "read"),
        T("d.a.change", "write"),
        T("d.b.scan", "read", { assistant: "none" }),
      ],
      groups: [{ name: "gone", title: { en: "Gone", de: "Weg" } }],
    });
    const accounts = new Accounts(store, log, Date.now);
    const ada = await accounts.create(system, {
      email: "ada@example.org",
      name: "Ada",
      role: "admin",
    });
    lea = await accounts.create(system, { email: "lea@example.org", name: "Lea" });
    stale = { account: ada, via: "session", viaId: "s" };
    fresh = { ...stale, fresh: true };
    if (moved) await rights.moveToTable({ connections: ["g1"], keys: ["k1"] });
  });

  it("asks for one wherever more is allowed than before", async () => {
    await set(stale, G1, "d", "none");
    await expect(set(stale, G1, "d", "read")).rejects.toBeInstanceOf(NotFresh);
    await expect(set(stale, G1, "d", null)).rejects.toBeInstanceOf(NotFresh);
    await expect(set(stale, G1, "d.b.scan", "read")).rejects.toBeInstanceOf(NotFresh);
    await expect(set(stale, G1, "gone", "confirm")).rejects.toBeInstanceOf(NotFresh);
    await set(stale, { kind: "key", id: "k1" }, "d", "read");
    await expect(set(stale, { kind: "key", id: "k1" }, "d", null)).rejects.toBeInstanceOf(NotFresh);
    await set(stale, { kind: "connection-default" }, "d", "none");
    await expect(set(stale, { kind: "connection-default" }, "d", null)).rejects.toBeInstanceOf(
      NotFresh,
    );
    await expect(set(stale, { kind: "person", id: lea.id }, "d", "write")).rejects.toBeInstanceOf(
      NotFresh,
    );
    await expect(set(stale, { kind: "role", id: "person" }, "d", "write")).rejects.toBeInstanceOf(
      NotFresh,
    );
    await set(fresh, G1, "d", "read");
    await set(stale, G1, "d", "none");
  });

  it("writes nothing when one change of several is refused", async () => {
    const before = await rights.column(fresh, G1);
    await expect(
      rights.setMany(stale, [
        { column: G1, row: "d.a", level: "none" },
        { column: G1, row: "d.b.scan", level: "read" },
      ]),
    ).rejects.toBeInstanceOf(NotFresh);
    expect(await rights.column(fresh, G1)).toEqual(before);
  });
});
