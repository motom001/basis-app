import { CUSTOMISE, OVERVIEW, fold, type AreaList } from "./areas.js";
import type { Texts } from "./texts/texts.js";

/**
 * The search over the whole Workbench (#577), after Ablago's Werkbank search (motom001/dms #2204,
 * shared/src/werkbank-suche.ts): areas and the settings on their pages. No React here.
 *
 * Several words all have to fit; the start of a word is enough, from four letters on also a part of it
 * ("sicherung" finds "Datensicherung"). Case and accents do not matter. Only what the person may open
 * is found.
 */
export interface SearchEntry {
  /** Path of the area it belongs to; an entry of an area the app does not have is left out. */
  readonly area: string;
  /** As people read it, already in their language, e.g. "Time zone" or a person's name. */
  readonly title: string;
  /** Id in the area's list, when it has a page of its own. */
  readonly id?: string;
  /** More words that find it, e.g. an e-mail address. */
  readonly also?: readonly string[];
  /** A quiet second line; default the group of the area. */
  readonly sub?: string;
}

export interface SearchHit {
  readonly id: string;
  readonly label: string;
  /** Name of the area, for an entry inside one. */
  readonly path?: string;
  readonly sub?: string;
  readonly href: string;
}

/**
 * What stands on the pages of the standard areas: text keys, so both languages come by themselves. An
 * app without one of these areas simply does not find them.
 */
export const STANDARD_SETTINGS: Readonly<Record<string, readonly string[]>> = {
  region: [
    "region.country",
    "region.state",
    "region.time-zone",
    "region.formats.date",
    "region.formats.time",
    "region.formats.numbers",
    "region.formats.currency",
    "region.formats.week-start",
    "region.formats.working-days",
    "region.formats.phone",
    "region.formats.calling-code",
    "region.holidays",
  ],
  languages: ["languages.allowed", "languages.installation", "languages.packs"],
  designs: [
    "designs.new-design",
    "designs.brand",
    "designs.colours",
    "designs.primary",
    "designs.secondary",
    "designs.wordmark",
    "designs.own-css",
  ],
  users: ["users.new.title", "users.admin.title", "users.password.title"],
  "sign-in-protection": [
    "protection.tries.title",
    "protection.never",
    "protection.factor.app-only",
    "protection.passkey",
    "provider.title",
    "protection.locked.title",
  ],
  versions: ["versions.check", "versions.components", "versions.packages", "versions.runtime"],
  health: [
    "health.cpu.title",
    "health.memory.title",
    "health.network.title",
    "health.storage.title",
    "health.queries.title",
    "health.workers.title",
  ],
  backup: [
    "backup.plan.title",
    "backup.plan.active",
    "backup.now.title",
    "backup.offsite.title",
    "backup.restore.title",
    "backup.storage.title",
  ],
  "maintenance-mode": ["maintenance.announce", "maintenance.sessions"],
  approvals: ["approvals.push"],
  "ai-assistants": ["ai-assistants.pairing"],
  "call-log": [
    "calls.settings.keep",
    "calls.settings.debug",
    "calls.settings.where",
    "calls.settings.only",
  ],
};

/** At most this many results are shown. */
export const HITS_MAX = 12;
const PART_FROM = 4;

const wordsOf = (text: string, language: string) =>
  fold(text, language)
    .split(/[^\p{L}\p{N}]+/u)
    .filter(Boolean);

export function searchWorkbench({
  areas,
  texts,
  managed,
  query,
  entries = [],
}: {
  readonly areas: AreaList;
  readonly texts: Texts;
  /** What the person manages; `null` = full admin, `undefined` = not known yet: nothing is found. */
  readonly managed: readonly string[] | null | undefined;
  readonly query: string;
  /** What the app adds: settings of its own areas, people, … */
  readonly entries?: readonly SearchEntry[];
}): SearchHit[] {
  const { language } = texts;
  const wanted = wordsOf(query, language);
  if (managed === undefined || wanted.length === 0) return [];
  const fits = (words: readonly string[], word: string) =>
    words.some((w) => w.startsWith(word) || (word.length >= PART_FROM && w.includes(word)));
  const all = (words: readonly string[]) => wanted.every((w) => fits(words, w));

  const found: (SearchHit & { rank: number })[] = [];
  const open = [OVERVIEW, CUSTOMISE, ...areas.all().map((a) => a.path)].filter((path) =>
    areas.mayOpen(managed, path),
  );
  const groupOf = (path: string) => {
    const group = areas.get(path)?.group;
    return group === undefined ? {} : { sub: areas.groupName(group, texts) };
  };
  for (const path of open) {
    const label = areas.name(path, texts);
    const byName = all(wordsOf(label, language));
    if (byName || areas.matches(path, query.trim(), texts))
      found.push({
        id: path,
        label,
        ...groupOf(path),
        href: areas.href(path),
        rank: byName ? 0 : 3,
      });
  }

  const standard = Object.entries(STANDARD_SETTINGS).flatMap(([area, keys]) =>
    keys.map((key): SearchEntry => ({ area, title: texts.t(`workbench.${key}`) })),
  );
  const seen = new Set<string>();
  for (const entry of [...entries, ...standard]) {
    if (!areas.get(entry.area) || !open.includes(entry.area)) continue;
    const id = [entry.area, entry.id ?? "", entry.title].join("/");
    if (seen.has(id)) continue;
    seen.add(id);
    const own = [entry.title, ...(entry.also ?? [])].flatMap((x) => wordsOf(x, language));
    const area = areas.name(entry.area, texts);
    // The area's name may help ("region time"), but alone it does not bring all its settings.
    if (!wanted.some((w) => fits(own, w)) || !all([...own, ...wordsOf(area, language)])) continue;
    found.push({
      id,
      label: entry.title,
      path: area,
      ...(entry.sub === undefined ? groupOf(entry.area) : { sub: entry.sub }),
      href: areas.href(entry.area, entry.id),
      rank: all(wordsOf(entry.title, language)) ? 1 : 2,
    });
  }
  return found
    .sort((a, b) => a.rank - b.rank)
    .slice(0, HITS_MAX)
    .map(({ rank: _rank, ...hit }) => hit);
}
