import { randomBytes } from "node:crypto";
import { chmod, readFile, rename, rm, writeFile } from "node:fs/promises";
import postgres from "postgres";

/**
 * From Ablago (motom001/dms), path server/src/datenbank/anbindung.ts: where the database is, kept in a file only the
 * app can read, and a check that says in one word why a connection fails. The words for people are the app's.
 */
export interface ConnectionSettings {
  host: string;
  port: number;
  database: string;
  user: string;
  password: string;
}

const DEFAULT_PORT = 5432;

/** From `postgres://user:password@host:port/database`; null when it is no address of a PostgreSQL. */
export function settingsFromUrl(url: string | undefined): ConnectionSettings | null {
  if (!url) return null;
  try {
    const parsed = new URL(url);
    if (parsed.protocol !== "postgres:" && parsed.protocol !== "postgresql:") return null;
    return {
      host: decodeURIComponent(parsed.hostname) || "localhost",
      port: Number(parsed.port || DEFAULT_PORT),
      database: decodeURIComponent(parsed.pathname.replace(/^\//u, "")) || "postgres",
      user: decodeURIComponent(parsed.username),
      password: decodeURIComponent(parsed.password),
    };
  } catch {
    return null;
  }
}

export function urlFromSettings(
  settings: ConnectionSettings,
  database: string = settings.database,
): string {
  const encode = encodeURIComponent;
  const { host, port, user, password } = settings;
  const address = host.includes(":") && !host.startsWith("[") ? `[${host}]` : host;
  const secret = password ? `:${encode(password)}` : "";
  return `postgres://${encode(user)}${secret}@${address}:${port}/${encode(database)}`;
}

export const sameConnection = (a: ConnectionSettings, b: ConnectionSettings): boolean =>
  a.host === b.host &&
  a.port === b.port &&
  a.database === b.database &&
  a.user === b.user &&
  a.password === b.password;

/** Fields a form got wrong. */
export type InvalidField = "host" | "port" | "database" | "user";

/** Which fields of an input cannot be right; empty when all is well. */
export function invalidFields(settings: ConnectionSettings): InvalidField[] {
  const wrong: InvalidField[] = [];
  if (!settings.host || /[\s/]/u.test(settings.host)) wrong.push("host");
  if (!Number.isInteger(settings.port) || settings.port < 1 || settings.port > 65_535)
    wrong.push("port");
  if (!settings.database) wrong.push("database");
  if (!settings.user) wrong.push("user");
  return wrong;
}

/* ---------- the file ---------- */

type FieldNames = Readonly<Record<keyof ConnectionSettings, string>>;
const FIELDS: FieldNames = {
  host: "host",
  port: "port",
  database: "database",
  user: "user",
  password: "password",
};

export interface ConnectionFileOptions {
  path: string;
  /** Names of the fields in the file, for an app that already has one. */
  fields?: Partial<FieldNames>;
  /** More text fields the app keeps in the same file. */
  extra?: readonly string[];
  /** The file could not be limited to its owner (some network drives); the app may warn. */
  onOpenToOthers?: (error: unknown) => void;
}

/** What the file holds: the settings and the app's own fields. */
export interface StoredConnection {
  settings: ConnectionSettings;
  extra: Record<string, string>;
}

/** A settings file (JSON), written completely before it takes the place of the old one, readable only by its owner. */
export class ConnectionFile {
  readonly path: string;
  readonly #fields: FieldNames;
  readonly #options: ConnectionFileOptions;

  constructor(options: ConnectionFileOptions) {
    this.path = options.path;
    this.#fields = { ...FIELDS, ...options.fields };
    this.#options = options;
  }

  /** Null when there is no file. Throws when it is not JSON or host, database or user are missing. */
  async read(): Promise<StoredConnection | null> {
    let text: string;
    try {
      text = await readFile(this.path, "utf8");
    } catch {
      return null;
    }
    const content = JSON.parse(text) as Record<string, unknown>;
    const field = (name: keyof ConnectionSettings) => content[this.#fields[name]];
    const host = field("host");
    const database = field("database");
    const user = field("user");
    if (!host || !database || !user) {
      const { host: h, database: d, user: u } = this.#fields;
      throw new Error(`${this.path} is incomplete (${h}, ${d}, ${u}).`);
    }
    const extra: Record<string, string> = {};
    for (const name of this.#options.extra ?? [])
      if (typeof content[name] === "string" && content[name]) extra[name] = content[name];
    return {
      settings: {
        host: String(host),
        port: Number(field("port") ?? DEFAULT_PORT),
        database: String(database),
        user: String(user),
        password: String(field("password") ?? ""),
      },
      extra,
    };
  }

  async write(settings: ConnectionSettings, extra: Record<string, string> = {}): Promise<void> {
    const content: Record<string, unknown> = {};
    for (const name of Object.keys(FIELDS) as (keyof ConnectionSettings)[])
      content[this.#fields[name]] = settings[name];
    for (const name of this.#options.extra ?? []) if (extra[name]) content[name] = extra[name];
    const draft = `${this.path}.${randomBytes(4).toString("hex")}.tmp`;
    try {
      await writeFile(draft, `${JSON.stringify(content, null, 2)}\n`, { mode: 0o600 });
      await chmod(draft, 0o600).catch((error: unknown) => this.#options.onOpenToOthers?.(error));
      await renameWhenFree(draft, this.path);
    } catch (error) {
      await rm(draft, { force: true });
      throw error;
    }
  }
}

/** On Windows a virus scanner may hold a fresh file for a moment; then try again, for about three seconds. */
async function renameWhenFree(from: string, to: string): Promise<void> {
  const held = new Set(["EPERM", "EBUSY", "EACCES"]);
  for (let attempt = 1; ; attempt++) {
    try {
      return await rename(from, to);
    } catch (error) {
      const code = (error as NodeJS.ErrnoException).code ?? "";
      if (process.platform !== "win32" || attempt >= 8 || !held.has(code)) throw error;
      await new Promise((resolve) => setTimeout(resolve, 25 * 2 ** (attempt - 1)));
    }
  }
}

/* ---------- the check ---------- */

/**
 * Why a connection fails: the host name is unknown, nothing answers there, the password is wrong, the user may not
 * sign in, the database does not exist, or something else.
 */
export type ConnectionProblem =
  "unknown-host" | "no-answer" | "password" | "not-allowed" | "no-database" | "other";

const NO_ANSWER = new Set([
  "ECONNREFUSED",
  "ETIMEDOUT",
  "CONNECT_TIMEOUT",
  "EHOSTUNREACH",
  "ENETUNREACH",
  "ECONNRESET",
]);

/** The problem behind an error, and the error itself in technical words for the log. */
export function explainError(error: unknown): {
  problem: ConnectionProblem;
  message: string;
  technical: string;
} {
  const e = error as { code?: string; message?: string; errno?: string } | null;
  const code = e?.code ?? e?.errno ?? "";
  const message = e?.message ?? String(error);
  return { problem: problemOf(code), message, technical: `${code ? `${code}: ` : ""}${message}` };
}

function problemOf(code: string): ConnectionProblem {
  if (code === "ENOTFOUND" || code === "EAI_AGAIN") return "unknown-host";
  if (NO_ANSWER.has(code)) return "no-answer";
  if (code === "28P01") return "password";
  if (code === "28000") return "not-allowed";
  if (code === "3D000") return "no-database";
  return "other";
}

/** Opens a short connection; tests pass their own. */
export type OpenConnection = (url: string) => postgres.Sql;
const openShort: OpenConnection = (url) =>
  postgres(url, {
    max: 1,
    connect_timeout: 6,
    idle_timeout: 1,
    onnotice: () => {},
    infer: true,
  });

export type ConnectionCheck<T> =
  | { ok: true; version: string; found: T }
  | {
      ok: false;
      problem: ConnectionProblem;
      message: string;
      technical: string;
      /** Only with `no-database`: the user may create it (`createDatabase`). */
      canCreate?: boolean;
    };

/** Tries the settings. `look` asks the database what the app wants to know, for example whether it is set up. */
export async function checkConnection<T>(
  settings: ConnectionSettings,
  look: (sql: postgres.Sql) => Promise<T>,
  open: OpenConnection = openShort,
): Promise<ConnectionCheck<T>> {
  const sql = open(urlFromSettings(settings));
  try {
    const [row] = await sql`SELECT current_setting('server_version') AS version`;
    return { ok: true, version: String(row?.version), found: await look(sql) };
  } catch (error) {
    const why = explainError(error);
    if (why.problem !== "no-database") return { ok: false, ...why };
    return { ok: false, ...why, canCreate: await mayCreate(settings, open) };
  } finally {
    await sql.end({ timeout: 1 }).catch(() => {});
  }
}

/** Asked in the database "postgres", which every server has. */
async function mayCreate(settings: ConnectionSettings, open: OpenConnection): Promise<boolean> {
  const sql = open(urlFromSettings(settings, "postgres"));
  try {
    const [row] =
      await sql`SELECT rolcreatedb OR rolsuper AS may FROM pg_roles WHERE rolname = current_user`;
    return Boolean(row?.may);
  } catch {
    return false;
  } finally {
    await sql.end({ timeout: 1 }).catch(() => {});
  }
}

/** Letters, digits, _ and -, at most 63: the names `createDatabase` takes. */
export const isDatabaseName = (name: string): boolean => /^[\p{L}\p{N}_-]{1,63}$/u.test(name);

export async function createDatabase(
  settings: ConnectionSettings,
  open: OpenConnection = openShort,
): Promise<void> {
  if (!isDatabaseName(settings.database))
    throw new Error("The name of a database may only hold letters, digits, _ and -.");
  const sql = open(urlFromSettings(settings, "postgres"));
  try {
    await sql.unsafe(`CREATE DATABASE "${settings.database}"`);
  } finally {
    await sql.end({ timeout: 1 }).catch(() => {});
  }
}
