import { useState } from "react";
import { DATE_TEXTS_DE, DATE_TEXTS_EN, DateInput, Field } from "@basis-app/ui";
import type { Say } from "../example.js";

export default function Dates({ say }: { readonly say: Say }) {
  const [start, setStart] = useState("2027-03-10");
  const [until, setUntil] = useState("2028-04-30");
  const shared = { locale: say("de", "en-GB"), texts: say(DATE_TEXTS_DE, DATE_TEXTS_EN) };
  return (
    <div className="fields">
      <Field label={say("Einzug", "Moving in")}>
        <DateInput value={start} onChange={setStart} {...shared} />
      </Field>
      <Field
        label={say("Garantie bis", "Warranty until")}
        hint={say("Der Monat genügt.", "The month will do.")}
        error={until.length === 10 ? "" : say("So geht es: 04/2028", "Like this: 04/2028")}
      >
        <DateInput value={until} onChange={setUntil} precision="month" {...shared} />
      </Field>
    </div>
  );
}
