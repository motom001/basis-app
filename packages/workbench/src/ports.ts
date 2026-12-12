/**
 * Ports (ADR 0002, section 3): what the Workbench receives from the app instead of reaching into an
 * app's core. Each part takes only the ports it needs; tests pass small fakes.
 */
import type { AreaDefinition } from "./areas.js";
import type { Texts } from "./texts/texts.js";

export type { Texts };

/**
 * Rights: which areas may the account behind this request manage? `null` = full admin rights
 * ("may manage everything"); `false` = may not manage anything (not signed in, or no admin).
 */
export interface Rights {
  managedAreas(request: Request): Promise<readonly string[] | null | false>;
}

/** What a counter returns: a number, or a list whose length is the number. */
export type CountSource = () => Promise<number | readonly unknown[]>;

/** The app's own Workbench areas, groups and counts. */
export interface Areas {
  /** Groups of the app, in order, merged into the default groups. */
  readonly groups?: readonly string[];
  readonly areas?: readonly AreaDefinition[];
  /** One source per counter name used by an area (`counter`). */
  readonly counters?: Readonly<Record<string, CountSource>>;
}

/** Log levels as in `@basis-app/server`. */
export interface Logger {
  debug(message: string, details?: Readonly<Record<string, unknown>>): void;
  info(message: string, details?: Readonly<Record<string, unknown>>): void;
  warn(message: string, details?: Readonly<Record<string, unknown>>): void;
  error(message: string, details?: Readonly<Record<string, unknown>>): void;
}

/** A logger that says nothing, for tests and apps without a log yet. */
export const SILENT: Logger = {
  debug() {},
  info() {},
  warn() {},
  error() {},
};
