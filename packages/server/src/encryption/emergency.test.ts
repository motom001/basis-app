import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { Accounts, type Actor } from "../accounts/accounts.js";
import { Gateways } from "../http/address.js";
import { AuditLog } from "../log/audit.js";
import { setTestParameters } from "../signin/password-hash.js";
import { SecondFactor } from "../signin/second-factor.js";
import { Sessions } from "../signin/sessions.js";
import { PasswordSignIn } from "../signin/signin.js";
import { fromBase32, stepAt, totp } from "../signin/totp.js";
import { memoryStore } from "../store/memory.js";
import type { Account, Store } from "../store/types.js";
import {
  EmergencyAccess,
  type EmergencyEvent,
  emergencyAccounts,
  isHomeNetwork,
} from "./emergency.js";
import { Encryption } from "./encryption.js";
import { memorySettings } from "./ports.js";
import { encryptionRoutes } from "./routes.js";

beforeAll(() => setTestParameters({ m: 64, t: 1, p: 1 }));
afterAll(() => setTestParameters(null));

const SITE = "http://nas.home.arpa:8080";
const HOME = "192.168.1.20";
const INTERNET = "198.51.100.7";
const noGateways = new Gateways(() => ["172.17.0.1"]);
const system: Actor = { account: null, via: "system", viaId: null };
const get = (path: string, headers: Record<string, string> = {}) =>
  new Request(`${SITE}${path}`, { headers });
const form = (fields: Record<string, string>, headers: Record<string, string> = {}) =>
  new Request(`${SITE}/emergency`, {
    method: "POST",
    headers: { "content-type": "application/x-www-form-urlencoded", origin: SITE, ...headers },
    body: new URLSearchParams(fields).toString(),
  });
const codeOf = (pdf: Buffer) =>
  /\(([2-9A-HJ-NP-Z]{4}(?:-[2-9A-HJ-NP-Z]{4}){6})\)/u.exec(pdf.toString("latin1"))![1]!;

describe("home network", () => {
  it("counts private addresses, never a gateway, and distrusts proxy headers without a trusted proxy", () => {
    const r = (h: Record<string, string> = {}) => get("/emergency", h);
    expect(isHomeNetwork(r(), HOME, undefined, noGateways)).toBe(true);
    expect(isHomeNetwork(r(), "fd00::5", undefined, noGateways)).toBe(true);
    expect(isHomeNetwork(r(), INTERNET, undefined, noGateways)).toBe(false);
    expect(isHomeNetwork(r(), "172.17.0.1", undefined, noGateways)).toBe(false);
    const fwd = { "x-forwarded-for": INTERNET };
    expect(isHomeNetwork(r(fwd), HOME, undefined, noGateways)).toBe(false);
    expect(isHomeNetwork(r(fwd), HOME, true, noGateways)).toBe(false);
    expect(isHomeNetwork(r(fwd), HOME, ["10.0.0.2"], noGateways)).toBe(true);
    expect(isHomeNetwork(r({ "x-real-ip": HOME }), HOME, ["10.0.0.2"], noGateways)).toBe(false);
  });
});

