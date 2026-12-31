import { useContext, useId, useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { Button } from "@basis-app/ui";
import { phoneBack, phoneAreasHref, type PhoneStep } from "../location.js";
import type { AreaList } from "../areas.js";
import type { Texts } from "../texts/texts.js";
import { WorkbenchContext } from "./frame.js";

/** The small "?" after a title: opens the manual at `href` in a new tab. */
export function HelpLink({
  href,
  title,
  texts,
}: {
  readonly href: string;
  /** What the help is about, for screen readers. */
  readonly title: string;
  readonly texts: Texts;
}) {
  return (
    <a
      className="ba-wb-help"
      href={href}
      target="_blank"
      rel="noreferrer"
      aria-label={texts.t("workbench.head.help", { title })}
    >
      ?
    </a>
  );
}

/**
 * Head of a Workbench page. From Ablago (motom001/dms), path web/src/werkbank/Kopf.tsx: over-line
 * "Workbench", the title with its help link right after it, then the lead. On the phone the lead is
 * one line with "More", so it does not push the content out of sight. `section` makes a section
 * title with an anchor instead (an area that moved onto another page keeps its old links).
 *
 * The help link, a small "?" that opens the manual in a new tab: `help` as given; else `manual`, a
 * page of the admin manual ("connections/#trusted"); else, for a page head inside the Workbench,
 * the page of the open area (its `help`). Without a manual there is no "?".
 */
export function PageHead({
  title,
  help: given,
  over,
  section,
  id,
  narrow = false,
  texts,
  children,
  manual,
}: {
  readonly title: ReactNode;
  /** Link to the area's page in the manual (#53); `false` shows no "?". */
  readonly help?: string | false;
  /** A page of the admin manual for this head, e.g. "connections/#trusted". */
  readonly manual?: string;
  readonly over?: ReactNode;
  readonly section?: boolean;
  readonly id?: string;
  readonly narrow?: boolean;
  readonly texts: Texts;
  readonly children?: ReactNode;
}) {
  const workbench = useContext(WorkbenchContext);
  const help =
    given === false
      ? undefined
      : (given ??
        (manual !== undefined
          ? workbench?.manualHref?.(manual)
          : section || workbench?.area === undefined
            ? undefined
            : workbench.helpHref(workbench.area)));
  const withHelp = (
    <>
      {title}
      {help && (
        <>
          {" "}
          <HelpLink href={help} title={typeof title === "string" ? title : ""} texts={texts} />
        </>
      )}
    </>
  );
  if (section)
    return (
      <div className="ba-wb-section-head" id={id}>
        <h2>{withHelp}</h2>
        {children}
      </div>
    );
  return (
    <header className="ba-head ba-wb-head" id={id}>
      <p className="ba-head__over">{over ?? texts.t("workbench.name")}</p>
      <h1>{withHelp}</h1>
      {children && (
        <Lead narrow={narrow} texts={texts}>
          {children}
        </Lead>
      )}
    </header>
  );
}

/** The lead: on the phone one line, "More" opens the whole text (only when it is longer). */
function Lead({
  narrow,
  texts,
  children,
}: {
  readonly narrow: boolean;
  readonly texts: Texts;
  readonly children: ReactNode;
}) {
  const [open, setOpen] = useState(false);
  const [long, setLong] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  const id = useId();
  useLayoutEffect(() => {
    const element = ref.current;
    if (!narrow || open || !element) return;
    const measure = () => {
      const first = element.firstElementChild;
      setLong(
        element.childElementCount > 1 ||
          (!!first && first.scrollHeight > first.clientHeight + 1) ||
          element.scrollHeight > element.clientHeight + 1,
      );
    };
    measure();
    if (typeof ResizeObserver !== "function") return;
    const observer = new ResizeObserver(measure);
    observer.observe(element);
    return () => {
      observer.disconnect();
    };
  }, [narrow, open, children]);
  if (!narrow) return <div className="ba-head__lead">{children}</div>;
  return (
    <div className="ba-wb-lead" data-open={open || undefined}>
      <div ref={ref} id={id} className="ba-head__lead ba-wb-lead__text">
        {children}
      </div>
      {(long || open) && (
        <Button
          small
          kind="link"
          aria-expanded={open}
          aria-controls={id}
          onClick={() => {
            setOpen(!open);
          }}
        >
          {open ? texts.t("workbench.head.less") : texts.t("workbench.head.more")}
        </Button>
      )}
    </div>
  );
}

/**
 * The line above the content on the phone (from Ablago's rahmen/handykopf.tsx): on a page the way
 * back ("‹ Settings", "‹ Areas" or "‹ To the list"), on the overview the way forward into the areas.
 * Building pages get a quiet "Easier on a computer or tablet."
 */
export function PhoneHead({
  areas,
  texts,
  area,
  step,
}: {
  readonly areas: AreaList;
  readonly texts: Texts;
  readonly area: string;
  readonly step: PhoneStep;
}) {
  const back = phoneBack(areas, area, step);
  if (!back)
    return (
      <div className="ba-wb-phonehead ba-wb-phonehead--forward">
        <a href={phoneAreasHref(areas)}>
          {texts.t("workbench.phone.areas")} <span aria-hidden="true">›</span>
        </a>
      </div>
    );
  const label =
    back.kind === "list"
      ? texts.t("workbench.phone.to-list")
      : back.kind === "group"
        ? areas.groupName(back.group, texts)
        : texts.t("workbench.phone.areas");
  return (
    <div className="ba-wb-phonehead">
      <a href={back.href}>
        <span aria-hidden="true">‹</span> {label}
      </a>
      {areas.get(area)?.easierOnDesk && (
        <p className="ba-wb-phonehead__hint">{texts.t("workbench.phone.easier-here")}</p>
      )}
    </div>
  );
}
