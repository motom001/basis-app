/**
 * The list of Workbench areas. From Ablago (motom001/dms), path shared/src/werkbankansicht.ts.
 *
 * Every page of the Workbench is an area: its path under /workbench is also its id and the id of
 * the right to manage it. Areas stand in groups ordered by task, each says from which level it
 * shows, where its help is, whether it has a list in the middle and which count it shows. The
 * navigation, the phone steps, the rights in the browser and on the server, the help links and the
 * counts all read from this one list. The app adds its own areas and groups through the `Areas`
 * port; packages add areas at run time with `add()`.
 *
 * Used in the browser and on the server alike: no React here.
 */
import type { Texts } from "./texts/texts.js";

/** The overview is always there, for everyone who may manage something. */
export const OVERVIEW = "overview";
/** "Customise Workbench": open to everyone who may manage something. */
export const CUSTOMISE = "customise";

/**
 * Groups every app has, in this order (#50). Apps add their own between or after them. The overview
 * stands on top, without a group.
 */
export const DEFAULT_GROUPS = ["build", "accounts", "data", "settings", "maintenance"] as const;

/**
 * Icons of the groups every app has and of the overview (#415), names of the family's icon set
 * (`Icon` of `@basis-app/ui`, Lucide names). An app names icons for its own groups in `groupIcons`.
 */
export const DEFAULT_GROUP_ICONS: Readonly<Record<string, string>> = {
  build: "hammer",
  accounts: "users",
  data: "database",
  settings: "settings",
  maintenance: "wrench",
};
export const OVERVIEW_ICON = "layout-dashboard";

/**
 * Levels (presets) along the personas, rising, each holding the one before (after Ablago's
 * Einsteiger, Haushalt, Selbständig, Betrieb, Alles). The app may choose its own (#52).
 */
export const DEFAULT_LEVELS = ["start", "household", "business", "all"] as const;

export interface AreaDefinition {
  /** Path under /workbench, also the id of the area and of its right. Lower case, digits, "-" and ".". */
  readonly path: string;
  readonly group: string;
  /** Icon in the navigation (#415): a name of the family's icon set (Lucide), e.g. "users". */
  readonly icon?: string;
  /** From which level the area shows in the navigation; default the first level. */
  readonly from?: string;
  /** Key of the area's page in the manual (#53). */
  readonly help?: string;
  /** A list in the middle: a collection where one creates and edits entries, or reads through them. */
  readonly middle?: boolean;
  /** Name of the count shown beside the area (server: `counters`). */
  readonly counter?: string;
  /** Further areas whose right also opens this page (Ablago: the deletion log with the deletion concept). */
  readonly alsoWith?: readonly string[];
  /** Position among the areas "for on the go" on the phone (lower first); without it under "All areas". */
  readonly onTheGo?: number;
  /** Building work that is easier on a computer or tablet: the phone shows a quiet hint, nothing more. */
  readonly easierOnDesk?: boolean;
  /** Where the entry leads when not to /workbench/<path> (an area moved onto another page). */
  readonly href?: string;
  /** Only found by the search, not shown in the navigation (moved areas keep their right). */
  readonly searchOnly?: boolean;
  /**
   * Managing it reaches every person's data (packages, backup, mail …): the rights to manage
   * mark it "Gives access to all data" (#174).
   */
  readonly sensitive?: boolean;
  /**
   * Areas that always come along, in the same group right after this one (#719): whoever takes "users" gets "sign-in
   * protection" too. An area of the same path that the app adds itself stays as the app wants it.
   */
  readonly brings?: readonly AreaDefinition[];
}

/** An area as the list holds it, with defaults filled in. */
export interface Area extends AreaDefinition {
  readonly from: string;
  readonly middle: boolean;
  readonly alsoWith: readonly string[];
}

export interface AreaListOptions {
  /** Groups in their order; default `DEFAULT_GROUPS`. */
  readonly groups?: readonly string[];
  /** Levels, rising; default `DEFAULT_LEVELS`. The last one shows everything. */
  readonly levels?: readonly string[];
  readonly areas?: readonly AreaDefinition[];
  /**
   * Name of the query that opens the areas as a step of their own on the phone (`?areas=<group>`);
   * default "areas". An app whose addresses are in another language keeps its own.
   */
  readonly areasQuery?: string;
  /** Icons of the groups (#415), on top of `DEFAULT_GROUP_ICONS`; names of the family's icon set. */
  readonly groupIcons?: Readonly<Record<string, string>>;
  /**
   * Old path → new path; old links and stored choices follow (Ablago's `UMGEZOGEN`). An area that
   * became a section of another page names it: `{ languages: "region#languages" }`.
   */
  readonly moved?: Readonly<Record<string, string>>;
  /** Where the Workbench lives in the browser; default "/workbench". */
  readonly base?: string;
  /** A count beside the overview (e.g. findings still to set up); see `OverviewCount`. */
  readonly overviewCount?: OverviewCount;
}

