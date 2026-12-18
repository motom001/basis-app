/**
 * Tours and tips (#60, #61): types and pure rules for the server, the browser and tests. From
 * Ablago (motom001/dms), paths shared/src/entdecken.ts and shared/src/entdecken-werkbank.ts.
 *
 * Tours and tips are data, not code. They come from three sources in one format, the content kinds
 * `tours` and `tips` of `@basis-app/packages` (`schema/contents/*.schema.json`):
 *
 * - the app itself (its own files, may start a tour on the first visit of a page),
 * - installed packages (`content/tours.yaml`, `content/tips.yaml`; keys get the package id in front),
 * - admins, who write their own in the Workbench (keys start with `own:`).
 *
 * A tour or tip never points at any HTML id, only at an anchor point the app registers; in the page
 * the element carries `data-anchor="<anchor>"`. Texts are objects by language (`{ en, de, … }`),
 * shown in the person's language, else English, else German.
 *
 * Used in the browser and on the server alike: no React here.
 */
import type { AreaDefinition } from "../areas.js";
import { compareVersions } from "../versions/versions.js";

/** Area of the Workbench with every tour, and the one with every tip. */
export const TOURS = "tours";
export const TIPS = "tips";

/** The areas as the Workbench brings them (group "build"); an app may place them elsewhere. */
export const TOURS_AREA: AreaDefinition = {
  path: TOURS,
  icon: "map",
  group: "build",
  from: "business",
  help: "tours/",
  middle: true,
  counter: TOURS,
  easierOnDesk: true,
};
export const TIPS_AREA: AreaDefinition = {
  path: TIPS,
  icon: "lightbulb",
  group: "build",
  from: "business",
  help: "tips/",
  middle: true,
  counter: TIPS,
};

/** Prefix of tours and tips admins write in the Workbench. */
export const OWN = "own";
/** Where an entry comes from: the app, a package (`package:<id>`) or an admin (`own`). */
export type Origin = "app" | typeof OWN | `package:${string}`;
/** Who sees it: everyone signed in, or only people who may manage something. */
export type Audience = "everyone" | "admins";
/**
 * When a tour starts by itself. `firstVisit` is for the app's own tours only (on the first visit of
 * `page`); `afterInstall` is for packages: the app offers the tour as a tip for some days.
 */
export type TourStart = "manual" | "afterInstall" | "firstVisit";

/** So many days after installing a package its `afterInstall` tour is offered, and its tips count as new. */
export const OFFER_DAYS = 30;
/** At most so many own tours and own tips: the setting stays small. */
export const OWN_TOURS_MAX = 50;
export const OWN_TIPS_MAX = 100;
/** Length of a tour's file the Workbench takes (characters). */
export const TOUR_FILE_MAX = 20_000;

/** Text by language code: `en` and `de`, maybe more. */
export type Localised = Readonly<Record<string, string>>;

/** One anchor point the app registers; `page`: where it surely is (a tip needs that). */
export interface Anchor {
  readonly anchor: string;
  readonly page?: string;
  readonly description?: string;
  readonly phone?: boolean;
}

export interface TourStep {
  readonly key: string;
  readonly title: Localised;
  readonly text: Localised;
  /** Anchors in the order of choice: the first visible one counts. Empty: a step in the middle. */
  readonly target: readonly string[];
  /** For screen readers: where the element is. */
  readonly place?: Localised;
  readonly for: Audience;
}

export interface Tour {
  /** Full key: `welcome`, `<package>:<key>` or `own:<key>`. */
  readonly key: string;
  readonly origin: Origin;
  readonly start: TourStart;
  /** With `start: firstVisit`: on which page (a path; the tour starts on it and below it). */
  readonly page?: string;
  readonly for: Audience;
  /** Page to open before the first step. */
  readonly open?: string;
  readonly title: Localised;
  readonly description: Localised;
  readonly end?: Localised;
  readonly steps: readonly TourStep[];
}

export interface Tip {
  readonly key: string;
  readonly origin: Origin;
  readonly text: Localised;
  /** Exactly one of: an anchor with a fixed page … */
  readonly target?: string;
  /** … a tour (full key) … */
  readonly tour?: string;
  /** … or a page of the manual, e.g. /admin/backup/. */
  readonly manual?: string;
  /** Area the tip belongs to, for grouping (e.g. a Workbench area). */
  readonly area?: string;
  readonly for: Audience;
  /** New from this version on: "new since your last visit" for people who updated to it. */
  readonly since?: string;
}

/* ---------- What a person sees (GET /api/discover) ---------- */

export interface ShownStep {
  readonly key: string;
  readonly title: string;
  readonly text: string;
  readonly target: readonly string[];
  readonly place?: string;
}

