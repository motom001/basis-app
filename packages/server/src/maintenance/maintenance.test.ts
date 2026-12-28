// From Ablago (motom001/dms), server/test/wartung.test.ts and server/test/wartungsmodus-ruhe.test.ts.
import {
  type Actor,
  DEFAULT_RETRY_AFTER_SECONDS,
  Maintenance,
  MaintenanceError,
  type MaintenanceOptions,
  SETTINGS_KEY,
  maintenanceResponse,
  memorySettings,
} from "./maintenance.js";
import { maintenanceRoutes } from "./routes.js";
import { maintenanceSessions } from "./sessions.js";
import { texts } from "./texts.js";
import { Accounts } from "../accounts/accounts.js";
import type { Handler, RequestInfo } from "../http/node.js";
import { sessionOf } from "../pages/routes.js";
import { cookieName } from "../pages/respond.js";
import { AuditLog } from "../log/audit.js";
import { Sessions } from "../signin/sessions.js";
import { memoryStore } from "../store/memory.js";

/** Made-up people only. */
const admin: Actor = { id: "a1", email: "sam@example.org", role: "admin" };
const member: Actor = { id: "m1", email: "kim@example.org", role: "member" };

function setup(extra: Partial<MaintenanceOptions> = {}) {
  let now = Date.parse("2026-10-29T10:00:00Z");
  const clock = {
    set: (iso: string) => {
      now = Date.parse(iso);
    },
    now: () => now,
  };
  // Three sessions: the admin's and two devices of the member.
  let sessions = ["s-admin", "s-phone", "s-laptop"];
  const endOtherSessions = vi.fn(async (except: string | null) => {
    const before = sessions.length;
    sessions = sessions.filter((s) => s === except);
    return before - sessions.length;
  });
  const events: { action: string; actor?: string | null; details?: Record<string, unknown> }[] = [];
  const settings = memorySettings();
  const options: MaintenanceOptions = {
    settings,
    endOtherSessions,
    clock: clock.now,
    log: { record: (e) => void events.push(e) },
    appName: "Demo",
    timeZone: "UTC",
    ...extra,
  };
  const maintenance = new Maintenance(options);
  return {
    maintenance,
    options,
    settings,
    clock,
    events,
    endOtherSessions,
    sessions: () => sessions,
  };
}

