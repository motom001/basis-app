// From Ablago (motom001/dms), server/src/wartung/wartung.ts.
import { type Locale, type TextKey, localeOf, text } from "./texts.js";

/**
 * Maintenance mode (#36): restores and updates without anyone working at the same time.
 *
 *   off → announced (banner with countdown, saving still works, only admins may sign in)
 *       → active (all other sessions ended, API 503, background work paused)
 *       → off (by hand or after a restore)
 *
 * The state lives in the settings under `maintenance.state` and survives a restart. Every
 * `check()` reads it again, so several processes of one app agree.
 */

/* ---------- Ports ---------- */

/** Settings of the app (the same shape as the store's settings). */
export interface Settings {
  get<T>(key: string): Promise<T | null>;
  set(key: string, value: unknown): Promise<void>;
}

/** Who is asking. Admin = role `"admin"` unless the app passes its own `isAdmin`. */
export interface Actor {
  id: string;
  email: string;
  role: string;
}

/** Log of events: no titles or contents of user data in it. */
export interface EventLog {
  record(event: {
    action: string;
    actor?: string | null;
    details?: Record<string, unknown>;
  }): void | Promise<void>;
}

/** Background work that stops while maintenance is active (jobs, queues, packages). */
export interface Pausable {
  name: string;
  pause(): void | Promise<void>;
  resume(): void | Promise<void>;
}

export interface MaintenanceOptions {
  settings: Settings;
  /** Ends the sessions of all accounts except this one (null: all); returns how many ended. */
  endOtherSessions(exceptSessionId: string | null): Promise<number>;
  /** Default: role `"admin"`. */
  isAdmin?(actor: Actor): boolean;
  /** Milliseconds since 1970; default `Date.now`. */
  clock?: () => number;
  log?: EventLog;
  /** The app's name in messages ("Ablago is being maintained"); default "The app" / "Die App". */
  appName?: string;
  /** Time zone for the expected end in messages; default the server's. */
  timeZone?: string | (() => string | undefined);
  /**
   * Paths of the machine interface that answer 503 during active maintenance, even for admins
   * (Ablago: `/api/v1/`). The status path is never blocked. Default `DEFAULT_API_PREFIXES`: `/api/v1/`, the MCP
   * endpoint `/mcp` and the REST API `/rest/v1`. A prefix without a slash at its end means that path and all below.
   */
  apiPrefixes?: string[];
  /** Path of the public status; never blocked. Default `/api/status`. */
  statusPath?: string;
  /**
   * The version (or build) that runs, in the public status (#154): an open page that loaded with
   * another version asks to reload. Default none.
   */
  version?: string | null;
}

/* ---------- State ---------- */

export type Stage = "off" | "announced" | "active";

export interface MaintenanceState {
  stage: Stage;
  /** Text for everyone, e.g. "Restore, about 1 hour" (at most 200 characters). */
  text: string;
  /** Expected end (ISO), for display and Retry-After. */
  end: string | null;
  /** When maintenance is (or becomes) active (ISO); in the future while announced. */
  start: string | null;
  /** When it was switched on (ISO). */
  since: string | null;
  /** E-mail address of the admin who switched it on; null when automatic. */
  by: string | null;
  /** This session stays when all others are signed out. */
  sessionId: string | null;
  /** Switched on by the app itself (e.g. `"disk-space"`); null = by hand. */
  trigger: string | null;
  /** Switched on with "Lock right now", e.g. after a security incident. */
  lockedNow: boolean;
}

/** What everyone may see, also without signing in (`GET /api/status`). */
export interface MaintenanceStatus {
  /** The app runs (#153); the start page answers `"starting"` or `"failed"` on the same path. */
  state: "running";
  /** The version that runs (`MaintenanceOptions.version`), or null. */
  version: string | null;
  maintenance: Stage;
  start: string | null;
  end: string | null;
  text: string;
  secondsUntilStart: number | null;
}

