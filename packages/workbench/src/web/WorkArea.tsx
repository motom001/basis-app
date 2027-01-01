import type { ReactNode } from "react";
import {
  THREE_COLUMNS_TEXTS_DE,
  THREE_COLUMNS_TEXTS_EN,
  ThreeColumns,
  type ThreeColumnsProps,
} from "@basis-app/ui";
import { safeLink } from "../help.js";
import { PHONE_UP_TO } from "../location.js";
import type { Texts } from "../texts/texts.js";
import { SupportLink } from "./Foot.js";
import { useNarrow } from "./narrow.js";

/**
 * The work area (#575): where people work every day, next to the Workbench where the app is run. The app
 * names it as it fits (Ablago's Ablage, a dashboard, rooms …). After Ablago's Ablage, on `ThreeColumns`:
 *
 *   views  →  list  →  the chosen item
 *
 * It has three columns or two, never one: leave out `views` or `list`, not both. On a phone (up to 767 px)
 * one step at a time: views and list, then the chosen item with the way back above it.
 *
 * "Support the project" stands at the bottom left, on a phone below the list.
 */
interface WorkAreaBase {
  /** What the app calls it, such as "Rooms". */
  readonly name: string;
  readonly texts: Texts;
  /** The chosen item, or what to do without one. */
  readonly page: ReactNode;
  /** Id of what is open on the right; a phone then shows it instead of the list. */
  readonly open?: string | undefined;
  /** Address of the list without a chosen item, for the way back on a phone. */
  readonly home: string;
  /** Widths of the columns are kept per place, person and device; default "work". */
  readonly place?: string;
  readonly person?: string;
  readonly storagePrefix?: string;
  readonly usualColumns?: ThreeColumnsProps["usual"];
  /** Where "Support the project" leads, the same address as `sponsorUrl` of the server; without it no link. */
  readonly support?: string | undefined;
}

export type WorkAreaProps = WorkAreaBase &
  (
    | { readonly views: ReactNode; readonly list?: ReactNode }
    | { readonly views?: undefined; readonly list: ReactNode }
  );

/** Without views the list stands on the left and needs more room than they do. */
const LIST_LEFT = { left: 340 };

export function WorkArea({
  name,
  texts,
  views,
  list,
  page,
  open,
  home,
  place = "work",
  person,
  storagePrefix,
  usualColumns,
  support,
}: WorkAreaProps) {
  const narrow = useNarrow(PHONE_UP_TO);
  const words = texts.language.startsWith("de") ? THREE_COLUMNS_TEXTS_DE : THREE_COLUMNS_TEXTS_EN;
  const three = views !== undefined && list !== undefined;
  const usual = usualColumns ?? (views === undefined ? () => LIST_LEFT : undefined);
  const foot = safeLink(support) && (
    <div className="ba-wb-foot ba-work__foot">
      <SupportLink href={support} texts={texts} />
    </div>
  );
  // On a phone views and list stand below each other: the foot belongs under the last of them.
  const last = narrow && three ? "list" : views === undefined ? "list" : "views";
  const column = (label: string, side: string, content: ReactNode) => (
    <section className={`ba-work__${side}`} aria-label={label}>
      {content}
      {side === last && foot}
    </section>
  );
  return (
    <div
      className="ba-work"
      data-step={narrow ? (open === undefined ? "list" : "page") : undefined}
    >
      <ThreeColumns
        place={place}
        {...(person === undefined ? {} : { person })}
        {...(storagePrefix === undefined ? {} : { storagePrefix })}
        {...(usual ? { usual } : {})}
        open={open}
        middle={three}
        narrowUpTo={PHONE_UP_TO}
        texts={{ ...words, left: views === undefined ? name : words.left }}
      >
        {views === undefined ? column(name, "list", list) : column(words.left, "views", views)}
        {three ? column(name, "list", list) : null}
        <section className="ba-work__page" aria-label={words.right}>
          {narrow && open !== undefined && (
            <p className="ba-wb-phonehead">
              <a href={home}>‹ {name}</a>
            </p>
          )}
          {page}
        </section>
      </ThreeColumns>
    </div>
  );
}