export interface ShownTour {
  readonly key: string;
  readonly origin: Origin;
  readonly start: TourStart;
  readonly page?: string;
  readonly open?: string;
  readonly title: string;
  readonly description: string;
  readonly end?: string;
  readonly steps: readonly ShownStep[];
}

export interface ShownTip {
  readonly key: string;
  readonly origin: Origin;
  readonly area?: string;
  readonly text: string;
  /** The sentence opens the page and highlights the place. */
  readonly target?: { readonly anchor: string; readonly page: string };
  readonly tour?: string;
  readonly manual?: string;
  /** "New since your last visit". */
  readonly isNew: boolean;
  /** Hidden with ×: still on the page of all tips. */
  readonly hidden: boolean;
}

export interface DiscoverState {
  readonly tours: readonly ShownTour[];
  readonly tips: readonly ShownTip[];
  /** Tip of the day, or `null` (none today, or tips turned off). `seen`: already shown today. */
  readonly tip: { readonly key: string; readonly more: number; readonly seen: boolean } | null;
  /** The person's tip of the day is on. */
  readonly tipsOn: boolean;
  /** App tours with `start: firstVisit` the person has not seen yet: they start on their page. */
  readonly firstVisit: readonly { readonly key: string; readonly page: string }[];
}

/* ---------- In the Workbench ---------- */

/** An error of the check: line in the file (1-based, `null` = the whole file) and the cause. */
export interface LineError {
  readonly line: number | null;
  readonly text: string;
}

export interface WorkbenchTour {
  readonly key: string;
  readonly origin: Origin;
  /** Name of the package (origin `package:<id>`). */
  readonly packageName?: string;
  readonly title: Localised;
  readonly description: Localised;
  readonly start: TourStart;
  readonly for: Audience;
  readonly steps: number;
  /** Switched on for everyone. */
  readonly on: boolean;
  /** The file: own ones as saved, others made to look at and to copy. */
  readonly yaml: string;
  /** Own ones: version for "do not overwrite a colleague's edit", and who saved last. */
  readonly changed?: string;
  readonly by?: string | null;
  /** Does not run now: an anchor or target has gone, or the file does not pass the check. */
  readonly errors?: readonly string[];
}

/** What one sets on a tip in the Workbench: the fields of tips.yaml. */
export interface TipData {
  readonly text: Localised;
  readonly area?: string;
  readonly for: Audience;
  readonly target?: string;
  readonly tour?: string;
  readonly manual?: string;
}

export interface WorkbenchTip {
  readonly key: string;
  readonly origin: Origin;
  readonly packageName?: string;
  /** As it holds now (with an adaptation). */
  readonly data: TipData;
  readonly on: boolean;
  /** A tip of the app or a package, adapted apart; the original is kept. */
  readonly adapted: boolean;
  /** Tips of the app and packages: the original as it is now. */
  readonly original?: TipData;
  /** Adapted, and the original changed since (an update): how it was then. */
  readonly originalBefore?: TipData;
  readonly changed?: string;
  readonly by?: string | null;
  readonly errors?: readonly string[];
}

export interface ToursAnswer {
  readonly tours: readonly WorkbenchTour[];
  readonly anchors: readonly Anchor[];
}

export interface TipsAnswer {
  readonly tips: readonly WorkbenchTip[];
  readonly anchors: readonly Anchor[];
  readonly tours: readonly { readonly key: string; readonly title: Localised }[];
}

/** Result of "Check" for a tour's file: errors with line; without errors the tour to try. */
export interface TourCheck {
  readonly errors: readonly LineError[];
  readonly tour: ShownTour | null;
}

/* ---------- Rules ---------- */

/** Text in the person's language: the language, its base, English, German, the first there is. */
export function localise(text: Localised | undefined, language: string): string {
  if (!text) return "";
  const base = language.split("-")[0] ?? language;
  return (
    text[language] ?? text[base] ?? text.en ?? text.de ?? Object.values(text).find(Boolean) ?? ""
  );
}

/** Is there a text in this language (or its base)? For "the package does not bring your language". */
export const speaks = (text: Localised | undefined, language: string) =>
  !!text && (!!text[language] || !!text[language.split("-")[0] ?? language]);

/** Who asks: may manage something, and may see a page. */
export interface Viewer {
  readonly admin: boolean;
  /** May the person open this page of the app? */
  readonly mayOpen: (page: string) => boolean;
}

const fits = (audience: Audience, viewer: Viewer) => audience === "everyone" || viewer.admin;

/**
 * A tour as this person sees it, or `null`: not for them, or a page it opens they may not open.
 * Steps for admins only fall away for others; steps whose target sits on a page they may not open
 * fall away in the browser (the anchor is not there).
 */
