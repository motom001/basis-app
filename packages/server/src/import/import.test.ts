import { createHash, randomBytes, scryptSync } from "node:crypto";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { Absences } from "../accounts/absence.js";
import { AdminAreas } from "../accounts/admin-areas.js";
import { ApiKeys } from "../api-keys/api-keys.js";
import { ENCRYPTION_KEYS } from "../encryption/ports.js";
import { AuditLog } from "../log/audit.js";
import { hashToken } from "../secrets.js";
import { setTestParameters, verifyPassword } from "../signin/password-hash.js";
import { SecondFactor } from "../signin/second-factor.js";
import { base32, stepAt, totp } from "../signin/totp.js";
import { memoryStore } from "../store/memory.js";
import { sqliteStore } from "../store/sqlite.js";
import type { ImportBatch, Store } from "../store/types.js";
import { type ImportData, ImportRefused, type ImportedAccount, importAccounts } from "./import.js";

/** The import (#346) behaves the same in every store. Made-up people, passwords, keys and codes only. */
const stores: [string, () => { store: Store; done: () => void }][] = [
  ["memory", () => ({ store: memoryStore(), done: () => {} })],
  [
    "sqlite",
    () => {
      const dir = mkdtempSync(join(tmpdir(), "basis-import-"));
      const store = sqliteStore({ path: join(dir, "test.db") });
      return { store, done: () => rmSync(dir, { recursive: true, force: true }) };
    },
  ],
];

beforeAll(() => setTestParameters({ m: 64, t: 1, p: 1 }));
afterAll(() => setTestParameters(null));

const NOW = Date.UTC(2026, 11, 16, 9);
const DAY = 86_400_000;
const KEY = randomBytes(32);
const ADA = "0b6f3c2e-1d6a-4c55-9a51-000000000001";
const BO = "0b6f3c2e-1d6a-4c55-9a51-000000000002";
const CY = "0b6f3c2e-1d6a-4c55-9a51-000000000003";

/** A password hash in the form Ablago wrote it (`scrypt$N$r$p$salt$hash`, base64), cheap parameters. */
function scryptHash(secret: string): string {
  const salt = randomBytes(16);
  const hash = scryptSync(secret.normalize("NFKC"), salt, 64, { N: 1024, r: 8, p: 1 });
  return ["scrypt", 1024, 8, 1, salt.toString("base64"), hash.toString("base64")].join("$");
}
const recoveryHash = (code: string) =>
  createHash("sha256")
    .update(code.toUpperCase().replace(/[^A-Z0-9]/g, ""))
    .digest("hex");

const SECRET = Buffer.from("made-up-totp-secret!", "utf8");
const API_TOKEN = "dms_made-up-key-only-for-this-test-0123";

function data(): ImportData & { accounts: ImportedAccount[] } {
  const accounts: ImportedAccount[] = [
    {
      id: ADA,
      email: "Ada@Example.org",
      name: "Ada Admin",
      role: "admin",
      adminAreas: null,
      locale: "de",
      createdAt: NOW - 100 * DAY,
      updatedAt: NOW - 10 * DAY,
      lastSignInAt: NOW - DAY,
      passwordHash: scryptHash("correct horse battery"),
      totp: { secret: base32(SECRET), confirmedAt: NOW - 50 * DAY, lastStep: stepAt(NOW) - 100 },
      recoveryCodeHashes: [recoveryHash("K7PX-3MNA-Q9"), recoveryHash("ABCD-EFGH-JK")],
      passkeys: [
        {
          credentialId: "Y3JlZGVudGlhbC0x",
          publicKey: "cHVibGljLWtleS0x",
          counter: 7,
          name: "Laptop",
          rpId: "pantry.example.org",
          transports: ["internal"],
          multiDevice: true,
          createdAt: NOW - 40 * DAY,
          lastUsedAt: NOW - 2 * DAY,
        },
      ],
      apiKeys: [
        {
          name: "Scanner",
          hash: hashToken(API_TOKEN),
          prefix: "dms_made-u…",
          level: "write",
          extras: ["passwords"],
          expiresAt: NOW + 30 * DAY,
          createdAt: NOW - 20 * DAY,
          lastUsedAt: NOW - 3 * DAY,
        },
        {
          name: "Wall display",
          hash: hashToken("dms_another-made-up-key"),
          prefix: "dms_anothe…",
          level: "tool",
          tool: "counters.read",
          createdAt: NOW - 20 * DAY,
        },
      ],
      absence: { on: true, from: "2026-12-20", to: "2027-01-06", deputyId: BO },
    },
    {
      id: BO,
      email: "bo@example.org",
      name: "Bo Books",
      role: "admin",
      adminAreas: ["users", "log"],
      createdAt: NOW - 90 * DAY,
      passwordHash: scryptHash("another made-up one"),
    },
    {
      id: CY,
      email: "cy-20261216@pantry.invalid",
      name: "Cy Without Mail",
      role: "person",
      locked: true,
      createdAt: NOW - 80 * DAY,
    },
  ];
  const code = "23456789ABCDEFGHJKLMNPQRSTUV";
  return {
    source: "ablago",
    accounts,
    emergencySheet: {
      codeHash: scryptHash(code),
      fingerprint: "ABCD-1234-ABCD-1234",
      at: NOW - 60 * DAY,
      by: "Ada Admin",
    },
    secondFactorRequirement: { required: { admin: true }, since: { admin: NOW - 30 * DAY } },
  };
}

