import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { Accounts, type Actor } from "../accounts/accounts.js";
import { AuditLog } from "../log/audit.js";
import { memoryStore } from "../store/memory.js";
import { sqliteStore } from "../store/sqlite.js";
import type { Store } from "../store/types.js";
import { SignInFlow } from "./flow.js";
import {
  ACCOUNT_OVERALL,
  Blocked,
  GUARD_DEFAULTS,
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
  [
    "sqlite",
    (clock) => {
      const dir = mkdtempSync(join(tmpdir(), "basis-server-"));
      return {
        store: sqliteStore({ path: join(dir, "t.db"), clock }),
        done: () => rmSync(dir, { recursive: true, force: true }),
      };
    },
  ],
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
