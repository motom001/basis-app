import { useState } from "react";
import {
  MENU_TEXTS_DE,
  MENU_TEXTS_EN,
  Menu,
  QUESTION_TEXTS_DE,
  QUESTION_TEXTS_EN,
  Questions,
  type MenuItem,
} from "@basis-app/ui";
import type { Say } from "../example.js";

export default function RoomMenu({ say }: { readonly say: Say }) {
  const [last, setLast] = useState("");
  const items: MenuItem[] = [
    {
      id: "rename",
      label: say("Umbenennen", "Rename"),
      icon: "pencil",
      run: () => setLast(say("Umbenennen gewählt", "Rename chosen")),
    },
    {
      id: "copy",
      label: say("Als Vorlage kopieren", "Copy as a template"),
      icon: "copy",
      run: () => setLast(say("Kopieren gewählt", "Copy chosen")),
    },
    {
      id: "archive",
      label: say("Archivieren", "Archive"),
      icon: "archive",
      locked: say("Zwei Geräte stehen noch hier.", "Two devices are still in here."),
    },
    {
      id: "remove",
      label: say("Löschen", "Delete"),
      icon: "trash-2",
      danger: {
        title: say("Raum löschen?", "Delete room?"),
        text: say("Die Geräte bleiben erhalten.", "The devices stay."),
        yes: say("Raum löschen", "Delete room"),
      },
      run: () => setLast(say("Raum gelöscht", "Room deleted")),
    },
  ];
  const texts = say(MENU_TEXTS_DE, MENU_TEXTS_EN);
  return (
    <div className="row">
      <Menu label={say("Raum", "Room")} items={items} align="start" texts={texts} />
      <Menu
        label={say("Mehr zum Raum", "More about the room")}
        iconOnly
        items={items}
        texts={texts}
      />
      <span role="status">{last}</span>
      <Questions texts={say(QUESTION_TEXTS_DE, QUESTION_TEXTS_EN)} />
    </div>
  );
}