/**
 * The count beside the overview: the name of its counter (server: `counters`), and the area whose
 * right it needs (without it, everyone who may open the overview sees it).
 */
export interface OverviewCount {
  readonly counter: string;
  readonly area?: string;
}

const PATH = /^[a-z0-9][a-z0-9.-]*$/u;

export interface AreaList {
  readonly base: string;
  readonly groups: readonly string[];
  readonly levels: readonly string[];
  readonly overviewCount?: OverviewCount;
  /** Name of the query of the areas step on the phone, e.g. "areas" in `?areas=<group>`. */
  readonly areasQuery: string;
  /** Every area in navigation order (groups in order, areas in the order they were added). */
  all(): readonly Area[];
  get(path: string): Area | undefined;
  /** Adds an area (a package brings one); replaces one with the same path. */
  add(definition: AreaDefinition): void;
  remove(path: string): void;
  /** Called after every change; returns the way to stop listening. */
  subscribe(listener: () => void): () => void;
  /** Number that changes with every change (for `useSyncExternalStore`). */
  version(): number;
  /** Rights that open the page: those of `alsoWith` first, then its own. */
  rightsFor(path: string): readonly string[];
  /**
   * May someone who manages these areas open the page? `null` = full admin rights. The overview and
   * "Customise Workbench" everyone may open who may manage anything.
   */
  mayOpen(managed: readonly string[] | null, path: string): boolean;
  hasMiddle(path: string): boolean;
  /** Is the area in the navigation at this level? The last level holds every area. */
  inLevel(level: string, path: string): boolean;
  /** Where an area's entry leads. */
  href(path: string, id?: string): string;
  /** Areas "for on the go" in their order, the overview first. */
  onTheGo(): readonly string[];
  /** Name of a group, e.g. "Settings". */
  groupName(group: string, texts: Texts): string;
  /** Icon of a group (#415), a name of the family's icon set; `undefined` without one. */
  groupIcon(group: string): string | undefined;
  /** Name of an area for headings, links and search. */
  name(path: string, texts: Texts): string;
  /** Name in the navigation, where the group stands above it already (falls back to `name`). */
  shortName(path: string, texts: Texts): string;
  /** "When you need it", for the search and the manual. */
  when(path: string, texts: Texts): string;
  /** Does the search find the area? Name, "when" and former names; case and accents do not matter. */
  matches(path: string, query: string, texts: Texts): boolean;
  /** The new path of a moved area, or `null`. */
  movedTo(path: string): string | null;
  /** The section of the new page a moved area became, or `null`. */
  movedSection(path: string): string | null;
}

/** Text keys of an area and a group; an app's dictionaries bring them for its own. */
export const areaKey = (path: string, part: "name" | "short" | "when" | "also" | "hint") =>
  `workbench.area.${path}.${part}`;
export const groupKey = (group: string) => `workbench.group.${group}`;

/** Lower case without accents, for comparing in a search: "Übersicht" becomes "ubersicht". */
export const fold = (text: string, language: string) =>
  text.toLocaleLowerCase(language).normalize("NFKD").replace(/[̀-ͯ]/gu, "").replace(/ß/gu, "ss");

