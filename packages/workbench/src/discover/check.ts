/**
 * Tours and tips on the server (#60, #61): read and check the sources. From Ablago (motom001/dms),
 * paths server/src/entdecken/entdecken.ts and server/src/entdecken/entdecken-werkbank.ts.
 *
 * The checks are those of the package registry (`checkTours`, `checkTips` of
 * `@basis-app/packages/registry`): what passes the registry's CI passes here, and an admin's own
 * tour is checked the same way. On top come the rules that depend on the source: only the app may
 * start a tour on the first visit of a page, only packages after installing, own tours never by
 * themselves. A faulty entry falls away whole (no half tour); its errors are kept for the Workbench.
 */
import {
  LineCounter,
  parseDocument,
  stringify,
  isMap,
  isSeq,
  type Document,
  type Node,
} from "yaml";
import { checkTips, checkTours } from "@basis-app/packages/registry";
import {
  OWN,
  TOUR_FILE_MAX,
  type Anchor,
  type Audience,
  type LineError,
  type Localised,
  type Origin,
  type Tip,
  type TipData,
  type Tour,
  type TourStart,
  type TourStep,
} from "./discover.js";

type Obj = Record<string, unknown>;
const isObj = (v: unknown): v is Obj => !!v && typeof v === "object" && !Array.isArray(v);
const PAGE = /^\/[a-z0-9/_.-]{0,200}$/u;

/** A plain text (an admin writes one language) holds for every language. */
const both = (v: unknown): unknown => (typeof v === "string" ? { en: v, de: v } : v);
const TEXTS_OF_TOUR = ["title", "description", "end"] as const;
const TEXTS_OF_STEP = ["title", "text", "place"] as const;

/** Own entries: plain strings become texts in English and German. */
function plainTexts(raw: Obj): Obj {
  const out: Obj = { ...raw };
  for (const k of TEXTS_OF_TOUR) if (k in out) out[k] = both(out[k]);
  if (Array.isArray(out.steps))
    out.steps = out.steps.map((s) => {
      if (!isObj(s)) return s;
      const step: Obj = { ...s };
      for (const k of TEXTS_OF_STEP) if (k in step) step[k] = both(step[k]);
      return step;
    });
  if ("text" in out) out.text = both(out.text);
  return out;
}

const localised = (v: unknown): Localised =>
  isObj(v)
    ? Object.fromEntries(
        Object.entries(v).filter((e): e is [string, string] => typeof e[1] === "string"),
      )
    : {};
const audience = (v: unknown): Audience => (v === "admins" ? "admins" : "everyone");

/** Errors that belong to the entry with this key (the registry names it in front). */
const errorsOf = (errors: readonly string[], kind: "tour" | "tip", key: string) =>
  errors.filter((e) => e.startsWith(`${kind} "${key}"`));

/** `start` (and `page`) of a tour, by who brings it; errors in the registry's form. */
function startOf(raw: Obj, origin: Origin, where: string, out: string[]): TourStart {
  const start = raw.start ?? "manual";
  if (start === "firstVisit") {
    if (origin !== "app") out.push(`${where}.start: firstVisit is for the app's own tours only`);
    if (typeof raw.page !== "string" || !PAGE.test(raw.page))
      out.push(`${where}.page: the page of the first visit, e.g. /workbench`);
    return "firstVisit";
  }
  if (raw.page !== undefined) out.push(`${where}.page: only with start: firstVisit`);
  if (start === "afterInstall") {
    if (!origin.startsWith("package:"))
      out.push(`${where}.start: afterInstall is for tours of packages only`);
    return "afterInstall";
  }
  if (start !== "manual") out.push(`${where}.start: manual, afterInstall or firstVisit`);
  return "manual";
}

export interface ReadTours {
  readonly tours: Tour[];
  readonly errors: string[];
}

/**
 * Reads the tours of one source. `prefix` goes in front of every key (`<package>:`, `own:`);
 * the app's own have none.
 */
export function readTours(
  content: unknown,
  o: { readonly origin: Origin; readonly anchors: readonly Anchor[]; readonly prefix?: string },
): ReadTours {
  if (content === undefined || content === null) return { tours: [], errors: [] };
  if (!Array.isArray(content)) return { tours: [], errors: ["a list of tours is expected"] };
  const own = o.origin === OWN;
  const list = content.map((t) => (isObj(t) && own ? plainTexts(t) : t));
  const extra: string[] = [];
  const starts = new Map<string, TourStart>();
  // The registry knows manual and afterInstall; the start by source is checked here.
  const forRegistry = list.map((t) => {
    if (!isObj(t)) return t;
    const key = String(t.key);
    starts.set(key, startOf(t, o.origin, `tour "${key}"`, extra));
    const { start, page: _page, ...rest } = t;
    return start === "afterInstall" ? { ...rest, start } : rest;
  });
  const errors = [...checkTours(forRegistry, o.anchors), ...extra];
  const tours: Tour[] = [];
  for (const t of list) {
    if (!isObj(t) || typeof t.key !== "string") continue;
    if (errorsOf(errors, "tour", t.key).length) continue;
    if (tours.some((x) => x.key === `${o.prefix ?? ""}${String(t.key)}`)) continue;
    const start = starts.get(t.key) ?? "manual";
    const steps: TourStep[] = (t.steps as Obj[]).map((s) => ({
      key: String(s.key),
      title: localised(s.title),
      text: localised(s.text),
      target:
        s.target === undefined
          ? []
          : Array.isArray(s.target)
            ? s.target.map(String)
            : [String(s.target)],
      ...(s.place ? { place: localised(s.place) } : {}),
      for: audience(s.for),
    }));
    tours.push({
      key: `${o.prefix ?? ""}${t.key}`,
      origin: o.origin,
      start,
      ...(start === "firstVisit" ? { page: String(t.page) } : {}),
      for: audience(t.for),
      ...(typeof t.open === "string" ? { open: t.open } : {}),
      title: localised(t.title),
      description: localised(t.description),
      ...(t.end ? { end: localised(t.end) } : {}),
      steps,
    });
  }
  return { tours, errors };
}

