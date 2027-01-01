/**
 * Users, AI assistants and system accounts in the Workbench (#174, #318). After Ablago (motom001/dms), paths
 * web/src/werkbank/Benutzer.tsx, Systemkonten.tsx and benutzerdetail/. The page talks to the
 * account routes of `@basis-app/server` (`/api/accounts`, `/api/service-accounts`, `/api/assistants`,
 * `/api/passkeys/accounts/:id`); the showcase answers the same routes with made-up data.
 */
import type { AreaDefinition } from "../areas.js";
import { browserFetch } from "../web/fetch.js";
import { withoutSlash } from "../trim.js";

/**
 * Sign-in protection (#719): failed tries, what is never locked, required second factor and passkeys, sign-in
 * through a provider, and the locked sign-ins. It comes along with `USERS_AREA`, and the Workbench shows
 * `SignInProtectionPage` there when the app has no content of its own for it.
 */
export const SIGN_IN_PROTECTION_AREA: AreaDefinition = {
  path: "sign-in-protection",
  icon: "shield",
  group: "accounts",
  alsoWith: ["users"],
};

export const USERS_AREA: AreaDefinition = {
  brings: [SIGN_IN_PROTECTION_AREA],
  path: "users",
  icon: "user",
  group: "accounts",
  middle: true,
  counter: "users",
  help: "users/",
};

/** "Active now": a session used within this many minutes (server: `ACTIVE_MINUTES`). */
export const ACTIVE_MINUTES = 15;

/** Away, with someone who takes over (dates YYYY-MM-DD, both inclusive and optional). */
export interface Absence {
  readonly on: boolean;
  readonly from: string | null;
  readonly to: string | null;
  readonly deputyId: string | null;
}

export const NO_ABSENCE: Absence = { on: false, from: null, to: null, deputyId: null };

/** One person as `GET /api/accounts` gives it. Times in milliseconds since 1970. */
export interface UserRow {
  readonly id: string;
  readonly email: string;
  readonly name: string;
  readonly role: string;
  readonly locked: boolean;
  readonly locale: string | null;
  readonly lastSignInAt: number | null;
  readonly createdAt: number;
  readonly updatedAt: number;
  readonly hasPassword: boolean;
  readonly secondFactor: boolean;
  readonly openLink: { readonly expiresAt: number | null } | null;
  readonly lastActiveAt?: number | null;
  readonly activeNow?: boolean;
  /** `null`: all of the administration (default for admins); `[]`: none; else these areas. */
  readonly adminAreas?: readonly string[] | null;
  readonly absence?: Absence;
}

export interface SessionLine {
  readonly id: string;
  readonly createdAt: number;
  readonly lastUsedAt: number;
  readonly expiresAt: number;
  readonly userAgent: string;
  readonly address: string;
  readonly current: boolean;
  readonly activeNow?: boolean;
}

export interface ServiceAccountRow {
  /** `package:<id>` or `program:<id>`. */
  readonly id: string;
  readonly owner: "package" | "program" | (string & {});
  readonly ownerId: string;
  readonly name: string;
  readonly rights: readonly string[];
  readonly paused: boolean;
  readonly lastActiveAt: number | null;
  readonly farReaching: boolean;
}

/**
 * An AI assistant as an account (#318): an approved connection of one person, as `GET /api/assistants` of
 * `assistantsRoutes` gives it. It never signs in; it acts for its person with at most their rights.
 */
export interface AssistantAccountRow {
  readonly id: string;
  /** The AI assistant's name, such as "Claude". */
  readonly app: string;
  /** Where it returns to after approval, such as `claude.ai`. */
  readonly host: string;
  /** The person it acts for; null when that account is gone. */
  readonly account: { readonly id: string; readonly name: string } | null;
  readonly scopes: readonly string[];
  readonly createdAt: number;
  readonly lastUsedAt: number | null;
}

export interface ServiceAccountsAnswer {
  readonly summary: {
    readonly count: number;
    readonly packages: number;
    readonly programs: number;
    readonly paused: number;
    readonly farReaching: number;
  };
  readonly accounts: readonly ServiceAccountRow[];
}

export type IssuedLink =
  | { readonly sent: true; readonly purpose: "invite" | "reset"; readonly expiresAt: number }
  | {
      readonly sent: false;
      readonly purpose: "invite" | "reset";
      readonly link: string;
      readonly expiresAt: number;
      readonly qrSvg?: string;
      readonly mailError?: string;
    };

/** What a refusal of the server says: a fixed sentence, and `fresh` when a fresh sign-in is due. */
export class UsersProblem extends Error {
  constructor(
    message: string,
    readonly status: number,
    readonly code: string,
  ) {
    super(message);
  }
}

export type UserChange = {
  readonly name?: string;
  readonly role?: string;
  readonly adminAreas?: readonly string[] | null;
  readonly absence?: Absence;
};

export interface UsersApi {
  list(): Promise<UserRow[]>;
  create(input: { email: string; name: string; role?: string }): Promise<{
    account: UserRow;
    link: IssuedLink | null;
  }>;
  update(id: string, change: UserChange): Promise<UserRow>;
  lock(id: string): Promise<UserRow>;
  unlock(id: string): Promise<UserRow>;
  remove(id: string): Promise<void>;
  link(id: string): Promise<IssuedLink>;
  resetSecondFactor(id: string): Promise<void>;
  passkeys(id: string): Promise<number>;
  resetPasskeys(id: string): Promise<void>;
  sessions(id: string): Promise<SessionLine[]>;
  endSession(id: string, session: string): Promise<void>;
  endSessions(id: string): Promise<void>;
  serviceAccounts(): Promise<ServiceAccountsAnswer>;
  /** Every approved AI assistant of every person (#318); admins only. */
  assistants(): Promise<AssistantAccountRow[]>;
  /** Disconnects an AI assistant: its access ends at once. */
  disconnectAssistant(id: string): Promise<void>;
}