/** What an admin asks for when switching on. Every field is optional. */
export interface SwitchOnInput {
  text?: unknown;
  /** Expected end (ISO). */
  end?: unknown;
  /** Lead time in minutes (0 = active at once); default 30. */
  leadMinutes?: unknown;
  /** Start as a point in time (ISO), at most 24 hours ahead; wins over `leadMinutes`. */
  start?: unknown;
  /** "Lock right now": skip the announcement, end all other sessions, logged as locked. */
  lockNow?: unknown;
}

export const SETTINGS_KEY = "maintenance.state";
export const DEFAULT_API_PREFIXES: readonly string[] = ["/api/v1/", "/mcp", "/rest/v1"];
export const DEFAULT_LEAD_MINUTES = 30;
export const MAX_LEAD_MINUTES = 24 * 60;
export const MAX_TEXT_LENGTH = 200;
/** How long programs should wait before the next try (Retry-After) when no end is known. */
export const DEFAULT_RETRY_AFTER_SECONDS = 15 * 60;

/** A wrong input; `status` is the HTTP status, `key` the text in `texts.ts`. */
export class MaintenanceError extends Error {
  constructor(
    public status: number,
    public key: TextKey,
  ) {
    super(text("en", key));
    this.name = "MaintenanceError";
  }
  /** The message in the asker's language. */
  localized(locale: Locale): string {
    return text(locale, this.key);
  }
}

const OFF: MaintenanceState = {
  stage: "off",
  text: "",
  end: null,
  start: null,
  since: null,
  by: null,
  sessionId: null,
  trigger: null,
  lockedNow: false,
};

/** `/mcp` means `/mcp` and `/mcp/…`, not `/mcp-help`; `/api/v1/` means everything below it. */
const below = (path: string, prefix: string) =>
  prefix.endsWith("/") ? path.startsWith(prefix) : path === prefix || path.startsWith(`${prefix}/`);

const present = (v: unknown) => v !== undefined && v !== null && v !== "";

export class Maintenance {
  private s: MaintenanceState = { ...OFF };
  private timer: ReturnType<typeof setInterval> | undefined;
  private pausables: Pausable[] = [];
  private paused = false;
  /** Grows with every write, so a `check()` that read meanwhile knows that its state is old. */
  private writes = 0;
  private saving = 0;
  private readonly now: () => number;
  private readonly apiPrefixes: readonly string[];
  readonly statusPath: string;

  constructor(private readonly options: MaintenanceOptions) {
    this.now = options.clock ?? Date.now;
    this.apiPrefixes = options.apiPrefixes ?? DEFAULT_API_PREFIXES;
    this.statusPath = options.statusPath ?? "/api/status";
  }

  /** Reads the saved state (after a restart) and applies it. */
  async load(): Promise<void> {
    await this.check();
  }

  /** Checks regularly: "announced" becomes "active" once the lead time is over. */
  start(intervalMs = 5000): void {
    this.stop();
    this.timer = setInterval(() => {
      this.check().catch((e: unknown) =>
        this.note("maintenance.check-failed", null, { error: (e as Error).message }),
      );
    }, intervalMs);
    this.timer.unref?.();
  }

  stop(): void {
    if (this.timer) clearInterval(this.timer);
    this.timer = undefined;
  }

  get state(): MaintenanceState {
    return { ...this.s };
  }

  /** Active: only admins, API 503, background work paused. */
  get active(): boolean {
    return this.s.stage === "active";
  }

  /** Announced or active: only admins may sign in. */
  get on(): boolean {
    return this.s.stage !== "off";
  }

  /**
   * Registers background work: paused while maintenance is active, resumed when it is switched
   * off (also when another process switched it off). Returns a function that unregisters it.
   */
  registerPausable(pausable: Pausable): () => void {
    this.pausables.push(pausable);
    if (this.paused) void this.run(pausable, "pause");
    return () => {
      this.pausables = this.pausables.filter((p) => p !== pausable);
    };
  }

  /** The public status, readable without signing in. */
  status(): MaintenanceStatus {
    const s = this.s;
    const start = s.start ? Date.parse(s.start) : NaN;
    return {
      state: "running",
      version: this.options.version ?? null,
      maintenance: s.stage,
      start: s.start,
      end: s.end,
      text: s.text,
      secondsUntilStart:
        s.stage === "announced" && Number.isFinite(start)
          ? Math.max(0, Math.round((start - this.now()) / 1000))
          : null,
    };
  }