describe.each(stores)("%s store: importAccounts", (_name, open) => {
  let store: Store;
  let done: () => void;
  let log: AuditLog;
  const clock = () => NOW;
  beforeEach(() => {
    ({ store, done } = open());
    log = new AuditLog(store, clock);
  });
  afterEach(async () => {
    await store.close();
    done();
  });

  it("takes over accounts, passwords, second factors, recovery codes, passkeys and API keys", async () => {
    const report = await importAccounts(store, KEY, data(), { log, clock });
    expect(report).toMatchObject({ dryRun: false, imported: true, problems: [] });
    expect(report.counts).toEqual({
      accounts: 3,
      admins: 2,
      locked: 1,
      passwords: 2,
      scryptPasswords: 2,
      secondFactors: 1,
      recoveryCodes: 2,
      passkeys: 1,
      apiKeys: 2,
      absences: 1,
      emergencyCode: true,
    });

    const ada = (await store.accounts.get(ADA))!;
    expect(ada).toEqual({
      id: ADA,
      email: "ada@example.org",
      name: "Ada Admin",
      role: "admin",
      locked: false,
      locale: "de",
      lastSignInAt: NOW - DAY,
      createdAt: NOW - 100 * DAY,
      updatedAt: NOW - 10 * DAY,
    });
    expect(await store.accounts.get(CY)).toMatchObject({ locked: true, locale: null });

    // The password works as before and is reported stale, so the next sign-in rehashes it to Argon2id.
    const stored = (await store.passwords.get(ADA))!;
    expect(await verifyPassword("correct horse battery", stored.hash)).toEqual({
      ok: true,
      stale: true,
    });
    expect(await verifyPassword("wrong", stored.hash)).toMatchObject({ ok: false });
    expect(await store.passwords.get(CY)).toBeNull();

    // The second factor: sealed with the server key, codes of the same app keep working, once each.
    const record = (await store.totp.get(ADA))!;
    expect(record.sealedSecret).toMatch(/^v1\./u);
    expect(record.sealedSecret).not.toContain(base32(SECRET));
    const factor = new SecondFactor(store, log, clock, KEY, "Pantry");
    expect(await factor.status(ADA)).toEqual({
      enabled: true,
      since: NOW - 50 * DAY,
      recoveryCodesLeft: 2,
    });
    const code = totp(SECRET, stepAt(NOW));
    expect(await factor.verify(ADA, code)).toBe("totp");
    expect(await factor.verify(ADA, code)).toBeNull();
    expect(await factor.verify(ADA, "k7px 3mna q9")).toBe("recovery");
    expect(await factor.requirement()).toEqual({ admin: true, person: false });

    const passkey = (await store.passkeys.findByCredential("Y3JlZGVudGlhbC0x"))!;
    expect(passkey).toMatchObject({
      accountId: ADA,
      counter: 7,
      rpId: "pantry.example.org",
      transports: ["internal"],
      multiDevice: true,
      lastUsedAt: NOW - 2 * DAY,
    });

    // The key of the earlier version works with its old prefix.
    const keys = new ApiKeys({
      store,
      clock,
      earlierPrefixes: ["dms_"],
      narrowTools: [{ name: "counters.read", title: { en: "Counters", de: "Zähler" } }],
    });
    const access = await keys.access(
      new Request("https://pantry.example.org/api", {
        headers: { authorization: `Bearer ${API_TOKEN}` },
      }),
    );
    expect(access).toMatchObject({
      ok: true,
      account: { id: ADA },
      key: {
        name: "Scanner",
        level: "write",
        prefix: "dms_made-u…",
        extras: ["passwords"],
        createdAt: NOW - 20 * DAY,
      },
      actor: { via: "api" },
    });
    expect((await store.apiKeys.list(ADA)).map((k) => k.level).sort()).toEqual(["tool", "write"]);

    const areas = new AdminAreas(store, log, clock);
    expect(await areas.of(ada)).toBeNull();
    expect(await areas.of((await store.accounts.get(BO))!)).toEqual(["log", "users"]);
    const absences = new Absences(store, log, clock);
    expect(await absences.deputyFor(ADA, "2026-12-24")).toBe(BO);
    expect(await store.settings.get(ENCRYPTION_KEYS.sheet)).toMatchObject({
      fingerprint: "ABCD-1234-ABCD-1234",
      codeUsedAt: null,
    });

    // One log entry, without any secret.
    const entries = await store.log.query({ action: "accounts.import" });
    expect(entries).toHaveLength(1);
    expect(entries[0]).toMatchObject({ via: "system", actor: null, result: "ok" });
    expect(entries[0]!.details).toMatchObject({ source: "ablago", accounts: 3, apiKeys: 2 });
    const text = JSON.stringify(entries[0]);
    for (const secret of [base32(SECRET), stored.hash, hashToken(API_TOKEN), "scrypt$"])
      expect(text).not.toContain(secret);
  });

  it("runs only once, on a store without accounts", async () => {
    await importAccounts(store, KEY, data(), { clock });
    const again = importAccounts(store, KEY, data(), { clock });
    await expect(again).rejects.toBeInstanceOf(ImportRefused);
    await expect(importAccounts(store, KEY, data(), { clock })).rejects.toMatchObject({
      report: { imported: false, problems: [{ code: "store-not-empty" }] },
    });
    expect(await store.accounts.list()).toHaveLength(3);
  });

  it("reports counts and problems on a dry run without writing", async () => {
    const input = data();
    input.accounts[1] = { ...input.accounts[1]!, email: "ADA@example.org" };
    input.accounts[0]!.apiKeys = [{ ...input.accounts[0]!.apiKeys![0]!, level: "lesen" as never }];
    input.accounts[2] = { ...input.accounts[2]!, passwordHash: "$2b$10$made-up-bcrypt" };
    const report = await importAccounts(store, KEY, input, { dryRun: true, log, clock });
    expect(report).toMatchObject({ dryRun: true, imported: false });
    expect(report.counts.accounts).toBe(3);
    expect(report.problems).toEqual([
      { code: "unknown-level", account: ADA, field: "apiKeys[0]" },
      { code: "duplicate-email", account: BO, field: "email" },
      { code: "unknown-hash", account: CY, field: "passwordHash" },
    ]);
    expect(JSON.stringify(report)).not.toContain("made-up-bcrypt");
    expect(await store.accounts.list()).toEqual([]);
    expect(await store.log.query({})).toEqual([]);

    await expect(importAccounts(store, KEY, input, { clock })).rejects.toMatchObject({
      report: {
        problems: expect.arrayContaining([
          { code: "unknown-level", account: ADA, field: "apiKeys[0]" },
        ]),
      },
    });
    expect(await store.accounts.list()).toEqual([]);

    const clean = await importAccounts(store, KEY, data(), { dryRun: true, clock });
    expect(clean.problems).toEqual([]);
    expect(await store.accounts.list()).toEqual([]);
  });

  it("refuses a recovery code without a second factor, a stray absence and a broken passkey", async () => {
    const input = data();
    input.accounts[2] = {
      ...input.accounts[2]!,
      recoveryCodeHashes: [recoveryHash("K7PX-3MNA-Q9")],
      absence: { on: true, from: null, to: null, deputyId: "nobody" },
      passkeys: [{ ...input.accounts[0]!.passkeys![0]!, credentialId: "not base64url!" }],
      adminAreas: ["users"],
    };
    const report = await importAccounts(store, KEY, input, { dryRun: true });
    expect(report.problems.map((p) => p.code)).toEqual([
      "invalid-areas",
      "invalid-recovery-code",
      "invalid-passkey",
      "invalid-absence",
    ]);
  });
});