describe("maintenance mode (#36)", () => {
  it("announces, becomes active after the lead time and then ends all other sessions", async () => {
    const { maintenance, clock, events, sessions } = setup();
    await maintenance.load();
    await maintenance.switchOn({ text: "Restore", end: "2026-10-29T12:00:00Z" }, admin, "s-admin");
    expect(maintenance.state.stage).toBe("announced");
    expect(maintenance.status()).toEqual({
      state: "running",
      version: null,
      maintenance: "announced",
      start: "2026-10-29T10:30:00.000Z",
      end: "2026-10-29T12:00:00.000Z",
      text: "Restore",
      secondsUntilStart: 1800,
    });
    expect(sessions()).toHaveLength(3);
    // Announced: working and the API go on.
    expect(maintenance.checkRequest("/api/v1/items", member)).toBeUndefined();

    clock.set("2026-10-29T10:29:00Z");
    await maintenance.check();
    expect(maintenance.status().secondsUntilStart).toBe(60);
    expect(maintenance.state.stage).toBe("announced");

    clock.set("2026-10-29T10:30:00Z");
    await maintenance.check();
    expect(maintenance.state.stage).toBe("active");
    expect(maintenance.status().secondsUntilStart).toBeNull();
    expect(sessions()).toEqual(["s-admin"]);
    expect(events.map((e) => e.action)).toEqual(["maintenance.announced", "maintenance.active"]);
    expect(events[1]?.details).toMatchObject({ reason: "start reached", sessionsEnded: 2 });
  });

  it("turns away the API (503 with Retry-After) and non-admins while active, admins not", async () => {
    const { maintenance } = setup();
    await maintenance.switchOn({ leadMinutes: 0, end: "2026-10-29T11:00:00Z" }, admin, "s-admin");
    expect(maintenance.state.stage).toBe("active");

    const api = maintenance.checkRequest(new Request("http://example.org/api/v1/items"), admin);
    expect(api?.status).toBe(503);
    expect(api?.headers.get("retry-after")).toBe("3600");
    const body = (await api!.json()) as { message: string };
    expect(body).toMatchObject({ maintenance: "active", end: "2026-10-29T11:00:00.000Z" });
    expect(body.message).toBe(
      "Demo is being maintained. Expected until 29/10/2026, 11:00. Please try again later.",
    );

    expect(maintenance.checkRequest("/api/items", member)?.status).toBe(503);
    expect(maintenance.checkRequest("/api/items", admin)).toBeUndefined();
    expect(maintenance.checkRequest("/api/account/status", null)).toBeUndefined();
    expect(maintenance.checkRequest("/api/status", member)).toBeUndefined();

    await maintenance.switchOff(admin);
    expect(maintenance.checkRequest("/api/v1/items", member)).toBeUndefined();
  });

  it("answers in German when asked", async () => {
    const { maintenance } = setup();
    await maintenance.switchOn(
      { leadMinutes: 0, text: "Update", end: "2026-10-29T11:00:00Z" },
      admin,
      null,
    );
    const r = maintenance.checkRequest(
      new Request("http://example.org/api/v1/items", { headers: { "accept-language": "de-DE" } }),
      null,
    );
    expect(((await r!.json()) as { message: string }).message).toBe(
      "Demo wird gerade gewartet (Update). Voraussichtlich bis 29.10.26, 11:00 Uhr. Bitte versuche es später noch einmal.",
    );
  });

  it("Retry-After is 15 minutes without an end or when the end is (almost) over", async () => {
    const { maintenance, clock } = setup();
    await maintenance.switchOn({ leadMinutes: 0 }, admin, null);
    expect(maintenance.retryAfter()).toBe(DEFAULT_RETRY_AFTER_SECONDS);
    await maintenance.switchOn({ end: "2026-10-29T10:01:00Z" }, admin, null);
    expect(maintenance.retryAfter()).toBe(DEFAULT_RETRY_AFTER_SECONDS);
    clock.set("2026-10-29T10:02:00Z");
    expect(maintenance.retryAfter()).toBe(DEFAULT_RETRY_AFTER_SECONDS);
  });

  it("from the announcement on, only admins may sign in", async () => {
    const { maintenance } = setup();
    expect(maintenance.blocksSignIn(member)).toBe(false);
    await maintenance.switchOn({}, admin, "s-admin");
    expect(maintenance.blocksSignIn(member)).toBe(true);
    expect(maintenance.blocksSignIn(admin)).toBe(false);
  });

  it("uses the app's isAdmin port", async () => {
    const { maintenance } = setup({ isAdmin: (a) => a.email === "kim@example.org" });
    await maintenance.switchOn({}, admin, null);
    expect(maintenance.blocksSignIn(member)).toBe(false);
    expect(maintenance.blocksSignIn(admin)).toBe(true);
  });

  it("“Sign everyone out now” works at once; the state survives a restart", async () => {
    const { maintenance, options, settings, sessions } = setup();
    await maintenance.switchOn({ leadMinutes: 30 }, admin, "s-admin");
    const state = await maintenance.activateNow(admin, "s-admin");
    expect(state.stage).toBe("active");
    expect(sessions()).toEqual(["s-admin"]);
    expect(await settings.get(SETTINGS_KEY)).toMatchObject({ stage: "active" });

    const restarted = new Maintenance(options);
    expect(restarted.active).toBe(false);
    await restarted.load();
    expect(restarted.active).toBe(true);
    expect(restarted.state.sessionId).toBe("s-admin");

    await restarted.switchOff(admin);
    expect(await settings.get(SETTINGS_KEY)).toBeNull();
  });

  it("start as a point in time instead of a lead time, checked against now and the end", async () => {
    const { maintenance, clock } = setup();
    const fail = (input: object, key: string) =>
      expect(maintenance.switchOn(input, admin, null)).rejects.toMatchObject({ status: 422, key });
    await fail({ start: "2026-10-29T09:59:00Z" }, "startInPast");
    await fail({ start: "2026-10-30T10:01:00Z" }, "startTooFar");
    await fail({ start: "2026-10-29T10:45:00Z", end: "2026-10-29T10:45:00Z" }, "endBeforeStart");
    await fail({ start: "soon" }, "startInvalid");
    await fail({ end: "tomorrow" }, "endInvalid");
    await fail({ leadMinutes: -1 }, "leadOutOfRange");
    await fail({ leadMinutes: 24 * 60 + 1 }, "leadOutOfRange");
    await fail({ leadMinutes: 1.5 }, "leadOutOfRange");
    expect(maintenance.state.stage).toBe("off");

    // Exactly 24 hours ahead is allowed.
    await maintenance.switchOn({ start: "2026-10-30T10:00:00Z" }, admin, null);
    expect(maintenance.state.start).toBe("2026-10-30T10:00:00.000Z");

    await maintenance.switchOn(
      { start: "2026-10-29T10:45:00Z", end: "2026-10-29T11:45:00Z", leadMinutes: 5 },
      admin,
      "s-admin",
    );
    expect(maintenance.state.start).toBe("2026-10-29T10:45:00.000Z");
    expect(maintenance.status().secondsUntilStart).toBe(45 * 60);
    clock.set("2026-10-29T10:45:00Z");
    await maintenance.check();
    expect(maintenance.state.stage).toBe("active");
    expect(maintenance.state.lockedNow).toBe(false);
  });

  it("defaults to now + 30 minutes and cuts the text at 200 characters", async () => {
    const { maintenance } = setup();
    await maintenance.switchOn({ text: `  ${"x".repeat(250)}  ` }, admin, null);
    expect(maintenance.state.start).toBe("2026-10-29T10:30:00.000Z");
    expect(maintenance.state.text).toHaveLength(200);
    expect(maintenance.state.by).toBe("sam@example.org");
  });

  it("“Lock right now” skips the announcement, ends all other sessions and is logged as locked", async () => {
    const { maintenance, events, sessions } = setup();
    const state = await maintenance.switchOn(
      { text: "Security incident", end: null, lockNow: true, start: "2026-10-29T10:30:00Z" },
      admin,
      "s-admin",
    );
    expect(state).toMatchObject({ stage: "active", lockedNow: true, text: "Security incident" });
    expect(sessions()).toEqual(["s-admin"]);
    expect(events.map((e) => e.action)).toEqual(["maintenance.locked", "maintenance.active"]);
    expect(events[1]?.details).toMatchObject({ reason: "locked immediately", sessionsEnded: 2 });
    expect(events[0]?.actor).toBe("a1");

    await maintenance.switchOff(admin);
    await maintenance.switchOn({ leadMinutes: 0 }, admin, "s-admin");
    expect(maintenance.state.lockedNow).toBe(false);
    expect(events.at(-2)?.action).toBe("maintenance.on");
  });

  it("“Lock right now” while already active ends the other sessions again", async () => {
    const { maintenance, events, endOtherSessions } = setup();
    await maintenance.switchOn({ leadMinutes: 0 }, admin, null);
    endOtherSessions.mockClear();
    await maintenance.lockNow({ text: "Incident" }, admin, "s-admin");
    expect(endOtherSessions).toHaveBeenCalledWith("s-admin");
    expect(maintenance.state).toMatchObject({ lockedNow: true, text: "Incident" });
    expect(events.at(-1)?.action).toBe("maintenance.locked");
  });

  it("changes text and end while active, without a new lead time", async () => {
    const { maintenance, events } = setup();
    await maintenance.switchOn({ leadMinutes: 0 }, admin, null);
    const start = maintenance.state.start;
    await maintenance.switchOn({ text: "Longer", end: "2026-10-29T13:00:00Z" }, admin, null);
    expect(maintenance.state).toMatchObject({ stage: "active", text: "Longer", start });
    expect(events.at(-1)?.action).toBe("maintenance.changed");
  });

  it("switches on automatically only while off and never ends by itself", async () => {
    const { maintenance, clock, events } = setup();
    expect(await maintenance.automatic("disk-space", "Storage space limit reached", 5)).toBe(true);
    expect(maintenance.state).toMatchObject({
      stage: "announced",
      trigger: "disk-space",
      by: null,
      start: "2026-10-29T10:05:00.000Z",
    });
    expect(events.at(-1)?.details).toMatchObject({ trigger: "disk-space", leadMinutes: 5 });
    expect(await maintenance.automatic("disk-space", "again", 5)).toBe(false);
    clock.set("2026-10-29T18:00:00Z");
    await maintenance.check();
    expect(maintenance.state.stage).toBe("active");

    const other = setup();
    await other.maintenance.switchOn({ text: "By hand" }, admin, null);
    expect(await other.maintenance.automatic("disk-space", "Full", 0)).toBe(false);
    expect(other.maintenance.state.text).toBe("By hand");
  });

  it("several processes agree: each check reads the saved state again", async () => {
    const { maintenance, options } = setup();
    const second = new Maintenance(options);
    await second.load();
    await maintenance.switchOn({ leadMinutes: 0 }, admin, null);
    expect(second.active).toBe(false);
    await second.check();
    expect(second.active).toBe(true);
    await second.switchOff(admin);
    await maintenance.check();
    expect(maintenance.state.stage).toBe("off");
  });

  describe("pausable background work", () => {
    it("pauses while active and resumes after switching off", async () => {
      const { maintenance } = setup();
      const calls: string[] = [];
      maintenance.registerPausable({
        name: "text recognition",
        pause: () => void calls.push("pause"),
        resume: () => void calls.push("resume"),
      });
      await maintenance.switchOn({ leadMinutes: 10 }, admin, null);
      expect(calls).toEqual([]);
      await maintenance.activateNow(admin, null);
      expect(calls).toEqual(["pause"]);
      await maintenance.check();
      expect(calls).toEqual(["pause"]);
      await maintenance.switchOff(admin);
      expect(calls).toEqual(["pause", "resume"]);
    });

    it("resumes when another process switched off, and pauses at once when registered late", async () => {
      const { maintenance, options } = setup();
      await maintenance.switchOn({ leadMinutes: 0 }, admin, null);
      const pause = vi.fn();
      const resume = vi.fn();
      const unregister = maintenance.registerPausable({ name: "deadlines", pause, resume });
      await vi.waitFor(() => expect(pause).toHaveBeenCalledTimes(1));
      await new Maintenance(options).switchOff(admin);
      await maintenance.check();
      expect(resume).toHaveBeenCalledTimes(1);
      unregister();
      await maintenance.switchOn({ leadMinutes: 0 }, admin, null);
      expect(pause).toHaveBeenCalledTimes(1);
    });

    it("pauses after a restart into active, and a failing job does not stop the others", async () => {
      const { maintenance, options, events } = setup();
      await maintenance.lockNow({}, admin, null);
      const restarted = new Maintenance(options);
      const resume = vi.fn();
      restarted.registerPausable({
        name: "broken",
        pause: () => {
          throw new Error("boom");
        },
        resume: () => {},
      });
      const pause = vi.fn();
      restarted.registerPausable({ name: "mail fetch", pause, resume });
      await restarted.load();
      expect(pause).toHaveBeenCalledTimes(1);
      expect(events.some((e) => e.action === "maintenance.pause-failed")).toBe(true);
    });
  });

  it("checks on a timer", async () => {
    vi.useFakeTimers();
    try {
      const { maintenance, clock } = setup();
      await maintenance.switchOn({ leadMinutes: 1 }, admin, null);
      maintenance.start(1000);
      clock.set("2026-10-29T10:01:00Z");
      await vi.advanceTimersByTimeAsync(1000);
      expect(maintenance.active).toBe(true);
      maintenance.stop();
    } finally {
      vi.useRealTimers();
    }
  });

  it("maintenanceResponse answers an MCP client with 503, Retry-After and the same status", async () => {
    const { maintenance } = setup();
    await maintenance.switchOn({ leadMinutes: 0, text: "Update" }, admin, null);
    const r = maintenanceResponse(maintenance);
    expect(r.status).toBe(503);
    expect(r.headers.get("retry-after")).toBe(String(DEFAULT_RETRY_AFTER_SECONDS));
    const body = (await r.json()) as { message: string };
    expect(body).toEqual({ ...maintenance.status(), message: maintenance.message() });
    expect(body.message).toBe("Demo is being maintained (Update). Please try again later.");
  });

  it("errors carry a key in both languages", () => {
    const e = new MaintenanceError(422, "startTooFar");
    expect(e.message).toBe(texts.en.startTooFar);
    expect(e.localized("de")).toBe(texts.de.startTooFar);
  });
});

