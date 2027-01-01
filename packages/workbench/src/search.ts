import { firstWords, searchManual, type ManualSection } from "./assistant/manual.js";
import { CUSTOMISE, OVERVIEW, fold, type AreaList } from "./areas.js";
import type { Texts } from "./texts/texts.js";

/**
 * The search over the whole Workbench (#577), after Ablago's Werkbank search (motom001/dms #2204,
 * shared/src/werkbank-suche.ts and werkbank-detailsuche.ts): areas, the settings on their pages, entries of
 * the app and its manual, in path, explanation and value. No React here.
 *
 * Several words all have to fit; the start of a word is enough, from four letters on also a part of it
 * ("sicherung" finds "Datensicherung"). Small words do not count ("how do I restore a backup"). Case and accents do not matter. Only what the person may open
 * is found.
 */
export interface SearchEntry {
  /** Path of the area it belongs to; an entry of an area the app does not have is left out. */
  readonly area: string;
  /** As people read it, already in their language, e.g. "Time zone" or a person's name. */
  readonly title: string;
  /**
   * Id in the area's list, when it has a page of its own: then it stands under "Entries", otherwise
   * it is a setting on the area's page.
   */
  readonly id?: string;
  /** What it is for, or what tells it apart, such as an e-mail address. */
  readonly text?: string;
  /** What it is set to now. Never a password, token or key. */
  readonly value?: string;
  /** More words that find it, which nobody sees. */
  readonly also?: readonly string[];
  /** What it is, in a word, e.g. "User"; default the group of the area. */
  readonly sub?: string;
}

export type SearchGroup = "settings" | "entries" | "manual";

export interface SearchHit {
  readonly id: string;
  readonly group: SearchGroup;
  readonly label: string;
  /** Name of the area for something inside one; the page for a section of the manual. */
  readonly path?: string;
  readonly sub?: string;
  readonly text?: string;
  readonly value?: string;
  /** In the Workbench; in the manual the place below its start. */
  readonly href: string;
  /** The area it belongs to, for its icon; missing in the manual. */
  readonly area?: string;
  /** A single setting on the page: its label there, to mark it after the jump. */
  readonly mark?: string;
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
    "health.server.title",
    "health.processes.title",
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
  logging: ["logging.what", "logging.where", "logging.server"],
  "call-log": [
    "calls.settings.keep",
    "calls.settings.debug",
    "calls.settings.where",
    "calls.settings.only",
  ],
};

const PART_FROM = 4;
/** More sections of the manual than this are no longer about what was asked. */
const MANUAL_MAX = 30;
/** Whole text of a section in the preview, at most. */
const MANUAL_TEXT = 420;
/** Where the explanation of a standard setting stands, beside its name. */
const EXPLAINED_BY = ["hint", "text", "lead"] as const;

const wordsOf = (text: string, language: string) =>
  fold(text, language)
    .split(/[^\p{L}\p{N}]+/u)
    .filter(Boolean);

/**
 * The words that count: "how do I restore a backup" → "restore backup". A search of nothing but
 * small words keeps them.
 */
export function searchedWords(query: string, texts: Texts): string {
  const words = query.trim().split(/\s+/u).filter(Boolean);
  const small = new Set(
    texts
      .t("workbench.find.small-words")
      .split("|")
      .map((w) => fold(w, texts.language)),
  );
  const bare = (word: string) => word.replace(/^[^\p{L}\p{N}]+|[^\p{L}\p{N}]+$/gu, "");
  const kept = words.map(bare).filter((w) => w && !small.has(fold(w, texts.language)));
  return (kept.length > 0 ? kept : words).join(" ");
}

