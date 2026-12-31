import { useState } from "react";
import { Icon, PICKER_TEXTS_DE, PICKER_TEXTS_EN, Picker } from "@basis-app/ui";
import type { Say } from "../example.js";

export default function StartPage({ say }: { readonly say: Say }) {
  const [view, setView] = useState("rooms");
  return (
    <Picker
      groups={[
        {
          title: say("Haus", "House"),
          items: [
            { id: "rooms", label: say("Räume", "Rooms"), icon: <Icon name="door-open" /> },
            { id: "ground", label: say("Erdgeschoss", "Ground floor"), depth: 1 },
            { id: "upper", label: say("Obergeschoss", "Upper floor"), depth: 1 },
          ],
        },
        {
          title: say("Listen", "Lists"),
          items: [
            { id: "tasks", label: say("Aufgaben", "Tasks"), icon: <Icon name="check" /> },
            { id: "archive", label: say("Archiv", "Archive"), icon: <Icon name="archive" /> },
          ],
        },
      ]}
      value={view}
      showValue
      onPick={(item) => setView(item.id)}
      texts={{ ...say(PICKER_TEXTS_DE, PICKER_TEXTS_EN), label: say("Startseite", "Start page") }}
    />
  );
}
