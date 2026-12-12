import { randomBytes } from "node:crypto";
import { Accounts, type Actor } from "../accounts/accounts.js";
import { NotFresh, Refused } from "../errors.js";
import { chain, type RequestInfo } from "../http/node.js";
import { AuditLog } from "../log/audit.js";
import { pageRoutes } from "../pages/routes.js";
import { memoryStore } from "../store/memory.js";
import type { Account, Store } from "../store/types.js";
import { SignInFlow } from "./flow.js";
import { SignInGuard } from "./guard.js";
import { type LinkMail, PasswordLinks } from "./links.js";
import { setTestParameters } from "./password-hash.js";
import { SecondFactor } from "./second-factor.js";
import { Sessions } from "./sessions.js";
import { PasswordSignIn, WeakPassword } from "./signin.js";

const SITE = "https://demo.example";
const info: RequestInfo = { address: "198.51.100.7", origin: SITE, https: true };
const system: Actor = { account: null, via: "system", viaId: null };
const context = { address: "198.51.100.7", userAgent: "test" };

beforeAll(() => setTestParameters({ m: 64, t: 1, p: 1 }));
afterAll(() => setTestParameters(null));

describe("invitations and password links (#41)", () => {
  let now: number;
  let store: Store;
  let accounts: Accounts;
  let password: PasswordSignIn;
  let sessions: Sessions;
  let flow: SignInFlow;
  let mails: LinkMail[];
  let mailFails: boolean;
  let links: PasswordLinks;
  let quiet: PasswordLinks;
  let ada: Account;
  let bo: Account;

  const admin = (fresh = true): Actor => ({ account: ada, via: "session", viaId: "s", fresh });
  const tokenOf = (link: string) => link.slice(`${SITE}/password/`.length);

  beforeEach(async () => {
    now = Date.UTC(2026, 11, 1, 9);
    const clock = () => now;
    store = memoryStore({ clock });
    const log = new AuditLog(store, clock);
    accounts = new Accounts(store, log, clock);
    password = new PasswordSignIn(store, log, clock);
    sessions = new Sessions(store, log, clock);
    flow = new SignInFlow(
      store,
      log,
      clock,
      password,
      new SecondFactor(store, log, clock, randomBytes(32), "Demo"),
      sessions,
      new SignInGuard(store, log, clock),
    );
    mails = [];
    mailFails = false;
    const options = { store, log, clock, passwords: password, publicUrl: SITE };
    links = new PasswordLinks({
      ...options,
      send: async (mail) => {
        if (mailFails) throw new Error("mail server down");
        mails.push(mail);
      },
    });
    quiet = new PasswordLinks(options);
    ada = await accounts.create(system, { email: "ada@example.org", name: "Ada", role: "admin" });
    bo = await accounts.create(system, { email: "bo@example.org", name: "Bo" });
    await password.setPassword(system, ada.id, "demo-password-ada");
  });

  it("invites by mail for 7 days; a new link ends the old one", async () => {
    const first = await links.issue(admin(false), bo.id);
    expect(first).toEqual({ sent: true, purpose: "invite", expiresAt: now + 7 * 24 * 3600_000 });
    expect(mails[0]!.account.id).toBe(bo.id);
    const old = tokenOf(mails[0]!.link);
    expect((await links.peek(old))?.purpose).toBe("invite");

    await links.issue(admin(false), bo.id);
    expect(await links.peek(old)).toBeNull();
    const current = tokenOf(mails[1]!.link);
    now += 7 * 24 * 3600_000 - 1;
    expect(await links.peek(current)).not.toBeNull();
    now += 1;
    expect(await links.peek(current)).toBeNull();
  });

  it("sets the password once and refuses a weak one without using up the link", async () => {
    await links.issue(admin(false), bo.id);
    const token = tokenOf(mails[0]!.link);
    await expect(links.use(token, "short")).rejects.toBeInstanceOf(WeakPassword);
    expect((await links.use(token, "bo picks a long password"))!.id).toBe(bo.id);
    expect(await links.use(token, "bo picks a long password")).toBeNull();
    expect(
      (await flow.withPassword("bo@example.org", "bo picks a long password", context)).status,
    ).toBe("signed-in");
    const log = await store.log.query({ action: "password.link" });
    expect(log.map((e) => e.action).sort()).toEqual(["password.link", "password.link.used"]);
    expect(JSON.stringify(await store.log.query({}))).not.toContain("bas_pl_");
  });

  it("gives a password link for one hour; the old password works until a new one is set", async () => {
    await password.setPassword(system, bo.id, "demo-password-bo");
    const made = await links.issue(admin(false), bo.id);
    expect(made).toMatchObject({ sent: true, purpose: "reset", expiresAt: now + 3600_000 });
    expect((await password.check("bo@example.org", "demo-password-bo", context)).ok).toBe(true);
    now += 3600_000;
    expect(await links.peek(tokenOf(mails[0]!.link))).toBeNull();
    // Mailed links of a used account leave no notice: the person gets the mail themselves.
    expect(await links.unseen(bo.id)).toEqual([]);
  });

  it("shows the link without mail; for a used account only with a fresh sign-in, and tells the person", async () => {
    const invite = await quiet.issue(admin(false), bo.id);
    expect(invite).toMatchObject({ sent: false, purpose: "invite" });
    expect(await links.unseen(bo.id)).toEqual([]);

    await password.setPassword(system, bo.id, "demo-password-bo");
    await expect(quiet.issue(admin(false), bo.id)).rejects.toBeInstanceOf(NotFresh);
    expect(await quiet.open(bo.id)).toMatchObject({ expiresAt: expect.any(Number) });
    const shown = await quiet.issue(admin(), bo.id);
    expect(shown).toMatchObject({ sent: false, purpose: "reset" });
    expect(await links.unseen(bo.id)).toEqual([{ at: now, by: "Ada", seen: false }]);
    await links.markSeen(bo.id);
    expect(await links.unseen(bo.id)).toEqual([]);
    expect(await links.notices(bo.id)).toHaveLength(1);
  });

  it("falls back to showing the link when the mail fails, and offers a QR code for one hour", async () => {
    mailFails = true;
    const made = await links.issue(admin(false), bo.id);
    expect(made).toMatchObject({ sent: false, mailError: "mail server down" });
    mailFails = false;
    const qr = await links.issue(admin(false), bo.id, { qr: true });
    expect(qr).toMatchObject({ sent: false, expiresAt: now + 3600_000 });
    expect(qr.sent === false && qr.qrSvg).toContain("<svg");
    await password.setPassword(system, bo.id, "demo-password-bo");
    mailFails = true;
    await expect(links.issue(admin(false), bo.id)).rejects.toBeInstanceOf(NotFresh);
    expect(await links.open(bo.id)).toBeNull();
  });

  it("is for admins only, and not for locked accounts", async () => {
    const person: Actor = { account: bo, via: "session", viaId: "s", fresh: true };
    await expect(links.issue(person, ada.id)).rejects.toBeInstanceOf(Refused);
    await accounts.lock(admin(), bo.id);
    await expect(links.issue(admin(), bo.id)).rejects.toBeInstanceOf(Refused);
  });

  it("gives no password link to an account that may sign in only through the provider", async () => {
    let allowed = true;
    const guarded = new PasswordLinks({
      store,
      log: new AuditLog(store, () => now),
      clock: () => now,
      passwords: password,
      publicUrl: SITE,
      passwordAllowed: async () => allowed,
    });
    const made = await guarded.issue(admin(), bo.id);
    if (made.sent) throw new Error("not shown");
    allowed = false;
    expect(await guarded.peek(tokenOf(made.link))).toBeNull();
    expect(await guarded.use(tokenOf(made.link), "bo picks a long password")).toBeNull();
    await expect(guarded.issue(admin(), bo.id)).rejects.toMatchObject({
      code: "invalid",
      message: "provider-only",
    });
  });

  it("serves the page and shows the notice after the next sign-in", async () => {
    const all = chain(pageRoutes({ site: "Demo", flow, sessions, links: quiet }));
    const handle = (req: Request) => all(req, info);
    const post = (path: string, form: Record<string, string>, cookie = "") =>
      handle(
        new Request(SITE + path, {
          method: "POST",
          headers: { "content-type": "application/x-www-form-urlencoded", origin: SITE, cookie },
          body: new URLSearchParams(form).toString(),
        }),
      );

    expect((await handle(new Request(`${SITE}/password/bas_pl_nope`)))!.status).toBe(410);
    const made = await quiet.issue(admin(), bo.id);
    if (made.sent) throw new Error("not shown");
    const path = new URL(made.link).pathname;
    const page = await (await handle(new Request(made.link)))!.text();
    expect(page).toContain("Set a password for Bo (bo@example.org)");
    const done = (await post(path, {
      password: "bo picks a long password",
      repeat: "bo picks a long password",
    }))!;
    expect(await done.text()).toContain("The password is set");

    // An admin is shown a password link for Bo's account now: Bo sees it after the next sign-in.
    await quiet.issue(admin(), bo.id);
    const signIn = (await post("/signin", {
      email: "bo@example.org",
      password: "bo picks a long password",
      next: "/account/apps",
    }))!;
    expect(signIn.headers.get("location")).toBe("/account/notices?next=%2Faccount%2Fapps");
    const cookie = signIn.headers.get("set-cookie")!.split(";")[0]!;
    const notices = await (await handle(
      new Request(`${SITE}/account/notices?next=%2Faccount%2Fapps`, { headers: { cookie } }),
    ))!.text();
    expect(notices).toContain("Ada was shown a password link for your account");
    const ok = (await post("/account/notices", { next: "/account/apps" }, cookie))!;
    expect(ok.headers.get("location")).toBe("/account/apps");
    expect(await quiet.unseen(bo.id)).toEqual([]);
  });
});
