import { useState } from "react";
import {
  Button,
  ButtonRow,
  QUESTION_TEXTS_DE,
  QUESTION_TEXTS_EN,
  Questions,
  ask,
  askReason,
} from "@basis-app/ui";
import type { Say } from "../example.js";

export default function Ask({ say }: { readonly say: Say }) {
  const [answer, setAnswer] = useState("");
  async function restart() {
    const yes = await ask({
      title: say("Jetzt neu starten?", "Restart now?"),
      text: say("Das dauert etwa eine Minute.", "This takes about a minute."),
      yes: say("Neu starten", "Restart"),
    });
    setAnswer(yes ? say("Startet neu.", "Restarting.") : say("Läuft weiter.", "Keeps running."));
  }
  async function remove() {
    const why = await askReason({
      title: say("Raum „Küche“ löschen?", "Delete the room “Kitchen”?"),
      text: say("Der Grund steht danach im Protokoll.", "The reason is kept in the log."),
      yes: say("Raum löschen", "Delete room"),
      danger: true,
      reasons: [
        { id: "unused", label: say("Nicht mehr gebraucht", "Not needed any more") },
        { id: "mistake", label: say("Versehentlich angelegt", "Created by mistake") },
      ],
    });
    setAnswer(why ? say("Gelöscht.", "Deleted.") : say("Nichts gelöscht.", "Nothing deleted."));
  }
  return (
    <>
      <ButtonRow>
        <Button onClick={() => void restart()}>{say("Neu starten", "Restart")}</Button>
        <Button kind="danger" onClick={() => void remove()}>
          {say("Raum löschen", "Delete room")}
        </Button>
        <span role="status">{answer}</span>
      </ButtonRow>
      <Questions texts={say(QUESTION_TEXTS_DE, QUESTION_TEXTS_EN)} />
    </>
  );
}
