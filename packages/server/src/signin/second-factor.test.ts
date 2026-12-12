import { randomBytes } from "node:crypto";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { Accounts, type Actor } from "../accounts/accounts.js";
import { Refused } from "../errors.js";
import { AuditLog } from "../log/audit.js";
import { seal, unseal } from "../seal.js";
import { memoryStore } from "../store/memory.js";
import { sqliteStore } from "../store/sqlite.js";
import type { Account, Store } from "../store/types.js";
import { SignInFlow } from "./flow.js";
import { SignInGuard } from "./guard.js";
import { setTestParameters } from "./password-hash.js";
import { SecondFactor } from "./second-factor.js";
import { Sessions } from "./sessions.js";
import { PasswordSignIn } from "./signin.js";
import { base32, fromBase32, stepAt, totp } from "./totp.js";

const system: Actor = { account: null, via: "system", viaId: null };
const as = (account: Account): Actor => ({ account, via: "session", viaId: "s0", fresh: true });
const here = { address: "192.0.2.5", userAgent: "Demo browser" };
const key = randomBytes(32);

describe("TOTP (RFC 6238 test vectors, SHA-1)", () => {
  const secret = Buffer.from("12345678901234567890", "ascii");
  it.each([
    [59, "94287082"],
    [1111111109, "07081804"],
    [1111111111, "14050471"],
    [1234567890, "89005924"],
    [2000000000, "69279037"],
    [20000000000, "65353130"],
  ])("time %i gives %s", (seconds, code) => {
    expect(totp(secret, stepAt(seconds * 1000), 8)).toBe(code);
  });

  it("encodes base32 both ways", () => {
    expect(base32(Buffer.from("foobar"))).toBe("MZXW6YTBOI");
    expect(fromBase32("mzxw 6ytb oi").toString()).toBe("foobar");
  });
});

describe("seal", () => {
  it("opens only with the same key and purpose", () => {
    const sealed = seal(key, "totp", Buffer.from("secret"));
    expect(unseal(key, "totp", sealed).toString()).toBe("secret");
    expect(() => unseal(key, "other", sealed)).toThrow();
    expect(() => unseal(randomBytes(32), "totp", sealed)).toThrow();
  });
});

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

beforeAll(() => setTestParameters({ m: 64, t: 1, p: 1 }));
afterAll(() => setTestParameters(null));

