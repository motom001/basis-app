import { Accounts, type Actor } from "../accounts/accounts.js";
import { AuditLog } from "../log/audit.js";
import { memoryStore } from "../store/memory.js";
import { sqliteStore } from "../store/sqlite.js";
import type { ShortState, Store } from "../store/types.js";
import { SignInFlow } from "./flow.js";
import {
  ACCOUNT_OVERALL,
  Blocked,
  type BlockEvent,
  GUARD_DEFAULTS,
  type GuardEntries,
  type GuardOptions,
  type GuardStore,
  type Report,
  SignInGuard,
  addressKey,
  checkExceptions,
  checkSettings,
  ipv6Net64,
  weaker,
} from "./guard.js";
import { setTestParameters } from "./password-hash.js";
import { SecondFactor } from "./second-factor.js";
import { Sessions } from "./sessions.js";
import { PasswordSignIn } from "./signin.js";

const system: Actor = { account: null, via: "system", viaId: null };
const MIN = 60_000;

describe("addresses", () => {
  it("keeps IPv4 and cuts IPv6 to /64", () => {
    expect(addressKey("::ffff:192.0.2.9")).toBe("192.0.2.9");
    expect(addressKey("2001:db8:1:2:aaaa::5")).toBe("2001:db8:1:2::/64");
    expect(ipv6Net64("2001:db8::1")).toBe("2001:db8:0:0::/64");
    expect(ipv6Net64("::ffff:1.2.3.4")).toBe("0:0:0:0::/64");
    expect(ipv6Net64("192.0.2.1")).toBeNull();
  });

  it("checks exceptions", () => {
    expect(checkExceptions("192.168.0.0/16, 10.0.0.5")).toEqual(["192.168.0.0/16", "10.0.0.5"]);
    expect(() => checkExceptions("192.168.0.0/33")).toThrow();
    expect(() => checkExceptions("home")).toThrow();
    for (const bad of ["192.0.2.7/", "192.0.2.0/24/1", "192.0.2.0/0x8", "2001:db8::/"])
      expect(() => checkExceptions(bad), bad).toThrow();
  });

  it("tells weaker settings", () => {
    const more = checkSettings({ account: { attempts: 10 } }, GUARD_DEFAULTS);
    expect(weaker(GUARD_DEFAULTS, more)).toBe(true);
    expect(weaker(GUARD_DEFAULTS, checkSettings({ address: { minutes: 0 } }, GUARD_DEFAULTS))).toBe(
      false,
    );
    expect(
      weaker(GUARD_DEFAULTS, checkSettings({ exceptions: ["10.0.0.0/8"] }, GUARD_DEFAULTS)),
    ).toBe(true);
    expect(() => checkSettings({ account: { minutes: 0 } }, GUARD_DEFAULTS)).toThrow();
  });
});

beforeAll(() => setTestParameters({ m: 64, t: 1, p: 1 }));
afterAll(() => setTestParameters(null));

const stores: [string, (clock: () => number) => { store: Store; done: () => void }][] = [
  ["memory", (clock) => ({ store: memoryStore({ clock }), done: () => {} })],
  // The SQL runs in memory: these tests make dozens of sign-in attempts, and a file database waits for the
  // disk on every write, which on a busy CI runner took longer than the test timeout.
  ["sqlite", (clock) => ({ store: sqliteStore({ path: ":memory:", clock }), done: () => {} })],
];

