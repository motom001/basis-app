import { randomBytes, scryptSync } from "node:crypto";
import { mkdirSync, mkdtempSync, rmSync } from "node:fs";
import { readFile, stat, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { Accounts, type Actor } from "../accounts/accounts.js";
import { fingerprint as backupFingerprint, keyFromText } from "../backup/format.js";
import { AuditLog } from "../log/audit.js";
import { loadServerKey, seal } from "../seal.js";
import { setTestParameters } from "../signin/password-hash.js";
import { SecondFactor } from "../signin/second-factor.js";
import { fromBase32, stepAt, totp } from "../signin/totp.js";
import { memoryStore } from "../store/memory.js";
import type { Store } from "../store/types.js";
import { mailPasswordKind, mailSecrets, secondFactorKind } from "./builtin-kinds.js";
import { Encryption, EncryptionError } from "./encryption.js";
import type { SecretKind } from "./kinds.js";
import { ENCRYPTION_KEYS, type Settings, memorySettings } from "./ports.js";

beforeAll(() => setTestParameters({ m: 64, t: 1, p: 1 }));
afterAll(() => setTestParameters(null));

/** A kind over a plain map, for tests. */
function mapKind(id: string, values: Map<string, string>, purpose = id): SecretKind {
  return {
    id,
    label: { en: `Kind ${id}`, de: `Art ${id}` },
    purpose,
    async list() {
      return [...values].map(([ref, value]) => ({ ref, value }));
    },
    async replace(updates) {
      for (const u of updates) if (values.get(u.ref) === u.before) values.set(u.ref, u.value);
    },
  };
}

describe("Encryption", () => {
  let dir: string;
  let secrets: string;
  let settings: Settings;
  let now: number;
  const events: string[] = [];

  const make = (extra: Partial<ConstructorParameters<typeof Encryption>[0]> = {}) =>
    new Encryption({
      folder: secrets,
      dataFolder: dir,
      settings,
      clock: () => now,
      log: { record: (e) => void events.push(e.action) },
      app: "Demo",
      version: "1.2.3",
      publicUrl: () => "https://demo.example.org/",
      ...extra,
    });

  beforeEach(() => {
    dir = mkdtempSync(join(tmpdir(), "basis-encryption-"));
    secrets = join(dir, "secrets");
    settings = memorySettings();
    now = Date.UTC(2026, 11, 12, 9);
    events.length = 0;
  });
  afterEach(() => rmSync(dir, { recursive: true, force: true }));

  it("creates the key file on the first start, mode 0600, and stores only its fingerprint", async () => {
    const e = make();
    expect(await e.load()).toBe("ready");
    const file = join(secrets, "server.key");
    expect((await stat(file)).mode & 0o777).toBe(0o600);
    const key = keyFromText(await readFile(file, "utf8"))!;
    expect(e.fingerprint).toBe(backupFingerprint(key));
    expect(e.fingerprint).toMatch(/^[0-9A-F]{4}(-[0-9A-F]{4}){3}$/u);
    expect(await settings.get(ENCRYPTION_KEYS.key)).toEqual({
      fingerprint: e.fingerprint,
      createdAt: now,
    });
    expect(JSON.stringify(await settings.get(ENCRYPTION_KEYS.key))).not.toContain(
      key.toString("base64url"),
    );
    expect(await e.checkWordFits()).toBe(true);
    expect(e.key.equals(key)).toBe(true);
    expect(events).toContain("encryption.key.created");
  });

  it("waits for the Workbench when asked, and creates the key there without a restart", async () => {
    const e = make({ createOnFirstStart: false });
    expect(await e.load()).toBe("missing");
    expect(() => e.seal("x", "secret")).toThrow(EncryptionError);
    expect(await e.backupKey()).toBeNull();
    expect(await e.create("admin-1")).toBe("ready");
    expect(e.openText("x", e.seal("x", "secret"))).toBe("secret");
    await expect(e.create(null)).rejects.toMatchObject({ key: "keyExists" });
  });

  it("adopts a key file written by loadServerKey, and values sealed with it", async () => {
    mkdirSync(secrets);
    const key = loadServerKey(join(secrets, "server.key"));
    const sealed = seal(key, "totp", Buffer.from("old secret"));
    const e = make();
    expect(await e.load()).toBe("ready");
    expect(e.openText("totp", sealed)).toBe("old secret");
    expect(await settings.get(ENCRYPTION_KEYS.key)).toMatchObject({
      fingerprint: backupFingerprint(key),
    });
  });

  it("tells a lost key from a wrong one", async () => {
    const e = make();
    await e.load();
    const file = join(secrets, "server.key");
    rmSync(file);
    expect(await make().load()).toBe("lost");
    await writeFile(file, `${randomBytes(32).toString("base64url")}\n`);
    const wrong = make();
    expect(await wrong.load()).toBe("wrong");
    expect(await wrong.checkWordFits()).toBe(false);
    await expect(wrong.create(null)).rejects.toMatchObject({ key: "keyWrong" });
    expect(() => wrong.seal("x", "y")).toThrow(/match/u);
    rmSync(file);
    const fresh = make();
    expect(await fresh.load()).toBe("lost");
    expect(await fresh.create(null)).toBe("ready");
  });

  it("warns when the secrets folder is on the same volume as the data", async () => {
    const e = make();
    await e.load();
    // In a temporary folder both are on one device.
    expect(e.ownVolume()).toBe(false);
    expect((await e.status("en")).volumeWarning).toMatch(/not a volume of its own/u);
    expect(make({ dataFolder: undefined as never }).ownVolume()).toBeNull();
  });

  it("binds the purpose and derives keys and the backup key", async () => {
    const e = make();
    await e.load();
    const sealed = e.seal("a", "secret");
    expect(sealed.startsWith("v1.")).toBe(true);
    expect(e.readable("a", sealed)).toBe(true);
    expect(e.readable("b", sealed)).toBe(false);
    expect(() => e.open("b", sealed)).toThrow();
    expect(e.derive("cookie")).not.toEqual(e.derive("other"));
    expect(e.derive("cookie")).toHaveLength(32);
    const backup = (await e.backupKey())!;
    expect(backupFingerprint(backup)).toBe(e.fingerprint);
    const mail = mailSecrets(e);
    expect(mail.unseal(mail.seal("smtp-pass"))).toBe("smtp-pass");
  });

  it("counts every kind, also with 0, and lists unreadable and unencrypted values", async () => {
    const e = make();
    await e.load();
    const other = randomBytes(32);
    const a = new Map([
      ["1", e.seal("a", "one")],
      ["2", seal(other, "a", Buffer.from("foreign"))],
      ["3", "plain text"],
      ["4", ""],
    ]);
    e.register(mapKind("a", a));
    e.register(mapKind("b", new Map()));
    expect(() => e.register(mapKind("a", new Map()))).toThrow(/twice/u);
    const status = await e.status("de");
    expect(status.kinds).toEqual([
      {
        id: "a",
        label: "Art a",
        where: null,
        count: 2,
        unreadable: 1,
        unencrypted: 1,
        failed: false,
      },
      {
        id: "b",
        label: "Art b",
        where: null,
        count: 0,
        unreadable: 0,
        unencrypted: 0,
        failed: false,
      },
    ]);
    expect(status.issues.map((i) => [i.ref, i.problem])).toEqual([
      ["2", "unreadable"],
      ["3", "unencrypted"],
    ]);
    expect(status.stateText).toBe("vorhanden");
  });

  it("changes the key and re-encrypts every registered value, the second factor and the mail password too", async () => {
    const store: Store = memoryStore({ clock: () => now });
    const e = make();
    await e.load();
    const log = new AuditLog(store, () => now);
    const accounts = new Accounts(store, log, () => now);
    const system: Actor = { account: null, via: "system", viaId: null };
    const ada = await accounts.create(system, {
      email: "ada@example.org",
      name: "Ada",
      role: "admin",
    });
    const factor = new SecondFactor(store, log, () => now, e.key, "Demo");
    const actor: Actor = { account: ada, via: "session", viaId: null, fresh: true };
    const setup = await factor.begin(actor);
    const secret = fromBase32(setup.secret.replace(/ /gu, ""));
    await factor.confirm(actor, totp(secret, stepAt(now)));

    const mailSettings = memorySettings({
      "mail.sending": { host: "mail.example.org", password: mailSecrets(e).seal("smtp-pass") },
    });
    let reloaded = 0;
    e.register(secondFactorKind(store));
    e.register(mailPasswordKind(mailSettings, async () => void reloaded++));
    const values = new Map([
      ["1", e.seal("a", "one")],
      ["2", "plain"],
      ["3", seal(randomBytes(32), "a", Buffer.from("lost"))],
    ]);
    e.register(mapKind("a", values));

    const before = e.fingerprint;
    const change = await e.changeKey("admin-1");
    expect(change).toMatchObject({
      before,
      after: e.fingerprint,
      resealed: 3,
      encrypted: 1,
      unreadable: 1,
    });
    expect(e.fingerprint).not.toBe(before);
    expect(e.openText("a", values.get("1")!)).toBe("one");
    expect(e.openText("a", values.get("2")!)).toBe("plain");
    const mail = await mailSettings.get<{ password: string }>("mail.sending");
    expect(mailSecrets(e).unseal(mail!.password)).toBe("smtp-pass");
    expect(reloaded).toBe(1);
    expect(await e.checkWordFits()).toBe(true);
    // SecondFactor holds the live key: it reads the re-encrypted secret.
    now += 60_000;
    expect(await factor.verify(ada.id, totp(secret, stepAt(now)))).toBe("totp");
    const file = keyFromText(await readFile(join(secrets, "server.key"), "utf8"))!;
    expect(backupFingerprint(file)).toBe(e.fingerprint);
    expect(await settings.get(ENCRYPTION_KEYS.change)).toBeNull();
    // A new process reads it all.
    const again = make();
    expect(await again.load()).toBe("ready");
    expect(again.openText("a", values.get("1")!)).toBe("one");
  });

  it("finishes an interrupted key change at the next start", async () => {
    const e = make();
    await e.load();
    const values = new Map([
      ["1", e.seal("a", "one")],
      ["2", e.seal("a", "two")],
    ]);
    let fail = true;
    const kind = mapKind("a", values);
    e.register({
      ...kind,
      async replace(updates) {
        await kind.replace(updates.slice(0, 1));
        if (fail) throw new Error("disk full");
        await kind.replace(updates.slice(1));
      },
    });
    const before = e.fingerprint;
    await expect(e.changeKey(null)).rejects.toMatchObject({ key: "changeFailed" });
    expect((await e.status("en")).changeInterrupted).toBe(true);
    // Both values still open: one with the old, one with the new key.
    expect(e.openText("a", values.get("1")!)).toBe("one");
    expect(e.openText("a", values.get("2")!)).toBe("two");
    fail = false;
    const restarted = make();
    restarted.register(mapKind("a", values));
    expect(await restarted.load()).toBe("ready");
    expect(restarted.fingerprint).not.toBe(before);
    expect(restarted.openText("a", values.get("1")!)).toBe("one");
    expect(restarted.openText("a", values.get("2")!)).toBe("two");
    expect(await settings.get(ENCRYPTION_KEYS.change)).toBeNull();
  });

  it("makes the emergency sheet with a new code each time; older codes stop working", async () => {
    const e = make();
    await e.load();
    expect(await e.emergencySheetDownloaded()).toBe(false);
    expect(await e.notice("en")).toMatch(/no emergency sheet/u);
    const pdf = await e.sheet({ id: "a1", name: "Ada" }, "de");
    expect(pdf.subarray(0, 5).toString("latin1")).toBe("%PDF-");
    const content = pdf.toString("latin1");
    expect(content).toContain("Notfallblatt");
    expect(content).toContain("Schl\xfcssel");
    expect(content).toContain(e.fingerprint!);
    expect(content).toContain("demo.example.org/emergency");
    const code = /\(([2-9A-HJ-NP-Z]{4}(?:-[2-9A-HJ-NP-Z]{4}){6})\)/u.exec(content)![1]!;
    expect(await e.emergencyCodeFits(code.toLowerCase().replace(/-/gu, " "))).toBe(true);
    expect(await e.emergencySheetDownloaded()).toBe(true);
    expect(await e.notice("en")).toBeNull();
    const record = await settings.get<Record<string, unknown>>(ENCRYPTION_KEYS.sheet);
    expect(record).toMatchObject({ by: "Ada", byId: "a1", at: now });
    expect(JSON.stringify(record)).not.toContain(code.replace(/-/gu, ""));

    const second = (await e.sheet({ id: "a1", name: "Ada" }, "en")).toString("latin1");
    expect(second).toContain("Emergency sheet");
    expect(await e.emergencyCodeFits(code)).toBe(false);
    const code2 = /\(([2-9A-HJ-NP-Z]{4}(?:-[2-9A-HJ-NP-Z]{4}){6})\)/u.exec(second)![1]!;
    await e.emergencyCodeUsed();
    expect(await e.emergencyCodeFits(code2)).toBe(false);
    expect(await e.notice("de")).toMatch(/Notfallcode/u);

    await e.changeKey(null);
    expect(await e.emergencySheetDownloaded()).toBe(false);
  });

  it("checks an emergency code taken over as an scrypt hash (#346) until it is used or a new sheet is made", async () => {
    const e = make();
    await e.load();
    // Made up, in the form an earlier version (Ablago) stored it: scrypt$N$r$p$salt$hash.
    const code = "23456789ABCDEFGHJKLMNPQRSTUV";
    const salt = randomBytes(16);
    const hash = scryptSync(code, salt, 64, { N: 1024, r: 8, p: 1 });
    const codeHash = ["scrypt", 1024, 8, 1, salt.toString("base64"), hash.toString("base64")].join(
      "$",
    );
    await settings.set(ENCRYPTION_KEYS.sheet, {
      fingerprint: e.fingerprint,
      at: now,
      by: "Ada",
      byId: null,
      codeHash,
      codeUsedAt: null,
    });
    expect(await e.emergencySheetDownloaded()).toBe(true);
    expect(await e.emergencyCodeFits("2345-6789-abcd-efgh-jklm-npqr-stuv")).toBe(true);
    expect(await e.emergencyCodeFits("2345-6789-ABCD-EFGH-JKLM-NPQR-STUW")).toBe(false);
    expect(await e.emergencyCodeFits("not a code")).toBe(false);
    await e.emergencyCodeUsed();
    expect(await e.emergencyCodeFits(code)).toBe(false);
    await settings.set(ENCRYPTION_KEYS.sheet, {
      ...(await settings.get<Record<string, unknown>>(ENCRYPTION_KEYS.sheet)),
      codeUsedAt: null,
    });
    await e.sheet({ id: "a1", name: "Ada" }, "en");
    expect(await e.emergencyCodeFits(code)).toBe(false);
  });
});
