import { useId, type ReactNode } from "react";
import {
  RELOAD_BUTTON_TEXTS_DE,
  RELOAD_BUTTON_TEXTS_EN,
  ReloadControl,
  ReloadError,
  useReload,
  type ReloadButtonTexts,
} from "../parts/ReloadButton.js";

/**
 * InfoTile (after DomusVigil's card for the last check): one piece of information on a dashboard, in
 * the work area and in the Workbench alike, with the time it is from and, at the top right, the short
 * reload button for this tile alone. With `href` the tile leads somewhere; the button lies over the
 * link, not in it.
 */
export interface InfoTileTexts extends ReloadButtonTexts {
  /** The name of the button: "Reload: {title}". Used when `title` is a text. */
  readonly reloadTile: string;
  /** With "{time}". */
  readonly asOf: string;
}

export const INFO_TILE_TEXTS_EN: InfoTileTexts = {
  ...RELOAD_BUTTON_TEXTS_EN,
  reloadTile: "Reload: {title}",
  asOf: "As of {time}",
};

export const INFO_TILE_TEXTS_DE: InfoTileTexts = {
  ...RELOAD_BUTTON_TEXTS_DE,
  reloadTile: "Neu laden: {title}",
  asOf: "Stand: {time}",
};

export interface InfoTileProps {
  readonly title: ReactNode;
  /** The information in large: a number or a short text such as a time. */
  readonly value?: number | string | undefined;
  /** Colour of the value, such as of a traffic light. */
  readonly tone?: "good" | "warn" | "bad" | "info" | undefined;
  /** A quiet line below, such as "3 minutes ago". */
  readonly sub?: ReactNode;
  /** Anything else to show. With `href` nothing to click in it. */
  readonly children?: ReactNode;
  /** When the information was fetched (ISO 8601); shown as "As of 14:32". */
  readonly asOf?: string | undefined;
  /** Writes numbers and times the way the language does. */
  readonly locale?: string | undefined;
  readonly href?: string | undefined;
  /** Fetches this information again; without it there is no button. */
  readonly onReload?: (() => unknown) | undefined;
  /** It is being fetched, also when somebody else started it. */
  readonly busy?: boolean | undefined;
  /** What the button does ("Check the state now"), instead of "Reload: ‹title›". */
  readonly reloadHint?: string | undefined;
  readonly texts?: InfoTileTexts | undefined;
}

/** "14:32" today, "31.12., 14:32" on another day. */
function timeOf(at: string, locale: string | undefined, now = new Date()): string {
  const date = new Date(at);
  if (Number.isNaN(date.getTime())) return at;
  const clock = date.toLocaleTimeString(locale, { hour: "2-digit", minute: "2-digit" });
  if (date.toDateString() === now.toDateString()) return clock;
  return `${date.toLocaleDateString(locale, { day: "2-digit", month: "2-digit" })}, ${clock}`;
}

export function InfoTile({
  title,
  value,
  tone,
  sub,
  children,
  asOf,
  locale,
  href,
  onReload,
  busy,
  reloadHint,
  texts = INFO_TILE_TEXTS_EN,
}: InfoTileProps) {
  const id = useId();
  const { running, error, reload } = useReload(onReload, texts.error);
  const content = (
    <>
      <span className="ba-info-tile__title">{title}</span>
      {value !== undefined && (
        <span className="ba-info-tile__value" data-tone={tone}>
          {typeof value === "number" ? value.toLocaleString(locale) : value}
        </span>
      )}
      {sub && <span className="ba-info-tile__sub">{sub}</span>}
      {children !== undefined && <div className="ba-info-tile__content">{children}</div>}
      {asOf && (
        <span className="ba-info-tile__sub" role={onReload && "status"}>
          {texts.asOf.replace("{time}", () => timeOf(asOf, locale))}
        </span>
      )}
    </>
  );
  return (
    <div className="ba-info-tile" data-reload={onReload ? "" : undefined}>
      {href ? (
        <a className="ba-info-tile__body" href={href}>
          {content}
        </a>
      ) : (
        <div className="ba-info-tile__body">{content}</div>
      )}
      {onReload && (
        <>
          <ReloadControl
            short
            texts={texts}
            hint={
              reloadHint ??
              (typeof title === "string"
                ? texts.reloadTile.replace("{title}", () => title)
                : texts.reload)
            }
            busy={running || busy === true}
            onReload={reload}
            aria-describedby={error ? id : undefined}
          />
          <ReloadError id={id} text={error} />
        </>
      )}
    </div>
  );
}