describe("no gap in the lock (#557)", () => {
  it("locks MCP and REST by default, for admins too, and only those paths", async () => {
    const { maintenance } = setup();
    await maintenance.lockNow({}, admin, null);
    for (const path of ["/mcp", "/mcp/", "/rest/v1", "/rest/v1/lights/list", "/api/v1/items"])
      expect(maintenance.checkRequest(path, admin)?.status, path).toBe(503);
    for (const path of ["/mcp-help", "/rest/v10", "/api/v1", "/signin", "/api/status"])
      expect(maintenance.checkRequest(path, null), path).toBeUndefined();
  });

  it("a check that read before the switch does not take the lock back", async () => {
    const settings = memorySettings();
    const waiting: (() => void)[] = [];
    let slow = false;
    const { maintenance } = setup({
      settings: {
        async get<T>(key: string) {
          const value = await settings.get<T>(key);
          if (slow) {
            slow = false;
            await new Promise<void>((go) => waiting.push(go));
          }
          return value;
        },
        set: (key, value) => settings.set(key, value),
      },
    });
    slow = true;
    const old = maintenance.check();
    await vi.waitFor(() => expect(waiting).toHaveLength(1));
    await maintenance.lockNow({}, admin, null);
    waiting[0]!();
    await old;
    expect(maintenance.active).toBe(true);
  });
});

