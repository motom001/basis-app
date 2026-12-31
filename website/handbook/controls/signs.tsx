import { useState } from "react";
import {
  FAVOURITE_STAR_TEXTS_DE,
  FAVOURITE_STAR_TEXTS_EN,
  FavouriteStar,
  HELP_SIGN_TEXTS_DE,
  HELP_SIGN_TEXTS_EN,
  HelpSign,
  PACKAGE_CHIP_TEXTS_DE,
  PACKAGE_CHIP_TEXTS_EN,
  PackageChip,
} from "@basis-app/ui";
import type { Say } from "../example.js";

export default function Signs({ say }: { readonly say: Say }) {
  const [favourite, setFavourite] = useState(true);
  const chip = say(PACKAGE_CHIP_TEXTS_DE, PACKAGE_CHIP_TEXTS_EN);
  return (
    <>
      <div className="row">
        <strong>{say("Heizplan", "Heating plan")}</strong>
        <PackageChip
          name={say("Heizung", "Heating")}
          version="1.4.0"
          href="#example-signs"
          texts={chip}
        />
        <FavouriteStar
          name={say("Heizplan", "Heating plan")}
          on={favourite}
          onChange={setFavourite}
          texts={say(FAVOURITE_STAR_TEXTS_DE, FAVOURITE_STAR_TEXTS_EN)}
        />
        <HelpSign
          href="#example-signs"
          about={say("Heizplan", "Heating plan")}
          texts={say(HELP_SIGN_TEXTS_DE, HELP_SIGN_TEXTS_EN)}
        />
      </div>
      <div className="row">
        <strong>{say("Räume", "Rooms")}</strong>
        <PackageChip name={say("Demohaus", "Demo house")} builtIn texts={chip} />
      </div>
    </>
  );
}
