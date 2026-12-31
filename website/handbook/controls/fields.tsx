import { useState } from "react";
import {
  CheckField,
  FIELD_TEXTS_DE,
  FIELD_TEXTS_EN,
  Field,
  FieldGroup,
  ReadOnlyField,
} from "@basis-app/ui";
import type { Say } from "../example.js";

export default function RoomFields({ say }: { readonly say: Say }) {
  const [name, setName] = useState("");
  return (
    <div className="fields">
      <Field
        label={say("Name des Raums", "Name of the room")}
        hint={say("So heißt er in allen Listen.", "This is what every list calls it.")}
        error={name.trim() ? "" : say("Gib dem Raum einen Namen.", "Give the room a name.")}
      >
        <input value={name} onChange={(event) => setName(event.target.value)} />
      </Field>
      <Field label={say("Etage", "Floor")} optional texts={say(FIELD_TEXTS_DE, FIELD_TEXTS_EN)}>
        <select defaultValue="0">
          <option value="0">{say("Erdgeschoss", "Ground floor")}</option>
          <option value="1">{say("Obergeschoss", "Upper floor")}</option>
        </select>
      </Field>
      <CheckField
        label={say("Auf der Startseite zeigen", "Show on the start page")}
        hint={say("Für alle, die den Raum sehen dürfen.", "For everyone who may see the room.")}
      >
        <input type="checkbox" defaultChecked />
      </CheckField>
      <FieldGroup label={say("Heizen", "Heating")}>
        <CheckField label={say("Tagsüber", "By day")}>
          <input type="checkbox" defaultChecked />
        </CheckField>
        <CheckField label={say("Nachts", "At night")}>
          <input type="checkbox" />
        </CheckField>
      </FieldGroup>
      <ReadOnlyField
        label={say("Fläche", "Area")}
        why={say("Aus dem Grundriss berechnet", "Worked out from the floor plan")}
      >
        {say("18,5 m²", "18.5 m²")}
      </ReadOnlyField>
    </div>
  );
}
