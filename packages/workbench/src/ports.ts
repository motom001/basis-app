/**
 * Ports (ADR 0002, section 3): what the Workbench receives from the app instead of reaching into an
 * app's core. Each part takes only the ports it needs; tests pass small fakes.
 */
import type { AreaDefinition } from "./areas.js";
import type { OverviewCard, OverviewNotice, OverviewSuggestion } from "./overview.js";

/**
 * Rights: which areas may the account behind this request manage? `null` = full admin rights
 * ("may manage everything"); `false` = may not manage anything (not signed in, or no admin).
 */
export interface Rights {
  managedAreas(request: Request): Promise<readonly string[] | null | false>;
  /** Who is acting, for "accepted by …" and the log (a name or an account id). */
  actor?(request: Request): Promise<string>;
  /**
   * The signed-in person, with or without admin rights (an account id), or `null`; for each
   * person's own design (#64). Without it nobody can choose an own design.
   */
  person?(request: Request): Promise<string | null>;
}

/**
 * Store: small settings as JSON values, the same interface as `SettingsRepo` of
 * `@basis-app/server` (ADR 0001), so an app passes `store.settings`. `null` removes a value.
 */
export interface Store {
  get<T>(key: string): Promise<T | null>;
  set(key: string, value: unknown): Promise<void>;
}

/** A store in memory, for tests and demos. */
export function memoryStore(): Store {
  const values = new Map<string, string>();
  return {
    async get<T>(key: string) {
      const value = values.get(key);
      return value === undefined ? null : (JSON.parse(value) as T);
    },
    async set(key, value) {
      if (value === null || value === undefined) values.delete(key);
      else values.set(key, JSON.stringify(value));
    },
  };
}

/** What the app says about itself. */
export interface AppInfo {
  readonly name: string;
  readonly version: string;
  /** e.g. "https://github.com/motom001/dms". */
  readonly repository?: string;
  /** The admin manual on the web; `{version}` is filled in (#53). */
  readonly manualUrl?: string;
  /** The admin manual the app serves itself, e.g. "/help/admin/" (#53). */
  readonly manualOffline?: string;
  /** "Support the project", e.g. GitHub Sponsors; without it no support link (#53). */
  readonly sponsorUrl?: string;
  /** The newest version out there, or `null` when unknown; asked on every reload of the overview. */
  latestVersion?(): Promise<string | null>;
}

/**
 * What a counter returns: a number, or a list whose length is the number (an amount, grey);
 * `{ todo }` for things still to do (bold, hidden at 0); `{ hint }` for something new without a
 * number, e.g. a newer version (a dot, hidden when false). `request`: for a count of the person who asks.
 */
export type CountSource = (
  request?: Request,
) => Promise<number | readonly unknown[] | { readonly todo: number } | { readonly hint: boolean }>;

/** The app's own Workbench areas, groups and counts. */
export interface Areas {
  /** Groups of the app, in order, merged into the default groups. */
  readonly groups?: readonly string[];
  readonly areas?: readonly AreaDefinition[];
  /** One source per counter name used by an area (`counter`). */
  readonly counters?: Readonly<Record<string, CountSource>>;
  /** Notices and cards of the overview, per area (#51). */
  readonly overview?: readonly OverviewSource[];
}

/**
 * What an area (or a package) contributes to the overview. Asked on every load and reload, only
 * for people who may manage the area.
 */
export interface OverviewSource {
  readonly area: string;
  notices?(request: Request): Promise<readonly OverviewNotice[]>;
  cards?(request: Request): Promise<readonly OverviewCard[]>;
  /** Fetches the information of one card again (a card with `reload`); `cards` gives the result afterwards. */
  reload?(request: Request, card: string): Promise<unknown>;
  /** Things that may fit (#311), strongest first; the overview shows at most three of all sources. */
  suggestions?(request: Request): Promise<readonly OverviewSuggestion[]>;
}

/**
 * What a line of the log says, for showing it in a person's language: the key of a text with its values. A value may
 * itself be such a text. Without `values` the details of the line fill the text.
 */
export interface LogMessage {
  readonly key: string;
  readonly values?: Readonly<Record<string, string | number | LogMessage>>;
}

/**
 * Log levels as in `@basis-app/server`. The text is English and goes to the container log and the log server as it is;
 * `say` (the key of a text, or key and values) lets the page "Log" show the line in the person's language.
 */
export interface Logger {
  debug(
    message: string,
    details?: Readonly<Record<string, unknown>>,
    say?: string | LogMessage,
  ): void;
  info(
    message: string,
    details?: Readonly<Record<string, unknown>>,
    say?: string | LogMessage,
  ): void;
  warn(
    message: string,
    details?: Readonly<Record<string, unknown>>,
    say?: string | LogMessage,
  ): void;
  error(
    message: string,
    details?: Readonly<Record<string, unknown>>,
    say?: string | LogMessage,
  ): void;
}

/** A logger that says nothing, for tests and apps without a log yet. */
export const SILENT: Logger = {
  debug() {},
  info() {},
  warn() {},
  error() {},
};
