/**
 * Takes over the accounts of an app's own store (#346): accounts with their password hashes, second factors,
 * recovery codes, passkeys and API keys, so that an app moves onto this package without anybody setting a new
 * password, a new second factor or a new key. A generic port: the app reads its own store and hands the data
 * over in this form; how Ablago's data maps onto it is in `docs/guides/server.md`, "Take over accounts".
 *
 * It runs once, in one transaction, on a store without accounts, and refuses otherwise. A dry run checks
 * everything and reports counts and problems without writing. The import is one log entry without any secret.
 */
import { type Absence, absenceKey } from "../accounts/absence.js";
import { EMAIL } from "../accounts/accounts.js";
import { adminAreasKey, cleanAreas } from "../accounts/admin-areas.js";
import { type Clock, systemClock } from "../clock.js";
import { ENCRYPTION_KEYS } from "../encryption/ports.js";
import type { SheetRecord } from "../encryption/encryption.js";
import type { AuditLog } from "../log/audit.js";
import { type ServerKey, seal } from "../seal.js";
import { newId } from "../secrets.js";
import { parseHash, parseScrypt } from "../signin/password-hash.js";
import { REQUIREMENT_SETTINGS, type Requirement } from "../signin/second-factor.js";
import { fromBase32 } from "../signin/totp.js";
import { SECOND_FACTOR_PURPOSE } from "../encryption/builtin-kinds.js";
import { API_KEY_LEVELS } from "../api-keys/api-keys.js";
import {
  type Account,
  type ApiKeyLevel,
  type ImportBatch,
  type Role,
  type Store,
  StoreConflict,
  normalizeEmail,
} from "../store/types.js";

/** One account as the app hands it over. Times in milliseconds since 1970. */
export interface ImportedAccount {
  /** Kept as it is (a UUID), so that everything the app keys by person still fits. */
  id: string;
  email: string;
  name: string;
  role: Role;
  /** For admins: `null` = full administration (default), a list = these Workbench areas. */
  adminAreas?: readonly string[] | null;
  locale?: string | null;
  locked?: boolean;
  createdAt: number;
  updatedAt?: number;
  lastSignInAt?: number | null;
  /** Argon2id (PHC) or scrypt (`scrypt$N$r$p$salt$hash`, base64); scrypt is rehashed at the next sign-in. */
  passwordHash?: string | null;
  passwordUpdatedAt?: number;
  /** The second factor: the secret in plain (base32 text or bytes); it is sealed with the server key here. */
  totp?: {
    secret: string | Uint8Array;
    confirmedAt: number;
    /** The last time step used, so that a code used before the move does not count again. */
    lastStep: number | null;
  } | null;
  /** SHA-256 (hex) of each unused recovery code, upper case without separators (as `SecondFactor` hashes). */
  recoveryCodeHashes?: readonly string[];
  passkeys?: readonly ImportedPasskey[];
  apiKeys?: readonly ImportedApiKey[];
  absence?: Absence | null;
}

export interface ImportedPasskey {
  /** Own id for pages and routes; a new one when absent. */
  id?: string;
  /** The authenticator's credential id, base64url. */
  credentialId: string;
  /** COSE, base64url. */
  publicKey: string;
  counter: number;
  name: string;
  rpId: string;
  transports?: readonly string[];
  multiDevice?: boolean;
  createdAt: number;
  lastUsedAt?: number | null;
}

export interface ImportedApiKey {
  /** A new one when absent. */
  id?: string;
  name: string;
  /** SHA-256 (hex) of the whole key, prefix included. */
  hash: string;
  /** The visible start, for example `dms_AbC123…`. */
  prefix: string;
  level: ApiKeyLevel;
  /** For the level `tool`: the one narrow tool. */
  tool?: string | null;
  /** Extra rights the app defines (#349, `ApiKeysOptions.extras`), by id; Ablago: "read passwords". */
  extras?: readonly string[];
  expiresAt?: number | null;
  createdAt: number;
  lastUsedAt?: number | null;
}

export interface ImportData {
  /** The app or store the data comes from, for the log, for example `ablago`. */
  source: string;
  accounts: readonly ImportedAccount[];
  /**
   * The emergency code of the printed sheet (`Encryption`): its hash, SHA-256 hex or scrypt as in Ablago, the
   * fingerprint of the key on the sheet (`keyFingerprint`), when and by whom it was printed. It keeps working
   * until a new sheet is printed.
   */
  emergencySheet?: {
    codeHash: string;
    fingerprint: string;
    at: number;
    by: string;
    used?: boolean;
  } | null;
  /** Who must use a second factor, and since when. */
  secondFactorRequirement?: {
    required: Partial<Requirement>;
    since?: Partial<Record<keyof Requirement, number>>;
  } | null;
}

