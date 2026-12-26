import type { ReactNode } from "react";
import { Icon, SideNav, type SideNavGroup, type SideNavItem } from "@basis-app/ui";
import { areaKey, OVERVIEW, OVERVIEW_ICON, type AreaList } from "../areas.js";
import type { NavigationOrder } from "../customise.js";
import type { Texts } from "../texts/texts.js";
import type { CountValue } from "../server/counts.js";

/**
 * The navigation of the Workbench on the left. From Ablago (motom001/dms), paths
 * web/src/werkbank/uebersicht/WerkbankNavigation.tsx and uebersicht/HandyBereiche.tsx, now on the
 * `SideNav` of `@basis-app/ui`: the overview on top, then the groups with their areas, a count
 * beside each area (grey amounts, bold things to do, a dot for something new, yellow notices), a
 * search over names, "when" and former names.
 *
 * Each area and group shows its icon (#415) in front of the name; a hidden area shown anyway is
 * muted (italics) and says so in its tooltip.
 *
 * On the phone the areas are a step of their own: the areas "for on the go" first, below "All
 * areas" by group. Each area stands exactly once.
 */
export interface Notice {
  readonly count: number;
  /** What the notice says, e.g. "Backup failed or too old". */
  readonly title?: string;
}

/** Shown in the navigation: yes, no, or hidden but shown for a while (muted). */
export type Shown = boolean | "muted";

export interface NavigationProps {
  readonly areas: AreaList;
  readonly texts: Texts;
  readonly current: string;
  /** Areas the person may open (rights); `null` = all. */
  readonly managed: readonly string[] | null;
  readonly counts?: Readonly<Record<string, CountValue | null>>;
  readonly notices?: Readonly<Record<string, Notice>>;
  /**
   * Does an area show in the navigation (level and own choice, #52)? `"muted"`: hidden, but shown
   * for a while ("Show hidden"). The open one and those with a notice always show.
   */
  readonly shown?: (path: string) => Shown;
  /** An own order of groups and areas (`useView().order`, #495); without it the app's own. */
  readonly order?: NavigationOrder | undefined;
  /** Only the overview while rights and levels are still loading, so the list does not jump. */
  readonly loading?: boolean;
  /** On the phone: areas "for on the go" first. */
  readonly phone?: boolean;
  readonly note?: ReactNode;
  readonly foot?: ReactNode;
}

/** An amount (grey), things to do (bold) or a dot for something new; nothing for `null`. */
function shownCount(
  path: string,
  count: CountValue | null | undefined,
  texts: Texts,
): Pick<SideNavItem, "count" | "countKind" | "countLabel"> {
  if (typeof count === "number")
    return { count, countLabel: texts.t("workbench.count.amount", { count }) };
  if (!count) return {};
  if ("todo" in count)
    return count.todo > 0
      ? {
          count: count.todo,
          countKind: "waiting",
          countLabel: texts.t("workbench.count.todo", { count: count.todo }),
        }
      : {};
  const hint = areaKey(path, "hint");
  return {
    count: 1,
    countKind: "dot",
    countLabel: texts.has(hint) ? texts.t(hint) : texts.t("workbench.count.hint"),
  };
}

export function navigationGroups({
  areas,
  texts,
  current,
  managed,
  counts = {},
  notices = {},
  shown = () => true as Shown,
  order,
  loading = false,
  phone = false,
}: NavigationProps): SideNavGroup[] {
  const item = (path: string): SideNavItem => {
    const notice = notices[path];
    const count = counts[path];
    const also = texts.has(areaKey(path, "also")) ? texts.t(areaKey(path, "also")).split("|") : [];
    const when = path === OVERVIEW ? "" : areas.when(path, texts);
    const icon = path === OVERVIEW ? OVERVIEW_ICON : areas.get(path)?.icon;
    return {
      id: path,
      ...(icon ? { icon: <Icon name={icon} /> } : {}),
      label: path === OVERVIEW ? areas.name(path, texts) : areas.shortName(path, texts),
      href: areas.href(path),
      keywords: [areas.name(path, texts), when, ...also].filter(Boolean),
      ...(notice && notice.count > 0
        ? {
            count: notice.count,
            countKind: "warning" as const,
            countLabel: notice.title
              ? `${String(notice.count)} – ${notice.title}`
              : texts.t("workbench.count.notice", { count: notice.count }),
          }
        : shownCount(path, count, texts)),
    };
  };
  // Hidden areas stay in the list for the search only (hiding is navigation only); the open one and
  // those with a notice show anyway, muted.
  const visible = loading
    ? []
    : areas.all().filter((a) => !a.searchOnly && areas.mayOpen(managed, a.path));
  const groups = order?.groups ?? areas.groups;
  const inGroup = (
    group: string,
    from: readonly { readonly path: string; readonly group: string }[],
  ) => {
    const wished = order?.areas[group];
    const found = from.filter((a) => a.group === group).map((a) => a.path);
    if (!wished) return found;
    // An area added while the page is open is not in the order yet: at the end.
    return [
      ...wished.filter((path) => found.includes(path)),
      ...found.filter((path) => !wished.includes(path)),
    ];
  };
  const entry = (path: string): SideNavItem => {
    const base = item(path);
    const show = shown(path);
    if (show === true) return base;
    const anyway = show === "muted" || path === current || (notices[path]?.count ?? 0) > 0;
    return anyway
      ? { ...base, muted: true, title: texts.t("workbench.nav.hidden") }
      : { ...base, searchOnly: true };
  };
  const top: SideNavGroup = { items: [item(OVERVIEW)] };
  const groupIcon = (g: string) => {
    const name = areas.groupIcon(g);
    return name ? { icon: <Icon name={name} /> } : {};
  };
  if (phone) {
    const first = areas
      .onTheGo()
      .filter((p) => p !== OVERVIEW && visible.some((a) => a.path === p));
    const rest = visible.filter((a) => !first.includes(a.path));
    return [
      { title: texts.t("workbench.phone.on-the-go"), items: [item(OVERVIEW), ...first.map(entry)] },
      ...groups
        .map((g) => ({
          title: areas.groupName(g, texts),
          ...groupIcon(g),
          items: inGroup(g, rest).map(entry),
        }))
        .filter((g) => g.items.length > 0),
    ];
  }
  return [
    top,
    ...groups
      .map((g) => ({
        title: areas.groupName(g, texts),
        ...groupIcon(g),
        items: inGroup(g, visible).map(entry),
      }))
      .filter((g) => g.items.length > 0),
  ];
}

export function Navigation(props: NavigationProps) {
  const { texts, loading, note, foot, phone } = props;
  return (
    <div className="ba-wb-nav" aria-busy={loading || undefined}>
      {phone && <h1 className="ba-wb-nav__title">{texts.t("workbench.nav.label")}</h1>}
      <SideNav
        groups={navigationGroups(props)}
        current={props.current}
        locale={texts.language}
        texts={{
          label: texts.t("workbench.nav.label"),
          search: texts.t("workbench.search.placeholder"),
          nothing: texts.t("workbench.search.nothing"),
          clearSearch: texts.t("workbench.search.clear"),
        }}
        note={
          loading || note ? (
            <>
              {loading && <p className="ba-wb-nav__loading">{texts.t("workbench.nav.loading")}</p>}
              {note}
            </>
          ) : undefined
        }
        foot={foot}
      />
    </div>
  );
}
