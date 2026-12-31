import { useState } from "react";
import {
  Button,
  SETUP_TEXTS_DE,
  SETUP_TEXTS_EN,
  StepActions,
  StepBar,
  useStepStart,
} from "@basis-app/ui";
import type { Say } from "../example.js";

export default function AddDevice({ say }: { readonly say: Say }) {
  const [at, setAt] = useState(0);
  const start = useStepStart<HTMLHeadingElement>(at);
  const names = [say("Gerät", "Device"), say("Raum", "Room"), say("Prüfen", "Check")];
  return (
    <>
      <StepBar
        current={String(at)}
        steps={names.map((label, index) => ({
          id: String(index),
          label,
          onOpen: index < at ? () => setAt(index) : undefined,
          locked: say("Erst die Schritte davor.", "The steps before it come first."),
        }))}
        texts={say(SETUP_TEXTS_DE, SETUP_TEXTS_EN)}
      />
      <h3 ref={start} tabIndex={-1}>
        {names[at]}
      </h3>
      <p>{say("Hier steht, was der Schritt fragt.", "What the step asks stands here.")}</p>
      <StepActions>
        {at > 0 && <Button onClick={() => setAt(at - 1)}>{say("Zurück", "Back")}</Button>}
        <Button kind="primary" onClick={() => setAt((at + 1) % names.length)}>
          {at < 2 ? say("Weiter", "Next") : say("Hinzufügen", "Add")}
        </Button>
      </StepActions>
    </>
  );
}
