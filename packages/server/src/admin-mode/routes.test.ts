import type { Actor } from "../accounts/accounts.js";
import { AuditLog } from "../log/audit.js";
import { memoryStore } from "../store/memory.js";
import type { Account, Store } from "../store/types.js";
import { AdminMode } from "./admin-mode.js";
import { adminModeRoutes } from "./routes.js";

const T0 = Date.UTC(2026, 2, 2, 9, 0);

describe("admin mode routes", () => {
  let now: number;
  let store: Store;
  let sam: Account;
  let alex: Account;
  let fresh: boolean;
  let who: Account | null;
  let handle: (r: Request) => Promise<Response | undefined>;

  beforeEach(async () => {
    now = T0;
    store = memoryStore({ clock: () => now });
    const mode = new AdminMode({
      short: store.short,
      accounts: store.accounts,
      log: new AuditLog(store, () => now),
      clock: () => now,
    });
    const make = (email: string, name: string) =>
      store.accounts.create(
        { id: email, email, name, role: "admin", locked: false, locale: null },
        now,
      );
    sam = await make("sam@example.org", "Sam");
    alex = await make("alex@example.org", "Alex");
    fresh = false;
    who = sam;
    handle = adminModeRoutes(mode, {
      authenticate: async (): Promise<Actor | null> =>
        who && { account: who, via: "session", viaId: who.id, fresh },
      app: "Ablago",
      timeZone: "UTC",
      returnTo: () => "/workbench",
    });
  });

  const call = async (method: string, path: string, lang = "en") => {
    const r = await handle(
      new Request(`https://example.org${path}`, {
        method,
        headers: { "accept-language": lang },
      }),
    );
    return { status: r?.status, body: r ? ((await r.json()) as Record<string, unknown>) : null };
  };

  it("ignores other paths and wrong methods", async () => {
    expect(await handle(new Request("https://example.org/api/other"))).toBeUndefined();
    expect((await handle(new Request("https://example.org/api/admin-mode/on")))?.status).toBe(405);
  });

  it("asks for a sign-in, then a fresh one", async () => {
    who = null;
    expect((await call("GET", "/api/admin-mode")).status).toBe(401);
    who = sam;
    const status = await call("GET", "/api/admin-mode", "de");
    expect(status.body).toMatchObject({ may: true, on: false, action: "Ablago verwalten" });
    const refused = await call("POST", "/api/admin-mode/on", "de");
    expect(refused).toMatchObject({
      status: 403,
      body: {
        error: "notFresh",
        message: "Bitte melde dich erneut an, um Ablago zu verwalten.",
        fresh: "/signin/fresh?next=%2Fworkbench",
      },
    });
  });

  it("switches on and off, with the quiet line and who else is administering", async () => {
    fresh = true;
    who = alex;
    await call("POST", "/api/admin-mode/on");
    now += 60_000;
    who = sam;
    const on = await call("POST", "/api/admin-mode/on", "de");
    expect(on.body).toMatchObject({
      on: true,
      line: "Verwaltung · noch 15 Min.",
      othersText: "Gerade auch im Verwaltungsmodus: Alex (seit 09:00)",
      action: "Verwaltung beenden",
    });
    const off = await call("POST", "/api/admin-mode/off");
    expect(off.body).toMatchObject({ on: false, line: null, others: [] });
  });
});
