import { useMemo, useSyncExternalStore, type ReactNode } from "react";
import {
  ConfirmIdentity,
  IDENTITY_TEXTS_DE,
  IDENTITY_TEXTS_EN,
  THREE_COLUMNS_TEXTS_DE,
  THREE_COLUMNS_TEXTS_EN,
  ThreeColumns,
  type ConfirmIdentityProps,
  type SideNavSearch,
  type ThreeColumnsProps,
  QUESTION_TEXTS_DE,
  QUESTION_TEXTS_EN,
  Questions,
} from "@basis-app/ui";
import { CUSTOMISE, OVERVIEW, type AreaList } from "../areas.js";
import { PHONE_UP_TO, phoneStep, type WorkbenchLocation } from "../location.js";
import type { NavigationOrder } from "../customise.js";
import type { Texts } from "../texts/texts.js";
import { WorkbenchContext, type FrameState } from "./frame.js";
import { useNarrow } from "./narrow.js";
import {
  Navigation,
  type JobMark,
  type NavigationParts,
  type Notice,
  type Shown,
} from "./Navigation.js";
import { PhoneHead } from "./PageHead.js";
import { WorkbenchFoot } from "./Foot.js";
import { manualHref } from "../help.js";
import { SignInProtectionPage } from "../users/SignInProtectionPage.js";
import { SIGN_IN_PROTECTION_AREA } from "../users/users.js";

/**
 * The Workbench frame. From Ablago (motom001/dms), path web/src/werkbank/Werkbank.tsx, on the
 * `ThreeColumns` and `SideNav` of `@basis-app/ui`:
 *
 *   areas  →  entries of the area (middle)  →  editing (right)
 *
 * An area with a list (`middle`) has three columns; every other area two: the areas on the left,
 * the whole page on the right. The navigation and the pages only show what the person may manage;
 * the server checks the same per route (`@basis-app/workbench/server`).
 *
 * Up to 767 px one column at a time, step by step like the settings of a phone: the areas
 * (`?areas`), then the list or the page with only the way back above it.
 */
export interface AreaContent {
  /** The list in the middle (areas with `middle`, and the overview). */
  readonly list?: ReactNode;
  /** The page on the right; without it "Pick an item in the list." */
  readonly page?: ReactNode;
  /** The page has something to do already without a chosen entry (phone shows it, not the list). */
  readonly pageWithoutChoice?: boolean;
}

export interface WorkbenchProps {
  readonly areas: AreaList;
  readonly texts: Texts;
  readonly location: WorkbenchLocation;
  /** Rights and counts, usually `useFrame(fetchFrame())`. */
  readonly frame: FrameState;
  /**
   * What an area shows; `null` for an area the app does not know. "Sign-in protection", which comes along with
   * "users", then shows its standard page (#719).
   */
  readonly content: (area: string, id: string | undefined) => AreaContent | null;
  /** Yellow notices beside areas (overview, #51). */
  readonly notices?: Readonly<Record<string, Notice>>;
  /** Does an area show in the navigation (#52)? Default all. */
  readonly shown?: (path: string) => Shown;
  /** An own order of groups and areas, from `useView().order` (#495). */
  readonly order?: NavigationOrder | undefined;
  /** Jobs that are over, by the area they were started in; the app clears them on opening it. */
  readonly jobs?: Readonly<Record<string, JobMark>> | undefined;
  /** Entries below an area in the navigation, by its path, e.g. `connectionParts`; they fold away. */
  readonly parts?: Readonly<Record<string, NavigationParts>> | undefined;
  /** The app's own search in the navigation, e.g. over every setting (`SideNavSearch`). */
  readonly search?: SideNavSearch | undefined;
  /** On the phone the groups as tabs under "All areas"; default one below the other. */
  readonly phoneGroups?: "list" | "tabs" | undefined;
  /** Above the search in the navigation, e.g. where one is and the way back to the app. */
  readonly navHead?: ReactNode;
  /** Below the areas, e.g. "Show 27 hidden areas" and "Customise Workbench" (#52). */
  readonly navNote?: ReactNode;
  /** At the foot of the areas; default "Support the project" and the manual from the frame (#53). */
  readonly navFoot?: ReactNode;
  /** Widths of the columns are kept per person and device. */
  readonly person?: string;
  readonly storagePrefix?: string;
  /** Other usual widths, or the areas folded at first, e.g. on a tablet held upright (`ThreeColumns`). */
  readonly usualColumns?: ThreeColumnsProps["usual"];
  /** Where signing in again in a window asks, when the server's pages lie under a path. */
  readonly identity?: Pick<ConfirmIdentityProps, "signInPath" | "passkeys"> | undefined;
}

/** Areas that come along by themselves and need no content from the app. */
const standardContent = (area: string, texts: Texts, narrow: boolean): AreaContent | null =>
  area === SIGN_IN_PROTECTION_AREA.path
    ? { page: <SignInProtectionPage texts={texts} narrow={narrow} /> }
    : null;

