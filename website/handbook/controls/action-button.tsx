import {
  ACTION_BUTTON_TEXTS_DE,
  ACTION_BUTTON_TEXTS_EN,
  ActionButton,
  ButtonRow,
} from "@basis-app/ui";
import type { Say } from "../example.js";

const wait = (ms: number) => new Promise((done) => setTimeout(done, ms));

export default function ActionButtons({ say }: { readonly say: Say }) {
  const texts = say(ACTION_BUTTON_TEXTS_DE, ACTION_BUTTON_TEXTS_EN);
  return (
    <ButtonRow>
      <ActionButton
        kind="primary"
        texts={texts}
        onClick={async () => {
          await wait(1200);
          return { tone: "good", text: say("Alle 12 Geräte antworten.", "All 12 devices answer.") };
        }}
      >
        {say("Geräte prüfen", "Check devices")}
      </ActionButton>
      <ActionButton
        texts={texts}
        onClick={async () => {
          await wait(1200);
          throw new Error(say("Die Heizung antwortet nicht.", "The heating does not answer."));
        }}
      >
        {say("Heizung verbinden", "Connect heating")}
      </ActionButton>
      <ActionButton
        kind="danger"
        texts={texts}
        locked={{
          reason: say("Zwei Geräte stehen noch hier.", "Two devices are still in here."),
          entries: [say("Stehlampe", "Floor lamp"), say("Thermostat", "Thermostat")],
        }}
      >
        {say("Raum löschen", "Delete room")}
      </ActionButton>
    </ButtonRow>
  );
}
