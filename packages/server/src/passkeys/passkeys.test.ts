import { createHash, generateKeyPairSync, type KeyObject, randomBytes, sign } from "node:crypto";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { Accounts, type Actor } from "../accounts/accounts.js";
import { NotFresh } from "../errors.js";
import { chain, type RequestInfo } from "../http/node.js";
import { AuditLog } from "../log/audit.js";
import { pageRoutes } from "../pages/routes.js";
import { Rescue } from "../rescue/rescue.js";
import { SignInFlow } from "../signin/flow.js";
import { SignInGuard } from "../signin/guard.js";
import { setTestParameters } from "../signin/password-hash.js";
import { SecondFactor } from "../signin/second-factor.js";
import { Sessions } from "../signin/sessions.js";
import { PasswordSignIn } from "../signin/signin.js";
import { fromBase32, stepAt, totp } from "../signin/totp.js";
import { memoryStore } from "../store/memory.js";
import { sqliteStore } from "../store/sqlite.js";
import type { Account, Session, Store } from "../store/types.js";
import {
  type PasskeyKey,
  type PasskeyWarning,
  PasskeyCeremony,
  accountFromAnswer,
} from "./ceremony.js";
import {
  PASSKEY_OPEN_PER_ADDRESS,
  PasskeyRefused,
  Passkeys,
  cleanPasskeyName,
  memorySettings,
} from "./passkeys.js";
import { relyingParty } from "./relying-party.js";
import { passkeyRoutes } from "./routes.js";
import { localeOf, text, texts } from "./texts.js";

const SITE = "https://app.example.org";
const info: RequestInfo = { address: "198.51.100.7", origin: SITE, https: true };
const context = { address: info.address, userAgent: "test" };
const system: Actor = { account: null, via: "system", viaId: null };

beforeAll(() => setTestParameters({ m: 64, t: 1, p: 1 }));
afterAll(() => setTestParameters(null));

/* ---------- A made-up authenticator: ES256 key, "none" attestation ---------- */

const b64u = (b: Buffer | Uint8Array) => Buffer.from(b).toString("base64url");
const sha256 = (b: Buffer | string) => createHash("sha256").update(b).digest();

function cborBytes(b: Uint8Array): Buffer {
  const head =
    b.length < 24
      ? Buffer.from([0x40 + b.length])
      : b.length < 256
        ? Buffer.from([0x58, b.length])
        : Buffer.from([0x59, b.length >> 8, b.length & 255]);
  return Buffer.concat([head, b]);
}
const cborText = (s: string) => Buffer.concat([Buffer.from([0x60 + s.length]), Buffer.from(s)]);

class Authenticator {
  readonly credentialId = randomBytes(16);
  private readonly key: KeyObject;
  private readonly cose: Buffer;
  counter: number;
  /** Set to simulate a device without user verification. */
  verifies = true;

  constructor(startCounter = 0) {
    const { privateKey, publicKey } = generateKeyPairSync("ec", { namedCurve: "P-256" });
    this.key = privateKey;
    this.counter = startCounter;
    const jwk = publicKey.export({ format: "jwk" });
    const x = Buffer.from(jwk.x!, "base64url");
    const y = Buffer.from(jwk.y!, "base64url");
    // COSE_Key {1: 2 (EC2), 3: -7 (ES256), -1: 1 (P-256), -2: x, -3: y}
    this.cose = Buffer.concat([
      Buffer.from([0xa5, 0x01, 0x02, 0x03, 0x26, 0x20, 0x01, 0x21]),
      cborBytes(x),
      Buffer.from([0x22]),
      cborBytes(y),
    ]);
  }

  get id() {
    return b64u(this.credentialId);
  }

  private authData(rpId: string, attested: boolean): Buffer {
    const counter = Buffer.alloc(4);
    counter.writeUInt32BE(this.counter);
    const flags = 0x01 | (this.verifies ? 0x04 : 0) | (attested ? 0x40 : 0);
    const parts: Uint8Array[] = [sha256(rpId), Buffer.from([flags]), counter];
    if (attested) {
      const len = Buffer.alloc(2);
      len.writeUInt16BE(this.credentialId.length);
      parts.push(Buffer.alloc(16), len, this.credentialId, this.cose);
    }
    return Buffer.concat(parts);
  }

  create(options: { challenge: string; rp: { id?: string } }, origin = SITE) {
    const clientData = Buffer.from(
      JSON.stringify({
        type: "webauthn.create",
        challenge: options.challenge,
        origin,
        crossOrigin: false,
      }),
    );
    const attestation = Buffer.concat([
      Buffer.from([0xa3]),
      cborText("fmt"),
      cborText("none"),
      cborText("attStmt"),
      Buffer.from([0xa0]),
      cborText("authData"),
      cborBytes(this.authData(options.rp.id!, true)),
    ]);
    return {
      id: this.id,
      rawId: this.id,
      type: "public-key",
      clientExtensionResults: {},
      response: {
        clientDataJSON: b64u(clientData),
        attestationObject: b64u(attestation),
        transports: ["internal"],
      },
    };
  }

