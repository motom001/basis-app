import { useState } from "react";
import { SAVE_BAR_TEXTS_DE, SAVE_BAR_TEXTS_EN, SaveBar, useDraft } from "@basis-app/ui";
import type { Say } from "../example.js";

export default function RoomName({ say }: { readonly say: Say }) {
  const [saved, setSaved] = useState(say("Küche", "Kitchen"));
  const [name, setName] = useState(saved);
  const draft = useDraft(saved, name, { reset: () => setName(saved), leaveGuard: false });
  return (
    <form
      onSubmit={(event) => {
        event.preventDefault();
        setSaved(name);
      }}
    >
      <label className="field">
        {say("Name des Raums", "Name of the room")}
        <input value={name} onChange={(event) => setName(event.target.value)} />
      </label>
      <SaveBar
        draft={draft}
        item={say("Raum", "room")}
        texts={say(SAVE_BAR_TEXTS_DE, SAVE_BAR_TEXTS_EN)}
        invalid={!name.trim()}
      />
    </form>
  );
}