/** What an import found. `field` names the place, never a value: the report holds no secret. */
export interface ImportProblem {
  code:
    | "store-not-empty"
    | "store-cannot-import"
    | "duplicate-id"
    | "duplicate-email"
    | "invalid-email"
    | "invalid-account"
    | "invalid-areas"
    | "unknown-hash"
    | "invalid-totp"
    | "invalid-recovery-code"
    | "invalid-passkey"
    | "duplicate-passkey"
    | "unknown-level"
    | "invalid-api-key"
    | "duplicate-api-key"
    | "invalid-absence"
    | "invalid-emergency-code";
  /** The account id, when the problem belongs to one. */
  account?: string;
  /** Which part, for example `passwordHash`, `apiKeys[2]`. */
  field?: string;
}

export interface ImportCounts {
  accounts: number;
  admins: number;
  locked: number;
  passwords: number;
  /** Of them still scrypt, rehashed at the next sign-in. */
  scryptPasswords: number;
  secondFactors: number;
  recoveryCodes: number;
  passkeys: number;
  apiKeys: number;
  absences: number;
  emergencyCode: boolean;
}

export interface ImportReport {
  dryRun: boolean;
  /** True when the data was written. */
  imported: boolean;
  counts: ImportCounts;
  problems: ImportProblem[];
}

/** The import refused: nothing was written. `report` says why. */
export class ImportRefused extends Error {
  constructor(public readonly report: ImportReport) {
    super(`Import refused: ${report.problems.map((p) => p.code).join(", ")}`);
    this.name = "ImportRefused";
  }
}

export interface ImportOptions {
  /** Checks and counts, writes nothing. */
  dryRun?: boolean;
  /** Receives the one entry of the import (not on a dry run). */
  log?: AuditLog;
  clock?: Clock;
}

const HEX64 = /^[0-9a-f]{64}$/u;
const BASE64URL = /^[A-Za-z0-9_-]+$/u;
const time = (v: unknown): v is number => typeof v === "number" && Number.isFinite(v) && v >= 0;
const timeOrNull = (v: unknown) => v === undefined || v === null || time(v);

/**
 * Imports the accounts of `data` into `store`. `key` is the server key that `SecondFactor` uses; the TOTP
 * secrets are sealed with it. Throws `ImportRefused` (nothing written) when there is any problem or the store
 * has accounts already; returns the report otherwise, also for a dry run.
 */
export async function importAccounts(
  store: Store,
  key: ServerKey,
  data: ImportData,
  options: ImportOptions = {},
): Promise<ImportReport> {
  const clock = options.clock ?? systemClock;
  const dryRun = options.dryRun === true;
  const { batch, counts, problems } = prepare(key, data, clock(), !dryRun);
  if (!store.imports) problems.unshift({ code: "store-cannot-import" });
  if ((await store.accounts.list()).length > 0) problems.unshift({ code: "store-not-empty" });
  const report: ImportReport = { dryRun, imported: false, counts, problems };
  if (dryRun) return report;
  if (problems.length > 0) throw new ImportRefused(report);
  try {
    await store.imports!.importAll(batch);
  } catch (error) {
    if (error instanceof StoreConflict) {
      const code = error.field === "accounts" ? "store-not-empty" : "invalid-account";
      throw new ImportRefused({ ...report, problems: [{ code, field: error.field }] });
    }
    throw error;
  }
  report.imported = true;
  await options.log?.record({
    actor: null,
    via: "system",
    viaId: null,
    action: "accounts.import",
    target: null,
    result: "ok",
    details: { source: data.source, ...counts },
  });
  return report;
}

