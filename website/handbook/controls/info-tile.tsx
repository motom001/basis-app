import { useState } from "react";
import { INFO_TILE_TEXTS_DE, INFO_TILE_TEXTS_EN, InfoTile, Tiles } from "@basis-app/ui";
import type { Say } from "../example.js";

export default function Info({ say }: { readonly say: Say }) {
  const [asOf, setAsOf] = useState<string>();
  const texts = say(INFO_TILE_TEXTS_DE, INFO_TILE_TEXTS_EN);
  const wait = () => new Promise((done) => setTimeout(done, 1500));
  return (
    <Tiles>
      <InfoTile
        title={say("Letzte Abfrage", "Last check")}
        value={say("11 Dienste", "11 services")}
        sub={say("alle antworten", "all of them answer")}
        asOf={asOf}
        locale={say("de", "en")}
        href="#example-info-tile"
        onReload={async () => {
          await wait();
          setAsOf(new Date().toISOString());
        }}
        texts={texts}
      />
      <InfoTile
        title={say("Außentemperatur", "Temperature outside")}
        value="–"
        onReload={async () => {
          await wait();
          throw new Error(say("Der Fühler antwortet nicht.", "The sensor does not answer."));
        }}
        texts={texts}
      />
      <InfoTile
        title={say("Gestört", "Out of order")}
        value={1}
        tone="bad"
        sub={say("jetzt handeln", "act now")}
      />
    </Tiles>
  );
}
