import { useState } from "react";
import {
  Button,
  DIALOG_TEXTS_DE,
  DIALOG_TEXTS_EN,
  Dialog,
  DialogStep,
  DialogSteps,
} from "@basis-app/ui";
import type { Say } from "../example.js";

export default function UpdateAll({ say }: { readonly say: Say }) {
  const [open, setOpen] = useState(false);
  const close = () => setOpen(false);
  return (
    <>
      <Button kind="primary" onClick={() => setOpen(true)}>
        {say("Alle aktualisieren (3)", "Update all (3)")}
      </Button>
      {open && (
        <Dialog
          title={say("3 Pakete aktualisieren", "Update 3 packages")}
          texts={say(DIALOG_TEXTS_DE, DIALOG_TEXTS_EN)}
          onClose={close}
          actions={
            <>
              <Button onClick={close}>{say("Abbrechen", "Cancel")}</Button>
              <Button kind="primary" onClick={close}>
                {say("Aktualisieren", "Update")}
              </Button>
            </>
          }
        >
          <DialogSteps>
            <DialogStep
              state="done"
              title={say("2 Pakete ohne Rückfrage", "2 packages without a question")}
            >
              {say("Nur neue Versionen, keine neuen Rechte.", "New versions only, no new rights.")}
            </DialogStep>
            <DialogStep
              state="ask"
              nr={1}
              title={say("Wetter braucht deine Zustimmung", "Weather needs your consent")}
            >
              {say(
                "Die neue Version liest auch den Standort.",
                "The new version also reads the location.",
              )}
            </DialogStep>
          </DialogSteps>
        </Dialog>
      )}
    </>
  );
}
