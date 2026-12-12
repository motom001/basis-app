/**
 * Counts beside the areas. From Ablago (motom001/dms), path server/src/werkbank/werkbankzahlen.ts.
 *
 * The frame fetches them once when someone enters the Workbench, so the navigation shows them at
 * once, also for areas that load their data only when opened. A source that is missing or fails
 * gives `null` (then the navigation shows no number). Only areas the person may open are counted.
 */
import type { AreaList } from "../areas.js";
import type { CountSource, Logger } from "../ports.js";
import { SILENT } from "../ports.js";

/** Count per area path (not per counter name: that is what the navigation needs). */
export type Counts = Readonly<Record<string, number | null>>;

async function count(source: CountSource | undefined, logger: Logger, name: string) {
  if (!source) return null;
  try {
    const value = await source();
    return typeof value === "number" ? value : value.length;
  } catch (error) {
    logger.warn("Workbench count failed", { counter: name, error: String(error) });
    return null;
  }
}

export async function workbenchCounts(
  list: AreaList,
  counters: Readonly<Record<string, CountSource>>,
  managed: readonly string[] | null,
  logger: Logger = SILENT,
): Promise<Counts> {
  const areas = list.all().filter((a) => a.counter !== undefined && list.mayOpen(managed, a.path));
  const values = await Promise.all(
    areas.map((a) => count(counters[a.counter as string], logger, a.counter as string)),
  );
  return Object.fromEntries(areas.map((a, i) => [a.path, values[i] ?? null]));
}
