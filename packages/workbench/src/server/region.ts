/**
 * The region on the server: read and save it through the `Store` port, with the holidays of this
 * year as a preview. From Ablago (motom001/dms), path server/src/einstellungen/region.ts.
 */
import { holidaySource, type HolidayRules } from "../holidays.js";
import {
  isCallingCode,
  isCurrency,
  isTimeZone,
  readFormats,
  readRegion,
  regionFormat,
  TIME_ZONES,
  type Region,
} from "../region.js";
import type { Logger, Store } from "../ports.js";

const KEY = "workbench.region";

export class RegionError extends Error {
  constructor(
    readonly status: number,
    readonly code: string,
    readonly problems: readonly string[] = [],
  ) {
    super(code);
  }
}

/** What `GET <api>/region` answers: the region and what can be chosen, in the person's language. */
export interface RegionAnswer {
  readonly region: Region;
  /** Countries with holiday rules: code → name. */
  readonly countries: Readonly<Record<string, string>>;
  /** Regions of the chosen country: id → name. */
  readonly states: Readonly<Record<string, string>>;
  readonly timeZones: readonly string[];
  /** This year's holidays (in the region's time zone), for the preview. */
  readonly holidays: readonly { readonly date: string; readonly name: string }[];
}

export function createRegions({
  store,
  logger,
  rules,
}: {
  readonly store: Store;
  readonly logger: Logger;
  /** Holiday rules: packs first, then the built-in ones. */
  readonly rules: readonly HolidayRules[];
}) {
  const countries = () => [...new Set(rules.map((r) => r.country))];
  async function region(): Promise<Region> {
    return readRegion(await store.get(KEY));
  }
  async function answer(language: string): Promise<RegionAnswer> {
    const current = await region();
    const names = (() => {
      try {
        return new Intl.DisplayNames([language], { type: "region" });
      } catch {
        return null;
      }
    })();
    const format = regionFormat(current, language, rules);
    const year = Number(format.today().slice(0, 4));
    return {
      region: current,
      countries: Object.fromEntries(countries().map((c) => [c, names?.of(c) ?? c])),
      states: format.holidays.regions(language),
      timeZones: TIME_ZONES.includes(current.timeZone)
        ? TIME_ZONES
        : [current.timeZone, ...TIME_ZONES],
      holidays: [...format.holidays.year(year, language)].map(([date, name]) => ({ date, name })),
    };
  }
  return {
    region,
    answer,
    async save(input: unknown, language: string, actor: string): Promise<RegionAnswer> {
      const o = (input && typeof input === "object" ? input : {}) as Record<string, unknown>;
      const raw = (o.formats && typeof o.formats === "object" ? o.formats : {}) as Record<
        string,
        unknown
      >;
      const problems: string[] = [];
      const country = typeof o.country === "string" ? o.country : "";
      if (!countries().includes(country)) problems.push("country-unknown");
      const state = o.state === null || o.state === undefined || o.state === "" ? null : o.state;
      if (
        state !== null &&
        !(
          typeof state === "string" &&
          state in holidaySource(rules, { country, region: null }).regions("de")
        )
      )
        problems.push("state-unknown");
      if (!isTimeZone(o.timeZone)) problems.push("time-zone-unknown");
      if (!isCurrency(raw.currency)) problems.push("currency-invalid");
      if (!isCallingCode(raw.callingCode)) problems.push("calling-code-invalid");
      const formats = readFormats(raw);
      if (formats.workingDays.length === 0) problems.push("no-working-days");
      if (problems.length) throw new RegionError(422, "region-invalid", problems);
      const next: Region = {
        country,
        state: state as string | null,
        timeZone: o.timeZone as string,
        formats,
      };
      await store.set(KEY, next);
      logger.info(
        "Region saved",
        {
          country,
          state: next.state,
          timeZone: next.timeZone,
          by: actor,
        },
        "workbench.log.line.region-saved",
      );
      return answer(language);
    },
  };
}