/** Checks everything and builds the batch; secrets are sealed only when `seal` is set (not on a dry run). */
function prepare(key: ServerKey, data: ImportData, now: number, sealSecrets: boolean) {
  const problems: ImportProblem[] = [];
  const counts: ImportCounts = {
    accounts: 0,
    admins: 0,
    locked: 0,
    passwords: 0,
    scryptPasswords: 0,
    secondFactors: 0,
    recoveryCodes: 0,
    passkeys: 0,
    apiKeys: 0,
    absences: 0,
    emergencyCode: false,
  };
  const batch: ImportBatch = {
    accounts: [],
    passwords: [],
    totp: [],
    recovery: [],
    passkeys: [],
    apiKeys: [],
    settings: [],
  };
  const ids = new Set<string>();
  const emails = new Set<string>();
  const credentials = new Set<string>();
  const keyHashes = new Set<string>();
  const list: readonly ImportedAccount[] = Array.isArray(data.accounts) ? data.accounts : [];
  const allIds = new Set(list.map((a) => a?.id));

  for (const a of list) {
    const problem = (code: ImportProblem["code"], field?: string) =>
      problems.push({
        code,
        ...(typeof a?.id === "string" ? { account: a.id } : {}),
        ...(field ? { field } : {}),
      });
    if (
      !a ||
      typeof a.id !== "string" ||
      !a.id ||
      typeof a.name !== "string" ||
      typeof a.role !== "string" ||
      !a.role ||
      !time(a.createdAt) ||
      !timeOrNull(a.updatedAt) ||
      !timeOrNull(a.lastSignInAt) ||
      !(a.locale === undefined || a.locale === null || typeof a.locale === "string")
    ) {
      problem("invalid-account");
      continue;
    }
    if (ids.has(a.id)) problem("duplicate-id");
    ids.add(a.id);
    const email = typeof a.email === "string" ? normalizeEmail(a.email) : "";
    if (!EMAIL.test(email) || email.length > 254) problem("invalid-email", "email");
    else if (emails.has(email)) problem("duplicate-email", "email");
    emails.add(email);

    const account: Account = {
      id: a.id,
      email,
      name: a.name.trim(),
      role: a.role,
      locked: a.locked === true,
      locale: a.locale ?? null,
      lastSignInAt: a.lastSignInAt ?? null,
      createdAt: a.createdAt,
      updatedAt: a.updatedAt ?? a.createdAt,
    };
    batch.accounts.push(account);
    counts.accounts++;
    if (account.role === "admin") counts.admins++;
    if (account.locked) counts.locked++;

    if (a.adminAreas !== undefined && a.adminAreas !== null) {
      if (account.role !== "admin") problem("invalid-areas", "adminAreas");
      else
        try {
          batch.settings.push({ key: adminAreasKey(a.id), value: cleanAreas(a.adminAreas) });
        } catch {
          problem("invalid-areas", "adminAreas");
        }
    }

    if (a.passwordHash !== undefined && a.passwordHash !== null) {
      const hash = String(a.passwordHash);
      const scrypt = hash.startsWith("scrypt$") ? parseScrypt(hash) : null;
      if (!scrypt && !parseHash(hash)) problem("unknown-hash", "passwordHash");
      else {
        batch.passwords.push({
          accountId: a.id,
          hash,
          updatedAt: time(a.passwordUpdatedAt) ? a.passwordUpdatedAt : account.updatedAt,
        });
        counts.passwords++;
        if (scrypt) counts.scryptPasswords++;
      }
    }

    if (a.totp) {
      const secret = secretBytes(a.totp.secret);
      if (
        !secret ||
        !time(a.totp.confirmedAt) ||
        !(a.totp.lastStep === null || Number.isInteger(a.totp.lastStep))
      )
        problem("invalid-totp", "totp");
      else {
        batch.totp.push({
          accountId: a.id,
          sealedSecret: sealSecrets ? seal(key, SECOND_FACTOR_PURPOSE, secret) : "",
          confirmedAt: a.totp.confirmedAt,
          lastStep: a.totp.lastStep,
        });
        counts.secondFactors++;
      }
    }

    const codes = a.recoveryCodeHashes ?? [];
    if (!Array.isArray(codes) || codes.some((h) => typeof h !== "string" || !HEX64.test(h)))
      problem("invalid-recovery-code", "recoveryCodeHashes");
    else if (codes.length > 0) {
      if (!a.totp) problem("invalid-recovery-code", "recoveryCodeHashes");
      const unique = [...new Set(codes)];
      batch.recovery.push({ accountId: a.id, codeHashes: unique, createdAt: now });
      counts.recoveryCodes += unique.length;
    }

    (a.passkeys ?? []).forEach((p, i) => {
      const field = `passkeys[${i}]`;
      if (
        !p ||
        typeof p.credentialId !== "string" ||
        !BASE64URL.test(p.credentialId) ||
        typeof p.publicKey !== "string" ||
        !BASE64URL.test(p.publicKey) ||
        !Number.isInteger(p.counter) ||
        p.counter < 0 ||
        typeof p.name !== "string" ||
        typeof p.rpId !== "string" ||
        !p.rpId ||
        !time(p.createdAt) ||
        !timeOrNull(p.lastUsedAt) ||
        !(p.transports === undefined || Array.isArray(p.transports))
      ) {
        problem("invalid-passkey", field);
        return;
      }
      if (credentials.has(p.credentialId)) problem("duplicate-passkey", field);
      credentials.add(p.credentialId);
      batch.passkeys.push({
        id: p.id ?? newId(),
        accountId: a.id,
        credentialId: p.credentialId,
        publicKey: p.publicKey,
        counter: p.counter,
        name: p.name,
        rpId: p.rpId,
        transports: (p.transports ?? []).filter((t) => typeof t === "string").slice(0, 8),
        multiDevice: p.multiDevice === true,
        createdAt: p.createdAt,
        lastUsedAt: p.lastUsedAt ?? null,
      });
      counts.passkeys++;
    });

    (a.apiKeys ?? []).forEach((k, i) => {
      const field = `apiKeys[${i}]`;
      if (!k || !API_KEY_LEVELS.includes(k.level)) {
        problem("unknown-level", field);
        return;
      }
      if (
        typeof k.hash !== "string" ||
        !HEX64.test(k.hash) ||
        typeof k.name !== "string" ||
        typeof k.prefix !== "string" ||
        !time(k.createdAt) ||
        !timeOrNull(k.expiresAt) ||
        !timeOrNull(k.lastUsedAt) ||
        (k.level === "tool") !== (typeof k.tool === "string" && k.tool.length > 0) ||
        !(
          k.extras === undefined ||
          (Array.isArray(k.extras) &&
            k.extras.every((e) => typeof e === "string" && /^[a-z0-9][a-z0-9.-]{0,63}$/u.test(e)))
        )
      ) {
        problem("invalid-api-key", field);
        return;
      }
      if (keyHashes.has(k.hash)) problem("duplicate-api-key", field);
      keyHashes.add(k.hash);
      batch.apiKeys.push({
        key: {
          id: k.id ?? newId(),
          accountId: a.id,
          name: k.name.trim().slice(0, 80) || k.prefix,
          prefix: k.prefix,
          level: k.level,
          tool: k.level === "tool" ? k.tool! : null,
          extras: [...new Set(k.extras ?? [])].sort(),
          expiresAt: k.expiresAt ?? null,
          createdAt: k.createdAt,
          lastUsedAt: k.lastUsedAt ?? null,
        },
        hash: k.hash,
      });
      counts.apiKeys++;
    });

    if (a.absence) {
      const x = a.absence;
      const day = (v: unknown) =>
        v === null || (typeof v === "string" && /^\d{4}-\d{2}-\d{2}$/u.test(v));
      if (
        typeof x.on !== "boolean" ||
        !day(x.from) ||
        !day(x.to) ||
        !(x.deputyId === null || (allIds.has(x.deputyId) && x.deputyId !== a.id))
      )
        problem("invalid-absence", "absence");
      else {
        batch.settings.push({
          key: absenceKey(a.id),
          value: { on: x.on, from: x.from, to: x.to, deputyId: x.deputyId },
        });
        counts.absences++;
      }
    }
  }

  if (data.emergencySheet) {
    const s = data.emergencySheet;
    const hashFits =
      typeof s.codeHash === "string" &&
      (HEX64.test(s.codeHash) || (s.codeHash.startsWith("scrypt$") && !!parseScrypt(s.codeHash)));
    if (!hashFits || typeof s.fingerprint !== "string" || !time(s.at) || typeof s.by !== "string")
      problems.push({ code: "invalid-emergency-code", field: "emergencySheet" });
    else {
      batch.settings.push({
        key: ENCRYPTION_KEYS.sheet,
        value: {
          fingerprint: s.fingerprint,
          at: s.at,
          by: s.by,
          byId: null,
          codeHash: s.codeHash,
          codeUsedAt: s.used ? now : null,
        } satisfies SheetRecord,
      });
      counts.emergencyCode = !s.used;
    }
  }

  if (data.secondFactorRequirement) {
    const r = data.secondFactorRequirement;
    const required = { admin: r.required?.admin === true, person: r.required?.person === true };
    const since: Partial<Record<keyof Requirement, number>> = {};
    for (const g of ["admin", "person"] as const)
      if (required[g]) since[g] = time(r.since?.[g]) ? r.since![g]! : now;
    batch.settings.push({ key: REQUIREMENT_SETTINGS.required, value: required });
    batch.settings.push({ key: REQUIREMENT_SETTINGS.since, value: since });
  }

  return { batch, counts, problems };
}

/** The TOTP secret as bytes: base32 text (as authenticator apps show it) or bytes; null when unusable. */
function secretBytes(secret: unknown): Buffer | null {
  try {
    const bytes =
      typeof secret === "string"
        ? fromBase32(secret)
        : secret instanceof Uint8Array
          ? Buffer.from(secret)
          : null;
    return bytes && bytes.length >= 10 && bytes.length <= 64 ? bytes : null;
  } catch {
    return null;
  }
}
