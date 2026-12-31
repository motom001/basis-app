import { Button, ButtonRow } from "@basis-app/ui";
import type { Say } from "../example.js";

export default function ButtonKinds({ say }: { readonly say: Say }) {
  return (
    <ButtonRow>
      <Button kind="primary">{say("Speichern", "Save")}</Button>
      <Button kind="create">{say("+ Raum", "+ Room")}</Button>
      <Button>{say("Abbrechen", "Cancel")}</Button>
      <Button kind="danger">{say("Raum löschen", "Delete room")}</Button>
      <Button kind="link">{say("Mehr dazu", "More about it")}</Button>
      <Button small>{say("Klein", "Small")}</Button>
      <Button disabled>{say("Nicht verfügbar", "Not available")}</Button>
    </ButtonRow>
  );
}
