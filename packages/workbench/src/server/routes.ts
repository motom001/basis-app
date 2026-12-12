/**
 * Which server route belongs to which Workbench area. From Ablago (motom001/dms), path
 * server/src/werkbank/verwaltungsbereiche.ts.
 *
 * Server and browser check alike: a Workbench route without the right to its area cannot be reached,
 * not even through the API. Every route is bound to one or more areas (several when different pages
 * read the same list). `EVERYONE` = everyone who may manage anything (overview, own navigation). A
 * route without an entry is open only to full admins, and `unboundRoutes` lets an app's test fail
 * when one of its routes has no entry.
 */
import type { AreaList } from "../areas.js";
import { OVERVIEW } from "../areas.js";

/** Everyone who may manage anything. */
export const EVERYONE = OVERVIEW;
/** Only full admins (said out loud, so the test knows the route is bound). */
export const FULL_ADMIN = "*";

export type Method = "GET" | "HEAD" | "POST" | "PUT" | "PATCH" | "DELETE";

/** [method or "*", path or start of a path ending in "*", areas]: the first that fits wins. */
export type RouteRule = readonly [Method | "*", string, readonly string[]];

export const rule = (method: Method | "*", path: string, ...areas: string[]): RouteRule => [
  method,
  path,
  areas,
];

/** A rule for a page that other areas' rights open too (`alsoWith`). */
export const pageRule = (
  list: AreaList,
  method: Method | "*",
  path: string,
  page: string,
): RouteRule => [method, path, list.rightsFor(page)];

const fits = (pattern: string, path: string) =>
  pattern.endsWith("*") ? path.startsWith(pattern.slice(0, -1)) : pattern === path;

/** Areas of a route; `null` = not bound (then only full admins). */
export function areasOfRoute(
  rules: readonly RouteRule[],
  method: string,
  path: string,
): readonly string[] | null {
  const m = method.toUpperCase() === "HEAD" ? "GET" : method.toUpperCase();
  for (const [ruleMethod, pattern, areas] of rules)
    if ((ruleMethod === "*" || ruleMethod === m) && fits(pattern, path)) return areas;
  return null;
}

/** May someone who manages these areas (`null` = full admin) use a route bound to these areas? */
export function mayUseRoute(
  managed: readonly string[] | null,
  areas: readonly string[] | null,
): boolean {
  if (managed === null) return true;
  if (areas === null || areas.includes(FULL_ADMIN)) return false;
  return areas.includes(EVERYONE) || areas.some((area) => managed.includes(area));
}

/** Routes (method and path as the router knows them) that no rule binds: an app's test lists none. */
export function unboundRoutes(
  rules: readonly RouteRule[],
  routes: readonly { readonly method: string; readonly path: string }[],
): string[] {
  return routes
    .filter((r) => areasOfRoute(rules, r.method, r.path) === null)
    .map((r) => `${r.method.toUpperCase()} ${r.path}`);
}

/** Areas of the list that no route serves: usually a page whose routes were forgotten. */
export function areasWithoutRoute(list: AreaList, rules: readonly RouteRule[]): string[] {
  const served = new Set(rules.flatMap(([, , areas]) => areas));
  return list
    .all()
    .map((a) => a.path)
    .filter((path) => !served.has(path));
}

/** Unknown areas named in rules (a typo would lock a route for everyone but full admins). */
export function unknownAreasInRules(list: AreaList, rules: readonly RouteRule[]): string[] {
  const known = new Set([EVERYONE, FULL_ADMIN, ...list.all().map((a) => a.path)]);
  return [...new Set(rules.flatMap(([, , areas]) => areas).filter((a) => !known.has(a)))];
}