  get(options: { challenge: string; rpId?: string }, userHandle: string, origin = SITE) {
    const clientData = Buffer.from(
      JSON.stringify({
        type: "webauthn.get",
        challenge: options.challenge,
        origin,
        crossOrigin: false,
      }),
    );
    const authData = this.authData(options.rpId!, false);
    const signature = sign("sha256", Buffer.concat([authData, sha256(clientData)]), this.key);
    return {
      id: this.id,
      rawId: this.id,
      type: "public-key",
      clientExtensionResults: {},
      response: {
        clientDataJSON: b64u(clientData),
        authenticatorData: b64u(authData),
        signature: b64u(signature),
        userHandle: b64u(Buffer.from(userHandle)),
      },
    };
  }
}

/** JSON answers of the routes, loosely typed for the tests. */
const jsonOf = async (res: Response | Promise<Response>): Promise<any> => (await res).json();

/* ---------- Setup ---------- */

interface World {
  now: number;
  store: Store;
  log: AuditLog;
  accounts: Accounts;
  password: PasswordSignIn;
  sessions: Sessions;
  factor: SecondFactor;
  flow: SignInFlow;
  guard: SignInGuard;
  passkeys: Passkeys;
  publicUrl: string | null;
  ada: Account;
  bo: Account;
}

async function world(store: Store, clockRef: { now: number }): Promise<World> {
  const clock = () => clockRef.now;
  const log = new AuditLog(store, clock);
  const accounts = new Accounts(store, log, clock);
  const password = new PasswordSignIn(store, log, clock);
  const sessions = new Sessions(store, log, clock);
  const factor = new SecondFactor(store, log, clock, randomBytes(32), "Demo");
  const guard = new SignInGuard(store, log, clock);
  const flow = new SignInFlow(store, log, clock, password, factor, sessions, guard);
  const w = { publicUrl: SITE as string | null } as World;
  const passkeys = new Passkeys({
    store,
    log,
    clock,
    name: "Demo",
    publicUrl: () => w.publicUrl,
    secondFactor: factor,
    guard,
    sessions,
  }).attach(flow);
  const ada = await accounts.create(system, {
    email: "ada@example.org",
    name: "Ada",
    role: "admin",
  });
  const bo = await accounts.create(system, { email: "bo@example.org", name: "Bo" });
  await password.setPassword(system, ada.id, "demo-password-ada");
  await password.setPassword(system, bo.id, "demo-password-bo");
  return Object.assign(w, {
    get now() {
      return clockRef.now;
    },
    store,
    log,
    accounts,
    password,
    sessions,
    factor,
    flow,
    guard,
    passkeys,
    ada,
    bo,
  });
}

async function signedIn(w: World, account: Account): Promise<{ session: Session; actor: Actor }> {
  const { session } = await w.sessions.start(account, context);
  return { session, actor: { account, via: "session", viaId: session.id, fresh: true } };
}

async function register(w: World, actor: Actor, device: Authenticator, name = "Phone") {
  const options = await w.passkeys.beginRegistration(actor, SITE);
  return w.passkeys.finishRegistration(actor, device.create(options), name);
}

/* ---------- Tests ---------- */

describe("relying party", () => {
  it("needs HTTPS and a name; localhost over http only for trying out", () => {
    expect(relyingParty("https://app.example.org/x", "Demo")).toEqual({
      rpId: "app.example.org",
      origin: SITE,
      name: "Demo",
    });
    expect(relyingParty("http://app.example.org", "Demo")).toBeNull();
    expect(relyingParty("https://192.0.2.1", "Demo")).toBeNull();
    expect(relyingParty("https://[2001:db8::1]", "Demo")).toBeNull();
    expect(relyingParty("http://localhost:8080", "Demo")?.rpId).toBe("localhost");
    expect(relyingParty("http://localhost:8080", "Demo", true)).toBeNull();
    expect(relyingParty(null, "Demo")).toBeNull();
  });

  it("cleans names", () => {
    expect(cleanPasskeyName("  My\u0007  phone ", "x")).toBe("My phone");
    expect(cleanPasskeyName("", "Passkey 1")).toBe("Passkey 1");
    expect(cleanPasskeyName("a".repeat(100), "x")).toHaveLength(60);
  });
});

