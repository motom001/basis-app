import { Avatar } from "../parts/Avatar.js";
import { Tag } from "../parts/Tag.js";

/**
 * Person (after Ablago's Person, #623): a name wherever a person is mentioned, always with what one
 * has to know about them. Being crossed out is not read aloud, so the state stands there in words
 * for screen readers too.
 */
export interface PersonTexts {
  readonly deactivated: string;
  readonly deleted: string;
  readonly deletedPerson: string;
  readonly hidden: string;
  readonly hiddenWhy: string;
}

export const PERSON_TEXTS_EN: PersonTexts = {
  deactivated: "deactivated",
  deleted: "deleted",
  deletedPerson: "Deleted person",
  hidden: "Hidden person",
  hiddenWhy: "You may not see who this is.",
};

export const PERSON_TEXTS_DE: PersonTexts = {
  deactivated: "deaktiviert",
  deleted: "gelöscht",
  deletedPerson: "Gelöschte Person",
  hidden: "Verborgene Person",
  hiddenWhy: "Du darfst nicht sehen, wer das ist.",
};

export interface PersonProps {
  /** Without a name only `state` says who it was. */
  readonly name?: string | undefined;
  /** Keeps the colour of the initials when the name changes. */
  readonly id?: string | undefined;
  /** Address of the picture; `null` shows the initials, left out there is only the name. */
  readonly picture?: string | null | undefined;
  /** The page of the person. */
  readonly href?: string | undefined;
  /**
   * `deactivated` may not sign in any more, `deleted` has no page any more, `hidden` may not be
   * seen by the one who looks: then neither name, picture nor link is written into the page.
   */
  readonly state?: "active" | "deactivated" | "deleted" | "hidden";
  /** Away for a while, in words: "away until 4 January". */
  readonly away?: string | undefined;
  readonly texts?: PersonTexts;
}

export function Person({
  name,
  id,
  picture,
  href,
  state = "active",
  away,
  texts = PERSON_TEXTS_EN,
}: PersonProps) {
  if (state === "hidden" || !name) {
    const hidden = state !== "deleted";
    return (
      <span
        className="ba-person ba-person--quiet"
        title={state === "hidden" ? texts.hiddenWhy : undefined}
      >
        {hidden ? texts.hidden : texts.deletedPerson}
      </span>
    );
  }
  const left = state === "active" ? undefined : texts[state];
  const inside = (
    <>
      {picture !== undefined && <Avatar name={name} picture={picture} id={id} />}
      <span className="ba-person__name">{name}</span>
      {left && <span className="ba-sr"> ({left})</span>}
    </>
  );
  const className = left ? `ba-person ba-person--${state}` : "ba-person";
  return (
    <>
      {href && state !== "deleted" ? (
        <a className={className} href={href} title={left}>
          {inside}
        </a>
      ) : (
        <span className={className} title={left}>
          {inside}
        </span>
      )}
      {away && state === "active" && (
        <>
          {" "}
          <Tag small>{away}</Tag>
        </>
      )}
    </>
  );
}
