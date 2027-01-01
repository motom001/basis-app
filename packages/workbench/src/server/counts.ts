/**
 * Counts beside the areas. From Ablago (motom001/dms), path server/src/werkbank/werkbankzahlen.ts.
 *
 * The frame fetches them once when someone enters the Workbench, so the navigation shows them at
 * once, also for areas that load their data only when opened. A source that is missing or fails
 * gives `null` (then the navigation shows no number). Only areas the person may open are counted.
 * The overview has a count of its own when the app names one (`overviewCount` of the area list).
 */
import { OVERVIEW, type AreaList } from "../areas.js";
import type { CountSource, Logger } from "../ports.js";
import { SILENT } from "../ports.js";

/**
 * What the navigation shows beside an area: an amount (grey), things still to do (bold), or a dot
 * for something new without a number (e.g. a newer version).
 */
export type CountValue = number | { readonly todo: number } | { readonly hint: true };

/** Count per area path (not per counter name: that is what the navigation needs). */
export type Counts = Readonly<Record<string, CountValue | null>>;

/** Nothing to do and nothing new give `null`: the navigation then shows nothing. */
function countValue(value: Awaited<ReturnType<CountSource>>): CountValue | null {
  if (typeof value === "number") return value;
  if (Array.isArray(value)) return value.length;
  if ("todo" in value) return value.todo > 0 ? { todo: value.todo } : null;
  if ("hint" in value) return value.hint ? { hint: true } : null;
  return null;
}

async function count(
  source: CountSource | undefined,
  logger: Logger,
  name: string,
  request?: Request,
) {
  if (!source) return null;
  try {
    return countValue(await source(request));
  } catch (error) {
    logger.warn(
      "Workbench count failed",
      { counter: name, error: String(error) },
      "workbench.log.line.count-failed",
    );
    return null;
  }
}

export async function workbenchCounts(
  list: AreaList,
  counters: Readonly<Record<string, CountSource>>,
  managed: readonly string[] | null,
  logger: Logger = SILENT,
  request?: Request,
): Promise<Counts> {
  const areas = list.all().filter((a) => a.counter !== undefined && list.mayOpen(managed, a.path));
  const values = await Promise.all(
    areas.map((a) => count(counters[a.counter as string], logger, a.counter as string, request)),
  );
  const result: Record<string, CountValue | null> = Object.fromEntries(
    areas.map((a, i) => [a.path, values[i] ?? null]),
  );
  const overview = list.overviewCount;
  if (overview && list.mayOpen(managed, overview.area ?? OVERVIEW))
    result[OVERVIEW] = await count(counters[overview.counter], logger, overview.counter, request);
  return result;
}