describe.each(stores)("%s store: second factor", (_name, open) => {
  let store: Store;
  let done: () => void;
  let now: number;
  let log: AuditLog;
  let accounts: Accounts;
  let factor: SecondFactor;
  let flow: SignInFlow;
  let ada: Account;
  let bo: Account;

  const codeFor = (secretGroups: string, at = now) => totp(fromBase32(secretGroups), stepAt(at));

  beforeEach(async () => {
    now = 1_700_000_000_000;
    const clock = () => now;
    ({ store, done } = open(clock));
    log = new AuditLog(store, clock);
    accounts = new Accounts(store, log, clock);
    const password = new PasswordSignIn(store, log, clock);
    const sessions = new Sessions(store, log, clock);
    factor = new SecondFactor(store, log, clock, key, "Demo App");
    flow = new SignInFlow(
      store,
      log,
      clock,
      password,
      factor,
      sessions,
      new SignInGuard(store, log, clock),
    );
    ada = await accounts.create(system, {
      email: "ada@example.org",
      name: "Ada Demo",
      role: "admin",
    });
    bo = await accounts.create(system, { email: "bo@example.org", name: "Bo Demo" });
    await password.setPassword(system, bo.id, "demo-password-bo");
  });
  afterEach(async () => {
    await store.close();
    done();
  });

  async function enable(account: Account) {
    const start = await factor.begin(as(account));
    const codes = await factor.confirm(as(account), codeFor(start.secret));
    now += 30_000;
    return { secret: start.secret, codes };
  }

  it("sets up in two steps with a QR code and ten recovery codes", async () => {
    const start = await factor.begin(as(bo));
    expect(start.uri).toMatch(
      /^otpauth:\/\/totp\/Demo%20App%3Abo%40example\.org\?secret=[A-Z2-7]{32}&issuer=Demo/,
    );
    expect(start.qrSvg).toContain("<svg");
    expect(await factor.enabled(bo.id)).toBe(false);
    await expect(factor.confirm(as(bo), "000000")).rejects.toThrow(Refused);
    const codes = await factor.confirm(as(bo), codeFor(start.secret));
    expect(codes).toHaveLength(10);
    expect(codes[0]).toMatch(/^[A-HJ-NP-Z2-9]{4}-[A-HJ-NP-Z2-9]{4}-[A-HJ-NP-Z2-9]{2}$/);
    expect(await factor.status(bo.id)).toEqual({
      enabled: true,
      since: now,
      recoveryCodesLeft: 10,
    });
    // The draft is used up.
    await expect(factor.confirm(as(bo), codeFor(start.secret))).rejects.toThrow(Refused);
  });

  it("keeps the old app working until a new one is confirmed", async () => {
    const { secret } = await enable(bo);
    const replacement = await factor.begin(as(bo));
    expect(await factor.verify(bo.id, codeFor(secret))).toBe("totp");
    now += 30_000;
    await factor.confirm(as(bo), codeFor(replacement.secret));
    now += 30_000;
    expect(await factor.verify(bo.id, codeFor(secret))).toBeNull();
    expect(await factor.verify(bo.id, codeFor(replacement.secret))).toBe("totp");
  });

  it("lets a setup expire after ten minutes", async () => {
    const start = await factor.begin(as(bo));
    now += 11 * 60_000;
    await expect(factor.confirm(as(bo), codeFor(start.secret))).rejects.toThrow("setup-expired");
  });

  it("accepts each code once, one step either side, and each recovery code once", async () => {
    const { secret, codes } = await enable(bo);
    const code = codeFor(secret);
    expect(await factor.verify(bo.id, code)).toBe("totp");
    expect(await factor.verify(bo.id, code)).toBeNull();
    expect(await factor.verify(bo.id, codeFor(secret, now + 30_000))).toBe("totp");
    expect(await factor.verify(bo.id, codeFor(secret, now + 120_000))).toBeNull();
    expect(await factor.verify(bo.id, codes[3]!.toLowerCase())).toBe("recovery");
    expect(await factor.verify(bo.id, codes[3]!)).toBeNull();
    expect((await factor.status(bo.id)).recoveryCodesLeft).toBe(9);
  });

  it("signs in with password and code, and drops a pending sign-in after five wrong codes", async () => {
    const { secret } = await enable(bo);
    const first = await flow.withPassword("bo@example.org", "demo-password-bo", here);
    expect(first.status).toBe("second-factor");
    const pending = (first as { pending: string }).pending;
    expect((await flow.withSecondFactor(pending, "123456", here)).status).toBe("refused");
    const done = await flow.withSecondFactor(pending, codeFor(secret), here);
    expect(done).toMatchObject({ status: "signed-in", account: { id: bo.id } });
    // Used once.
    expect((await flow.withSecondFactor(pending, codeFor(secret), here)).status).toBe("refused");

    const again = (await flow.withPassword("bo@example.org", "demo-password-bo", here)) as {
      pending: string;
    };
    for (let i = 0; i < 5; i++) await flow.withSecondFactor(again.pending, "000000", here);
    now += 30_000;
    expect((await flow.withSecondFactor(again.pending, codeFor(secret), here)).status).toBe(
      "refused",
    );
  });

  it("signs in without a second step when none is set up, and refuses a wrong password", async () => {
    expect((await flow.withPassword("bo@example.org", "demo-password-bo", here)).status).toBe(
      "signed-in",
    );
    expect((await flow.withPassword("bo@example.org", "nope-nope-nope", here)).status).toBe(
      "refused",
    );
  });

  it("lets a pending sign-in expire after five minutes", async () => {
    const { secret } = await enable(bo);
    const first = (await flow.withPassword("bo@example.org", "demo-password-bo", here)) as {
      pending: string;
    };
    now += 6 * 60_000;
    expect((await flow.withSecondFactor(first.pending, codeFor(secret), here)).status).toBe(
      "refused",
    );
  });

  it("requires a second factor per group, only for sessions that start afterwards", async () => {
    expect(await factor.state(bo, now)).toBe("ok");
    const before = now;
    now += 1000;
    await factor.setRequirement(as(ada), { person: true });
    expect(await factor.state(bo, before)).toBe("pending");
    expect(await factor.state(bo, now)).toBe("missing");
    expect(await factor.state(ada, now)).toBe("ok");
    await enable(bo);
    expect(await factor.state(bo, now)).toBe("ok");
    await expect(factor.setRequirement(as(bo), { person: false })).rejects.toThrow(Refused);
  });

  it("lets a person remove their own second factor unless required, and an admin reset anyone's", async () => {
    await enable(bo);
    await factor.setRequirement(as(ada), { person: true });
    await expect(factor.remove(as(bo), bo.id)).rejects.toThrow("required");
    await factor.remove(as(ada), bo.id);
    expect(await factor.status(bo.id)).toEqual({
      enabled: false,
      since: null,
      recoveryCodesLeft: 0,
    });
    const actions = (await log.read(ada, { target: bo.id, action: "second-factor." })).map(
      (e) => e.action,
    );
    expect(actions).toEqual(["second-factor.reset", "second-factor.enable"]);
  });

  it("renews recovery codes", async () => {
    const { codes } = await enable(bo);
    const fresh = await factor.renewRecoveryCodes(as(bo));
    expect(await factor.verify(bo.id, codes[0]!)).toBeNull();
    expect(await factor.verify(bo.id, fresh[0]!)).toBe("recovery");
  });
});