  /** Seconds until the expected end (Retry-After); 15 minutes when unknown or almost over. */
  retryAfter(): number {
    const end = this.s.end ? Date.parse(this.s.end) : NaN;
    const rest = Number.isFinite(end) ? Math.round((end - this.now()) / 1000) : NaN;
    return Number.isFinite(rest) && rest > 60 ? rest : DEFAULT_RETRY_AFTER_SECONDS;
  }

  /** The message for those turned away. */
  message(locale: Locale = "en"): string {
    return text(locale, "beingMaintained", {
      app: this.appName(locale),
      text: this.s.text ? ` (${this.s.text})` : "",
      end: this.s.end ? text(locale, "expectedUntil", { time: this.time(this.s.end, locale) }) : "",
    });
  }

  /** What the sign-in page says while maintenance is announced or active; null while it is off. */
  signInNotice(locale: Locale = "en"): string | null {
    if (!this.on) return null;
    const app = this.appName(locale);
    const first =
      this.s.stage === "announced" && this.s.start
        ? text(locale, "announcedFor", {
            app,
            time: this.time(this.s.start, locale),
            text: this.s.text ? ` (${this.s.text})` : "",
          })
        : this.message(locale);
    return `${first} ${text(locale, "signInOnlyAdmins", { app })}`;
  }

  /**
   * Reads the state again (another process may have switched it on or off), switches
   * "announced" to "active" once the start is reached, and pauses or resumes background work.
   */
  async check(): Promise<void> {
    const writes = this.writes;
    const saved = await this.options.settings.get<Partial<MaintenanceState>>(SETTINGS_KEY);
    // Switched on or off while reading: what was read is old and must not take the lock back (#557).
    if (writes !== this.writes || this.saving > 0) return;
    this.s = saved?.stage && saved.stage !== "off" ? { ...OFF, ...saved } : { ...OFF };
    const start = this.s.start ? Date.parse(this.s.start) : NaN;
    if (this.s.stage === "announced" && Number.isFinite(start) && start <= this.now()) {
      await this.activate("start reached", null);
    }
    await this.syncPause();
  }

  /**
   * Switches on. `leadMinutes` (0 = active at once) or `start` as a point in time (at most 24
   * hours ahead; wins over `leadMinutes`). `lockNow` = "Lock right now": like lead time 0, but
   * logged as `maintenance.locked`. If maintenance is already active, text and end are taken over
   * (and with `lockNow` all other sessions end again).
   */
  async switchOn(
    input: SwitchOnInput,
    admin: Actor,
    sessionId: string | null,
  ): Promise<MaintenanceState> {
    const textForAll =
      typeof input.text === "string" ? input.text.trim().slice(0, MAX_TEXT_LENGTH) : "";
    let end: string | null = null;
    if (present(input.end)) {
      const ms = Date.parse(String(input.end));
      if (!Number.isFinite(ms)) throw new MaintenanceError(422, "endInvalid");
      end = new Date(ms).toISOString();
    }
    const lockNow = input.lockNow === true;
    const now = this.now();
    let start: number | null = null;
    if (!lockNow && present(input.start)) {
      start = Date.parse(String(input.start));
      if (!Number.isFinite(start)) throw new MaintenanceError(422, "startInvalid");
      if (start <= now) throw new MaintenanceError(422, "startInPast");
      if (start > now + MAX_LEAD_MINUTES * 60_000) throw new MaintenanceError(422, "startTooFar");
      if (end && Date.parse(end) <= start) throw new MaintenanceError(422, "endBeforeStart");
    }
    const lead = lockNow
      ? 0
      : start !== null
        ? Math.max(1, Math.round((start - now) / 60_000))
        : present(input.leadMinutes)
          ? Number(input.leadMinutes)
          : DEFAULT_LEAD_MINUTES;
    if (!Number.isInteger(lead) || lead < 0 || lead > MAX_LEAD_MINUTES)
      throw new MaintenanceError(422, "leadOutOfRange");

    await this.check();
    if (this.s.stage === "active") {
      this.s = lockNow
        ? { ...this.s, text: textForAll, end, lockedNow: true, sessionId, by: admin.email }
        : { ...this.s, text: textForAll, end };
      await this.save();
      if (lockNow) {
        const ended = await this.options.endOtherSessions(sessionId);
        this.note("maintenance.locked", admin, { text: textForAll, end, sessionsEnded: ended });
      } else {
        this.note("maintenance.changed", admin, { text: textForAll, end });
      }
      return this.state;
    }

    const activeFrom = new Date(start ?? now + lead * 60_000).toISOString();
    this.s = {
      ...OFF,
      stage: "announced",
      text: textForAll,
      end,
      start: activeFrom,
      since: this.s.since ?? new Date(now).toISOString(),
      by: admin.email,
      sessionId,
      lockedNow: lockNow,
    };
    await this.save();
    this.note(
      lockNow ? "maintenance.locked" : lead ? "maintenance.announced" : "maintenance.on",
      admin,
      { text: textForAll, end, start: activeFrom, leadMinutes: lead },
    );
    if (!lead) await this.activate(lockNow ? "locked immediately" : "at once", admin);
    await this.syncPause();
    return this.state;
  }