/** The client of the server's routes; `fetcher` lets the showcase answer in the tab. */
export function usersApi(
  options: { readonly fetcher?: typeof fetch; readonly api?: string } = {},
): UsersApi {
  const fetcher = options.fetcher ?? browserFetch;
  const api = withoutSlash(options.api ?? "/api");
  const call = async <T>(method: string, path: string, body?: unknown): Promise<T> => {
    const response = await fetcher(`${api}${path}`, {
      method,
      credentials: "same-origin",
      headers: {
        accept: "application/json",
        ...(body === undefined ? {} : { "content-type": "application/json" }),
      },
      ...(body === undefined ? {} : { body: JSON.stringify(body) }),
    });
    if (response.status === 204) return undefined as T;
    const answer = (await response.json().catch(() => ({}))) as Record<string, unknown>;
    if (!response.ok) {
      const message =
        typeof answer.error === "string" && answer.error.includes(" ")
          ? answer.error
          : typeof answer.message === "string"
            ? answer.message
            : `${String(response.status)}`;
      throw new UsersProblem(
        message,
        response.status,
        typeof answer.code === "string" ? answer.code : "",
      );
    }
    return answer as T;
  };
  const one = (id: string) => `/accounts/${encodeURIComponent(id)}`;
  return {
    list: async () => (await call<{ accounts: UserRow[] }>("GET", "/accounts")).accounts,
    create: (input) => call("POST", "/accounts", input),
    update: async (id, change) =>
      (await call<{ account: UserRow }>("PATCH", one(id), change)).account,
    lock: async (id) => (await call<{ account: UserRow }>("POST", `${one(id)}/lock`, {})).account,
    unlock: async (id) =>
      (await call<{ account: UserRow }>("POST", `${one(id)}/unlock`, {})).account,
    remove: (id) => call("DELETE", one(id)),
    link: async (id) =>
      (await call<{ link: IssuedLink }>("POST", `${one(id)}/link`, { show: true })).link,
    resetSecondFactor: (id) => call("DELETE", `${one(id)}/second-factor`),
    passkeys: async (id) =>
      (await call<{ passkeys: unknown[] }>("GET", `/passkeys/accounts/${encodeURIComponent(id)}`))
        .passkeys.length,
    resetPasskeys: (id) => call("DELETE", `/passkeys/accounts/${encodeURIComponent(id)}`),
    sessions: async (id) =>
      (await call<{ sessions: SessionLine[] }>("GET", `${one(id)}/sessions`)).sessions,
    endSession: (id, session) =>
      call("DELETE", `${one(id)}/sessions/${encodeURIComponent(session)}`),
    endSessions: (id) => call("DELETE", `${one(id)}/sessions`),
    serviceAccounts: () => call("GET", "/service-accounts"),
    assistants: async () =>
      (await call<{ assistants: AssistantAccountRow[] }>("GET", "/assistants")).assistants,
    disconnectAssistant: (id) => call("DELETE", `/assistants/${encodeURIComponent(id)}`),
  };
}

/** May it change something (after confirmation), or only read? */
export const assistantWrites = (a: AssistantAccountRow) => a.scopes.includes("mcp:write");

/** May manage something in the Workbench: an admin with all or some areas. */
export const mayManage = (u: UserRow) =>
  u.role === "admin" &&
  (u.adminAreas === undefined || u.adminAreas === null || u.adminAreas.length > 0);
export const managesAll = (u: UserRow) =>
  u.role === "admin" && (u.adminAreas === undefined || u.adminAreas === null);

export type UserState = "locked" | "invited" | "active";
export const userState = (u: UserRow): UserState =>
  u.locked ? "locked" : !u.hasPassword && u.lastSignInAt === null ? "invited" : "active";

/** Active now: the server says so, or the last activity is within `ACTIVE_MINUTES`. */
export const activeNow = (
  u: { activeNow?: boolean; lastActiveAt?: number | null },
  now = Date.now(),
) => u.activeNow ?? (u.lastActiveAt != null && now - u.lastActiveAt < ACTIVE_MINUTES * 60_000);

/** Away today (`day` YYYY-MM-DD): switched on and within from–to. */
export const awayOn = (a: Absence | undefined, day: string) =>
  !!a?.on && (a.from === null || a.from <= day) && (a.to === null || day <= a.to);

/** "Chrome on Windows" from a user agent, roughly; the rest says "Browser". */
export function deviceOf(userAgent: string): { browser: string; system: string } {
  const ua = userAgent;
  const browser = /Edg\//u.test(ua)
    ? "Edge"
    : /Firefox\//u.test(ua)
      ? "Firefox"
      : /Chrome\//u.test(ua)
        ? "Chrome"
        : /Safari\//u.test(ua)
          ? "Safari"
          : "";
  const system = /Windows/u.test(ua)
    ? "Windows"
    : /iPhone|iPad|iOS/u.test(ua)
      ? "iOS"
      : /Android/u.test(ua)
        ? "Android"
        : /Mac OS X|Macintosh/u.test(ua)
          ? "macOS"
          : /Linux/u.test(ua)
            ? "Linux"
            : "";
  return { browser, system };
}