export function searchWorkbench({
  areas,
  texts,
  managed,
  query,
  entries = [],
  values = {},
  manual = [],
}: {
  readonly areas: AreaList;
  readonly texts: Texts;
  /** What the person manages; `null` = full admin, `undefined` = not known yet: nothing is found. */
  readonly managed: readonly string[] | null | undefined;
  readonly query: string;
  /** What the app adds: settings of its own areas, people, … */
  readonly entries?: readonly SearchEntry[];
  /** What the standard settings are set to, by their key in `STANDARD_SETTINGS`. */
  readonly values?: Readonly<Record<string, string>>;
  readonly manual?: readonly ManualSection[];
}): SearchHit[] {
  const { language } = texts;
  const counted = searchedWords(query, texts);
  const wanted = wordsOf(counted, language);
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
    const when = areas.when(path, texts);
    if (byName || areas.matches(path, counted, texts))
      found.push({
        id: path,
        group: "settings",
        label,
        area: path,
        ...groupOf(path),
        ...(when ? { text: when } : {}),
        href: areas.href(path),
        rank: byName ? 0 : 4,
      });
  }

  const standard = Object.entries(STANDARD_SETTINGS).flatMap(([area, keys]) =>
    keys.map((key): SearchEntry => {
      const explained = EXPLAINED_BY.map((part) => `workbench.${key}.${part}`).find(texts.has);
      const value = values[key];
      return {
        area,
        title: texts.t(`workbench.${key}`),
        ...(explained ? { text: texts.t(explained) } : {}),
        ...(value === undefined ? {} : { value }),
      };
    }),
  );
  const seen = new Set<string>();
  for (const entry of [...entries, ...standard]) {
    if (!areas.get(entry.area) || !open.includes(entry.area)) continue;
    const id = [entry.area, entry.id ?? "", entry.title].join("/");
    if (seen.has(id)) continue;
    seen.add(id);
    const words = (of: readonly (string | undefined)[]) =>
      of.flatMap((text) => (text === undefined ? [] : wordsOf(text, language)));
    const title = words([entry.title]);
    const near = words([entry.title, entry.value, ...(entry.also ?? [])]);
    const own = [...near, ...words([entry.text])];
    const area = areas.name(entry.area, texts);
    // The area's name may help ("region time"), but alone it does not bring all its settings.
    if (!wanted.some((w) => fits(own, w)) || !all([...own, ...words([area])])) continue;
    found.push({
      id,
      group: entry.id === undefined ? "settings" : "entries",
      label: entry.title,
      path: area,
      area: entry.area,
      ...(entry.sub === undefined ? groupOf(entry.area) : { sub: entry.sub }),
      ...(entry.text ? { text: entry.text } : {}),
      ...(entry.value === undefined ? {} : { value: entry.value }),
      href: areas.href(entry.area, entry.id),
      ...(entry.id === undefined ? { mark: entry.title } : {}),
      rank: all(title) ? 1 : all([...near, ...words([area])]) ? 2 : 3,
    });
  }
  return [
    ...found.sort((a, b) => a.rank - b.rank).map(({ rank: _rank, ...hit }) => hit),
    ...inManual(manual, counted, texts),
  ];
}

/** A whole page on the topic first, then headings, then text. */
function inManual(sections: readonly ManualSection[], words: string, texts: Texts): SearchHit[] {
  const rank = (hit: { title?: unknown; section: ManualSection }) =>
    hit.title ? (hit.section.isPage ? 0 : 1) : 2;
  return searchManual(sections, words, Infinity)
    .sort((a, b) => rank(a) - rank(b))
    .slice(0, MANUAL_MAX)
    .map(({ section }) => ({
      id: `manual/${section.path}`,
      group: "manual",
      label: section.title,
      ...(section.isPage || !section.page ? {} : { path: section.page }),
      sub: texts.t("workbench.find.manual"),
      ...(section.text ? { text: around(section.text, words) } : {}),
      href: section.path,
    }));
}

/** Long sections from a little before the first word on, so the preview shows why it was found. */
function around(text: string, words: string): string {
  if (text.length <= MANUAL_TEXT) return text;
  const low = text.toLowerCase();
  const at = Math.min(
    ...words
      .toLowerCase()
      .split(" ")
      .map((w) => low.indexOf(w))
      .filter((i) => i >= 0),
    low.length,
  );
  const before = at === low.length ? 0 : Math.max(0, at - MANUAL_TEXT / 3);
  const start = before === 0 ? 0 : text.indexOf(" ", before) + 1;
  const part = firstWords(text.slice(start), MANUAL_TEXT);
  return start > 0 ? `… ${part}` : part;
}
