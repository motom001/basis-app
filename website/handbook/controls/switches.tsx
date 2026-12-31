import { useState } from "react";
import { SWITCH_TEXTS_DE, SWITCH_TEXTS_EN, Switch } from "@basis-app/ui";
import type { Say } from "../example.js";

const wait = (ms: number) => new Promise((done) => setTimeout(done, ms));

export default function Services({ say }: { readonly say: Say }) {
  const [backup, setBackup] = useState(true);

  const texts = say(SWITCH_TEXTS_DE, SWITCH_TEXTS_EN);
  return (
    <div className="fields">
      <Switch
        label={say("Nächtliche Sicherung", "Nightly backup")}
        hint={say("Jede Nacht um 3 Uhr.", "Every night at 3 am.")}
        checked={backup}
        onChange={async (on) => {
          await wait(800);
          setBackup(on);
        }}
        texts={texts}
      />
      <Switch
        label={say("Freigabe nach außen", "Sharing with the outside")}
        checked={false}
        onChange={async () => {
          await wait(800);
          throw new Error(
            say("Dafür fehlt noch eine Adresse.", "An address is still missing for this."),
          );
        }}
        texts={texts}
      />
    </div>
  );
}