describe("maintenanceSessions (#557)", () => {
  it("lists and ends the sessions of all accounts in the store", async () => {
    const store = memoryStore();
    const log = new AuditLog(store, Date.now);
    const accounts = new Accounts(store, log, Date.now);
    const sessions = new Sessions(store, log, Date.now);
    const system = { account: null, via: "system", viaId: null } as const;
    const sam = await accounts.create(system, { email: admin.email, name: "Sam", role: "admin" });
    const kim = await accounts.create(system, { email: member.email, name: "Kim" });
    const from = { address: "192.0.2.7", userAgent: "Firefox/1" };
    const own = (await sessions.start(sam, from)).session.id;
    await sessions.start(sam, from);
    await sessions.start(kim, from);
    const port = maintenanceSessions(store);
    const lines = await port.sessions(own);
    expect(lines).toHaveLength(3);
    expect(lines.filter((l) => l.current)).toMatchObject([{ id: own, name: "Sam", admin: true }]);
    expect(lines.find((l) => l.name === "Kim")).toMatchObject({ admin: false, current: false });
    expect(await port.endOtherSessions(own)).toBe(2);
    expect((await port.sessions(own)).map((l) => l.id)).toEqual([own]);
    expect(await port.endOtherSessions(null)).toBe(1);
  });
});

