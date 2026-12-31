import type { ReactNode } from "react";
import {
  Icon,
  SideNav,
  type SideNavGroup,
  type SideNavItem,
  type SideNavSearch,
} from "@basis-app/ui";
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
  /** A short word in place of the number, e.g. "off", "missing" or "!". */
  readonly text?: string;
  /** What the notice says, e.g. "Backup failed or too old". */
  readonly title?: string;
}

/** A job started in an area that is over: "done" or "failed", until someone opens the area. */
export type JobMark = "done" | "failed";

/** Shown in the navigation: yes, no, or hidden but shown for a while (muted). */
export type Shown = boolean | "muted";

/** What stands below an area in the navigation, such as the packages below "Connections". */
export type NavigationParts = NonNullable<SideNavItem["children"]>;

const readFolded = (key: string): string[] | null => {
  try {
    const kept: unknown = JSON.parse(localStorage.getItem(key) ?? "null");
    return Array.isArray(kept) ? kept.filter((x) => typeof x === "string") : null;
  } catch {
    return null;
  }
};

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
  /** On the phone the groups as tabs under "All areas" instead of one below the other. */
  readonly phoneGroups?: "list" | "tabs" | undefined;
  /** The group open on the phone, from `?areas=<group>`. */
  readonly group?: string | null | undefined;
  /** Jobs that are over, by the area they were started in. */
  readonly jobs?: Readonly<Record<string, JobMark>> | undefined;
  /** Entries below an area, by its path; they fold away. */
  readonly parts?: Readonly<Record<string, NavigationParts>> | undefined;
  /** Where the browser keeps which parts are folded; without it they start as usual every time. */
  readonly foldedKey?: string | undefined;
  /** The app's own search in place of the one over the names of the areas. */
  readonly search?: SideNavSearch | undefined;
  /** The app's own icon of an area (the overview too) in place of the family's icon set. */
  readonly areaIcon?: ((path: string) => ReactNode) | undefined;
  /** Above the search, e.g. where one is and the way back to the app. */
  readonly head?: ReactNode;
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
  phoneGroups = "list",
  jobs = {},
  parts = {},
  areaIcon,
}: NavigationProps): SideNavGroup[] {
  const item = (path: string): SideNavItem => {
    const notice = notices[path];
    const count = counts[path];
    const job = jobs[path];
    const also = texts.has(areaKey(path, "also")) ? texts.t(areaKey(path, "also")).split("|") : [];
    const below = parts[path] ?? [];
    const when = path === OVERVIEW ? "" : areas.when(path, texts);
    const icon = path === OVERVIEW ? OVERVIEW_ICON : areas.get(path)?.icon;
    return {
      id: path,
      ...(areaIcon ? { icon: areaIcon(path) } : icon ? { icon: <Icon name={icon} /> } : {}),
      label: path === OVERVIEW ? areas.name(path, texts) : areas.shortName(path, texts),
      href: areas.href(path),
      anchor: `workbench.area:${path}`,
      ...(below.length > 0 ? { children: below } : {}),
      keywords: [areas.name(path, texts), when, ...also].filter(Boolean),
      ...(notice && notice.count > 0
        ? {
            count: notice.text ?? notice.count,
            countKind: "warning" as const,
            countLabel: notice.title
              ? `${notice.text ?? String(notice.count)} – ${notice.title}`
              : (notice.text ?? texts.t("workbench.count.notice", { count: notice.count })),
            ...(notice.title ? { countTitle: notice.title } : {}),
          }
        : shownCount(path, count, texts)),
      ...(job
        ? {
            tag: {
              label: texts.t(`workbench.job.${job}`),
              tone: job === "done" ? ("good" as const) : ("warn" as const),
              title: texts.t(`workbench.job.${job}.title`),
            },
          }
        : {}),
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
    const noticed = (notices[path]?.count ?? 0) > 0;
    const anyway = show === "muted" || path === current || noticed;
    return anyway
      ? {
          ...base,
          muted: true,
          title: texts.t(noticed ? "workbench.nav.hidden-notice" : "workbench.nav.hidden"),
        }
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
          ...(phoneGroups === "tabs" ? { tab: g } : {}),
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
  const { areas, texts, loading, note, foot, phone, phoneGroups, group, head, search } = props;
  // The phone has less room: there the parts start folded, and it keeps its own choice.
  const key = props.foldedKey && `${props.foldedKey}${phone ? ":phone" : ""}`;
  const folded = (key && readFolded(key)) || (phone ? areas.all().map((a) => a.path) : []);
  return (
    <div className="ba-wb-nav" aria-busy={loading || undefined}>
      {phone && <h1 className="ba-wb-nav__title">{texts.t("workbench.nav.label")}</h1>}
      <SideNav
        key={phone ? "phone" : "wide"}
        closed={folded}
        onFold={(closed) => {
          try {
            if (key) localStorage.setItem(key, JSON.stringify(closed));
          } catch {
            // Without storage the choice lasts until the page is left.
          }
        }}
        groups={navigationGroups(props)}
        current={props.current}
        locale={texts.language}
        texts={{
          label: texts.t("workbench.nav.label"),
          search: texts.t("workbench.search.placeholder"),
          ...(texts.has("workbench.search.label")
            ? { searchLabel: texts.t("workbench.search.label") }
            : {}),
          nothing: texts.t("workbench.search.nothing"),
          parts: texts.t("workbench.nav.parts"),
          clearSearch: texts.t("workbench.search.clear"),
        }}
        head={head}
        search={search}
        tabs={
          phone && phoneGroups === "tabs"
            ? {
                title: texts.t("workbench.phone.all-areas"),
                ...(texts.has("workbench.phone.all-areas.hint")
                  ? { hint: texts.t("workbench.phone.all-areas.hint") }
                  : {}),
                open: group ?? null,
                warnings: texts.t("workbench.phone.with-notice"),
              }
            : undefined
        }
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
