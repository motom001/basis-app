// From Ablago (motom001/dms), server/test/apischluessel.test.ts: rules of the key service.
import { Accounts, type Actor, isAdmin } from "../accounts/accounts.js";
import { NotFresh } from "../errors.js";
import { AuditLog } from "../log/audit.js";
import { Rights } from "../rights/rights.js";
import { hashToken } from "../secrets.js";
import { memoryStore } from "../store/memory.js";
import type { Account, Store } from "../store/types.js";
import {
  API_KEY_PREFIX,
  type ApiKeyNotice,
  ApiKeyError,
  ApiKeys,
  apiKeyRefusal,
  authenticateApiKey,
  noticeText,
} from "./api-keys.js";

const system: Actor = { account: null, via: "system", viaId: null };
const fresh = (account: Account): Actor => ({ account, via: "session", viaId: "s1", fresh: true });
const stale = (account: Account): Actor => ({ account, via: "session", viaId: "s1" });
const DAY = 86_400_000;
const NARROW = [
  { name: "counters.read", title: { en: "Counters", de: "Zähler" } },
  { name: "lights.switch", title: { en: "Switch lights", de: "Licht schalten" }, writes: true },
];
const bearer = (token: string) =>
  new Request("https://example.org/api/x", { headers: { authorization: `Bearer ${token}` } });