export interface ReadTips {
  readonly tips: Tip[];
  readonly errors: string[];
}

/**
 * Reads the tips of one source. `tours`: keys a tip may start, as the source writes them (a
 * package: its own tours without prefix; own tips: full keys). `version`: of the package, for
 * `since`.
 */
export function readTips(
  content: unknown,
  o: {
    readonly origin: Origin;
    readonly anchors: readonly Anchor[];
    readonly tours: readonly string[];
    readonly version: string;
    readonly prefix?: string;
    /** Prefix for `tour` (a package's tips start its own tours). */
    readonly tourPrefix?: string;
  },
): ReadTips {
  if (content === undefined || content === null) return { tips: [], errors: [] };
  if (!Array.isArray(content)) return { tips: [], errors: ["a list of tips is expected"] };
  const list = content.map((t) => (isObj(t) && o.origin === OWN ? plainTexts(t) : t));
  const errors = checkTips(list, o.anchors, { version: o.version }, [...o.tours]);
  const tips: Tip[] = [];
  for (const t of list) {
    if (!isObj(t) || typeof t.key !== "string") continue;
    if (errorsOf(errors, "tip", t.key).length) continue;
    if (tips.some((x) => x.key === `${o.prefix ?? ""}${String(t.key)}`)) continue;
    tips.push({
      key: `${o.prefix ?? ""}${t.key}`,
      origin: o.origin,
      text: localised(t.text),
      ...(typeof t.target === "string" ? { target: t.target } : {}),
      ...(typeof t.tour === "string" ? { tour: `${o.tourPrefix ?? ""}${t.tour}` } : {}),
      ...(typeof t.manual === "string" ? { manual: t.manual } : {}),
      ...(typeof t.area === "string" ? { area: t.area } : {}),
      for: audience(t.for),
      ...(typeof t.since === "string" ? { since: t.since } : {}),
    });
  }
  return { tips, errors };
}

/* ---------- Own tours: one file each, checked with line and cause ---------- */

/** Line (1-based) of a path in the file: the deepest node there is. */
function lineOf(doc: Document, counter: LineCounter, path: readonly (string | number)[]) {
  for (let n = path.length; n >= 0; n -= 1) {
    const node = (n === 0 ? doc.contents : doc.getIn(path.slice(0, n), true)) as
      Node | null | undefined;
    const from = node && "range" in node ? node.range?.[0] : undefined;
    if (typeof from === "number") return counter.linePos(from).line;
  }
  return null;
}

/** Where an error of the registry points in a file of one tour: the step and the field. */
function pathOf(error: string, raw: Obj): (string | number)[] {
  const m = /^tour "[^"]*"(?: step "([^"]*)")?(?:\.([a-z]+))?/iu.exec(error);
  if (!m) return [];
  const [, step] = m;
  // "unknown anchor" stands at the step; the line is that of its target.
  const field = m[2] ?? (/: unknown anchor /u.test(error) ? "target" : undefined);
  if (step === undefined) return field ? [field] : [];
  const steps = Array.isArray(raw.steps) ? (raw.steps as unknown[]) : [];
  const at = steps.findIndex((s) => isObj(s) && s.key === step);
  if (at < 0) return ["steps"];
  return field ? ["steps", at, field] : ["steps", at];
}

/** Error text without the tour's name in front: the file holds one tour. */
const withoutTour = (error: string) => error.replace(/^tour "[^"]*"(\.|: | )?/u, "");

export interface FileCheck {
  readonly errors: LineError[];
  readonly tour: Tour | null;
  readonly raw: Obj | null;
}

/**
 * Checks the file of one tour as the registry checks a package: one tour as an entry (or a list
 * with exactly one). `origin` only for "Try": a tour of the app or a package keeps its rules.
 */