export function createAreaList(options: AreaListOptions = {}): AreaList {
  const groups = [...(options.groups ?? DEFAULT_GROUPS)];
  const levels = [...(options.levels ?? DEFAULT_LEVELS)];
  if (levels.length === 0) throw new Error("A Workbench needs at least one level");
  const base = (options.base ?? "/workbench").replace(/\/$/u, "");
  const moved = { ...options.moved };
  const groupIcons: Readonly<Record<string, string>> = {
    ...DEFAULT_GROUP_ICONS,
    ...options.groupIcons,
  };
  const firstLevel = levels[0] as string;
  let areas: Area[] = [];
  let changes = 0;
  const listeners = new Set<() => void>();

  const complete = (d: AreaDefinition): Area => {
    if (!PATH.test(d.path) || d.path === OVERVIEW || d.path === CUSTOMISE)
      throw new Error(`Area path "${d.path}" is not allowed`);
    if (!groups.includes(d.group)) throw new Error(`Area "${d.path}": unknown group "${d.group}"`);
    if (d.from !== undefined && !levels.includes(d.from))
      throw new Error(`Area "${d.path}": unknown level "${d.from}"`);
    return {
      ...d,
      from: d.from ?? firstLevel,
      middle: d.middle === true,
      alsoWith: d.alsoWith ?? [],
    };
  };
  /** Puts the areas that `area` brings right after it, unless the list has them already. */
  const withBrought = (list: Area[], area: Area): Area[] => {
    const brought = (area.brings ?? [])
      .filter((b) => !list.some((a) => a.path === b.path))
      .map((b) => complete({ ...b, group: area.group, from: b.from ?? area.from }));
    return list.flatMap((a) => (a.path === area.path ? [a, ...brought] : [a]));
  };
  const order = (list: Area[]) => groups.flatMap((g) => list.filter((a) => a.group === g));
  const changed = () => {
    changes += 1;
    for (const listener of [...listeners]) listener();
  };

  const movedParts = (path: string) =>
    Object.hasOwn(moved, path) ? (moved[path] as string).split("#", 2) : [];

  const list: AreaList = {
    base,
    groups,
    levels,
    ...(options.overviewCount ? { overviewCount: options.overviewCount } : {}),
    areasQuery: options.areasQuery ?? "areas",
    all: () => areas,
    get: (path) => areas.find((a) => a.path === path),
    add(definition) {
      const area = complete(definition);
      const at = areas.findIndex((a) => a.path === area.path);
      const next = [...areas];
      if (at >= 0) next[at] = area;
      else next.push(area);
      areas = order(withBrought(next, area));
      changed();
    },
    remove(path) {
      if (!areas.some((a) => a.path === path)) return;
      areas = areas.filter((a) => a.path !== path);
      changed();
    },
    subscribe(listener) {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
    version: () => changes,
    rightsFor(path) {
      const area = list.get(path);
      return [...(area?.alsoWith ?? []), path];
    },
    mayOpen(managed, path) {
      if (managed === null || path === OVERVIEW || path === CUSTOMISE) return true;
      return list.rightsFor(path).some((right) => managed.includes(right));
    },
    hasMiddle: (path) => path === OVERVIEW || list.get(path)?.middle === true,
    inLevel(level, path) {
      if (path === OVERVIEW) return true;
      const area = list.get(path);
      const at = levels.indexOf(level);
      return at === levels.length - 1 || (!!area && at >= levels.indexOf(area.from));
    },
    href(path, id) {
      const area = list.get(path);
      if (area?.href && id === undefined) return area.href;
      const page = path === OVERVIEW ? base : `${base}/${path}`;
      return id === undefined ? page : `${page}/${encodeURIComponent(id)}`;
    },
    onTheGo: () => [
      OVERVIEW,
      ...areas
        .filter((a) => a.onTheGo !== undefined && !a.searchOnly)
        .sort((a, b) => (a.onTheGo ?? 0) - (b.onTheGo ?? 0))
        .map((a) => a.path),
    ],
    groupName: (group, texts) => texts.t(groupKey(group)),
    groupIcon: (group) => (Object.hasOwn(groupIcons, group) ? groupIcons[group] : undefined),
    name: (path, texts) => texts.t(areaKey(path, "name")),
    shortName: (path, texts) =>
      texts.has(areaKey(path, "short")) ? texts.t(areaKey(path, "short")) : list.name(path, texts),
    when: (path, texts) => (texts.has(areaKey(path, "when")) ? texts.t(areaKey(path, "when")) : ""),
    matches(path, query, texts) {
      const words = fold(query.trim(), texts.language);
      if (!words) return true;
      const also = texts.has(areaKey(path, "also"))
        ? texts
            .t(areaKey(path, "also"))
            .split("|")
            .map((x) => x.trim())
        : [];
      return [list.name(path, texts), list.when(path, texts), ...also].some((text) =>
        fold(text, texts.language).includes(words),
      );
    },
    movedTo: (path) => movedParts(path)[0] ?? null,
    movedSection: (path) => movedParts(path)[1] ?? null,
  };
  for (const d of options.areas ?? []) {
    const area = complete(d);
    areas = order(withBrought([...areas.filter((a) => a.path !== area.path), area], area));
  }
  return list;
}
