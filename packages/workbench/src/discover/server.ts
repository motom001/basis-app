/**
 * Tours and tips on the server (#60, #61). From Ablago (motom001/dms), paths
 * server/src/entdecken/entdecken.ts, server/src/entdecken/entdecken-werkbank.ts and their routes.
 *
 * For every signed-in person, outside the Workbench guard (`own`, default "/api/discover"):
 * - `GET <own>`: tours and tips the person may see, in their language, the tip of the day and the
 *   tours that start on the first visit of a page.
 * - `POST <own>/tips/<key>` `{ action: shown | done | hide | show }`.
 * - `POST <own>/tours/<key>` `{ state: seen | later }`.
 * - `PUT <own>/settings` `{ tipsOn }`: the person's tip of the day on or off.
 *
 * For admins, bound to the areas "tours" and "tips":
 * - `GET <api>/tours`; `POST <api>/tours/check` `{ yaml, origin? }`; `POST <api>/tours` `{ yaml }`;
 *   `PUT <api>/tours/own/<key>` `{ yaml, changed }`; `DELETE <api>/tours/own/<key>`;
 *   `PUT <api>/tours/on` `{ key, on }`.
 * - `GET <api>/tips`; `POST <api>/tips` `{ data }`; `PUT <api>/tips/item` `{ key, data, changed }`
 *   (an own tip, or an adaptation of one of the app or a package); `DELETE <api>/tips/item?key=`
 *   (delete an own tip, or back to the original); `PUT <api>/tips/on` `{ key, on }`.
 *
 * Own tours and tips, adaptations and what is switched off stay in one setting of the store
 * (`workbench.discover`); what a person saw, hid or turned off in their own
 * (`workbench.discover.person.<id>`). Nothing leaves the installation.
 */
import type { AreaList } from "../areas.js";
import type { Logger, Rights, Store } from "../ports.js";
import { SILENT } from "../ports.js";
import { rule, type RouteRule } from "../server/routes.js";
import { WORKBENCH_TEXTS } from "../texts/texts.js";
import {
  checkTipData,
  checkTourFile,
  cleanTipData,
  readTips,
  readTours,
  sameTip,
  tipData,
  tourYaml,
  type FieldError,
} from "./check.js";
import {
  OFFER_DAYS,
  OWN,
  OWN_TIPS_MAX,
  OWN_TOURS_MAX,
  TIP_ACTIONS,
  TIPS,
  TOURS,
  isNew,
  localise,
  onPage,
  tipAction,
  tipFits,
  tipOfTheDay,
  tourFor,
  type Anchor,
  type DiscoverState,
  type ShownTip,
  type ShownTour,
  type Tip,
  type TipAction,
  type TipData,
  type TipMemory,
  type TipsAnswer,
  type Tour,
  type ToursAnswer,
  type Viewer,
  type WorkbenchTip,
  type WorkbenchTour,
} from "./discover.js";

/** What the server needs of an installed package. `tours`, `tips`: its contents as installed. */
export interface PackageSource {
  readonly id: string;
  readonly name: string;
  readonly version: string;
  /** First installed (ISO time). */
  readonly installed: string;
  /** Last updated, if it was. */
  readonly updated?: string | null;
  /** Version before the last update, for "new since your last visit". */
  readonly previous?: string | null;
  readonly tours?: unknown;
  readonly tips?: unknown;
}

export interface DiscoverServerOptions {
  readonly areas: AreaList;
  readonly rights: Rights;
  readonly store: Store;
  /** The app's own tours and tips (read from its files) and its version. */
  readonly app: { readonly version: string; readonly tours?: unknown; readonly tips?: unknown };
  /** Anchor points of the app's UI (the same list the package registry checks against). */
  readonly anchors: readonly Anchor[];
  /** Installed packages with their tours and tips; see `packageSources` for the package manager. */
  readonly packages?: () => Promise<readonly PackageSource[]>;
  /**
   * May the person behind the request open this page of the app? Pages of the Workbench are checked
   * against the person's areas already; without this every other page is open to everyone.
   */
  readonly mayOpen?: (request: Request, page: string) => Promise<boolean>;
  /** The person's language; default the first of `accept-language`, else English. */
  readonly language?: (request: Request) => Promise<string>;
  /** Today in the installation's time zone (YYYY-MM-DD). */
  readonly today?: () => string;
  readonly api?: string;
  /** Default "/api/discover". */
  readonly own?: string;
  readonly clock?: () => Date;
  readonly logger?: Logger;
}

