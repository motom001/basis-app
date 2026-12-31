import { useState } from "react";
import { Field, Placeholders, usePlaceholders } from "@basis-app/ui";
import type { Say } from "../example.js";

export default function Template({ say }: { readonly say: Say }) {
  const [text, setText] = useState(say("Fenster offen in: ", "Window open in: "));
  const { field, insert, dropAt } = usePlaceholders();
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
        label={say("Platzhalter einsetzen:", "Insert a placeholder:")}
        onInsert={insert}
        dropAt={dropAt}
        groups={[
          {
            title: say("Raum", "Room"),
            items: [
              { key: say("raum", "room"), label: say("Name", "Name") },
              { key: say("temperatur", "temperature"), label: say("Temperatur", "Temperature") },
            ],
          },
          {
            title: say("Allgemein", "General"),
            items: [{ key: say("uhrzeit", "time"), label: say("Uhrzeit", "Time") }],
          },
        ]}
      />
    </div>
  );
}