describe("emergency code", () => {
  let dir: string;
  let now: number;
  let store: Store;
  let encryption: Encryption;
  let emergency: EmergencyAccess;
  let passwords: PasswordSignIn;
  let factor: SecondFactor;
  let sessions: Sessions;
  let ada: Account;
  let events: EmergencyEvent[];
  let routes: ReturnType<typeof encryptionRoutes>;
  let signedIn: Actor | null;

  beforeEach(async () => {
    dir = mkdtempSync(join(tmpdir(), "basis-emergency-"));
    now = Date.UTC(2026, 11, 12, 9);
    const clock = () => now;
    store = memoryStore({ clock });
    const settings = memorySettings();
    encryption = new Encryption({ folder: join(dir, "secrets"), settings, clock, app: "Demo" });
    await encryption.load();
    const log = new AuditLog(store, clock);
    const accounts = new Accounts(store, log, clock);
    passwords = new PasswordSignIn(store, log, clock);
    sessions = new Sessions(store, log, clock);
    factor = new SecondFactor(store, log, clock, encryption.key, "Demo");
    ada = await accounts.create(system, { email: "ada@example.org", name: "Ada", role: "admin" });
    await accounts.create(system, { email: "cy@example.org", name: "Cy" });
    await passwords.setPassword(system, ada.id, "old-password-ada");
    events = [];
    emergency = new EmergencyAccess({
      encryption,
      settings,
      accounts: emergencyAccounts({ store, passwords, secondFactor: factor }),
      short: store.short,
      trust: (a) => a === "10.0.0.2",
      gateways: noGateways,
      clock,
      notify: async (e) => void events.push(e),
    });
    signedIn = null;
    routes = encryptionRoutes(encryption, {
      authenticate: async () => signedIn,
      emergency,
      app: "Demo",
    });
  });
  afterEach(() => rmSync(dir, { recursive: true, force: true }));

  const sheetCode = async () => codeOf(await encryption.sheet({ id: ada.id, name: "Ada" }, "en"));

  it("offers the admins only after the right code, and blocks 30 seconds after a wrong one", async () => {
    const code = await sheetCode();
    const request = get("/emergency");
    await expect(emergency.check(request, HOME, "2".repeat(28))).rejects.toMatchObject({
      key: "emergencyWrong",
    });
    await expect(emergency.check(request, HOME, code)).rejects.toMatchObject({
      key: "emergencyWait",
    });
    // Another range is not blocked.
    expect((await emergency.check(request, "192.168.1.21", code)).map((a) => a.email)).toEqual([
      "ada@example.org",
    ]);
    now += 30_000;
    expect(await emergency.wait(HOME)).toBe(0);
    expect(await emergency.check(request, HOME, code)).toHaveLength(1);
  });

  it("reports many wrong codes bundled, once an hour", async () => {
    await sheetCode();
    for (let i = 0; i < 6; i++)
      await emergency.check(get("/emergency"), `192.168.2.${i}`, "x").catch(() => undefined);
    expect(events.filter((e) => e.kind === "failures")).toHaveLength(1);
    expect(events[0]).toMatchObject({ failures: 5, address: "192.168.2.0/24" });
  });

  it("works from the home network only, unless an admin allows the internet", async () => {
    const code = await sheetCode();
    await expect(emergency.check(get("/emergency"), INTERNET, code)).rejects.toMatchObject({
      key: "emergencyHome",
    });
    await expect(
      emergency.setInternet(
        { account: { ...ada, role: "person" }, via: "session", viaId: null },
        true,
      ),
    ).rejects.toMatchObject({ status: 403 });
    expect(
      (await emergency.setInternet({ account: ada, via: "session", viaId: null }, true)).internet,
    ).toBe(true);
    expect(await emergency.check(get("/emergency"), INTERNET, code)).toHaveLength(1);
  });

  it("sets a new password, ends the sessions, resets the second factor, and works once", async () => {
    const actor: Actor = { account: ada, via: "session", viaId: null, fresh: true };
    const setup = await factor.begin(actor);
    await factor.confirm(actor, totp(fromBase32(setup.secret.replace(/ /gu, "")), stepAt(now)));
    await sessions.start(ada, { address: HOME, userAgent: "test" });
    const code = await sheetCode();
    const input = { code, account: ada.id, password: "short" };
    await expect(emergency.redeem(get("/emergency"), HOME, input)).rejects.toMatchObject({
      key: "emergencyWeak",
    });
    expect(events).toEqual([]);
    const done = await emergency.redeem(get("/emergency"), HOME, {
      ...input,
      password: "a-new-password-for-ada",
    });
    expect(done.email).toBe("ada@example.org");
    expect(events).toMatchObject([{ kind: "used", account: { id: ada.id } }]);
    expect(await factor.enabled(ada.id)).toBe(false);
    expect(await store.sessions.listByAccount(ada.id)).toEqual([]);
    const check = await passwords.check("ada@example.org", "a-new-password-for-ada", {
      address: HOME,
      userAgent: "test",
    });
    expect(check.ok).toBe(true);
    expect((await emergency.uses()).map((u) => u.name)).toEqual(["Ada"]);
    now += 60_000;
    await expect(emergency.check(get("/emergency"), HOME, code)).rejects.toMatchObject({
      key: "emergencyWrong",
    });
    expect(await encryption.notice("en")).toMatch(/was used/u);
  });

  it("serves the emergency page step by step", async () => {
    const code = await sheetCode();
    const info = { address: HOME };
    const first = (await routes(get("/emergency", { "accept-language": "de" }), info))!;
    expect(first.status).toBe(200);
    expect(await first.text()).toContain("Notfallcode");
    expect((await routes(get("/emergency"), { address: INTERNET }))!.status).toBe(403);
    const foreign = await routes(form({ code }, { origin: "https://evil.example" }), info);
    expect(await foreign!.text()).toContain("another page");
    const step2 = (await routes(form({ code }), info))!;
    const page = await step2.text();
    expect(page).toContain(`value="${ada.id}"`);
    expect(page).not.toContain("cy@example.org");
    const mismatch = await routes(
      form({ code, account: ada.id, password: "a-new-password-for-ada", repeat: "x" }),
      info,
    );
    expect(await mismatch!.text()).toContain("differ");
    const done = await routes(
      form({
        code,
        account: ada.id,
        password: "a-new-password-for-ada",
        repeat: "a-new-password-for-ada",
      }),
      info,
    );
    expect(await done!.text()).toContain("The new password for ada@example.org is set");
  });

  it("answers the admin routes: status, sheet as PDF, key change, emergency setting", async () => {
    const api = (path: string, method = "GET", body?: unknown) =>
      new Request(`${SITE}/api/encryption${path}`, {
        method,
        ...(body === undefined ? {} : { body: JSON.stringify(body) }),
      });
    expect((await routes(api("")))!.status).toBe(401);
    signedIn = { account: { ...ada, role: "person" }, via: "session", viaId: null };
    expect((await routes(api("")))!.status).toBe(403);
    // Never while an admin is signed in as another person (#347).
    signedIn = {
      account: { ...ada, role: "person" },
      via: "session",
      viaId: null,
      fresh: true,
      signedInBy: { id: "admin", name: "Admin" },
    };
    const signedInAs = (await routes(api("/sheet")))!;
    expect(signedInAs.status).toBe(403);
    expect(await signedInAs.json()).toMatchObject({ error: "signedInAs" });
    signedIn = { account: { ...ada, locale: "de" }, via: "session", viaId: null };
    const status = (await (await routes(api("")))!.json()) as { notice: string };
    expect(status).toMatchObject({
      state: "ready",
      stateText: "vorhanden",
      sheet: { downloadedAt: null },
      emergency: { internet: false },
    });
    expect(status.notice).toMatch(/Notfallblatt/u);
    const stale = (await routes(api("/sheet")))!;
    expect(stale.status).toBe(403);
    expect(await stale.json()).toMatchObject({ error: "freshSignIn" });
    expect(await encryption.emergencySheetDownloaded()).toBe(false);
    signedIn = { account: { ...ada, locale: "de" }, via: "session", viaId: null, fresh: true };
    const sheet = (await routes(api("/sheet")))!;
    expect(sheet.headers.get("content-type")).toBe("application/pdf");
    expect(sheet.headers.get("content-disposition")).toContain("notfallblatt.pdf");
    const bytes = Buffer.from(await sheet.arrayBuffer());
    expect(bytes.subarray(0, 4).toString()).toBe("%PDF");
    expect(await encryption.emergencySheetDownloaded()).toBe(true);
    expect((await routes(api("/change", "POST", {})))!.status).toBe(400);
    const change = (await (await routes(api("/change", "POST", { confirm: true })))!.json()) as {
      after: string;
    };
    expect(change.after).toBe(encryption.fingerprint);
    expect((await routes(api("/key", "POST")))!.status).toBe(409);
    const setting = await (await routes(api("/emergency", "PUT", { internet: true })))!.json();
    expect(setting).toMatchObject({ internet: true, by: "Ada" });
    expect((await routes(api("/sheet", "POST")))!.status).toBe(405);
    expect(await routes(api("/other"))).toBeUndefined();
    expect(await routes(get("/elsewhere"))).toBeUndefined();
  });
});
