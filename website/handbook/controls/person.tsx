import { PERSON_TEXTS_DE, PERSON_TEXTS_EN, Person } from "@basis-app/ui";
import type { Say } from "../example.js";

export default function People({ say }: { readonly say: Say }) {
  const texts = say(PERSON_TEXTS_DE, PERSON_TEXTS_EN);
  const away = say("abwesend bis 4. Januar", "away until 4 January");
  return (
    <>
      <p>
        <Person name="Lena Muster" picture={null} href="#example-person" texts={texts} />
      </p>
      <p>
        <Person name="Noah Beispiel" picture={null} href="#example-person" away={away} />
      </p>
      <p>
        {say("Angelegt von ", "Created by ")}
        <Person name="Mia Muster" href="#example-person" state="deactivated" texts={texts} />
        {say(", geändert von ", ", changed by ")}
        <Person state="deleted" texts={texts} />
        {say(", gesehen von ", ", seen by ")}
        <Person state="hidden" texts={texts} />
      </p>
    </>
  );
}