export function Workbench({
  areas,
  texts,
  location,
  frame,
  content,
  notices,
  shown,
  order,
  jobs,
  parts,
  search,
  phoneGroups,
  navHead,
  navNote,
  navFoot,
  person,
  storagePrefix,
  usualColumns,
  identity,
}: WorkbenchProps) {
  // Packages add and remove areas at run time: the frame follows.
  useSyncExternalStore(areas.subscribe, areas.version, areas.version);
  const narrow = useNarrow(PHONE_UP_TO);
  const { area, id } = location;
  const loading = frame.managed === undefined;
  // `null` = full admin rights; nothing yet while loading.
  const managed = frame.managed === undefined ? [] : frame.managed;
  const known = area === OVERVIEW || area === CUSTOMISE || areas.get(area) !== undefined;
  const allowed = !loading && areas.mayOpen(managed, area);
  const found =
    known && allowed ? (content(area, id) ?? standardContent(area, texts, narrow)) : null;
  const step = phoneStep(areas, location, found?.pageWithoutChoice === true);
  const middle = areas.hasMiddle(area);

  const message = (text: string) => (
    <div className="ba-wb-empty">
      <p>{text}</p>
    </div>
  );
  let list: ReactNode = found?.list ?? null;
  let page: ReactNode = found?.page ?? message(texts.t("workbench.page.pick"));
  if (!known) {
    list = null;
    page = message(texts.t("workbench.page.unknown"));
  } else if (!loading && !allowed) {
    // Without the right to the area: neither list nor page, not even through an old link.
    list = null;
    page = message(texts.t("workbench.page.no-right"));
  }

  const context = useMemo(
    () => ({
      areas,
      texts,
      narrow,
      area,
      helpHref: (path: string) => {
        const page = path === OVERVIEW ? "" : areas.get(path)?.help;
        return page === undefined
          ? undefined
          : (manualHref(frame.help, page, texts.language) ?? undefined);
      },
      manualHref: (page: string) => manualHref(frame.help, page, texts.language) ?? undefined,
      setCount: frame.setCount,
      reloadCounts: frame.reload,
    }),
    [areas, area, texts, narrow, frame.help, frame.setCount, frame.reload],
  );
  const columnTexts = texts.language.startsWith("de")
    ? THREE_COLUMNS_TEXTS_DE
    : THREE_COLUMNS_TEXTS_EN;
  const phoneHead = narrow && !location.areas;

  return (
    <WorkbenchContext.Provider value={context}>
      <div className="ba-wb" data-step={narrow ? step : undefined}>
        <ThreeColumns
          place="workbench"
          {...(person === undefined ? {} : { person })}
          {...(storagePrefix === undefined ? {} : { storagePrefix })}
          {...(usualColumns ? { usual: usualColumns } : {})}
          open={id}
          middle={middle}
          right={area !== OVERVIEW}
          narrowUpTo={PHONE_UP_TO}
          texts={{
            ...columnTexts,
            left: texts.t("workbench.nav.label"),
            right: texts.t("workbench.columns.editing"),
          }}
        >
          <aside
            className="ba-wb-left"
            aria-label={texts.t("workbench.nav.label")}
            data-anchor="workbench.navigation"
          >
            <Navigation
              areas={areas}
              texts={texts}
              current={area}
              managed={managed}
              counts={frame.counts}
              {...(notices ? { notices } : {})}
              {...(shown ? { shown } : {})}
              order={order}
              loading={loading}
              phone={narrow}
              phoneGroups={phoneGroups}
              group={location.group}
              jobs={jobs}
              parts={parts}
              foldedKey={`${storagePrefix ?? "basis-app"}:nav-folded:${person ?? ""}`}
              search={search}
              head={navHead}
              note={navNote}
              foot={
                navFoot === undefined ? <WorkbenchFoot help={frame.help} texts={texts} /> : navFoot
              }
            />
          </aside>
          <section
            className="ba-wb-middle"
            aria-label={texts.t("workbench.columns.items")}
            data-anchor="workbench.middle"
          >
            {phoneHead && step === "list" && (
              <PhoneHead areas={areas} texts={texts} area={area} step="list" />
            )}
            {list}
          </section>
          <section className="ba-wb-right" aria-label={texts.t("workbench.columns.editing")}>
            {phoneHead && step === "page" && (
              <PhoneHead areas={areas} texts={texts} area={area} step="page" />
            )}
            {page}
          </section>
        </ThreeColumns>
      </div>
      <Questions texts={texts.language.startsWith("de") ? QUESTION_TEXTS_DE : QUESTION_TEXTS_EN} />
      <ConfirmIdentity
        {...identity}
        texts={texts.language.startsWith("de") ? IDENTITY_TEXTS_DE : IDENTITY_TEXTS_EN}
      />
    </WorkbenchContext.Provider>
  );
}