  /** "Lock right now" (e.g. a security incident): `switchOn` with `lockNow`. */
  lockNow(
    input: Omit<SwitchOnInput, "lockNow">,
    admin: Actor,
    sessionId: string | null,
  ): Promise<MaintenanceState> {
    return this.switchOn({ ...input, lockNow: true }, admin, sessionId);
  }

  /**
   * Switched on by the app itself (e.g. trigger `"disk-space"`): only while off, a maintenance
   * of an admin stays unchanged. Does not end by itself. Returns whether it switched on.
   */
  async automatic(trigger: string, textForAll: string, leadMinutes: number): Promise<boolean> {
    await this.check();
    if (this.s.stage !== "off") return false;
    const lead = Math.min(MAX_LEAD_MINUTES, Math.max(0, Math.round(leadMinutes)));
    const now = this.now();
    this.s = {
      ...OFF,
      stage: "announced",
      text: textForAll.trim().slice(0, MAX_TEXT_LENGTH),
      start: new Date(now + lead * 60_000).toISOString(),
      since: new Date(now).toISOString(),
      trigger,
    };
    await this.save();
    this.note("maintenance.announced", null, {
      trigger,
      text: this.s.text,
      start: this.s.start,
      leadMinutes: lead,
    });
    if (!lead) await this.activate(trigger, null);
    await this.syncPause();
    return true;
  }

  /** "Sign everyone out now": active at once, all sessions except the own one end. */
  async activateNow(admin: Actor, sessionId: string | null): Promise<MaintenanceState> {
    await this.check();
    if (this.s.stage === "off") return this.switchOn({ leadMinutes: 0 }, admin, sessionId);
    this.s = {
      ...this.s,
      sessionId: sessionId ?? this.s.sessionId,
      by: this.s.by ?? admin.email,
    };
    if (this.s.stage === "active") {
      await this.save();
      const ended = await this.options.endOtherSessions(this.s.sessionId);
      this.note("maintenance.sessions-ended", admin, { sessionsEnded: ended });
    } else {
      await this.activate("everyone signed out now", admin);
    }
    await this.syncPause();
    return this.state;
  }

  /** Switches off (by hand or after a restore); paused background work resumes. */
  async switchOff(by: Actor | null): Promise<MaintenanceState> {
    await this.check();
    if (this.s.stage !== "off") {
      const before = this.s;
      this.s = { ...OFF };
      await this.save();
      this.note("maintenance.off", by, { since: before.since });
    }
    await this.syncPause();
    return this.state;
  }