describe.each(stores)("%s store: sign-in protection", (_name, open) => {
  let store: Store;
  let done: () => void;
  let now: number;
  let guard: SignInGuard;
  let flow: SignInFlow;
  let blockedAccounts: string[];

  const from = (address: string) => ({ address, userAgent: "Demo browser" });
  const wrong = (email: string, address: string) =>
    flow.withPassword(email, "wrong-password", from(address)).then(
      (r) => r.status,
      (e: unknown) => (e instanceof Blocked ? "blocked" : String(e)),
    );
  const right = (address: string) =>
    flow.withPassword("bo@example.org", "demo-password-bo", from(address)).then(
      (r) => r.status,
      (e: unknown) => (e instanceof Blocked ? "blocked" : String(e)),
    );

  beforeEach(async () => {
    now = 1_700_000_000_000;
    const clock = () => now;
    ({ store, done } = open(clock));
    const log = new AuditLog(store, clock);
    const accounts = new Accounts(store, log, clock);
    const password = new PasswordSignIn(store, log, clock);
    blockedAccounts = [];
    guard = new SignInGuard(store, log, clock, {
      accountBlocked: async (e) => void blockedAccounts.push(e.email),
    });
    flow = new SignInFlow(
      store,
      log,
      clock,
      password,
      new SecondFactor(store, log, clock, Buffer.alloc(32), "Demo"),
      new Sessions(store, log, clock),
      guard,
    );
    const bo = await accounts.create(system, { email: "bo@example.org", name: "Bo Demo" });
    await password.setPassword(system, bo.id, "demo-password-bo");
  });
  afterEach(async () => {
    await store.close();
    done();
  });

  it("blocks an e-mail and address after five wrong passwords, for a minute", async () => {
    for (let i = 0; i < 5; i++) expect(await wrong("bo@example.org", "192.0.2.1")).toBe("refused");
    expect(await right("192.0.2.1")).toBe("blocked");
    // Another address is not affected.
    expect(await right("198.51.100.7")).toBe("signed-in");
    now += MIN + 1;
    expect(await right("192.0.2.1")).toBe("signed-in");
  });

  it("resets the pair counter after a correct sign-in", async () => {
    for (let i = 0; i < 4; i++) await wrong("bo@example.org", "192.0.2.1");
    expect(await right("192.0.2.1")).toBe("signed-in");
    for (let i = 0; i < 4; i++) expect(await wrong("bo@example.org", "192.0.2.1")).toBe("refused");
  });

  it("blocks an address after 30 failures across e-mail addresses, and lets an admin unlock it", async () => {
    for (let i = 0; i < 30; i++) await wrong(`demo${i}@example.org`, "203.0.113.9");
    expect(await right("203.0.113.9")).toBe("blocked");
    const blocks = await guard.active();
    expect(blocks.find((b) => b.kind === "address")).toMatchObject({
      address: "203.0.113.9",
      attempts: 30,
    });
    expect(await guard.unlockAddress("203.0.113.9", null)).toBe(true);
    expect(await right("203.0.113.9")).toBe("signed-in");
  });

  it("counts IPv6 per /64", async () => {
    for (let i = 0; i < 5; i++) await wrong("bo@example.org", `2001:db8:5:6::${i + 1}`);
    expect(await right("2001:db8:5:6::99")).toBe("blocked");
    expect(await right("2001:db8:5:7::1")).toBe("signed-in");
  });

  it("brakes one account across addresses, also for unknown addresses, until the end of the window", async () => {
    for (let i = 0; i < ACCOUNT_OVERALL.attempts; i++)
      await wrong("bo@example.org", `192.0.2.${i + 1}`);
    expect(await right("198.51.100.200")).toBe("blocked");
    for (let i = 0; i < ACCOUNT_OVERALL.attempts; i++)
      await wrong("nobody@example.org", `198.51.100.${i + 1}`);
    expect(await wrong("nobody@example.org", "203.0.113.50")).toBe("blocked");
    expect(blockedAccounts).toEqual([]); // notices are off by default
    now += 61 * MIN;
    expect(await right("198.51.100.200")).toBe("signed-in");
  });

  it("never blocks exceptions", async () => {
    await guard.saveSettings({ exceptions: "192.168.0.0/16" }, null);
    for (let i = 0; i < 10; i++)
      expect(await wrong("bo@example.org", "192.168.1.20")).toBe("refused");
    expect(await right("192.168.1.20")).toBe("signed-in");
  });

  it("asks for a fresh sign-in only when settings get weaker", async () => {
    const fresh = vi.fn(() => {
      throw new Error("fresh sign-in needed");
    });
    await guard.saveSettings({ account: { attempts: 3 } }, "adm", fresh);
    expect(fresh).not.toHaveBeenCalled();
    await expect(guard.saveSettings({ account: { attempts: 8 } }, "adm", fresh)).rejects.toThrow(
      "fresh",
    );
  });

  it("notifies once a day when an existing account is blocked, and makes a daily digest", async () => {
    await guard.saveSettings({ notifyAccountBlock: true, dailyDigest: true }, null);
    for (let i = 0; i < 5; i++) await wrong("bo@example.org", "192.0.2.1");
    now += 2 * MIN;
    for (let i = 0; i < 5; i++) await wrong("bo@example.org", "192.0.2.1");
    expect(blockedAccounts).toEqual(["bo@example.org"]);
    const today = new Date(now).toISOString().slice(0, 10);
    expect(await guard.dailyDigest(today)).toBeNull(); // only blocks before today
    const tomorrow = new Date(now + 24 * 60 * MIN).toISOString().slice(0, 10);
    const digest = await guard.dailyDigest(tomorrow);
    expect(digest?.map((r) => r.kind)).toEqual(["account", "account"]);
    expect(await guard.dailyDigest(tomorrow)).toBeNull(); // once a day
  });
});