export interface DiscoverServer {
  readonly rules: readonly RouteRule[];
  handle(request: Request): Promise<Response | null>;
  /** Counts for the navigation: tours and tips that do not run (errors), else all. */
  counters(): { tours(): Promise<number>; tips(): Promise<number> };
}

/** What the Workbench keeps for the whole installation. */
interface Kept {
  tours: { key: string; yaml: string; changed: string; by: string | null }[];
  tips: { key: string; data: TipData; changed: string; by: string | null }[];
  /** Adaptations of tips of the app and packages, by full key, with the original as it was then. */
  adapted: Record<string, { data: TipData; original: TipData; changed: string; by: string | null }>;
  /** Switched off for everyone: `tour:<key>`, `tip:<key>`. */
  off: string[];
}

/** What the app keeps for one person. */
interface Person {
  tips?: TipMemory;
  tours?: Record<string, { state: "seen" | "later"; at: string }>;
  tipsOn?: boolean;
  /** App version before and now, for "new since your last visit". */
  version?: { before: string | null; now: string };
}

export const DISCOVER_KEY = "workbench.discover";
export const personKey = (id: string) => `workbench.discover.person.${id}`;
const offKey = (kind: "tour" | "tip", key: string) => `${kind}:${key}`;
const OFFER = "offer:";
const DAY_MS = 24 * 3600 * 1000;

const json = (body: unknown, status = 200) =>
  new Response(body === null ? null : JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json; charset=utf-8", "cache-control": "no-store" },
  });
const problem = (key: string, status = 422, more?: Record<string, unknown>) =>
  json({ error: key, ...more }, status);
const notAllowed = (allow: string) => new Response(null, { status: 405, headers: { allow } });

type Obj = Record<string, unknown>;
const isObj = (v: unknown): v is Obj => !!v && typeof v === "object" && !Array.isArray(v);

function keptFrom(x: unknown): Kept {
  const o = isObj(x) ? x : {};
  const list = (v: unknown) => (Array.isArray(v) ? v.filter(isObj) : []);
  return {
    tours: list(o.tours)
      .filter((t) => typeof t.key === "string" && typeof t.yaml === "string")
      .map((t) => ({
        key: String(t.key),
        yaml: String(t.yaml),
        changed: String(t.changed ?? ""),
        by: typeof t.by === "string" ? t.by : null,
      })),
    tips: list(o.tips)
      .filter((t) => typeof t.key === "string" && isObj(t.data))
      .map((t) => ({
        key: String(t.key),
        data: cleanTipData(t.data),
        changed: String(t.changed ?? ""),
        by: typeof t.by === "string" ? t.by : null,
      })),
    adapted: Object.fromEntries(
      Object.entries(isObj(o.adapted) ? o.adapted : {})
        .filter(([, v]) => isObj(v) && isObj(v.data) && isObj(v.original))
        .map(([k, v]) => {
          const a = v as Obj;
          return [
            k,
            {
              data: cleanTipData(a.data),
              original: cleanTipData(a.original),
              changed: String(a.changed ?? ""),
              by: typeof a.by === "string" ? a.by : null,
            },
          ];
        }),
    ),
    off: (Array.isArray(o.off) ? o.off : []).filter((k): k is string => typeof k === "string"),
  };
}

/** A failure the routes turn into an answer. */
class Refused extends Error {
  constructor(
    readonly status: number,
    readonly key: string,
    readonly more?: Record<string, unknown>,
  ) {
    super(key);
  }
}

/** Everything, read and checked: the tours and tips that run and the errors of those that do not. */
interface Sources {
  tours: Tour[];
  tips: Tip[];
  /** Tips that are new for everyone (package tips after an update, offers of new tours). */
  fresh: Set<string>;
  /** Errors by full key (app, package and own entries that do not run). */
  tourErrors: Map<string, string[]>;
  tipErrors: Map<string, string[]>;
  /** Originals of adapted tips. */
  originals: Map<string, Tip>;
  /** Own entries that do not pass the check. */
  brokenOwnTours: Kept["tours"];
  brokenOwnTips: Kept["tips"];
  packageNames: Map<string, string>;
  kept: Kept;
}