  /**
   * Checks a request during maintenance; returns a 503 answer to send, or undefined to go on.
   * Active: the machine interface (`apiPrefixes`) always answers 503; other paths only for
   * signed-in people who are not admins. Not signed in passes, so admins can still sign in.
   */
  checkRequest(request: Request | string, actor: Actor | null | undefined): Response | undefined {
    if (this.s.stage !== "active") return undefined;
    const path = typeof request === "string" ? request : new URL(request.url).pathname;
    if (path === this.statusPath) return undefined;
    const locale = typeof request === "string" ? "en" : localeOf(request);
    if (this.apiPrefixes.some((prefix) => below(path, prefix)))
      return maintenanceResponse(this, locale);
    if (actor && !this.isAdmin(actor)) return maintenanceResponse(this, locale);
    return undefined;
  }

  /** After a sign-in: from the announcement on, only admins get in. */
  blocksSignIn(actor: Actor): boolean {
    return this.on && !this.isAdmin(actor);
  }

  isAdmin(actor: Actor): boolean {
    return this.options.isAdmin ? this.options.isAdmin(actor) : actor.role === "admin";
  }

  /* ---------- inside ---------- */

  private appName(locale: Locale): string {
    return this.options.appName ?? text(locale, "appFallback");
  }

  private time(iso: string, locale: Locale): string {
    const { timeZone: given } = this.options;
    const timeZone = typeof given === "function" ? given() : given;
    return new Date(iso).toLocaleString(locale === "de" ? "de-DE" : "en-GB", {
      ...(timeZone ? { timeZone } : {}),
      dateStyle: "short",
      timeStyle: "short",
    });
  }

  private async save(): Promise<void> {
    this.writes++;
    this.saving++;
    try {
      await this.options.settings.set(SETTINGS_KEY, this.s.stage === "off" ? null : this.s);
    } finally {
      this.saving--;
    }
  }

  private async activate(reason: string, by: Actor | null): Promise<void> {
    this.s = { ...this.s, stage: "active", start: new Date(this.now()).toISOString() };
    await this.save();
    const ended = await this.options.endOtherSessions(this.s.sessionId);
    this.note("maintenance.active", by, { reason, sessionsEnded: ended, by: this.s.by });
  }

  /** Pauses background work while active, resumes it once off again. */
  private async syncPause(): Promise<void> {
    if (this.s.stage === "active" && !this.paused) {
      this.paused = true;
      for (const p of [...this.pausables]) await this.run(p, "pause");
    } else if (this.s.stage !== "active" && this.paused) {
      this.paused = false;
      for (const p of [...this.pausables]) await this.run(p, "resume");
    }
  }

  private async run(p: Pausable, what: "pause" | "resume"): Promise<void> {
    try {
      await p[what]();
    } catch (e) {
      this.note(`maintenance.${what}-failed`, null, { name: p.name, error: (e as Error).message });
    }
  }

  private note(action: string, actor: Actor | null, details: Record<string, unknown>): void {
    const log = this.options.log;
    if (!log) return;
    try {
      void Promise.resolve(log.record({ action, actor: actor?.id ?? null, details })).catch(
        () => {},
      );
    } catch {
      /* the log must not stop maintenance */
    }
  }
}

/**
 * The 503 answer during maintenance, for every machine client (API, MCP endpoint): header
 * `Retry-After`, body = the public status plus a readable `message`.
 */
export function maintenanceResponse(maintenance: Maintenance, locale: Locale = "en"): Response {
  return new Response(
    JSON.stringify({ ...maintenance.status(), message: maintenance.message(locale) }),
    {
      status: 503,
      headers: {
        "content-type": "application/json; charset=utf-8",
        "retry-after": String(maintenance.retryAfter()),
        "cache-control": "no-store",
      },
    },
  );
}

/** Settings in memory, for tests. */
export function memorySettings(initial: Record<string, unknown> = {}): Settings & {
  values: Map<string, unknown>;
} {
  const values = new Map<string, unknown>(Object.entries(initial));
  return {
    values,
    async get<T>(key: string) {
      return values.has(key) ? (structuredClone(values.get(key)) as T) : null;
    },
    async set(key: string, value: unknown) {
      if (value === null || value === undefined) values.delete(key);
      else values.set(key, structuredClone(value));
    },
  };
}