describe("wired as in the manual (#557)", () => {
  it("keeps the admin's session, turns programs away, and the routes know who asks", async () => {
    const store = memoryStore();
    const log = new AuditLog(store, Date.now);
    const sessions = new Sessions(store, log, Date.now);
    const system = { account: null, via: "system", viaId: null } as const;
    const sam = await new Accounts(store, log, Date.now).create(system, {
      email: admin.email,
      name: "Sam",
      role: "admin",
    });
    const signedIn = maintenanceSessions(store);
    const maintenance = new Maintenance({
      settings: store.settings,
      endOtherSessions: signedIn.endOtherSessions,
    });
    await maintenance.load();
    const maintained: Handler = async (request, info) => {
      const me = await sessionOf(sessions, request, info);
      const turnedAway = maintenance.checkRequest(request, me?.account);
      if (turnedAway) return turnedAway;
      const routes = maintenanceRoutes(maintenance, {
        authenticate: async () => me?.account ?? null,
        sessionId: () => me?.session.id ?? null,
        sessions: signedIn.sessions,
      });
      return (await routes(request)) ?? null;
    };
    const info = { address: "192.0.2.7", https: false } as RequestInfo;
    const from = { address: info.address, userAgent: "" };
    const { token, session } = await sessions.start(sam, from);
    await sessions.start(sam, from);
    const ask = (path: string, init: RequestInit = {}) =>
      maintained(
        new Request(`http://example.org${path}`, {
          ...init,
          headers: { cookie: `${cookieName(info)}=${token}` },
        }),
        info,
      );
    const r = await ask("/api/maintenance/on", { method: "POST", body: '{"lockNow":true}' });
    expect(await r!.json()).toMatchObject({
      stage: "active",
      sessions: [{ id: session.id, current: true }],
    });
    expect((await ask("/mcp"))?.status).toBe(503);
    expect(await ask("/workbench")).toBeNull();
    expect((await ask("/api/maintenance/off", { method: "POST" }))?.status).toBe(200);
    expect(await ask("/mcp")).toBeNull();
  });
});