export function checkTourFile(
  yaml: string,
  o: { readonly anchors: readonly Anchor[]; readonly origin?: Origin },
): FileCheck {
  if (yaml.length > TOUR_FILE_MAX)
    return {
      errors: [{ line: null, text: `file: at most ${TOUR_FILE_MAX} characters` }],
      tour: null,
      raw: null,
    };
  const counter = new LineCounter();
  const doc = parseDocument(yaml, { lineCounter: counter, prettyErrors: false });
  if (doc.errors.length)
    return {
      errors: doc.errors.slice(0, 5).map((e) => ({
        line: e.linePos?.[0]?.line ?? null,
        text: `YAML: ${e.message.split("\n")[0] ?? ""}`,
      })),
      tour: null,
      raw: null,
    };
  const isList = isSeq(doc.contents);
  if (
    !isMap(doc.contents) &&
    !(isList && (doc.contents as { items: unknown[] }).items.length === 1)
  )
    return { errors: [{ line: null, text: "file: exactly one tour" }], tour: null, raw: null };
  const js = doc.toJS({ maxAliasCount: 0 }) as unknown;
  const raw = (isList ? (js as unknown[])[0] : js) as unknown;
  if (!isObj(raw))
    return { errors: [{ line: null, text: "file: exactly one tour" }], tour: null, raw: null };
  const origin = o.origin ?? OWN;
  const read = readTours([raw], { origin, anchors: o.anchors });
  const prefix = isList ? [0] : [];
  return {
    errors: read.errors.map((e) => ({
      line: lineOf(doc, counter, [...prefix, ...pathOf(e, origin === OWN ? plainTexts(raw) : raw)]),
      text: withoutTour(e),
    })),
    tour: read.tours[0] ?? null,
    raw,
  };
}

/** A tour back in the file format: to look at, and to start from with "Copy as own". */
export function tourYaml(tour: Tour): string {
  const local = tour.key.slice(tour.key.lastIndexOf(":") + 1);
  const raw = {
    key: local,
    title: tour.title,
    description: tour.description,
    ...(tour.start !== "manual" ? { start: tour.start } : {}),
    ...(tour.page ? { page: tour.page } : {}),
    ...(tour.for !== "everyone" ? { for: tour.for } : {}),
    ...(tour.open ? { open: tour.open } : {}),
    ...(tour.end ? { end: tour.end } : {}),
    steps: tour.steps.map((s) => ({
      key: s.key,
      title: s.title,
      text: s.text,
      ...(s.target.length ? { target: s.target.length === 1 ? s.target[0] : [...s.target] } : {}),
      ...(s.place ? { place: s.place } : {}),
      ...(s.for !== "everyone" ? { for: s.for } : {}),
    })),
  };
  return stringify(raw, { lineWidth: 0 });
}

/** A tour as an own one: start by hand, no first-visit page. */
export function asOwnYaml(tour: Tour): string {
  const { page: _page, ...rest } = tour;
  return tourYaml({ ...rest, start: "manual", origin: OWN });
}

/* ---------- Tips in the Workbench ---------- */

/** The fields of a tip as the Workbench shows them. */
export const tipData = (tip: Tip): TipData => ({
  text: tip.text,
  ...(tip.area ? { area: tip.area } : {}),
  for: tip.for,
  ...(tip.target ? { target: tip.target } : {}),
  ...(tip.tour ? { tour: tip.tour } : {}),
  ...(tip.manual ? { manual: tip.manual } : {}),
});

/** Input of the form, cleaned: known fields only, texts trimmed, empty ones left out. */
export function cleanTipData(x: unknown): TipData {
  const o = isObj(x) ? x : {};
  const s = (v: unknown) => (typeof v === "string" && v.trim() ? v.trim() : undefined);
  const text = Object.fromEntries(
    Object.entries(
      isObj(o.text) ? o.text : typeof o.text === "string" ? { en: o.text, de: o.text } : {},
    )
      .filter((e): e is [string, string] => typeof e[1] === "string" && !!e[1].trim())
      .map(([k, v]) => [k, v.trim()]),
  );
  const area = s(o.area);
  const target = s(o.target);
  const tour = s(o.tour);
  const manual = s(o.manual);
  return {
    text,
    ...(area ? { area } : {}),
    for: audience(o.for),
    ...(target ? { target } : {}),
    ...(tour ? { tour } : {}),
    ...(manual ? { manual } : {}),
  };
}

export const sameTip = (a: TipData, b: TipData) =>
  JSON.stringify(cleanTipData(a)) === JSON.stringify(cleanTipData(b));

/** Field errors of a tip; `field` null = the whole tip. */
export interface FieldError {
  readonly field: string | null;
  readonly text: string;
}

/** Checks a tip's fields as the registry checks a package's tip; `tours`: every full key. */
export function checkTipData(
  data: TipData,
  o: {
    readonly anchors: readonly Anchor[];
    readonly tours: readonly string[];
    readonly origin: Origin;
  },
): { errors: FieldError[]; tip: Tip | null } {
  const read = readTips([{ key: "tip", ...data }], {
    origin: o.origin,
    anchors: o.anchors,
    tours: o.tours,
    version: "0.0.0",
  });
  return {
    errors: read.errors.map((e) => {
      const m = /^tip "tip"(?:\.([a-z]+))?(?:\.[a-z-]+)?: (.*)$/iu.exec(e);
      return { field: m?.[1] ?? null, text: m?.[2] ?? e };
    }),
    tip: read.tips[0] ?? null,
  };
}