const offerText = (title: Record<string, string>) =>
  Object.fromEntries(
    (["en", "de"] as const).map((lang) => [
      lang,
      WORKBENCH_TEXTS[lang]["workbench.discover.offer"]!.replace(
        "{title}",
        title[lang] ?? title.en ?? "",
      ),
    ]),
  );

export function createDiscoverServer(options: DiscoverServerOptions): DiscoverServer {
  const api = (options.api ?? "/api/workbench").replace(/\/$/u, "");
  const own = (options.own ?? "/api/discover").replace(/\/$/u, "");
  const store = options.store;
  const logger = options.logger ?? SILENT;
  const clock = options.clock ?? (() => new Date());
  const today = options.today ?? (() => clock().toISOString().slice(0, 10));
  const anchors = options.anchors;
  const reported = new Set<string>();
  let writing: Promise<unknown> = Promise.resolve();

  const report = (what: string, errors: readonly string[]) => {
    if (!errors.length || reported.has(what)) return;
    reported.add(what);
    logger.warn(
      "Tours and tips: faulty entries left out",
      {
        source: what,
        errors: errors.slice(0, 20),
      },
      "workbench.log.line.discover-faulty",
    );
  };

  async function sources(): Promise<Sources> {
    const kept = keptFrom(await store.get(DISCOVER_KEY));
    const tourErrors = new Map<string, string[]>();
    const tipErrors = new Map<string, string[]>();
    const keep = (
      map: Map<string, string[]>,
      errors: readonly string[],
      kind: "tour" | "tip",
      prefix: string,
    ) => {
      for (const e of errors) {
        const m = new RegExp(`^${kind} "([^"]*)"`, "u").exec(e);
        if (!m) continue;
        const key = `${prefix}${m[1] ?? ""}`;
        map.set(key, [...(map.get(key) ?? []), e]);
      }
    };
    // The app's own.
    const appTours = readTours(options.app.tours, { origin: "app", anchors });
    keep(tourErrors, appTours.errors, "tour", "");
    report("app tours", appTours.errors);
    const appTips = readTips(options.app.tips, {
      origin: "app",
      anchors,
      tours: appTours.tours.map((t) => t.key),
      version: options.app.version,
    });
    keep(tipErrors, appTips.errors, "tip", "");
    report("app tips", appTips.errors);
    const tours = [...appTours.tours];
    const tips = [...appTips.tips];
    const fresh = new Set<string>();
    const packageNames = new Map<string, string>();
    const now = clock().getTime();
    const recent = (when: string | null | undefined) =>
      !!when && now - Date.parse(when) <= OFFER_DAYS * DAY_MS;
    // Installed packages: keys get the package id in front.
    for (const p of (await options.packages?.()) ?? []) {
      packageNames.set(p.id, p.name);
      const origin = `package:${p.id}` as const;
      const pt = readTours(p.tours, { origin, anchors, prefix: `${p.id}:` });
      keep(tourErrors, pt.errors, "tour", `${p.id}:`);
      report(`${p.id}@${p.version} tours`, pt.errors);
      const px = readTips(p.tips, {
        origin,
        anchors,
        tours: pt.tours.map((t) => t.key.slice(p.id.length + 1)),
        version: p.version,
        prefix: `${p.id}:`,
        tourPrefix: `${p.id}:`,
      });
      keep(tipErrors, px.errors, "tip", `${p.id}:`);
      report(`${p.id}@${p.version} tips`, px.errors);
      tours.push(...pt.tours);
      for (const tip of px.tips) {
        tips.push(tip);
        if (recent(p.updated) && isNew(tip.since, p.previous ?? null, p.version))
          fresh.add(tip.key);
      }
      // A tour that starts after installing is offered as a tip for some days.
      const after = pt.tours.find((t) => t.start === "afterInstall");
      if (after && !p.updated && recent(p.installed)) {
        const key = `${OFFER}${after.key}`;
        tips.push({ key, origin, text: offerText(after.title), tour: after.key, for: after.for });
        fresh.add(key);
      }
    }
    // Own tours, written in the Workbench.
    const brokenOwnTours: Kept["tours"] = [];
    for (const k of kept.tours) {
      const c = checkTourFile(k.yaml, { anchors });
      if (c.tour) tours.push({ ...c.tour, key: `${OWN}:${c.tour.key}` });
      else {
        brokenOwnTours.push(k);
        tourErrors.set(
          `${OWN}:${k.key}`,
          c.errors.map((e) => e.text),
        );
      }
    }
    // Adaptations and own tips.
    const allTours = tours.map((t) => t.key);
    const originals = new Map<string, Tip>();
    const adapted = tips.map((tip) => {
      const a = kept.adapted[tip.key];
      if (!a) return tip;
      originals.set(tip.key, tip);
      const c = checkTipData(a.data, { anchors, tours: allTours, origin: tip.origin });
      if (!c.tip) {
        tipErrors.set(
          tip.key,
          c.errors.map((e) => e.text),
        );
        return tip;
      }
      const { target: _t, tour: _r, manual: _m, area: _a, ...base } = tip;
      return { ...base, ...tipData(c.tip), key: tip.key };
    });
    const brokenOwnTips: Kept["tips"] = [];
    for (const k of kept.tips) {
      const c = checkTipData(k.data, { anchors, tours: allTours, origin: OWN });
      if (c.tip) adapted.push({ ...c.tip, key: `${OWN}:${k.key}` });
      else {
        brokenOwnTips.push(k);
        tipErrors.set(
          `${OWN}:${k.key}`,
          c.errors.map((e) => e.text),
        );
      }
    }
    return {
      tours,
      tips: adapted,
      fresh,
      tourErrors,
      tipErrors,
      originals,
      brokenOwnTours,
      brokenOwnTips,
      packageNames,
      kept,
    };
  }

  /** Changes the setting; one change at a time in this process. */
  function change(f: (kept: Kept) => Kept): Promise<Kept> {
    const next = writing.then(async () => {
      const kept = f(keptFrom(await store.get(DISCOVER_KEY)));
      await store.set(DISCOVER_KEY, kept);
      return kept;
    });
    writing = next.catch(() => undefined);
    return next;
  }

  async function language(request: Request): Promise<string> {
    if (options.language) return options.language(request);
    const first = request.headers.get("accept-language")?.split(",")[0]?.split(";")[0]?.trim();
    return first || "en";
  }

  async function viewer(request: Request): Promise<Viewer> {
    const managed = await options.rights.managedAreas(request);
    const workbench = options.areas.base;
    const others = new Map<string, boolean>();
    for (const page of new Set([...anchors.flatMap((a) => (a.page ? [a.page] : []))]))
      if (!onPage(page, workbench))
        others.set(page, options.mayOpen ? await options.mayOpen(request, page) : true);
    return {
      admin: managed !== false,
      mayOpen(page) {
        if (onPage(page, workbench)) {
          if (managed === false) return false;
          const area = page.slice(workbench.length).split("/")[1] ?? "";
          return area === "" || options.areas.mayOpen(managed, area);
        }
        return others.get(page) ?? true;
      },
    };
  }

  async function person(request: Request): Promise<string | null> {
    return (await options.rights.person?.(request)) ?? null;
  }

  async function stateFor(request: Request, id: string): Promise<DiscoverState> {
    const s = await sources();
    const off = new Set(s.kept.off);
    const v = await viewer(request);
    // Pages beyond the anchors (a tour's `open`) are asked when needed.
    const opens = new Map<string, boolean>();
    for (const t of s.tours)
      if (t.open && !onPage(t.open, options.areas.base) && !opens.has(t.open))
        opens.set(t.open, options.mayOpen ? await options.mayOpen(request, t.open) : true);
    const v2: Viewer = { ...v, mayOpen: (page) => opens.get(page) ?? v.mayOpen(page) };
    const lang = await language(request);
    const me = ((await store.get<Person>(personKey(id))) ?? {}) as Person;
    // The version the person used before, for "new since your last visit".
    let before = me.version?.before ?? null;
    if (me.version?.now !== options.app.version) {
      before = me.version?.now ?? options.app.version;
      await store.set(personKey(id), { ...me, version: { before, now: options.app.version } });
    }
    const tours: ShownTour[] = s.tours
      .filter((t) => !off.has(offKey("tour", t.key)))
      .map((t) => tourFor(t, v2, lang))
      .filter((t): t is ShownTour => t !== null);
    const tourKeys = new Set(tours.map((t) => t.key));
    const memory = me.tips ?? {};
    const hidden = new Set(memory.hidden ?? []);
    const tips: ShownTip[] = s.tips
      .filter((x) => !off.has(offKey("tip", x.key)) && tipFits(x, v2, anchors, tourKeys))
      .map((x) => {
        const page = x.target ? anchors.find((a) => a.anchor === x.target)?.page : undefined;
        return {
          key: x.key,
          origin: x.origin,
          ...(x.area ? { area: x.area } : {}),
          text: localise(x.text, lang),
          ...(x.target && page ? { target: { anchor: x.target, page } } : {}),
          ...(x.tour ? { tour: x.tour } : {}),
          ...(x.manual ? { manual: x.manual } : {}),
          isNew:
            s.fresh.has(x.key) ||
            (x.origin === "app" && isNew(x.since, before, options.app.version)),
          hidden: hidden.has(x.key),
        };
      });
    const tipsOn = me.tipsOn !== false;
    const day = tipsOn ? tipOfTheDay(tips, memory, today()) : null;
    const seenTours = me.tours ?? {};
    return {
      tours,
      tips,
      tip: day
        ? {
            key: day.tip.key,
            more: day.more,
            seen: memory.day === today() && memory.key === day.tip.key,
          }
        : null,
      tipsOn,
      firstVisit: tours
        .filter((t) => t.start === "firstVisit" && t.page && seenTours[t.key]?.state !== "seen")
        .map((t) => ({ key: t.key, page: t.page as string })),
    };
  }

  async function body(request: Request): Promise<Obj> {
    try {
      const x = (await request.json()) as unknown;
      return isObj(x) ? x : {};
    } catch {
      return {};
    }
  }

  async function personRoutes(request: Request, url: URL): Promise<Response | null> {
    const method = request.method.toUpperCase();
    const id = await person(request);
    if (!id) return problem("not-signed-in", 401);
    const rest = url.pathname.slice(own.length);
    if (rest === "") {
      if (method !== "GET" && method !== "HEAD") return notAllowed("GET");
      return json(await stateFor(request, id));
    }
    if (rest === "/settings") {
      if (method !== "PUT") return notAllowed("PUT");
      const b = await body(request);
      if (typeof b.tipsOn !== "boolean") return problem("workbench.discover.problem.value");
      const me = ((await store.get<Person>(personKey(id))) ?? {}) as Person;
      await store.set(personKey(id), { ...me, tipsOn: b.tipsOn });
      return json(null, 204);
    }
    const m = /^\/(tips|tours)\/([^/]+)$/u.exec(rest);
    if (!m) return null;
    if (method !== "POST") return notAllowed("POST");
    const key = decodeURIComponent(m[2] ?? "");
    const b = await body(request);
    const state = await stateFor(request, id);
    const me = ((await store.get<Person>(personKey(id))) ?? {}) as Person;
    if (m[1] === "tips") {
      if (!TIP_ACTIONS.includes(b.action as TipAction))
        return problem("workbench.discover.problem.value");
      if (!state.tips.some((x) => x.key === key)) return problem("not-found", 404);
      const tips = tipAction(me.tips ?? {}, key, b.action as TipAction, today());
      await store.set(personKey(id), { ...me, tips });
      return json(null, 204);
    }
    if (b.state !== "seen" && b.state !== "later")
      return problem("workbench.discover.problem.value");
    if (!state.tours.some((t) => t.key === key)) return problem("not-found", 404);
    const tours = { ...me.tours };
    // "seen" stays seen: starting it again by hand and choosing "Later" does not bring it back.
    if (!(b.state === "later" && tours[key]?.state === "seen"))
      tours[key] = { state: b.state, at: clock().toISOString() };
    await store.set(personKey(id), { ...me, tours });
    return json(null, 204);
  }

  /* ---------- Workbench: tours ---------- */

  async function tourList(): Promise<ToursAnswer> {
    const s = await sources();
    const off = new Set(s.kept.off);
    const entry = (t: Tour): WorkbenchTour => {
      const mine =
        t.origin === OWN ? s.kept.tours.find((k) => `${OWN}:${k.key}` === t.key) : undefined;
      const pkg = t.origin.startsWith("package:") ? t.origin.slice(8) : null;
      return {
        key: t.key,
        origin: t.origin,
        ...(pkg ? { packageName: s.packageNames.get(pkg) ?? pkg } : {}),
        title: t.title,
        description: t.description,
        start: t.start,
        for: t.for,
        steps: t.steps.length,
        on: !off.has(offKey("tour", t.key)),
        yaml: mine?.yaml ?? tourYaml(t),
        ...(mine ? { changed: mine.changed, by: mine.by } : {}),
      };
    };
    const tours = s.tours.map(entry);
    // Entries that do not run: still listed, in red, to repair or to switch off.
    for (const [key, errors] of s.tourErrors) {
      if (tours.some((t) => t.key === key)) continue;
      const mine = s.brokenOwnTours.find((k) => `${OWN}:${k.key}` === key);
      const pkg = key.includes(":") && !mine ? key.slice(0, key.indexOf(":")) : null;
      tours.push({
        key,
        origin: mine ? OWN : pkg ? `package:${pkg}` : "app",
        ...(pkg ? { packageName: s.packageNames.get(pkg) ?? pkg } : {}),
        title: { en: key },
        description: {},
        start: "manual",
        for: "everyone",
        steps: 0,
        on: !off.has(offKey("tour", key)),
        yaml: mine?.yaml ?? "",
        ...(mine ? { changed: mine.changed, by: mine.by } : {}),
        errors,
      });
    }
    return { tours, anchors };
  }

  async function saveTour(old: string | null, b: Obj, by: string | null) {
    const yaml = typeof b.yaml === "string" ? b.yaml : "";
    const c = checkTourFile(yaml, { anchors });
    if (!c.tour) throw new Refused(422, "workbench.discover.problem.check", { errors: c.errors });
    const key = c.tour.key;
    const changed = clock().toISOString();
    await change((kept) => {
      const before = old ? kept.tours.find((t) => t.key === old) : undefined;
      if (old && !before) throw new Refused(404, "not-found");
      if (before && b.changed !== before.changed)
        throw new Refused(409, "workbench.discover.problem.conflict", { by: before.by });
      if (kept.tours.some((t) => t.key === key && t.key !== old))
        throw new Refused(422, "workbench.discover.problem.twice", { key });
      if (!before && kept.tours.length >= OWN_TOURS_MAX)
        throw new Refused(422, "workbench.discover.problem.many", { max: OWN_TOURS_MAX });
      const entry = { key, yaml, changed, by };
      // Renamed: switched off stays switched off.
      const off =
        old && old !== key
          ? kept.off.map((k) =>
              k === offKey("tour", `${OWN}:${old}`) ? offKey("tour", `${OWN}:${key}`) : k,
            )
          : kept.off;
      return {
        ...kept,
        off,
        tours: before ? kept.tours.map((t) => (t === before ? entry : t)) : [...kept.tours, entry],
      };
    });
    return { key: `${OWN}:${key}`, changed };
  }

  async function toursRoutes(request: Request, url: URL): Promise<Response | null> {
    const method = request.method.toUpperCase();
    const path = `${api}/tours`;
    const rest = url.pathname.slice(path.length);
    const by = (await options.rights.actor?.(request)) ?? null;
    if (rest === "") {
      if (method === "GET" || method === "HEAD") return json(await tourList());
      if (method === "POST") {
        const saved = await saveTour(null, await body(request), by);
        logger.info("Own tour created", { key: saved.key }, "workbench.log.line.tour-created");
        return json(saved, 201);
      }
      return notAllowed("GET, POST");
    }
    if (rest === "/check") {
      if (method !== "POST") return notAllowed("POST");
      const b = await body(request);
      const origin =
        b.origin === "app" ||
        (typeof b.origin === "string" && /^package:[a-z0-9][a-z0-9_-]*$/u.test(b.origin))
          ? (b.origin as Tour["origin"])
          : OWN;
      const c = checkTourFile(typeof b.yaml === "string" ? b.yaml : "", { anchors, origin });
      const v = await viewer(request);
      return json({
        errors: c.errors,
        tour: c.tour ? tourFor(c.tour, v, await language(request)) : null,
      });
    }
    if (rest === "/on") {
      if (method !== "PUT") return notAllowed("PUT");
      const b = await body(request);
      if (typeof b.key !== "string" || typeof b.on !== "boolean")
        return problem("workbench.discover.problem.value");
      await switchOne("tour", b.key, b.on);
      return json(null, 204);
    }
    const m = /^\/own\/([a-z][a-z0-9_]{0,59})$/u.exec(rest);
    if (!m) return null;
    const key = m[1] as string;
    if (method === "PUT") return json(await saveTour(key, await body(request), by));
    if (method === "DELETE") {
      await change((kept) => {
        if (!kept.tours.some((t) => t.key === key)) throw new Refused(404, "not-found");
        return {
          ...kept,
          tours: kept.tours.filter((t) => t.key !== key),
          off: kept.off.filter((k) => k !== offKey("tour", `${OWN}:${key}`)),
        };
      });
      logger.info("Own tour removed", { key }, "workbench.log.line.tour-removed");
      return json(null, 204);
    }
    return notAllowed("PUT, DELETE");
  }

  async function switchOne(kind: "tour" | "tip", key: string, on: boolean) {
    const k = offKey(kind, key);
    await change((kept) => ({
      ...kept,
      off: on ? kept.off.filter((x) => x !== k) : [...new Set([...kept.off, k])],
    }));
  }

  /* ---------- Workbench: tips ---------- */

  async function tipList(): Promise<TipsAnswer> {
    const s = await sources();
    const off = new Set(s.kept.off);
    const tips: WorkbenchTip[] = s.tips
      .filter((x) => !x.key.startsWith(OFFER))
      .map((x) => {
        const mine =
          x.origin === OWN ? s.kept.tips.find((k) => `${OWN}:${k.key}` === x.key) : undefined;
        const a = s.kept.adapted[x.key];
        const original = s.originals.get(x.key) ?? (x.origin === OWN ? undefined : x);
        const pkg = x.origin.startsWith("package:") ? x.origin.slice(8) : null;
        const stamp = mine ?? a;
        const errors = s.tipErrors.get(x.key);
        return {
          key: x.key,
          origin: x.origin,
          ...(pkg ? { packageName: s.packageNames.get(pkg) ?? pkg } : {}),
          data: a?.data ?? tipData(x),
          on: !off.has(offKey("tip", x.key)),
          adapted: !!a,
          ...(original ? { original: tipData(original) } : {}),
          ...(a && original && !sameTip(a.original, tipData(original))
            ? { originalBefore: a.original }
            : {}),
          ...(stamp ? { changed: stamp.changed, by: stamp.by } : {}),
          ...(errors ? { errors } : {}),
        };
      });
    for (const k of s.brokenOwnTips)
      tips.push({
        key: `${OWN}:${k.key}`,
        origin: OWN,
        data: k.data,
        on: !off.has(offKey("tip", `${OWN}:${k.key}`)),
        adapted: false,
        changed: k.changed,
        by: k.by,
        errors: s.tipErrors.get(`${OWN}:${k.key}`) ?? [],
      });
    for (const [key, errors] of s.tipErrors)
      if (!tips.some((x) => x.key === key)) {
        const pkg = key.includes(":") ? key.slice(0, key.indexOf(":")) : null;
        tips.push({
          key,
          origin: pkg ? `package:${pkg}` : "app",
          ...(pkg ? { packageName: s.packageNames.get(pkg) ?? pkg } : {}),
          data: { text: {}, for: "everyone" },
          on: !off.has(offKey("tip", key)),
          adapted: false,
          errors,
        });
      }
    return {
      tips,
      anchors,
      tours: s.tours.map((t) => ({ key: t.key, title: t.title })),
    };
  }

  async function saveTip(key: string | null, b: Obj, by: string | null) {
    const data = cleanTipData(b.data);
    const s = await sources();
    const tours = s.tours.map((t) => t.key);
    const original =
      key && !key.startsWith(`${OWN}:`)
        ? (s.originals.get(key) ?? s.tips.find((x) => x.key === key))
        : undefined;
    if (key && !key.startsWith(`${OWN}:`) && !original) throw new Refused(404, "not-found");
    const c = checkTipData(data, { anchors, tours, origin: original?.origin ?? OWN });
    if (c.errors.length)
      throw new Refused(422, "workbench.discover.problem.check", {
        errors: c.errors satisfies FieldError[],
      });
    const changed = clock().toISOString();
    let saved = key ?? "";
    await change((kept) => {
      if (original && key) {
        const before = kept.adapted[key];
        if ((before?.changed ?? "") !== (typeof b.changed === "string" ? b.changed : ""))
          throw new Refused(409, "workbench.discover.problem.conflict", { by: before?.by ?? null });
        const adapted = { ...kept.adapted };
        // Like the original: no adaptation.
        if (sameTip(data, tipData(original))) delete adapted[key];
        else adapted[key] = { data, original: before?.original ?? tipData(original), changed, by };
        return { ...kept, adapted };
      }
      if (key) {
        const local = key.slice(OWN.length + 1);
        const before = kept.tips.find((t) => t.key === local);
        if (!before) throw new Refused(404, "not-found");
        if (b.changed !== before.changed)
          throw new Refused(409, "workbench.discover.problem.conflict", { by: before.by });
        return {
          ...kept,
          tips: kept.tips.map((t) => (t === before ? { ...t, data, changed, by } : t)),
        };
      }
      if (kept.tips.length >= OWN_TIPS_MAX)
        throw new Refused(422, "workbench.discover.problem.many", { max: OWN_TIPS_MAX });
      let n = kept.tips.length + 1;
      while (kept.tips.some((t) => t.key === `tip_${String(n)}`)) n += 1;
      saved = `${OWN}:tip_${String(n)}`;
      return { ...kept, tips: [...kept.tips, { key: `tip_${String(n)}`, data, changed, by }] };
    });
    return { key: saved, changed };
  }

  async function tipsRoutes(request: Request, url: URL): Promise<Response | null> {
    const method = request.method.toUpperCase();
    const rest = url.pathname.slice(`${api}/tips`.length);
    const by = (await options.rights.actor?.(request)) ?? null;
    if (rest === "") {
      if (method === "GET" || method === "HEAD") return json(await tipList());
      if (method === "POST") return json(await saveTip(null, await body(request), by), 201);
      return notAllowed("GET, POST");
    }
    if (rest === "/on") {
      if (method !== "PUT") return notAllowed("PUT");
      const b = await body(request);
      if (typeof b.key !== "string" || typeof b.on !== "boolean")
        return problem("workbench.discover.problem.value");
      await switchOne("tip", b.key, b.on);
      return json(null, 204);
    }
    if (rest !== "/item") return null;
    if (method === "PUT") {
      const b = await body(request);
      if (typeof b.key !== "string") return problem("workbench.discover.problem.value");
      return json(await saveTip(b.key, b, by));
    }
    if (method === "DELETE") {
      const key = url.searchParams.get("key") ?? "";
      await change((kept) => {
        if (key.startsWith(`${OWN}:`)) {
          const local = key.slice(OWN.length + 1);
          if (!kept.tips.some((t) => t.key === local)) throw new Refused(404, "not-found");
          return {
            ...kept,
            tips: kept.tips.filter((t) => t.key !== local),
            off: kept.off.filter((k) => k !== offKey("tip", key)),
          };
        }
        const adapted = { ...kept.adapted };
        delete adapted[key];
        return { ...kept, adapted };
      });
      return json(null, 204);
    }
    return notAllowed("PUT, DELETE");
  }

  return {
    rules: [rule("*", `${api}/tours*`, TOURS), rule("*", `${api}/tips*`, TIPS)],
    async handle(request) {
      const url = new URL(request.url);
      try {
        if (url.pathname === own || url.pathname.startsWith(`${own}/`))
          return await personRoutes(request, url);
        if (url.pathname === `${api}/tours` || url.pathname.startsWith(`${api}/tours/`))
          return await toursRoutes(request, url);
        if (url.pathname === `${api}/tips` || url.pathname.startsWith(`${api}/tips/`))
          return await tipsRoutes(request, url);
        return null;
      } catch (error) {
        if (error instanceof Refused) return problem(error.key, error.status, error.more);
        throw error;
      }
    },
    counters: () => ({
      tours: async () => (await sources()).tours.length,
      tips: async () => (await sources()).tips.filter((x) => !x.key.startsWith(OFFER)).length,
    }),
  };
}

/** What `packageSources` needs of the package manager of `@basis-app/packages`. */
export interface PackageManagerLike {
  installed(): Promise<
    readonly { id: string; name: string; version: string; installed: string; updated: string }[]
  >;
  contents(id: string): Promise<Record<string, unknown>>;
  history(id?: string): Promise<readonly { action: string; from: string | null }[]>;
}

/** Tours and tips of the packages the package manager installed. */
export function packageSources(manager: PackageManagerLike): () => Promise<PackageSource[]> {
  return async () => {
    const out: PackageSource[] = [];
    for (const p of await manager.installed()) {
      const contents = await manager.contents(p.id);
      if (!contents.tours && !contents.tips) continue;
      const last = (await manager.history(p.id)).find((h) => h.action === "updated");
      const updated = p.updated !== p.installed && last ? p.updated : null;
      out.push({
        id: p.id,
        name: p.name,
        version: p.version,
        installed: p.installed,
        updated,
        previous: updated ? (last?.from ?? null) : null,
        tours: contents.tours,
        tips: contents.tips,
      });
    }
    return out;
  };
}
