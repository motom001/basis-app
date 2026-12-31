import { useState } from "react";
import {
  Checks,
  Field,
  MULTI_PICKER_TEXTS_DE,
  MULTI_PICKER_TEXTS_EN,
  MultiPicker,
} from "@basis-app/ui";
import type { Say } from "../example.js";

export default function Rooms({ say }: { readonly say: Say }) {
  const [rooms, setRooms] = useState(["kitchen"]);
  const [days, setDays] = useState(["sat", "sun"]);
  return (
    <div className="fields">
      <Field label={say("Räume", "Rooms")}>
        <MultiPicker
          groups={[
            {
              title: say("Erdgeschoss", "Ground floor"),
              items: [
                { id: "kitchen", label: say("Küche", "Kitchen") },
                { id: "living", label: say("Wohnzimmer", "Living room") },
              ],
            },
            {
              title: say("Obergeschoss", "Upper floor"),
              items: [
                { id: "bath", label: say("Bad", "Bathroom") },
                { id: "bedroom", label: say("Schlafzimmer", "Bedroom") },
              ],
            },
          ]}
          value={rooms}
          onChange={setRooms}
          texts={say(MULTI_PICKER_TEXTS_DE, MULTI_PICKER_TEXTS_EN)}
        />
      </Field>
      <Checks
        label={say("Tage", "Days")}
        items={[
          { id: "fri", label: say("Freitag", "Friday") },
          { id: "sat", label: say("Samstag", "Saturday") },
          { id: "sun", label: say("Sonntag", "Sunday") },
        ]}
        value={days}
        onChange={setDays}
        texts={say(MULTI_PICKER_TEXTS_DE, MULTI_PICKER_TEXTS_EN)}
      />
    </div>
  );
}
