/**
 * What the search of the Workbench looks through, prepared on the server: what the app names, the
 * values of the standard areas and the app's manual. The browser gets it once and searches while
 * people type; only areas the person may open are in it.
 */
import type { AreaList } from "../areas.js";
import type { ManualSection } from "../assistant/manual.js";
import { manualHref } from "../help.js";
import { languageName, type LanguageSetting } from "../languages.js";
import type { Logger } from "../ports.js";
import type { Region } from "../region.js";
import type { SearchEntry } from "../search.js";
import type { Texts } from "../texts/texts.js";

/** What one area adds to the search, e.g. its people, rooms or packages. */
export interface WorkbenchSearchSource {
  readonly area: string;
  /** Asked when somebody begins to search. Never hand out secrets here, not even as `value`. */
  entries(request: Request, language: string): Promise<readonly Omit<SearchEntry, "area">[]>;
}

/** The app's manual: `manualFolder` or `manualIndex`, or a way of the app's own. */
export interface ManualSource {
  /**
   * Where its pages open; the path of a section is added. `{lang}` and `{version}` are filled in.
   * Without it the manual of `app` (`manualUrl`, `manualOffline`) opens.
   */
  readonly href?: string;
  /** The sections in this language, or `null` when there are none right now. */
  load(language: string): Promise<readonly ManualSection[] | null>;
}

export interface WorkbenchSearch {
  readonly entries?: readonly WorkbenchSearchSource[];
  readonly manual?: ManualSource;
}

/** What `GET <api>/search` answers. */
export interface SearchAnswer {
  readonly entries: readonly SearchEntry[];
  /** Values of the standard settings (`STANDARD_SETTINGS`): text key → what it is set to. */
  readonly values: Readonly<Record<string, string>>;
}

/** What `GET <api>/search/manual` answers; `null` without a manual. */
export interface SearchManualAnswer {
  /** Start of every link into the manual. */
  readonly href: string;
  readonly sections: readonly ManualSection[];
}

const weekday = (language: string, day: number) =>
  // 2026-11-23 was a Monday.
  new Intl.DateTimeFormat(language, { weekday: "long", timeZone: "UTC" }).format(
    new Date(Date.UTC(2026, 10, 22 + day, 12)),
  );

function regionValues(
  region: Region,
  names: {
    readonly countries: Readonly<Record<string, string>>;
    readonly states: Readonly<Record<string, string>>;
  },
  texts: Texts,
): Record<string, string> {
  const f = region.formats;
  const like = texts.t("workbench.region.formats.like-language");
  const format = (kind: string, value: string | null) =>
    value === null ? like : texts.t(`workbench.region.formats.${kind}.${value}`);
  return {
    "region.country": names.countries[region.country] ?? region.country,
    ...(region.state ? { "region.state": names.states[region.state] ?? region.state } : {}),
    "region.time-zone": region.timeZone.replaceAll("_", " "),
    "region.formats.date": format("date", f.date),
    "region.formats.time": format("time", f.time),
    "region.formats.numbers": f.numbers ?? like,
    "region.formats.currency": f.currency,
    "region.formats.week-start": f.weekStart === null ? like : weekday(texts.language, f.weekStart),
    "region.formats.working-days": f.workingDays
      .map((day) => weekday(texts.language, day))
      .join(", "),
    "region.formats.phone": format("phone", f.phone),
    "region.formats.calling-code": `+${f.callingCode}`,
  };
}

export function createSearch({
  areas,
  search,
  logger,
  region,
  languages,
  texts,
}: {
  readonly areas: AreaList;
  readonly search: WorkbenchSearch;
  readonly logger: Logger;
  readonly region: (language: string) => Promise<{
    readonly region: Region;
    readonly countries: Readonly<Record<string, string>>;
    readonly states: Readonly<Record<string, string>>;
  }>;
  readonly languages: () => Promise<LanguageSetting>;
  readonly texts: (language: string) => Promise<Texts>;
}) {
  return {
    async load(
      request: Request,
      managed: readonly string[] | null,
      language: string,
    ): Promise<SearchAnswer> {
      const open = (path: string) => !!areas.get(path) && areas.mayOpen(managed, path);
      const entries = await Promise.all(
        (search.entries ?? [])
          .filter((source) => open(source.area))
          .map(async (source) => {
            try {
              const list = await source.entries(request, language);
              return list.map((entry): SearchEntry => ({ ...entry, area: source.area }));
            } catch (error) {
              // One area in trouble must not take the search away from the others.
              logger.warn(
                "Search left an area out",
                { area: source.area, error: String(error) },
                "workbench.log.line.search-area-left",
              );
              return [];
            }
          }),
      );
      const values: Record<string, string> = {};
      if (open("region")) {
        const answer = await region(language);
        Object.assign(values, regionValues(answer.region, answer, await texts(language)));
      }
      if (open("languages")) {
        const setting = await languages();
        values["languages.installation"] = languageName(setting.installation, language);
        values["languages.allowed"] = setting.allowed
          .map((code) => languageName(code, language))
          .join(", ");
      }
      return { entries: entries.flat(), values };
    },

    /** `start`: where the app's manual opens when the source does not say. */
    async manual(
      language: string,
      version: string,
      start: string | null,
    ): Promise<SearchManualAnswer | null> {
      const source = search.manual;
      if (!source) return null;
      const href = source.href
        ? manualHref({ mode: "online", online: source.href, version }, "", language)
        : start;
      if (!href) return null;
      try {
        const sections = await source.load(language);
        return sections ? { href, sections } : null;
      } catch (error) {
        logger.warn(
          "Search left the manual out",
          { error: String(error) },
          "workbench.log.line.search-manual-left",
        );
        return null;
      }
    },
  };
}