describe("passkey texts", () => {
  it("English and German have the same keys and placeholders, none empty", () => {
    expect(Object.keys(texts.de).sort()).toEqual(Object.keys(texts.en).sort());
    const names = (s: string) => [...s.matchAll(/\{(\w+)\}/g)].map((m) => m[1]).sort();
    for (const k of Object.keys(texts.en) as (keyof typeof texts.en)[]) {
      expect(texts.en[k].trim(), k).not.toBe("");
      expect(names(texts.de[k]), k).toEqual(names(texts.en[k]));
    }
    expect(text("de-AT", "name.default", { nr: 2 })).toBe("Passkey 2");
    expect(text("fr", "error.https", { app: "Demo" })).toContain("Demo");
    expect(localeOf("DE")).toBe("de");
  });

  it("memory settings keep JSON values", async () => {
    const s = memorySettings();
    await s.set("passkeys.x", { a: 1 });
    expect(await s.get("passkeys.x")).toEqual({ a: 1 });
    expect(await s.get("passkeys.y")).toBeNull();
  });
});

const stores: [string, () => { store: Store; done: () => void }][] = [
  ["memory", () => ({ store: memoryStore({ clock: () => clockRef.now }), done: () => {} })],
  [
    "sqlite",
    () => {
      const dir = mkdtempSync(join(tmpdir(), "basis-passkeys-"));
      const store = sqliteStore({ path: join(dir, "t.db"), clock: () => clockRef.now });
      return { store, done: () => rmSync(dir, { recursive: true, force: true }) };
    },
  ],
];
const clockRef = { now: 0 };

