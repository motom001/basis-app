import { useRef, useState } from "react";
import { Icon } from "../parts/Icon.js";

/**
 * FavouriteStar (after Ablago's Stern, #623): keeps an entry at hand, for the person alone. The star
 * changes at once and goes back when saving fails. It may stand in a row that is clickable.
 */
export interface FavouriteStarTexts {
  readonly favourite: string;
  readonly add: string;
  readonly remove: string;
}

export const FAVOURITE_STAR_TEXTS_EN: FavouriteStarTexts = {
  favourite: "Favourite: {name}",
  add: "Add to your favourites",
  remove: "Remove from your favourites",
};

export const FAVOURITE_STAR_TEXTS_DE: FavouriteStarTexts = {
  favourite: "Favorit: {name}",
  add: "Zu deinen Favoriten",
  remove: "Aus deinen Favoriten entfernen",
};

export interface FavouriteStarProps {
  /** What is marked, for screen readers. */
  readonly name: string;
  readonly on: boolean;
  /** Saves it. A promise that fails puts the star back; telling why is up to the app. */
  readonly onChange: (on: boolean) => unknown;
  readonly texts?: FavouriteStarTexts;
}

export function FavouriteStar({
  name,
  on,
  onChange,
  texts = FAVOURITE_STAR_TEXTS_EN,
}: FavouriteStarProps) {
  const [wanted, setWanted] = useState<boolean | null>(null);
  const saving = useRef(false);
  const shown = wanted ?? on;
  const save = async () => {
    if (saving.current) return;
    saving.current = true;
    setWanted(!shown);
    try {
      await onChange(!shown);
    } catch {
      // The star goes back below; the app says why.
    } finally {
      saving.current = false;
      setWanted(null);
    }
  };
  return (
    <button
      type="button"
      className="ba-star"
      aria-pressed={shown}
      aria-label={texts.favourite.replace("{name}", () => name)}
      title={shown ? texts.remove : texts.add}
      onClick={(event) => {
        event.preventDefault();
        event.stopPropagation();
        void save();
      }}
    >
      <Icon name="star" />
    </button>
  );
}
