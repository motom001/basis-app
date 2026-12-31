import { useState } from "react";
import { Field, PICKER_TEXTS_DE, PICKER_TEXTS_EN, Picker } from "@basis-app/ui";
import type { Say } from "../example.js";

export default function LampRoom({ say }: { readonly say: Say }) {
  const [room, setRoom] = useState("");
  return (
    <Field label={say("Raum der Lampe", "Room of the lamp")}>
      <Picker
        groups={[
          {
            title: say("Erdgeschoss", "Ground floor"),
            items: [
              { id: "kitchen", label: say("Küche", "Kitchen") },
              { id: "living", label: say("Wohnzimmer", "Living room") },
              { id: "hall", label: say("Flur", "Hall") },
            ],
          },
          {
            title: say("Obergeschoss", "Upper floor"),
            items: [
              { id: "bedroom", label: say("Schlafzimmer", "Bedroom") },
              { id: "bath", label: say("Bad", "Bathroom") },
            ],
          },
        ]}
        value={room}
        showValue
        onPick={(item) => setRoom(item.id)}
        texts={{
          ...say(PICKER_TEXTS_DE, PICKER_TEXTS_EN),
          search: say("Raum eingeben …", "Type a room …"),
        }}
      />
    </Field>
  );
}