describe("API keys", () => {
  let now: number;
  let store: Store;
  let accounts: Accounts;
  let keys: ApiKeys;
  let sam: Account;
  let ada: Account;
  let notices: ApiKeyNotice[];
  let events: string[];

  beforeEach(async () => {
    now = Date.UTC(2026, 11, 1, 9);
    const clock = () => now;
    store = memoryStore({ clock });
    accounts = new Accounts(store, new AuditLog(store, clock), clock);
    sam = await accounts.create(system, { email: "sam@example.org", name: "Sam" });
    ada = await accounts.create(system, { email: "ada@example.org", name: "Ada", role: "admin" });
    await accounts.create(system, { email: "kim@example.org", name: "Kim", role: "admin" });
    notices = [];
    events = [];
    keys = new ApiKeys({
      store,
      clock,
      narrowTools: NARROW,
      notify: (n) => void notices.push(n),
      log: { record: (e) => void events.push(e.action) },
    });
    accounts.onAccessEnded(async (id) => void (await keys.endAccount(id)));
  });

  it("shows the key once and keeps only its hash", async () => {
    const { key, token } = await keys.create(fresh(sam), {
      name: " Office scanner ",
      level: "read",
    });
    expect(token.startsWith(API_KEY_PREFIX)).toBe(true);
    expect(key).toMatchObject({
      name: "Office scanner",
      level: "read",
      tool: null,
      expiresAt: null,
    });
    expect(key.prefix).toBe(`${token.slice(0, API_KEY_PREFIX.length + 6)}…`);
    expect(JSON.stringify(await keys.list(fresh(sam)))).not.toContain(token);
    expect((await store.apiKeys.findByHash(hashToken(token)))?.id).toBe(key.id);
    expect(notices.map((n) => [n.event, n.account.id])).toEqual([["created", sam.id]]);
    expect(events).toEqual(["api-key.create"]);
  });

  it("checks name, level, tool and expiry", async () => {
    const fails = async (input: object, key: string) =>
      expect(keys.create(fresh(sam), input)).rejects.toMatchObject({ key });
    await fails({ name: " " }, "nameRequired");
    await fails({ name: "x", level: "admin" }, "invalidLevel");
    await fails({ name: "x", level: "tool", tool: "other" }, "unknownTool");
    await fails({ name: "x", expiresAt: "soon" }, "invalidExpiry");
    await fails({ name: "x", expiresAt: now - 1 }, "expiryPast");
    const until = new Date(now + DAY).toISOString();
    expect((await keys.create(fresh(sam), { name: "x", expiresAt: until })).key.expiresAt).toBe(
      now + DAY,
    );
    const plain = new ApiKeys({ store });
    expect(plain.levels()).toEqual(["read", "write"]);
  });

  it("allows at most 50 keys a person", async () => {
    for (let i = 0; i < 50; i++) await keys.create(fresh(sam), { name: `k${i}` });
    const error = await keys.create(fresh(sam), { name: "one more" }).catch((e: unknown) => e);
    expect(error).toBeInstanceOf(ApiKeyError);
    expect(error).toMatchObject({ status: 409, key: "tooMany", values: { max: 50 } });
    await keys.create(fresh(ada), { name: "Ada's" });
  });

  it("needs a fresh sign-in for keys that read or write, not for a narrow reading tool", async () => {
    await expect(keys.create(stale(sam), { name: "x", level: "read" })).rejects.toBeInstanceOf(
      NotFresh,
    );
    await expect(
      keys.create(stale(sam), { name: "x", level: "tool", tool: "lights.switch" }),
    ).rejects.toBeInstanceOf(NotFresh);
    const { key } = await keys.create(stale(sam), {
      name: "Wall display",
      level: "tool",
      tool: "counters.read",
    });
    expect(key).toMatchObject({ level: "tool", tool: "counters.read" });
    expect(notices).toEqual([]);
  });

  it("extends only with a fresh sign-in and a notice; shortening needs neither", async () => {
    const { key } = await keys.create(fresh(sam), { name: "x", expiresAt: now + DAY });
    notices = [];
    expect((await keys.update(stale(sam), key.id, { expiresAt: now + 3600_000 })).expiresAt).toBe(
      now + 3600_000,
    );
    expect((await keys.update(stale(sam), key.id, { name: "Renamed" })).name).toBe("Renamed");
    await expect(
      keys.update(stale(sam), key.id, { expiresAt: now + 2 * DAY }),
    ).rejects.toBeInstanceOf(NotFresh);
    await expect(keys.update(stale(sam), key.id, { expiresAt: null })).rejects.toBeInstanceOf(
      NotFresh,
    );
    expect((await keys.update(fresh(sam), key.id, { expiresAt: null })).expiresAt).toBeNull();
    expect(notices.map((n) => n.event)).toEqual(["extended"]);
    await expect(keys.update(fresh(ada), key.id, { name: "y" })).rejects.toMatchObject({
      status: 404,
    });
  });

  it("lets a person manage only their own keys, admins list and revoke anyone's", async () => {
    const { key } = await keys.create(fresh(sam), { name: "Sam's" });
    await keys.create(fresh(ada), { name: "Ada's" });
    expect((await keys.list(fresh(ada))).map((k) => k.name)).toEqual(["Ada's"]);
    expect((await keys.list(fresh(ada), { all: true })).length).toBe(2);
    expect((await keys.list(fresh(ada), { accountId: sam.id })).map((k) => k.id)).toEqual([key.id]);
    await expect(keys.list(fresh(sam), { all: true })).rejects.toMatchObject({ key: "adminOnly" });
    await expect(keys.revoke(fresh(ada), "nope")).rejects.toMatchObject({ status: 404 });
    const other = await keys.create(fresh(ada), { name: "Ada's 2" });
    await expect(keys.revoke(fresh(sam), other.key.id)).rejects.toMatchObject({ status: 404 });
    await keys.revoke(fresh(ada), key.id);
    expect(await keys.list(fresh(sam))).toEqual([]);
  });

  it("authenticates a key as `api` without admin rights, notes the last use once a minute", async () => {
    const { key, token } = await keys.create(fresh(ada), { name: "Script", level: "write" });
    const access = await keys.access(bearer(token));
    expect(access).toMatchObject({
      ok: true,
      key: { id: key.id },
      through: { cap: "write", app: `key:${key.id}` },
    });
    const actor = (await authenticateApiKey(keys, bearer(token)))!;
    expect(actor).toMatchObject({ via: "api", viaId: key.id, account: { id: ada.id } });
    expect(isAdmin(actor)).toBe(false);
    // A key never makes or manages keys.
    await expect(keys.create(actor, { name: "x" })).rejects.toMatchObject({ key: "sessionOnly" });
    expect((await store.apiKeys.get(key.id))?.lastUsedAt).toBe(now);
    const first = now;
    now += 30_000;
    await keys.access(bearer(token));
    expect((await store.apiKeys.get(key.id))?.lastUsedAt).toBe(first);
    now += 31_000;
    await keys.access(bearer(token));
    expect((await store.apiKeys.get(key.id))?.lastUsedAt).toBe(now);
  });

  it("ignores other bearers and refuses unknown, expired and locked keys", async () => {
    expect(await keys.access(new Request("https://example.org/"))).toBeNull();
    expect(await keys.access(bearer("bas_at_something"))).toBeNull();
    expect(await keys.access(bearer(`${API_KEY_PREFIX}unknown`))).toEqual({
      ok: false,
      reason: "invalidKey",
    });
    const { token } = await keys.create(fresh(sam), { name: "x", expiresAt: now + DAY });
    now += DAY;
    const expired = await keys.access(bearer(token));
    expect(expired).toMatchObject({ ok: false, reason: "expiredKey", expiresAt: now });
    const answer = apiKeyRefusal(expired as never, "de");
    expect(answer.status).toBe(401);
    expect(await answer.json()).toMatchObject({
      error: "Dieser API-Schlüssel ist am 2026-12-02 abgelaufen.",
    });
    now -= DAY;
    await store.accounts.update(sam.id, { locked: true }, now);
    expect(await keys.access(bearer(token))).toMatchObject({ reason: "accountLocked" });
  });

  it("accepts keys with a prefix of the earlier version (#346); new keys still get bas_key_", async () => {
    const earlier = new ApiKeys({ store, clock: () => now, earlierPrefixes: ["dms_"] });
    expect(earlier.prefixes).toEqual([API_KEY_PREFIX, "dms_"]);
    const token = "dms_made-up-key-for-a-test-0123456789";
    await store.apiKeys.create(
      {
        id: "k-old",
        accountId: sam.id,
        name: "Scanner",
        prefix: "dms_made-u…",
        level: "read",
        tool: null,
        extras: [],
        expiresAt: null,
        createdAt: now - DAY,
        lastUsedAt: null,
      },
      hashToken(token),
      50,
    );
    expect(await earlier.access(bearer(token))).toMatchObject({ ok: true, key: { id: "k-old" } });
    expect(await earlier.access(bearer("dms_unknown"))).toEqual({
      ok: false,
      reason: "invalidKey",
    });
    expect(await keys.access(bearer(token))).toBeNull();
    const made = await earlier.create(fresh(sam), { name: "New" });
    expect(made.token.startsWith(API_KEY_PREFIX)).toBe(true);
    for (const bad of ["", "dms", "bas_", "bas_old_", "a b_"])
      expect(() => new ApiKeys({ store, earlierPrefixes: [bad] })).toThrow(/earlier prefix/u);
  });

  it("ends with the account: locking deletes the keys", async () => {
    const { token } = await keys.create(fresh(sam), { name: "x" });
    await accounts.lock(fresh(ada), sam.id);
    expect(await keys.access(bearer(token))).toMatchObject({ reason: "invalidKey" });
    expect(await store.apiKeys.list(sam.id)).toEqual([]);
    expect(events).toContain("api-key.end-account");
  });

  it("cuts rights down to the key's level in Rights.authorize", async () => {
    const rights = new Rights(store, new AuditLog(store, () => now), () => now, {
      tools: [
        { name: "notes.list", title: { en: "List", de: "Liste" }, kind: "read" },
        { name: "notes.add", title: { en: "Add", de: "Neu" }, kind: "write", level: "write" },
        { name: "counters.read", title: { en: "Counters", de: "Zähler" }, kind: "read" },
        {
          name: "lights.switch",
          title: { en: "Lights", de: "Licht" },
          kind: "write",
          level: "write",
        },
      ],
    });
    const decide = async (level: string, tool?: string) => {
      const { token } = await keys.create(fresh(sam), { name: level, level, tool });
      const access = await keys.access(bearer(token));
      if (!access?.ok) throw new Error("no access");
      const out: Record<string, string> = {};
      for (const t of ["notes.list", "notes.add", "counters.read", "lights.switch"])
        out[t] = await rights.authorize({
          account: access.account,
          tool: t,
          through: access.through,
        });
      return out;
    };
    expect(await decide("read")).toEqual({
      "notes.list": "allow",
      "notes.add": "deny",
      "counters.read": "allow",
      "lights.switch": "deny",
    });
    expect(await decide("write")).toEqual({
      "notes.list": "allow",
      "notes.add": "allow",
      "counters.read": "allow",
      "lights.switch": "allow",
    });
    expect(await decide("tool", "counters.read")).toEqual({
      "notes.list": "deny",
      "notes.add": "deny",
      "counters.read": "allow",
      "lights.switch": "deny",
    });
    expect(await decide("tool", "lights.switch")).toEqual({
      "notes.list": "deny",
      "notes.add": "deny",
      "counters.read": "deny",
      "lights.switch": "allow",
    });
  });

  it("writes the notice in English and German", async () => {
    const { key } = await keys.create(fresh(sam), {
      name: "Scanner",
      level: "tool",
      tool: "lights.switch",
    });
    const de = noticeText("de", { event: "created", account: sam, key }, "Ablago", NARROW);
    expect(de.subject).toBe("Neuer Zugang zu deinem Konto in Ablago");
    expect(de.body).toContain("API-Schlüssel „Scanner“ (nur ein Werkzeug: Licht schalten)");
    const en = noticeText("en", { event: "extended", account: sam, key }, "Ablago");
    expect(en.body).toContain("“Scanner” (one tool only)");
  });

  describe("extra rights the app defines (#349)", () => {
    const EXTRAS = [
      {
        id: "passwords",
        title: { en: "Read passwords", de: "Passwörter lesen" },
        levels: ["read", "write"] as const,
      },
      {
        id: "counters.reset",
        title: { en: "Reset", de: "Zurücksetzen" },
        levels: ["tool"] as const,
      },
    ];
    beforeEach(() => {
      keys = new ApiKeys({
        store,
        clock: () => now,
        narrowTools: NARROW,
        extras: EXTRAS,
        notify: (n) => void notices.push(n),
        log: { record: (e) => void events.push(e.action) },
      });
    });

    it("refuses an app that names an extra right twice or with a bad id", () => {
      expect(() => new ApiKeys({ store, extras: [EXTRAS[0]!, EXTRAS[0]!] })).toThrow(
        /named twice/u,
      );
      expect(() => new ApiKeys({ store, extras: [{ ...EXTRAS[0]!, id: "Pass words" }] })).toThrow(
        /invalid/u,
      );
    });

    it("stores what a key was given, and the key answers has()", async () => {
      const { key, token } = await keys.create(fresh(sam), {
        name: "Password export",
        level: "read",
        extras: ["passwords", "passwords"],
      });
      expect(key.extras).toEqual(["passwords"]);
      const access = await keys.access(bearer(token));
      expect(access?.ok && access.has("passwords")).toBe(true);
      expect(access?.ok && access.has("counters.reset")).toBe(false);
      expect(access?.ok && access.through.extras).toEqual(["passwords"]);
      const plain = await keys.create(fresh(sam), { name: "Plain", level: "read" });
      const other = await keys.access(bearer(plain.token));
      expect(other?.ok && other.has("passwords")).toBe(false);
      expect(other?.ok && other.through.extras).toBeUndefined();
    });

    it("refuses unknown extras and ones that do not fit the level", async () => {
      const refused = async (input: object) =>
        expect(keys.create(fresh(sam), { name: "K", ...input })).rejects.toMatchObject({
          status: 422,
          key: "unknownExtra",
        });
      await refused({ level: "read", extras: ["nope"] });
      await refused({ level: "read", extras: "passwords" });
      await refused({ level: "tool", tool: "counters.read", extras: ["passwords"] });
      await refused({ level: "read", extras: ["counters.reset"] });
    });

    it("needs a fresh sign-in and sends the notice, also for a narrow tool", async () => {
      await expect(
        keys.create(stale(sam), {
          name: "Reset",
          level: "tool",
          tool: "counters.read",
          extras: ["counters.reset"],
        }),
      ).rejects.toThrow(NotFresh);
      // The same narrow key without the extra needs neither.
      await keys.create(stale(sam), { name: "Display", level: "tool", tool: "counters.read" });
      expect(notices).toEqual([]);
      const { key } = await keys.create(fresh(sam), {
        name: "Reset",
        level: "tool",
        tool: "counters.read",
        extras: ["counters.reset"],
      });
      expect(notices.map((n) => n.key.id)).toEqual([key.id]);
      expect(noticeText("de", notices[0]!, "Demo", NARROW, EXTRAS).body).toContain(
        "nur ein Werkzeug: Zähler + Zurücksetzen",
      );
    });

    it("a right the app no longer names counts as not given", async () => {
      const { token } = await keys.create(fresh(sam), {
        name: "Export",
        level: "read",
        extras: ["passwords"],
      });
      const later = new ApiKeys({ store, clock: () => now });
      const access = await later.access(bearer(token));
      expect(access?.ok && access.has("passwords")).toBe(false);
      expect(access?.ok && access.through.extras).toBeUndefined();
    });
  });
});
