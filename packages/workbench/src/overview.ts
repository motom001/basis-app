/**
 * Notices and cards of the Workbench overview. From Ablago (motom001/dms), path
 * shared/src/meldungen.ts.
 *
 * - Level: `bad` (red, critical) → `warn` (yellow) → `info` (a note). Within a level the newer
 *   first (notices with a date), then those without a date in the order they came.
 * - Red notices cannot be accepted: they must be dealt with.
 * - An accepted notice stands below under "Knowingly accepted". It comes back on top when it gets
 *   worse (yellow turns red) or when it was gone (fixed) and the same cause appears again: then the
 *   acceptance is lifted (`lift`), and the overview tells the server.
 *
 * Every area and every package contributes notices and cards through one interface; the texts are
 * keys with values, so the person reads them in their own language.
 */
import type { TextValues } from "./texts/texts.js";

export type Level = "bad" | "warn" | "info";
export const LEVEL_ORDER: readonly Level[] = ["bad", "warn", "info"];
const rank = (level: Level) => LEVEL_ORDER.indexOf(level);

/** Which notices can be accepted: yellow warnings and notes, never red ones. */
export const acceptable = (level: Level) => level !== "bad";

/** Fixed key of a kind of notice, e.g. `mail`, `backup.old` or `mailbox.expired:<id>`. */
export const NOTICE_KEY = /^[a-z0-9][a-z0-9._-]{0,60}(?::[A-Za-z0-9._-]{1,80})?$/u;

/** Longest reason for an acceptance. */
export const REASON_MAX = 300;

/** A text as a key of the `Texts` port with its values. */
export interface Text {
  readonly key: string;
  readonly values?: TextValues;
}

export interface OverviewNotice {
  readonly key: string;
  readonly level: Level;
  /** The area it belongs to: only people who manage it see it; the action leads there. */
  readonly area: string;
  readonly text: Text;
  /** The main button: what to do, and where. */
  readonly action?: { readonly label: Text; readonly href: string };
  /** When it began (ISO 8601); newer first within a level. */
  readonly date?: string;
  /**
   * A real question or a message to read once ("No, thanks", "Read"): with this label the notice
   * goes away for good instead of being accepted.
   */
  readonly done?: Text;
}

export interface OverviewCard {
  readonly id: string;
  /** The area it belongs to; `overview` = everyone. */
  readonly area: string;
  readonly title: Text;
  readonly value: string | number;
  readonly sub?: Text;
  readonly href?: string;
  /** The value as a text in the person's language (e.g. a traffic light); wins over `value`. */
  readonly valueText?: Text;
  /** Colour of the value, e.g. for a traffic light. */
  readonly tone?: "good" | "warn" | "bad";
  /** When its information was fetched (ISO 8601), where that is not the moment of the overview. */
  readonly asOf?: string;
  /** The card gets its own small reload button, which calls `reload` of its source. */
  readonly reload?: true;
}

/**
 * Something the installation does not use yet that may fit (#311), e.g. a package of the catalogue that goes well
 * with what runs here. The overview shows a few below the notices; "Not now" puts one away for good.
 */
export interface OverviewSuggestion {
  /** Fixed key as for notices, e.g. `suggest:weather`. */
  readonly key: string;
  /** The area it belongs to: only people who manage it see it. */
  readonly area: string;
  /** The entry of the area to look at it more closely (e.g. the package id); the server makes the link. */
  readonly entry?: string;
  /** Name and description as they come (e.g. from the catalogue), with the German ones where there. */
  readonly name: string;
  readonly description: string;
  readonly de?: { readonly name: string; readonly description: string };
  /** Why it may fit, in the person's language. */
  readonly because: Text;
}

/** A suggestion as the overview shows it, with the way there. */
export interface ShownSuggestion extends OverviewSuggestion {
  readonly href: string;
}

/** Stored per accepted notice. */
export interface Acceptance {
  readonly level: Level;
  readonly by: string;
  readonly at: string;
  readonly reason?: string;
}
export type Accepted = Readonly<Record<string, Acceptance>>;

export type LiftCause = "shown" | "fixed" | "worse";

export interface Arranged<N extends Pick<OverviewNotice, "key" | "level" | "date">> {
  /** What stands on top, by level. */
  readonly open: N[];
  /** Folded away below under "Knowingly accepted". */
  readonly accepted: Array<N & { readonly acceptance: Acceptance }>;
  /** Acceptances that no longer hold: the notice was fixed, or got worse. */
  readonly lift: Array<{ readonly key: string; readonly cause: "fixed" | "worse" }>;
}

/** By level, within a level newer first; without a date the order stays as it came. */
export function byLevel<N extends Pick<OverviewNotice, "level" | "date">>(list: readonly N[]): N[] {
  return list
    .map((notice, index) => ({ notice, index }))
    .sort((a, b) => {
      const level = rank(a.notice.level) - rank(b.notice.level);
      if (level) return level;
      const da = a.notice.date ? Date.parse(a.notice.date) : Number.NaN;
      const db = b.notice.date ? Date.parse(b.notice.date) : Number.NaN;
      if (!Number.isNaN(da) && !Number.isNaN(db) && da !== db) return db - da;
      if (Number.isNaN(da) !== Number.isNaN(db)) return Number.isNaN(da) ? 1 : -1;
      return a.index - b.index;
    })
    .map((x) => x.notice);
}

/** Splits the current notices into open and accepted, and names acceptances that no longer hold. */
export function arrange<N extends Pick<OverviewNotice, "key" | "level" | "date">>(
  list: readonly N[],
  accepted: Accepted,
): Arranged<N> {
  const open: N[] = [];
  const taken: Array<N & { acceptance: Acceptance }> = [];
  const lift: Array<{ key: string; cause: "fixed" | "worse" }> = [];
  const present = new Set<string>();
  for (const notice of list) {
    present.add(notice.key);
    const acceptance = accepted[notice.key];
    if (!acceptance) {
      open.push(notice);
      continue;
    }
    if (!acceptable(notice.level) || rank(notice.level) < rank(acceptance.level)) {
      open.push(notice);
      lift.push({ key: notice.key, cause: "worse" });
      continue;
    }
    taken.push({ ...notice, acceptance });
  }
  for (const key of Object.keys(accepted))
    if (!present.has(key)) lift.push({ key, cause: "fixed" });
  return { open: byLevel(open), accepted: byLevel(taken), lift };
}

/** Checks the input of "Acknowledge"; gives the reason it is refused, or `null`. */
export function checkAcceptance(input: {
  readonly key?: unknown;
  readonly level?: unknown;
  readonly reason?: unknown;
}): "invalid" | "red" | "reason" | null {
  if (typeof input.key !== "string" || !NOTICE_KEY.test(input.key)) return "invalid";
  if (input.level !== "bad" && input.level !== "warn" && input.level !== "info") return "invalid";
  if (!acceptable(input.level)) return "red";
  if (
    input.reason !== undefined &&
    input.reason !== null &&
    (typeof input.reason !== "string" || input.reason.length > REASON_MAX)
  )
    return "reason";
  return null;
}

/** Yellow and red open notices per area, for the counts in the navigation. */
export function noticesPerArea(
  open: readonly Pick<OverviewNotice, "area" | "level">[],
): Record<string, { count: number }> {
  const result: Record<string, { count: number }> = {};
  for (const notice of open) {
    if (notice.level === "info") continue;
    const entry = (result[notice.area] ??= { count: 0 });
    entry.count += 1;
  }
  return result;
}