describe("sqlite store: import transaction", () => {
  it("writes nothing when a row fails", async () => {
    const dir = mkdtempSync(join(tmpdir(), "basis-import-tx-"));
    const store = sqliteStore({ path: join(dir, "test.db") });
    const account = (id: string, email: string) => ({
      id,
      email,
      name: id,
      role: "person",
      locked: false,
      locale: null,
      lastSignInAt: null,
      createdAt: NOW,
      updatedAt: NOW,
    });
    const key = (id: string, accountId: string) => ({
      key: {
        id,
        accountId,
        name: id,
        prefix: "x…",
        level: "read" as const,
        tool: null,
        extras: [],
        expiresAt: null,
        createdAt: NOW,
        lastUsedAt: null,
      },
      hash: "a".repeat(64),
    });
    const batch: ImportBatch = {
      accounts: [account(ADA, "ada@example.org"), account(BO, "bo@example.org")],
      passwords: [],
      totp: [],
      recovery: [],
      passkeys: [],
      apiKeys: [key("k1", ADA), key("k2", BO)],
      settings: [{ key: "x", value: 1 }],
    };
    await expect(store.imports!.importAll(batch)).rejects.toThrow();
    expect(await store.accounts.list()).toEqual([]);
    expect(await store.settings.get("x")).toBeNull();
    await store.close();
    rmSync(dir, { recursive: true, force: true });
  });
});
