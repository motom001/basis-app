import type { RequestInfo } from "../http/node.js";
import {
  Accounts,
  AuditLog,
  FirstSetup,
  PasswordSignIn,
  Sessions,
  firstSetupRoutes,
  memoryStore,
  sessionOf,
  setPasswordTestParameters,
  type Handler,
  type Store,
} from "../index.js";

const SITE = "https://demo.example";
const info: RequestInfo = { address: "198.51.100.7", origin: SITE, https: true };
const ADA = { name: "Ada", email: "ada@example.org", password: "a made-up password 42" };

describe("the first start (#665)", () => {
  let store: Store;
  let sessions: Sessions;
  let passwords: PasswordSignIn;
  let setup: FirstSetup;
  let handle: Handler;

  const start = () => {
    const log = new AuditLog(store, Date.now);
    const accounts = new Accounts(store, log, Date.now);
    passwords = new PasswordSignIn(store, log, Date.now);
    sessions = new Sessions(store, log, Date.now);
    setup = new FirstSetup({ store, accounts, passwords });
    handle = firstSetupRoutes({ setup, sessions, home: "/notes" });
  };
  const page = (path: string, accept = "text/html,*/*") =>
    handle(new Request(`${SITE}${path}`, { headers: { accept } }), info);
  const post = (body: unknown, headers: Record<string, string> = {}) =>
    handle(
      new Request(`${SITE}/api/setup`, {
        method: "POST",
        headers: { origin: SITE, "content-type": "application/json", ...headers },
        body: typeof body === "string" ? body : JSON.stringify(body),
      }),
      info,
    );
  const error = async (answer: ReturnType<typeof post>) => {
    const r = (await answer) as Response;
    const { error: why } = (await r.json()) as { error?: string };
    return [r.status, why];
  };

  beforeAll(() => setPasswordTestParameters({ m: 64, t: 1, p: 1 }));
  afterAll(() => setPasswordTestParameters(null));
  beforeEach(() => {
    store = memoryStore();
    start();
  });

  it("leads every page to the setup, but neither files nor the API", async () => {
    for (const path of ["/", "/signin", "/workbench/log"])
      expect((await page(path))?.headers.get("location"), path).toBe("/setup");
    expect(await page("/setup")).toBeNull();
    expect(await page("/assets/main.js", "*/*")).toBeNull();
    expect(await page("/api/status", "application/json")).toBeNull();
    expect(await (await page("/api/setup"))?.json()).toEqual({ open: true, minLength: 10 });
  });

  it("makes the admin, signs in and closes for good, also after a restart", async () => {
    const answer = await post({ ...ADA, locale: "de" });
    expect(answer?.status).toBe(201);
    const cookie = answer?.headers.get("set-cookie")?.split(";")[0] ?? "";
    const who = await sessionOf(sessions, new Request(SITE, { headers: { cookie } }), info);
    expect(who?.account).toMatchObject({ email: ADA.email, role: "admin", locale: "de" });
    const context = { address: "", userAgent: "" };
    expect((await passwords.check(ADA.email, ADA.password, context)).ok).toBe(true);
    for (const restart of [() => {}, start]) {
      restart();
      expect((await page("/setup"))?.headers.get("location")).toBe("/notes");
      expect(await page("/")).toBeNull();
      expect(await (await page("/api/setup"))?.json()).toMatchObject({ open: false });
      expect(await error(post({ ...ADA, email: "eve@example.org" }))).toEqual([409, "done"]);
    }
    expect(await store.accounts.list()).toHaveLength(1);
  });

  it("stays closed for an app that has any account, also a locked one", async () => {
    const existing = { id: "1", email: "lea@example.org", name: "Lea", role: "person" } as const;
    await store.accounts.create({ ...existing, locked: true, locale: null }, 0);
    expect(await setup.open()).toBe(false);
    expect(await error(post(ADA))).toEqual([409, "done"]);
  });

  it("lets only the first of two people in", async () => {
    const both = await Promise.all([post(ADA), post({ ...ADA, email: "eve@example.org" })]);
    expect(both.map((r) => r?.status).sort()).toEqual([201, 409]);
    expect(await store.accounts.list()).toHaveLength(1);
  });

  it("says what does not fit and leaves nothing behind", async () => {
    expect(await error(post({ ...ADA, name: " " }))).toEqual([422, "name"]);
    expect(await error(post({ ...ADA, email: "ada" }))).toEqual([422, "email"]);
    expect(await error(post({ ...ADA, password: "short" }))).toEqual([422, "too-short"]);
    expect(await error(post({ ...ADA, password: "password1234" }))).toEqual([422, "common"]);
    expect((await post("no json"))?.status).toBe(422);
    expect((await post("null"))?.status).toBe(422);
    expect(await store.accounts.list()).toEqual([]);
    expect(await setup.open()).toBe(true);
  });

  it("takes the account back when the password cannot be saved, so that the setup stays open", async () => {
    vi.spyOn(passwords, "setPassword").mockRejectedValueOnce(new Error("disk full"));
    await expect(post(ADA)).rejects.toThrow("disk full");
    expect(await setup.open()).toBe(true);
    expect((await post(ADA))?.status).toBe(201);
  });

  it("refuses a form of another site and other methods", async () => {
    expect(await error(post(ADA, { origin: "https://evil.example" }))).toEqual([403, "foreign"]);
    const put = await handle(new Request(`${SITE}/api/setup`, { method: "PUT" }), info);
    expect(put?.status).toBe(405);
  });
});
