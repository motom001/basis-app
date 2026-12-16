import { randomBytes } from "node:crypto";
import { mkdirSync, mkdtempSync, rmSync } from "node:fs";
import { readFile, stat, utimes, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { Accounts, type Actor } from "../accounts/accounts.js";
import { chain, type RequestInfo } from "../http/node.js";
import { AuditLog } from "../log/audit.js";
import { pageRoutes } from "../pages/routes.js";
import { SignInFlow } from "../signin/flow.js";
import { SignInGuard } from "../signin/guard.js";
import { setTestParameters } from "../signin/password-hash.js";
import { SecondFactor } from "../signin/second-factor.js";
import { Sessions } from "../signin/sessions.js";
import { PasswordSignIn, WeakPassword } from "../signin/signin.js";
import { fromBase32, stepAt, totp } from "../signin/totp.js";
import { memoryStore } from "../store/memory.js";
import { sqliteStore } from "../store/sqlite.js";
import type { Account, Store } from "../store/types.js";
import { RESCUE_HEADER, Rescue, type RescueEvent } from "./rescue.js";

const SITE = "https://demo.example";
const info: RequestInfo = { address: "198.51.100.7", origin: SITE, https: true };
const system: Actor = { account: null, via: "system", viaId: null };
const context = { address: "198.51.100.7", userAgent: "test" };

beforeAll(() => setTestParameters({ m: 64, t: 1, p: 1 }));
afterAll(() => setTestParameters(null));

const stores: [string, (dir: string, clock: () => number) => Store][] = [
  ["memory", (_dir, clock) => memoryStore({ clock })],
  ["sqlite", (dir, clock) => sqliteStore({ path: join(dir, "t.db"), clock })],
];

describe.each(stores)("%s store: emergency access", (_name, open) => {
  let now: number;
  let dir: string;
  let file: string;
  let store: Store;
  let log: AuditLog;
  let accounts: Accounts;
  let password: PasswordSignIn;
  let sessions: Sessions;
  let factor: SecondFactor;
  let flow: SignInFlow;
  let rescue: Rescue;
  let events: { event: RescueEvent; admins: string[] }[];
  let ada: Account;
  let cy: Account;

  beforeEach(async () => {
    now = Date.UTC(2026, 11, 1, 9);
    const clock = () => now;
    dir = mkdtempSync(join(tmpdir(), "basis-rescue-"));
    file = join(dir, "RESCUE");
    store = open(dir, clock);
    log = new AuditLog(store, clock);
    accounts = new Accounts(store, log, clock);
    password = new PasswordSignIn(store, log, clock);
    sessions = new Sessions(store, log, clock);
    factor = new SecondFactor(store, log, clock, randomBytes(32), "Demo");
    flow = new SignInFlow(
      store,
      log,
      clock,
      password,
      factor,
      sessions,
      new SignInGuard(store, log, clock),
    );
    events = [];
    rescue = new Rescue({
      store,
      log,
      clock,
      accounts,
      passwords: password,
      secondFactor: factor,
      file,
      publicUrl: `${SITE}/`,
      notify: async (event, admins) => {
        events.push({ event, admins: admins.map((a) => a.email) });
      },
    });
    ada = await accounts.create(system, { email: "ada@example.org", name: "Ada", role: "admin" });
    cy = await accounts.create(system, { email: "cy@example.org", name: "Cy" });
    await password.setPassword(system, ada.id, "demo-password-ada");
  });

  afterEach(async () => {
    rescue.stop();
    await store.close();
    rmSync(dir, { recursive: true, force: true });
  });

  /** Sets the file's time to the test clock, so that the 15 minutes run on the test clock. */
  const touch = (at = now) => utimes(file, at / 1000, at / 1000);
  const linkIn = async () => /https:\/\/\S+/u.exec(await readFile(file, "utf8"))?.[0] ?? "";
  const tokenOf = (link: string) => link.slice(`${SITE}/rescue/`.length);

  it("does nothing without a file and reports a file without the keyword once", async () => {
    expect(await rescue.check()).toBe("nothing");
    await writeFile(file, "please help\n");
    expect(await rescue.check()).toBe("reported");
    expect(await rescue.check()).toBe("waiting");
    const entries = await store.log.query({ action: "rescue.file" });
    expect(entries).toHaveLength(1);
    expect(entries[0]!.result).toBe("refused");
    expect((await store.accounts.list()).length).toBe(2);
  });

  it("creates a new admin and a 15-minute link, and deletes the file afterwards", async () => {
    await writeFile(file, "emergency_access\n");
    expect(await rescue.check()).toBe("created");
    const content = await readFile(file, "utf8");
    expect(content.startsWith(RESCUE_HEADER)).toBe(true);
    expect(content).not.toMatch(/^password:/imu);
    expect((await stat(file)).mode & 0o777).toBe(0o600);
    const link = await linkIn();
    expect(link).toMatch(/^https:\/\/demo\.example\/rescue\/bas_rs_[\w-]+$/u);

    const admin = (await rescue.peek(tokenOf(link)))!;
    expect(admin.role).toBe("admin");
    expect(admin.name).toBe("Emergency admin 2026-12-01 09:00");
    expect(admin.email).toBe("rescue-20261201-090000@rescue.invalid");
    expect(await password.hasPassword(admin.id)).toBe(false);
    expect(events).toEqual([
      {
        event: { kind: "link", account: admin, created: true, at: now },
        admins: ["ada@example.org"],
      },
    ]);
    expect(await rescue.open({ account: ada, via: "session", viaId: "s" })).toEqual([admin]);
    expect(await rescue.open({ account: cy, via: "session", viaId: "s" })).toEqual([]);

    await touch();
    now += 14 * 60_000;
    expect(await rescue.check()).toBe("waiting");
    now += 2 * 60_000;
    expect(await rescue.peek(tokenOf(link))).toBeNull();
    expect(await rescue.check()).toBe("deleted");
    expect(await rescue.check()).toBe("nothing");
  });

  it("sets the password once; the new admin can sign in", async () => {
    await writeFile(file, "EMERGENCY_ACCESS");
    await rescue.check();
    const token = tokenOf(await linkIn());
    await expect(rescue.use(token, "short")).rejects.toBeInstanceOf(WeakPassword);
    const admin = (await rescue.use(token, "a new and long password"))!;
    expect(admin.role).toBe("admin");
    expect(await rescue.use(token, "a new and long password")).toBeNull();
    const signed = await flow.withPassword(admin.email, "a new and long password", context);
    expect(signed.status).toBe("signed-in");
    expect(events.map((e) => e.event.kind)).toEqual(["link", "used"]);
    const used = await store.log.query({ action: "rescue.used" });
    expect(used[0]).toMatchObject({ via: "rescue", target: admin.id, result: "ok" });
    expect(await log.verify()).toBeNull();

    // Renamed, the notice ends.
    await accounts.update(system, admin.id, { name: "Ada Two" });
    expect(await rescue.open(system)).toEqual([]);
  });

  it("gives an existing admin a new password, ends their sessions and resets the second factor", async () => {
    const begin = await factor.begin({ account: ada, via: "session", viaId: "s", fresh: true });
    const code = totp(fromBase32(begin.secret), stepAt(now));
    await factor.confirm({ account: ada, via: "session", viaId: "s", fresh: true }, code);
    await sessions.start(ada, context);
    await sessions.start(ada, context);
    expect(await factor.enabled(ada.id)).toBe(true);

    await writeFile(file, "EMERGENCY_ACCESS ADA@example.org\n");
    expect(await rescue.check()).toBe("created");
    const token = tokenOf(await linkIn());
    expect((await rescue.peek(token))!.id).toBe(ada.id);
    expect(await store.accounts.list()).toHaveLength(2);
    expect(await password.check("ada@example.org", "demo-password-ada", context)).toMatchObject({
      ok: true,
    });

    await rescue.use(token, "ada has a brand new password");
    expect(await store.sessions.listByAccount(ada.id)).toHaveLength(0);
    expect(await factor.enabled(ada.id)).toBe(false);
    expect(await password.check("ada@example.org", "demo-password-ada", context)).toEqual({
      ok: false,
    });
    const used = await store.log.query({ action: "rescue.used" });
    expect(used[0]!.details).toEqual({ created: false, sessionsEnded: 2 });
    expect((await store.log.query({ action: "second-factor.reset" }))[0]!.via).toBe("rescue");
    expect(await rescue.open(system)).toEqual([]);
  });

  it("refuses an address that is no active admin and says so in the file", async () => {
    await writeFile(file, "EMERGENCY_ACCESS cy@example.org");
    expect(await rescue.check()).toBe("refused");
    expect(await readFile(file, "utf8")).toContain("no active admin");
    expect(await linkIn()).toBe("");
    expect((await store.log.query({ action: "rescue.link" }))[0]!.result).toBe("refused");
    await touch(now - 16 * 60_000);
    expect(await rescue.check()).toBe("deleted");
  });

  describe("words and a folder of the app's earlier version (#351)", () => {
    let older: string;
    let again: Rescue;
    beforeEach(() => {
      older = join(dir, "keys");
      mkdirSync(older);
      again = new Rescue({
        store,
        log,
        clock: () => now,
        accounts,
        passwords: password,
        secondFactor: factor,
        file,
        publicUrl: SITE,
        keywords: ["NOTFALLZUGANG"],
        alsoIn: older,
      });
    });

    it("takes the earlier word, in any case, with or without an address", async () => {
      await writeFile(file, "Notfallzugang\n");
      expect(await again.check()).toBe("created");
      expect(await linkIn()).toMatch(/\/rescue\/bas_rs_/u);
      await writeFile(file, "NOTFALLZUGANG ada@example.org\n");
      expect(await again.check()).toBe("created");
      expect(await again.peek(tokenOf(await linkIn())))?.toMatchObject({ id: ada.id });
      // The default service knows only its own word.
      await writeFile(file, "NOTFALLZUGANG\n");
      expect(await rescue.check()).toBe("reported");
    });

    it("answers in the file of the earlier folder", async () => {
      const there = join(older, "RESCUE");
      await writeFile(there, "NOTFALLZUGANG\n");
      expect(await again.check()).toBe("created");
      const content = await readFile(there, "utf8");
      expect(content.startsWith(RESCUE_HEADER)).toBe(true);
      expect(content).toMatch(/https:\/\/demo\.example\/rescue\/bas_rs_/u);
      expect((await stat(there)).mode & 0o777).toBe(0o600);
      await expect(stat(file)).rejects.toThrow();
      await utimes(there, (now - 16 * 60_000) / 1000, (now - 16 * 60_000) / 1000);
      expect(await again.check()).toBe("deleted");
      expect(await again.check()).toBe("nothing");
    });

    it("says which words work for an unknown word, logged as before", async () => {
      await writeFile(file, "NOTFALL\n");
      expect(await again.check()).toBe("reported");
      const content = await readFile(file, "utf8");
      expect(content.startsWith(RESCUE_HEADER)).toBe(true);
      expect(content).toContain("Words that work: EMERGENCY_ACCESS, NOTFALLZUGANG.");
      expect(await linkIn()).toBe("");
      const [entry] = await store.log.query({ action: "rescue.file" });
      expect(entry).toMatchObject({ result: "refused", details: { reason: "unknown-keyword" } });
      expect((await store.accounts.list()).length).toBe(2);
      // The note deletes itself like a link.
      await touch(now - 16 * 60_000);
      expect(await again.check()).toBe("deleted");
    });

    it("refuses a keyword that could not be written in the file", () => {
      expect(
        () =>
          new Rescue({
            store,
            log,
            clock: () => now,
            accounts,
            passwords: password,
            secondFactor: factor,
            file,
            publicUrl: SITE,
            keywords: ["TWO WORDS"],
          }),
      ).toThrow(/only letters/u);
    });
  });

  it("keeps going when telling the admins fails", async () => {
    const failing = new Rescue({
      store,
      log,
      clock: () => now,
      accounts,
      passwords: password,
      secondFactor: factor,
      file,
      publicUrl: SITE,
      notify: () => Promise.reject(new Error("mail down")),
    });
    const made = await failing.issue();
    expect(made.created).toBe(true);
    expect((await store.log.query({ action: "rescue.notify" }))[0]!.result).toBe("failed");
  });

  it("serves the page only with a valid link", async () => {
    const all = chain(pageRoutes({ site: "Demo", flow, sessions, rescue }));
    const handle = (req: Request) => all(req, info);
    expect((await handle(new Request(`${SITE}/rescue/bas_rs_nope`)))!.status).toBe(410);

    const made = await rescue.issue();
    const path = new URL(made.link).pathname;
    const page = (await handle(new Request(made.link, { headers: { "accept-language": "de" } })))!;
    expect(page.status).toBe(200);
    expect(page.headers.get("referrer-policy")).toBe("same-origin");
    const body = await page.text();
    expect(body).toContain("Notfallzugang");
    expect(body).toContain(made.account.email);

    const send = (form: Record<string, string>, origin = SITE) =>
      handle(
        new Request(SITE + path, {
          method: "POST",
          headers: { "content-type": "application/x-www-form-urlencoded", origin },
          body: new URLSearchParams(form).toString(),
        }),
      );
    const foreign = (await send({ password: "x", repeat: "x" }, "https://evil.example"))!;
    expect(foreign.status).toBe(400);
    const mismatch = (await send({ password: "long password one", repeat: "long password two" }))!;
    expect(await mismatch.text()).toContain("not the same");
    const weak = (await send({ password: "short", repeat: "short" }))!;
    expect(await weak.text()).toContain("at least 10 characters");
    const ok = (await send({ password: "long password one", repeat: "long password one" }))!;
    expect(ok.status).toBe(200);
    expect(await ok.text()).toContain("The password is set");
    const again = (await send({ password: "long password one", repeat: "long password one" }))!;
    expect(again.status).toBe(410);
  });
});
