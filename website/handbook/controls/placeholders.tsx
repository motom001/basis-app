import { useState } from "react";
import { Field, Placeholders, usePlaceholders } from "@basis-app/ui";
import type { Say } from "../example.js";

export default function Template({ say }: { readonly say: Say }) {
  const [text, setText] = useState(say("Fenster offen in: ", "Window open in: "));
  const { field, insert } = usePlaceholders();
  return (
    <div className="fields">
      <Field label={say("Nachricht", "Message")}>
        <textarea
          {...field("text", text, setText)}
          rows={3}
          value={text}
          onChange={(event) => setText(event.target.value)}
        />
      </Field>
      <Placeholders
        label={say("Klick zum Einsetzen:", "Click to insert:")}
        onInsert={insert}
        groups={[
          {
            title: say("Raum", "Room"),
            items: [
              { key: "room", label: say("Name", "Name") },
              { key: "temperature", label: say("Temperatur", "Temperature") },
            ],
          },
          {
            title: say("Allgemein", "General"),
            items: [{ key: "time", label: say("Uhrzeit", "Time") }],
          },
        ]}
      />
    </div>
  );
}