describe.each(stores)("passkeys on the %s store", (_name, open) => {
  let w: World;
  let done: () => void;
  beforeEach(async () => {
    clockRef.now = Date.UTC(2026, 11, 1, 9);
    const opened = open();
    done = opened.done;
    w = await world(opened.store, clockRef);
  });
  afterEach(async () => {
    await w.store.close();
    done();
  });

  it("adds a passkey with a fresh sign-in, stores only public data, and lists it", async () => {
    const { actor } = await signedIn(w, w.ada);
    await expect(
      w.passkeys.beginRegistration({ ...actor, fresh: false } as Actor, SITE),
    ).rejects.toThrow(NotFresh);
    const device = new Authenticator();
    const added = await register(w, actor, device);
    expect(added).toMatchObject({ name: "Phone", fits: true, rpId: "app.example.org" });
    const stored = (await w.store.passkeys.listByAccount(w.ada.id))[0]!;
    expect(stored.credentialId).toBe(device.id);
    expect(Object.keys(stored)).not.toContain("privateKey");
    const log = await w.store.log.query({ action: "passkey.add" });
    expect(JSON.stringify(log)).not.toContain(device.id);
    // The same device twice: refused.
    await expect(register(w, actor, device)).rejects.toMatchObject({ reason: "duplicate" });
  });

  it("uses a registration challenge once and for five minutes only", async () => {
    const { actor } = await signedIn(w, w.ada);
    const device = new Authenticator();
    const options = await w.passkeys.beginRegistration(actor, SITE);
    clockRef.now += 5 * 60_000 + 1;
    await expect(
      w.passkeys.finishRegistration(actor, device.create(options), "x"),
    ).rejects.toMatchObject({ reason: "expired" });
  });

  it("refuses without HTTPS and from a foreign origin", async () => {
    const { actor } = await signedIn(w, w.ada);
    w.publicUrl = null;
    await expect(
      w.passkeys.beginRegistration(actor, "http://192.0.2.1:8080"),
    ).rejects.toMatchObject({
      reason: "https",
    });
    w.publicUrl = SITE;
    const options = await w.passkeys.beginRegistration(actor, SITE);
    await expect(
      w.passkeys.finishRegistration(
        actor,
        new Authenticator().create(options, "https://evil.example"),
        "x",
      ),
    ).rejects.toMatchObject({ reason: "invalid" });
  });

  it("signs in with a passkey alone, with sign-in protection", async () => {
    const { actor } = await signedIn(w, w.bo);
    const device = new Authenticator();
    await register(w, actor, device);
    const start = await w.passkeys.beginSignIn(SITE, info.address);
    expect(start.options.allowCredentials ?? []).toEqual([]);
    const result = await w.passkeys.signIn(
      { challenge: start.challenge, response: device.get(start.options, w.bo.id) },
      context,
    );
    expect(result.status).toBe("signed-in");
    // The same answer again: the challenge is gone.
    const again = await w.passkeys.signIn(
      { challenge: start.challenge, response: device.get(start.options, w.bo.id) },
      context,
    );
    expect(again.status).toBe("refused");
    const entries = await w.store.log.query({ action: "signin.passkey" });
    expect(entries.map((e) => e.result)).toEqual(["refused", "ok"]);
  });

  it("refuses a passkey whose counter does not rise (a copy)", async () => {
    const { actor } = await signedIn(w, w.bo);
    const device = new Authenticator(1);
    await register(w, actor, device);
    device.counter = 5;
    let start = await w.passkeys.beginSignIn(SITE, info.address);
    expect(
      (
        await w.passkeys.signIn(
          { challenge: start.challenge, response: device.get(start.options, w.bo.id) },
          context,
        )
      ).status,
    ).toBe("signed-in");
    // A clone answers with the same counter.
    start = await w.passkeys.beginSignIn(SITE, info.address);
    expect(
      (
        await w.passkeys.signIn(
          { challenge: start.challenge, response: device.get(start.options, w.bo.id) },
          context,
        )
      ).status,
    ).toBe("refused");
    expect(await w.store.log.query({ action: "passkey.counter" })).toHaveLength(1);
  });

  it("refuses without user verification and for a locked account", async () => {
    const { actor } = await signedIn(w, w.bo);
    const device = new Authenticator();
    await register(w, actor, device);
    device.verifies = false;
    let start = await w.passkeys.beginSignIn(SITE, info.address);
    expect(
      (
        await w.passkeys.signIn(
          { challenge: start.challenge, response: device.get(start.options, w.bo.id) },
          context,
        )
      ).status,
    ).toBe("refused");
    device.verifies = true;
    await w.accounts.lock(system, w.bo.id);
    start = await w.passkeys.beginSignIn(SITE, info.address);
    expect(
      (
        await w.passkeys.signIn(
          { challenge: start.challenge, response: device.get(start.options, w.bo.id) },
          context,
        )
      ).status,
    ).toBe("refused");
  });

  it("limits open challenges per address", async () => {
    for (let i = 0; i < PASSKEY_OPEN_PER_ADDRESS; i++)
      await w.passkeys.beginSignIn(SITE, "2001:db8:1:2::5");
    await expect(w.passkeys.beginSignIn(SITE, "2001:db8:1:2::99")).rejects.toMatchObject({
      reason: "busy-address",
    });
    await w.passkeys.beginSignIn(SITE, "2001:db8:1:3::5");
    clockRef.now += 5 * 60_000 + 1;
    await w.passkeys.beginSignIn(SITE, "2001:db8:1:2::5");
  });

  it("is the second step after the password, instead of the code", async () => {
    const { actor } = await signedIn(w, w.ada);
    const device = new Authenticator();
    await register(w, actor, device);
    // Without a code app and without a requirement the password alone is enough.
    expect(
      (await w.flow.withPassword("ada@example.org", "demo-password-ada", context)).status,
    ).toBe("signed-in");
    await w.passkeys.setRequirement(actor, { admin: true });
    const step = await w.flow.withPassword("ada@example.org", "demo-password-ada", context);
    expect(step.status).toBe("second-factor");
    const pending = (step as { pending: string }).pending;
    const start = await w.passkeys.beginSecondStep(pending, SITE, info.address);
    expect(start.options.allowCredentials?.map((c) => c.id)).toEqual([device.id]);
    // An answer for another challenge purpose does not fit.
    const fresh = await w.passkeys.beginFresh(actor, SITE);
    expect(
      (
        await w.flow.withPasskey(
          pending,
          { challenge: fresh.challenge, response: device.get(fresh.options, w.ada.id) },
          context,
        )
      ).status,
    ).toBe("refused");
    const done = await w.flow.withPasskey(
      pending,
      { challenge: start.challenge, response: device.get(start.options, w.ada.id) },
      context,
    );
    expect(done.status).toBe("signed-in");
    const log = await w.store.log.query({ action: "signin.second-factor" });
    expect(log[0]!.details).toMatchObject({ how: "passkey" });
  });

  it("stands in for the code when a code app is set up", async () => {
    const { actor } = await signedIn(w, w.bo);
    const setup = await w.factor.begin(actor);
    const secret = fromBase32(setup.secret.replace(/ /g, ""));
    await w.factor.confirm(actor, totp(secret, stepAt(clockRef.now)));
    const device = new Authenticator();
    await register(w, actor, device);
    const step = await w.flow.withPassword("bo@example.org", "demo-password-bo", context);
    const pending = (step as { pending: string }).pending;
    const start = await w.passkeys.beginSecondStep(pending, SITE, info.address);
    const done = await w.flow.withPasskey(
      pending,
      { challenge: start.challenge, response: device.get(start.options, w.bo.id) },
      context,
    );
    expect(done.status).toBe("signed-in");
  });

  it("confirms a fresh sign-in through SignInFlow.confirmFresh", async () => {
    const { session, actor } = await signedIn(w, w.bo);
    const device = new Authenticator();
    await register(w, actor, device);
    clockRef.now += 60 * 60_000;
    expect(w.sessions.isFresh(session)).toBe(false);
    const start = await w.passkeys.beginFresh(actor, SITE);
    // Another session's challenge does not fit this session.
    const other = await signedIn(w, w.bo);
    const foreign = await w.passkeys.beginFresh(other.actor, SITE);
    expect(
      await w.flow.confirmFresh(session, "", "", context, {
        challenge: foreign.challenge,
        response: device.get(foreign.options, w.bo.id),
      }),
    ).toBe(false);
    expect(
      await w.flow.confirmFresh(session, "", "", context, {
        challenge: start.challenge,
        response: device.get(start.options, w.bo.id),
      }),
    ).toBe(true);
    expect(w.sessions.isFresh(session)).toBe(true);
    const log = await w.store.log.query({ action: "signin.fresh" });
    expect(log[0]!.details).toMatchObject({ how: "passkey" });
  });

  it("requires passkeys per role only with a fixed HTTPS address", async () => {
    const { actor, session } = await signedIn(w, w.ada);
    w.publicUrl = null;
    await expect(w.passkeys.setRequirement(actor, { person: true })).rejects.toMatchObject({
      reason: "requirement-address",
    });
    w.publicUrl = "http://localhost:8080";
    await expect(w.passkeys.setRequirement(actor, { person: true })).rejects.toThrow(
      PasskeyRefused,
    );
    w.publicUrl = SITE;
    await expect(
      w.passkeys.setRequirement({ ...actor, fresh: false } as Actor, { admin: true }),
    ).rejects.toThrow(NotFresh);
    clockRef.now += 1000;
    expect(await w.passkeys.setRequirement(actor, { admin: true, person: true })).toEqual({
      admin: true,
      person: true,
    });
    expect(await w.passkeys.state(w.ada, session.createdAt)).toBe("pending");
    expect(await w.passkeys.state(w.ada)).toBe("missing");
    await register(w, actor, new Authenticator());
    expect(await w.passkeys.state(w.ada)).toBe("ok");
    // Switching off always works, also without the address.
    w.publicUrl = null;
    expect(await w.passkeys.setRequirement(actor, { person: false })).toMatchObject({
      person: false,
    });
    // A person may not switch it.
    const bo = await signedIn(w, w.bo);
    await expect(w.passkeys.setRequirement(bo.actor, { admin: false })).rejects.toThrow();
  });

  it("fulfils the second-factor requirement", async () => {
    const { actor } = await signedIn(w, w.bo);
    await w.factor.setRequirement(system, { person: true });
    expect(await w.factor.state(w.bo)).toBe("missing");
    await register(w, actor, new Authenticator());
    expect(await w.factor.state(w.bo)).toBe("ok");
  });

  it("keeps the last passkey a requirement needs; an admin and the system reset", async () => {
    const admin = await signedIn(w, w.ada);
    const { actor } = await signedIn(w, w.bo);
    const one = await register(w, actor, new Authenticator(), "Phone");
    await w.passkeys.setRequirement(admin.actor, { person: true });
    await expect(w.passkeys.remove(actor, w.bo.id, one.id)).rejects.toMatchObject({
      reason: "last",
    });
    const two = await register(w, actor, new Authenticator(), "Key");
    await expect(
      w.passkeys.remove({ ...actor, fresh: false } as Actor, w.bo.id, two.id),
    ).rejects.toThrow(NotFresh);
    await w.passkeys.remove(actor, w.bo.id, two.id);
    await w.passkeys.rename(actor, one.id, "  Old phone ");
    expect((await w.passkeys.list(actor, w.bo.id, SITE))[0]!.name).toBe("Old phone");
    // Bo cannot touch Ada's, an admin can reset Bo's.
    await expect(w.passkeys.reset(actor, w.ada.id)).rejects.toThrow();
    expect(await w.passkeys.reset(admin.actor, w.bo.id)).toBe(1);
    await register(w, actor, new Authenticator());
    expect(await w.passkeys.reset(system, w.bo.id)).toBe(1);
    expect(await w.store.log.query({ action: "passkey.reset" })).toHaveLength(2);
  });

  it("the emergency access removes them with the second factor", async () => {
    const { actor } = await signedIn(w, w.ada);
    await register(w, actor, new Authenticator());
    const dir = mkdtempSync(join(tmpdir(), "basis-passkeys-rescue-"));
    try {
      const rescue = new Rescue({
        store: w.store,
        log: w.log,
        clock: () => clockRef.now,
        accounts: w.accounts,
        passwords: w.password,
        secondFactor: w.factor,
        passkeys: w.passkeys,
        file: join(dir, "RESCUE"),
        publicUrl: SITE,
      });
      const link = await rescue.issue("ada@example.org");
      await rescue.use(link.link.split("/").pop()!, "a new and long password");
      expect(await w.store.passkeys.listByAccount(w.ada.id)).toEqual([]);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it("lists passkeys made for another address as not fitting", async () => {
    const { actor } = await signedIn(w, w.bo);
    await register(w, actor, new Authenticator());
    w.publicUrl = "https://new.example.org";
    expect((await w.passkeys.list(actor, w.bo.id, SITE))[0]).toMatchObject({ fits: false });
    await expect(w.passkeys.beginFresh(actor, SITE)).rejects.toMatchObject({
      reason: "other-address",
      values: { address: "https://new.example.org" },
    });
  });
});

describe("passkey routes and pages", () => {
  let w: World;
  let handle: (req: Request) => Promise<Response | null>;
  beforeEach(async () => {
    clockRef.now = Date.UTC(2026, 11, 1, 9);
    w = await world(memoryStore({ clock: () => clockRef.now }), clockRef);
    const all = chain(
      passkeyRoutes({ passkeys: w.passkeys, flow: w.flow, sessions: w.sessions, site: "Demo" }),
      pageRoutes({ site: "Demo", flow: w.flow, sessions: w.sessions, passkeys: true }),
    );
    handle = (req) => all(req, info);
  });

  const cookieOf = (res: Response) => res.headers.get("set-cookie")!.split(";")[0]!;
  const api = (method: string, path: string, body?: unknown, cookie?: string) =>
    handle(
      new Request(SITE + path, {
        method,
        headers: {
          origin: SITE,
          "content-type": "application/json",
          "accept-language": "de",
          ...(cookie ? { cookie } : {}),
        },
        ...(body === undefined ? {} : { body: JSON.stringify(body) }),
      }),
    ) as Promise<Response>;

  async function signInWithPassword(email: string, password: string) {
    const res = (await handle(
      new Request(`${SITE}/signin`, {
        method: "POST",
        headers: { origin: SITE, "content-type": "application/x-www-form-urlencoded" },
        body: new URLSearchParams({ email, password, next: "/" }).toString(),
      }),
    ))!;
    return cookieOf(res);
  }

  it("adds a passkey and signs in with it over JSON, setting the session cookie", async () => {
    const cookie = await signInWithPassword("bo@example.org", "demo-password-bo");
    const device = new Authenticator();
    const start = await jsonOf(api("POST", "/api/passkeys/register/options", {}, cookie));
    const added = await api(
      "POST",
      "/api/passkeys/register",
      { response: device.create(start.options), name: "Laptop" },
      cookie,
    );
    expect(added.status).toBe(200);
    expect((await jsonOf(added)).message).toContain("„Laptop“");
    const list = await jsonOf(api("GET", "/api/passkeys", undefined, cookie));
    expect(list).toMatchObject({ available: true, passkeys: [{ name: "Laptop" }], state: "ok" });

    const open = await jsonOf(api("POST", "/api/passkeys/signin/options", {}));
    const res = await api("POST", "/api/passkeys/signin", {
      challenge: open.challenge,
      response: device.get(open.options, w.bo.id),
      next: "//evil.example",
    });
    expect(res.status).toBe(200);
    expect(await jsonOf(res)).toEqual({ next: "/" });
    expect(res.headers.get("set-cookie")).toMatch(/^__Host-bas_session=bas_s_/);

    const bad = await api("POST", "/api/passkeys/signin", { challenge: "x", response: {} });
    expect(bad.status).toBe(401);
    expect((await jsonOf(bad)).message).toBe(text("de", "error.wrong"));
  });

  it("refuses requests from another site and without JSON", async () => {
    const foreign = await handle(
      new Request(`${SITE}/api/passkeys/signin/options`, {
        method: "POST",
        headers: { origin: "https://evil.example", "content-type": "application/json" },
        body: "{}",
      }),
    );
    expect(foreign!.status).toBe(403);
    const form = await handle(
      new Request(`${SITE}/api/passkeys/signin/options`, {
        method: "POST",
        headers: { origin: SITE, "content-type": "text/plain" },
        body: "{}",
      }),
    );
    expect(form!.status).toBe(400);
  });

  it("asks for a fresh sign-in before adding, and confirms it with a passkey", async () => {
    const cookie = await signInWithPassword("bo@example.org", "demo-password-bo");
    const device = new Authenticator();
    const start = await jsonOf(api("POST", "/api/passkeys/register/options", {}, cookie));
    await api("POST", "/api/passkeys/register", { response: device.create(start.options) }, cookie);
    clockRef.now += 60 * 60_000;
    const stale = await api("POST", "/api/passkeys/register/options", {}, cookie);
    expect(stale.status).toBe(403);
    expect((await jsonOf(stale)).error).toBe("not-fresh");
    const fresh = await jsonOf(api("POST", "/api/passkeys/fresh/options", {}, cookie));
    const ok = await api(
      "POST",
      "/api/passkeys/fresh",
      {
        challenge: fresh.challenge,
        response: device.get(fresh.options, w.bo.id),
        next: "/account/passkeys",
      },
      cookie,
    );
    expect(await jsonOf(ok)).toEqual({ next: "/account/passkeys" });
    expect((await api("POST", "/api/passkeys/register/options", {}, cookie)).status).toBe(200);
  });

  it("lets admins reset and set the requirement", async () => {
    const admin = await signInWithPassword("ada@example.org", "demo-password-ada");
    const bo = await signInWithPassword("bo@example.org", "demo-password-bo");
    const start = await jsonOf(api("POST", "/api/passkeys/register/options", {}, bo));
    await api(
      "POST",
      "/api/passkeys/register",
      { response: new Authenticator().create(start.options) },
      bo,
    );
    expect((await api("DELETE", `/api/passkeys/accounts/${w.ada.id}`, undefined, bo)).status).toBe(
      403,
    );
    const reset = await api("DELETE", `/api/passkeys/accounts/${w.bo.id}`, undefined, admin);
    expect(await jsonOf(reset)).toEqual({ removed: 1 });
    const put = await api("PUT", "/api/passkeys/requirement", { admin: true }, admin);
    expect(await jsonOf(put)).toEqual({
      requirement: { admin: true, person: false },
      address: SITE,
    });
    expect((await api("GET", "/api/passkeys/requirement", undefined, bo)).status).toBe(403);
  });

  it("serves the pages, the script and the links on the sign-in pages", async () => {
    const signin = await (await handle(new Request(`${SITE}/signin`)))!.text();
    expect(signin).toContain('href="/signin/passkey?next=%2F"');
    const page = (await handle(new Request(`${SITE}/signin/passkey`)))!;
    expect(page.headers.get("content-security-policy")).toContain("script-src 'self'");
    const body = await page.text();
    expect(body).toContain('data-passkey="signin"');
    expect(body).toContain('src="/_basis/passkeys.js"');
    const script = (await handle(new Request(`${SITE}/_basis/passkeys.js`)))!;
    expect(script.headers.get("content-type")).toContain("javascript");
    expect(await script.text()).toContain("navigator.credentials");

    const cookie = await signInWithPassword("bo@example.org", "demo-password-bo");
    const account = await (await handle(
      new Request(`${SITE}/account/passkeys`, { headers: { cookie, "accept-language": "de" } }),
    ))!.text();
    expect(account).toContain("Noch keine Passkeys.");
    expect(account).toContain('data-passkey="register"');
  });

  it("offers the passkey on the code page and removes one through the form", async () => {
    const bo = await signInWithPassword("bo@example.org", "demo-password-bo");
    const start = await jsonOf(api("POST", "/api/passkeys/register/options", {}, bo));
    await api(
      "POST",
      "/api/passkeys/register",
      { response: new Authenticator().create(start.options) },
      bo,
    );
    await w.factor.setRequirement(system, { person: true });
    const res = (await handle(
      new Request(`${SITE}/signin`, {
        method: "POST",
        headers: { origin: SITE, "content-type": "application/x-www-form-urlencoded" },
        body: new URLSearchParams({
          email: "bo@example.org",
          password: "demo-password-bo",
        }).toString(),
      }),
    ))!;
    const codePage = await res.text();
    expect(codePage).toContain('action="/signin/passkey/second"');
    const pending = /name="pending" value="([^"]+)"/u.exec(codePage)![1]!;
    const second = await (await handle(
      new Request(`${SITE}/signin/passkey/second`, {
        method: "POST",
        headers: { origin: SITE, "content-type": "application/x-www-form-urlencoded" },
        body: new URLSearchParams({ pending, next: "/" }).toString(),
      }),
    ))!.text();
    expect(second).toContain('data-passkey="second-step"');

    const id = (await w.store.passkeys.listByAccount(w.bo.id))[0]!.id;
    const removed = (await handle(
      new Request(`${SITE}/account/passkeys`, {
        method: "POST",
        headers: { origin: SITE, cookie: bo, "content-type": "application/x-www-form-urlencoded" },
        body: new URLSearchParams({ action: "remove", id }).toString(),
      }),
    ))!;
    // The second-factor requirement without a code app keeps the last passkey.
    expect(await removed.text()).toContain(text("en", "error.last-second-factor"));
  });
});

describe("passkey pages under a path (#160)", () => {
  it("serves the pages, the script and their links under the base", async () => {
    clockRef.now = Date.UTC(2026, 11, 1, 9);
    const w = await world(memoryStore({ clock: () => clockRef.now }), clockRef);
    const all = passkeyRoutes({
      passkeys: w.passkeys,
      flow: w.flow,
      sessions: w.sessions,
      site: "Demo",
      base: "/auth",
    });
    expect(await all(new Request(`${SITE}/signin/passkey`), info)).toBeNull();
    const page = await (await all(new Request(`${SITE}/auth/signin/passkey`), info))!.text();
    expect(page).toContain('src="/auth/_basis/passkeys.js"');
    expect(page).toContain('href="/auth/_basis/ui/tokens.css"');
    expect(page).toContain('action="/auth/signin/passkey"');
    expect(page).toContain('href="/auth/signin?next=%2F"');
    // The JSON routes stay where they are.
    expect((await all(new Request(`${SITE}/api/passkeys`), info))!.status).toBe(401);
    expect((await all(new Request(`${SITE}/auth/_basis/passkeys.js`), info))!.status).toBe(200);
  });
});

describe("passkey ceremonies on an app's own tables (#569)", () => {
  type Own = PasskeyKey & { usedAt?: number };
  const rp = relyingParty(SITE, "Demo")!;
  const person = { id: "3f0c6f0e-0000-4000-8000-000000000001", email: "ada@example.org", name: "" };
  let now: number;
  let lists: Map<string, Own[]>;
  let warnings: PasskeyWarning<string>[];
  let ceremony: PasskeyCeremony<Own, "signin" | "documents">;

  beforeEach(() => {
    now = 1_700_000_000_000;
    lists = new Map();
    warnings = [];
    ceremony = new PasskeyCeremony({
      short: memoryStore({ clock: () => now }).short,
      clock: () => now,
      records: {
        // Kept per account only, so the device's hint decides where to look.
        find: async (id, accountId) =>
          (accountId && lists.get(accountId)?.find((p) => p.credentialId === id)) || null,
        use: async (p, counter, at) => {
          const found = lists.get(p.accountId)?.find((x) => x.credentialId === p.credentialId);
          if (!found || found.counter !== p.counter) return false;
          if ((counter > 0 || p.counter > 0) && counter <= p.counter) return false;
          Object.assign(found, { counter, usedAt: at });
          return true;
        },
      },
      warn: (w) => void warnings.push(w),
    });
  });

  async function add(device: Authenticator): Promise<void> {
    const own = lists.get(person.id) ?? [];
    const options = await ceremony.beginRegistration(rp, person, own);
    const made = await ceremony.finishRegistration(person.id, device.create(options));
    lists.set(person.id, [...own, { ...made, accountId: person.id, name: "Key" }]);
  }

  it("adds a passkey and signs in without an e-mail address", async () => {
    const device = new Authenticator(1);
    await add(device);
    const { challenge, options } = await ceremony.beginOpen(rp, "signin", "192.0.2.1");
    expect(await ceremony.peek(challenge)).toEqual({
      purpose: "signin",
      accountId: null,
      bound: null,
    });
    device.counter++;
    const answer = { challenge, response: device.get(options, person.id) };
    expect(accountFromAnswer(answer.response)).toBe(person.id);
    expect(await ceremony.check(answer, { purpose: "signin" })).toMatchObject({
      accountId: person.id,
      passkey: { name: "Key" },
      bound: null,
    });
    expect(lists.get(person.id)![0]).toMatchObject({ counter: 2, usedAt: now });
    await expect(ceremony.check(answer, { purpose: "signin" })).rejects.toMatchObject({
      reason: "expired",
    });
  });

  it("keeps a challenge to its purpose, account and binding", async () => {
    const device = new Authenticator();
    await add(device);
    const own = lists.get(person.id)!;
    const binding = { purpose: "documents" as const, accountId: person.id, bound: "session-1" };
    const answer = async () => {
      const { challenge, options } = await ceremony.begin(rp, binding, own);
      return { challenge, response: device.get(options, person.id) };
    };
    for (const expected of [
      { purpose: "signin" as const },
      { purpose: "documents" as const, accountId: "someone-else" },
      { purpose: "documents" as const, bound: "session-2" },
    ])
      await expect(ceremony.check(await answer(), expected)).rejects.toMatchObject({
        reason: "wrong",
      });
    expect(await ceremony.check(await answer(), { purpose: "documents" })).toMatchObject({
      bound: "session-1",
    });
  });

  it("refuses a store that finds someone else's passkey, and says why only to the app", async () => {
    const device = new Authenticator();
    await add(device);
    const { challenge, options } = await ceremony.begin(
      rp,
      { purpose: "signin", accountId: "other", bound: null },
      lists.get(person.id)!,
    );
    lists.set("other", lists.get(person.id)!);
    const answer = { challenge, response: device.get(options, person.id) };
    await expect(ceremony.check(answer, { purpose: "signin" })).rejects.toMatchObject({
      reason: "wrong",
    });
    expect(warnings).toEqual([expect.objectContaining({ kind: "unknown", purpose: "signin" })]);
  });

  it("warns of a copy and of a foreign origin", async () => {
    const device = new Authenticator(5);
    await add(device);
    for (const [origin, kind] of [
      [SITE, "counter"],
      ["https://evil.example", "check"],
    ] as const) {
      const { challenge, options } = await ceremony.beginOpen(rp, "signin", "192.0.2.1");
      const response = device.get(options, person.id, origin);
      await expect(
        ceremony.check({ challenge, response }, { purpose: "signin" }),
      ).rejects.toThrow();
      expect(warnings.at(-1)).toMatchObject({ kind, accountId: person.id, name: "Key" });
    }
  });

  it("takes only something like an id from the device", () => {
    const handle = (s: string) => ({
      response: { userHandle: Buffer.from(s).toString("base64url") },
    });
    for (const x of [
      null,
      {},
      { response: { userHandle: 7 } },
      handle("a b"),
      handle("x|y"),
      handle("%"),
    ])
      expect(accountFromAnswer(x)).toBeNull();
  });
});