export function tourFor(tour: Tour, viewer: Viewer, language: string): ShownTour | null {
  if (!fits(tour.for, viewer)) return null;
  if (tour.open && !viewer.mayOpen(tour.open)) return null;
  const steps = tour.steps
    .filter((s) => fits(s.for, viewer))
    .map((s): ShownStep => ({
      key: s.key,
      title: localise(s.title, language),
      text: localise(s.text, language),
      target: s.target,
      ...(s.place ? { place: localise(s.place, language) } : {}),
    }));
  if (!steps.length) return null;
  return {
    key: tour.key,
    origin: tour.origin,
    start: tour.start,
    ...(tour.page ? { page: tour.page } : {}),
    ...(tour.open ? { open: tour.open } : {}),
    title: localise(tour.title, language),
    description: localise(tour.description, language),
    ...(tour.end ? { end: localise(tour.end, language) } : {}),
    steps,
  };
}

/**
 * Does the tip fit this person? Only for people who may see its target: the anchor's page, the tour
 * (they must get it) or the manual (everyone).
 */
export function tipFits(
  tip: Tip,
  viewer: Viewer,
  anchors: readonly Anchor[],
  tours: ReadonlySet<string>,
): boolean {
  if (!fits(tip.for, viewer)) return false;
  if (tip.tour) return tours.has(tip.tour);
  if (tip.target) {
    const page = anchors.find((a) => a.anchor === tip.target)?.page;
    return !!page && viewer.mayOpen(page);
  }
  return !!tip.manual;
}

/** "New since your last visit": `since` lies after the version the person used before, up to now. */
export function isNew(since: string | undefined, before: string | null, now: string): boolean {
  if (!since || !before) return false;
  return compareVersions(since, before) > 0 && compareVersions(since, now) <= 0;
}

/** What the app remembers of a person's tips. */
export interface TipMemory {
  /** Day (YYYY-MM-DD) and the tip shown on it; `done`: clicked or dismissed. */
  readonly day?: string;
  readonly key?: string | null;
  readonly done?: boolean;
  /** Shown once already. */
  readonly seen?: readonly string[];
  /** Hidden with ×. */
  readonly hidden?: readonly string[];
}

export type TipAction = "shown" | "done" | "hide" | "show";
export const TIP_ACTIONS: readonly TipAction[] = ["shown", "done", "hide", "show"];

/**
 * Tip of the day: the one of today if it is not done; else the first new one not seen, else the
 * first not seen. `more`: further new ones not seen yet.
 */
export function tipOfTheDay<T extends { readonly key: string; readonly isNew: boolean }>(
  tips: readonly T[],
  memory: TipMemory,
  today: string,
): { tip: T; more: number } | null {
  const hidden = new Set(memory.hidden ?? []);
  const seen = new Set(memory.seen ?? []);
  const moreNew = (but: string) =>
    tips.filter((x) => x.isNew && x.key !== but && !hidden.has(x.key) && !seen.has(x.key)).length;
  if (memory.day === today) {
    if (memory.done || !memory.key || hidden.has(memory.key)) return null;
    const x = tips.find((y) => y.key === memory.key);
    return x ? { tip: x, more: x.isNew ? moreNew(x.key) : 0 } : null;
  }
  const open = tips.filter((x) => !hidden.has(x.key) && !seen.has(x.key));
  const x = open.find((y) => y.isNew) ?? open[0];
  return x ? { tip: x, more: x.isNew ? moreNew(x.key) : 0 } : null;
}

/** What a person did with a tip: shown, clicked or dismissed (done for today), hidden, shown again. */
export function tipAction(
  memory: TipMemory,
  key: string,
  action: TipAction,
  today: string,
  keep = 100,
): TipMemory {
  const last = (list: readonly string[]) => list.slice(-keep);
  const seen = last([...new Set([...(memory.seen ?? []), ...(action === "show" ? [] : [key])])]);
  const hidden =
    action === "hide"
      ? last([...new Set([...(memory.hidden ?? []), key])])
      : action === "show"
        ? (memory.hidden ?? []).filter((x) => x !== key)
        : (memory.hidden ?? []);
  if (action === "show") return { ...memory, seen: seen.filter((x) => x !== key), hidden };
  if (action === "shown")
    return memory.day === today
      ? { ...memory, seen, hidden }
      : { day: today, key, done: false, seen, hidden };
  return {
    day: today,
    key: memory.day === today ? (memory.key ?? key) : key,
    done: true,
    seen,
    hidden,
  };
}

/** Is a path on this page, or below it? */
export const onPage = (path: string, page: string) =>
  path === page || path.startsWith(page.endsWith("/") ? page : `${page}/`);
