/**
 * Where in the Workbench a person is, and the steps on the phone. From Ablago (motom001/dms), paths
 * shared/src/werkbankansicht.ts (`werkbankEbene`, `handyZurueck`, `handyBereicheWeg`) and
 * web/src/werkbank/rahmen/schmal.ts.
 *
 *   /workbench                     overview
 *   /workbench/<area>[/<id>]       an area; with a middle, `<id>` is the entry chosen on the right
 *   /workbench?areas[=<group>]     on the phone: the areas as a step of their own
 */
import { OVERVIEW, type AreaList } from "./areas.js";

/**
 * Up to this width (px) the Workbench shows the phone steps: by width, not by device. A tablet
 * upright (from 768 px) gets the full Workbench like a computer.
 */
export const PHONE_UP_TO = 767;

export interface WorkbenchLocation {
  readonly area: string;
  readonly id?: string;
  /** The areas as a step of their own (phone). */
  readonly areas: boolean;
  /** Group chosen in that step, from `?areas=<group>`. */
  readonly group: string | null;
}

export type PhoneStep = "areas" | "list" | "page";

/** Reads the path and query; `redirect` is set when an old path moved. */
export function parseLocation(
  list: AreaList,
  pathname: string,
  search = "",
): WorkbenchLocation & { readonly redirect?: string } {
  const query = new URLSearchParams(search);
  const rest = pathname.startsWith(list.base) ? pathname.slice(list.base.length) : pathname;
  const [first, second] = rest.split("/").filter(Boolean).map(decodeURIComponent);
  const area = first ?? OVERVIEW;
  const group = query.get(list.areasQuery);
  const moved = list.movedTo(area);
  const section = list.movedSection(area);
  return {
    area,
    ...(second === undefined ? {} : { id: second }),
    areas: area === OVERVIEW && query.has(list.areasQuery),
    group: group && list.groups.includes(group) ? group : null,
    // The query and the section come along: old links open the same entry as before.
    ...(moved
      ? { redirect: `${list.href(moved, second)}${search}${section ? `#${section}` : ""}` }
      : {}),
  };
}

/**
 * Which step the phone shows: the list (middle) or the page. Without a chosen entry always the list,
 * unless `pageWithoutChoice` (the page has something to do already, like installing from a link).
 */
export function phoneStep(
  list: AreaList,
  where: Pick<WorkbenchLocation, "area" | "id" | "areas">,
  pageWithoutChoice = false,
): PhoneStep {
  if (where.areas) return "areas";
  return !list.hasMiddle(where.area) || where.id !== undefined || pageWithoutChoice
    ? "page"
    : "list";
}

/** The areas as a step of their own: `?areas`, with a group `?areas=<group>` (or the app's `areasQuery`). */
export const phoneAreasHref = (list: AreaList, group?: string) =>
  `${list.base}?${list.areasQuery}${group ? `=${encodeURIComponent(group)}` : ""}`;

export type PhoneBack =
  | { readonly kind: "list"; readonly href: string }
  | { readonly kind: "group"; readonly href: string; readonly group: string }
  | { readonly kind: "areas"; readonly href: string };

/**
 * The way back on the phone, above the content: from an entry to the list of its area, otherwise to
 * the group of the area ("‹ Settings") or, for areas "for on the go" and pages without a group, to
 * the areas. On the overview `null`: there the way leads forward into the areas.
 */
export function phoneBack(list: AreaList, area: string, step: PhoneStep): PhoneBack | null {
  if (step === "page" && list.hasMiddle(area) && area !== OVERVIEW)
    return { kind: "list", href: list.href(area) };
  if (area === OVERVIEW) return null;
  const found = list.get(area);
  if (found && found.onTheGo === undefined)
    return { kind: "group", href: phoneAreasHref(list, found.group), group: found.group };
  return { kind: "areas", href: phoneAreasHref(list) };
}