describe("maintenance routes", () => {
  const sessionOf: Record<string, Actor> = { "s-admin": admin, "s-phone": member };
  function routes() {
    const ctx = setup();
    const handle = maintenanceRoutes(ctx.maintenance, {
      authenticate: async (r) => sessionOf[r.headers.get("x-session") ?? ""] ?? null,
      sessionId: (r) => r.headers.get("x-session"),
    });
    const call = (method: string, path: string, session?: string, body?: unknown) =>
      handle(
        new Request(`http://example.org${path}`, {
          method,
          headers: session ? { "x-session": session } : {},
          ...(body === undefined
            ? {}
            : { body: typeof body === "string" ? body : JSON.stringify(body) }),
        }),
      );
    return { ...ctx, handle, call };
  }

  it("GET /api/status is readable without signing in", async () => {
    const { call, maintenance } = routes();
    let r = await call("GET", "/api/status");
    expect(r?.status).toBe(200);
    expect(await r!.json()).toEqual({
      state: "running",
      version: null,
      maintenance: "off",
      start: null,
      end: null,
      text: "",
      secondsUntilStart: null,
    });
    await maintenance.switchOn({ text: "Update" }, admin, null);
    r = await call("GET", "/api/status");
    expect(await r!.json()).toMatchObject({ maintenance: "announced", secondsUntilStart: 1800 });
    await maintenance.activateNow(admin, null);
    r = await call("GET", "/api/status");
    expect(r?.status).toBe(200);
    expect(r?.headers.get("retry-after")).toBe(String(DEFAULT_RETRY_AFTER_SECONDS));
    expect(await r!.json()).toMatchObject({ maintenance: "active", text: "Update" });
    expect(maintenance.checkRequest(new Request("http://example.org/api/status"), null)).toBe(
      undefined,
    );
  });

  it("the status reflects a switch by another process", async () => {
    const { call, options } = routes();
    await new Maintenance(options).switchOn({ leadMinutes: 0 }, admin, null);
    expect(await (await call("GET", "/api/status"))!.json()).toMatchObject({
      maintenance: "active",
    });
  });

  it("admin routes: sign-in and admin needed", async () => {
    const { call } = routes();
    const r401 = await call("GET", "/api/maintenance");
    expect(r401?.status).toBe(401);
    expect(((await r401!.json()) as { error: string }).error).toBe("signInRequired");
    expect((await call("POST", "/api/maintenance/on", "s-phone", {}))?.status).toBe(403);
    expect((await call("GET", "/api/maintenance/on", "s-admin"))?.status).toBe(405);
    expect(await call("GET", "/api/other", "s-admin")).toBeUndefined();
    expect(await call("GET", "/api/maintenance/unknown", "s-admin")).toBeUndefined();
  });

  it("switches on, signs everyone out now, and off", async () => {
    const { call, sessions } = routes();
    let r = await call("POST", "/api/maintenance/on", "s-admin", { text: "Update" });
    expect(await r!.json()).toMatchObject({ stage: "announced", text: "Update" });
    r = await call("GET", "/api/maintenance", "s-admin");
    expect(await r!.json()).toMatchObject({
      stage: "announced",
      maintenance: "announced",
      secondsUntilStart: 1800,
      sessionId: "s-admin",
    });
    r = await call("POST", "/api/maintenance/now", "s-admin");
    expect(await r!.json()).toMatchObject({ stage: "active" });
    expect(sessions()).toEqual(["s-admin"]);
    r = await call("POST", "/api/maintenance/off", "s-admin");
    expect(await r!.json()).toMatchObject({ stage: "off" });
  });

  it("lock now through the route; wrong input answers 422 or 400 in the asker's language", async () => {
    const { call, handle } = routes();
    let r = await call("POST", "/api/maintenance/on", "s-admin", { lockNow: true });
    expect(await r!.json()).toMatchObject({ stage: "active", lockedNow: true });
    r = await handle(
      new Request("http://example.org/api/maintenance/on", {
        method: "POST",
        headers: { "x-session": "s-admin", "accept-language": "de" },
        body: JSON.stringify({ start: "gestern" }),
      }),
    );
    expect(r?.status).toBe(422);
    expect(await r!.json()).toEqual({
      error: "startInvalid",
      message: "Der Beginn ist kein gültiger Zeitpunkt.",
    });
    r = await call("POST", "/api/maintenance/on", "s-admin", "{not json");
    expect(r?.status).toBe(400);
  });

  it("every admin route answers with the sessions when the app gives them", async () => {
    const { maintenance, call } = routes();
    expect(await (await call("GET", "/api/maintenance", "s-admin"))!.json()).toMatchObject({
      sessions: null,
    });
    const sessions = vi.fn(async () => []);
    const handle = maintenanceRoutes(maintenance, {
      authenticate: async () => admin,
      sessionId: () => "s-admin",
      sessions,
    });
    const r = await handle(
      new Request("http://example.org/api/maintenance/off", { method: "POST" }),
    );
    expect(await r!.json()).toMatchObject({ stage: "off", sessions: [] });
    expect(sessions).toHaveBeenCalledWith("s-admin");
  });

  it("503 on the API while active, the status route stays open", async () => {
    const { maintenance, call } = routes();
    await maintenance.switchOn({ leadMinutes: 0, end: "2026-10-29T10:30:00Z" }, admin, null);
    const blocked = maintenance.checkRequest(new Request("http://example.org/api/v1/items"), null);
    expect(blocked?.status).toBe(503);
    expect(blocked?.headers.get("retry-after")).toBe("1800");
    expect((await call("GET", "/api/status"))?.status).toBe(200);
  });
});