describe("sign-in protection on an app's own entries (#569)", () => {
  const store = (short: ShortState, settings: Record<string, unknown> = {}): GuardStore => ({
    short,
    settings: {
      get: async <T>(key: string) => (settings[key] as T | undefined) ?? null,
      set: async (key, value) => void (settings[key] = value),
    },
    accounts: { findByEmail: async (e) => (e === "bo@example.org" ? { id: "7" } : null) },
  });
  const entries: GuardEntries = {
    kinds: {
      pair: "own-pair",
      overall: "own-overall",
      overallSince: "own-since",
      address: "own-address",
      addressBlock: "own-block",
      report: "own-report",
    },
    addressBlock: {
      write: (b) => ({ from: new Date(b.since).toISOString(), n: b.attempts, last: b.email }),
      read: (v) => {
        const x = v as { from: string; n: number };
        return { since: Date.parse(x.from), attempts: x.n };
      },
    },
    overallSince: { write: (ms) => ({ from: ms }), read: (v) => (v as { from: number }).from },
    report: {
      write: (r) => ({ ...r, own: true }),
      read: (v) => {
        const { own: _, ...r } = v as Report & { own: boolean };
        return r;
      },
    },
  };
  const at = Date.UTC(2026, 0, 5, 23, 30);
  let now: number;
  let short: ShortState;
  let logged: string[];
  let blocks: BlockEvent[];
  const make = (options: GuardOptions = {}, settings: Record<string, unknown> = {}) =>
    new SignInGuard(
      store(short, settings),
      { record: async (e) => void logged.push(e.action) },
      () => now,
      { blocked: async (e) => void blocks.push(e) },
      options,
    );
  const fail = async (g: SignInGuard, email: string, address: string) =>
    g.failure(email, address, email === "bo@example.org", await g.attempt(email, address));

  beforeEach(() => {
    now = at;
    short = memoryStore({ clock: () => now }).short;
    logged = [];
    blocks = [];
  });

  it("reads and writes entries in the app's own form", async () => {
    const g = make({ entries, day: () => "2026-01-06" });
    for (let i = 0; i < 30; i++) await fail(g, `demo${i}@example.org`, "203.0.113.9");
    expect((await short.get("own-block", "203.0.113.9"))?.value).toEqual({
      from: new Date(at).toISOString(),
      n: 30,
      last: "demo29@example.org",
    });
    expect(await g.active()).toEqual([
      expect.objectContaining({ kind: "address", attempts: 30, since: at, until: at + 60 * MIN }),
    ]);
    expect((await short.list("own-report")).map((x) => x.value)).toEqual([
      { day: "2026-01-06", kind: "address", who: "203.0.113.9", attempts: 30, own: true },
    ]);
    expect(await short.list("guard-report")).toEqual([]);
  });

  it("keeps a block that was running before", async () => {
    await short.set("own-block", "203.0.113.9", { from: new Date(at).toISOString(), n: 30 }, null);
    const g = make({ entries });
    await expect(g.check("bo@example.org", "203.0.113.9")).rejects.toMatchObject({
      kind: "address",
      minutes: null,
      until: null,
    });
    expect(await g.unlockAddress("203.0.113.9", null)).toBe(true);
    await g.check("bo@example.org", "203.0.113.9");
  });

  it("tells of every block once, with its end, for known and unknown accounts", async () => {
    const g = make();
    for (const email of ["bo@example.org", "nobody@example.org"])
      for (let i = 0; i < 5; i++) await fail(g, email, "192.0.2.1");
    expect(blocks).toEqual([
      {
        kind: "pair",
        email: "bo@example.org",
        address: "192.0.2.1",
        attempts: 5,
        until: at + MIN,
        known: true,
      },
      expect.objectContaining({ kind: "pair", email: "nobody@example.org", known: false }),
    ]);
    // Only the known account is remembered for the digest.
    expect(await short.list("guard-report")).toHaveLength(1);
  });

  it("can leave out the block per account, and unlock one pair", async () => {
    const g = make();
    for (let i = 0; i < 30; i++) await fail(g, "bo@example.org", `192.0.2.${i + 1}`);
    const there = ["bo@example.org", "198.51.100.7"] as const;
    await expect(g.check(...there)).rejects.toMatchObject({
      kind: "account",
      until: at + 60 * MIN,
    });
    await g.check(...there, { account: false });
    await g.unlockAccount("bo@example.org", null);

    for (let i = 0; i < 5; i++) await fail(g, ...there);
    await expect(g.check(...there, { account: false })).rejects.toMatchObject({ kind: "pair" });
    expect(await g.unlockPair("bo@example.org", "192.0.2.1", null)).toBe(false);
    expect(await g.unlockPair(...there, null)).toBe(true);
    await g.check(...there);
  });

  it("exceptions count only for an address the app has really seen", async () => {
    const settings = { "signin-guard": { exceptions: ["192.0.2.0/24", "2001:db8:1::/48"] } };
    const g = make({ seen: (a) => a !== "192.0.2.66" }, settings);
    for (const a of ["192.0.2.1", "2001:db8:1::5", "::ffff:192.0.2.1"])
      expect(await g.attempt("bo@example.org", a)).toMatchObject({ excepted: true });
    expect(await g.attempt("bo@example.org", "192.0.2.66")).toMatchObject({ excepted: false });
  });

  it("reads a stored exception with an empty prefix as this address only", async () => {
    const g = make({}, { "signin-guard": { exceptions: ["192.0.2.7/"] } });
    expect(await g.attempt("bo@example.org", "192.0.2.7")).toMatchObject({ excepted: true });
    expect(await g.attempt("bo@example.org", "198.51.100.1")).toMatchObject({ excepted: false });
  });

  it("counts afterwards when nothing was counted before the check", async () => {
    const g = make();
    for (let i = 0; i < 5; i++) await g.failure("bo@example.org", "192.0.2.1", true);
    await expect(g.check("bo@example.org", "192.0.2.1")).rejects.toBeInstanceOf(Blocked);
    await g.success("bo@example.org", "192.0.2.1");
    await g.check("bo@example.org", "192.0.2.1");
    expect((await short.get("guard-overall", "bo@example.org"))?.count).toBe(5);
  });
});
