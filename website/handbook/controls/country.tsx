import { useState } from "react";
import {
  COUNTRY_PICKER_TEXTS_DE,
  COUNTRY_PICKER_TEXTS_EN,
  CountryPicker,
  Field,
} from "@basis-app/ui";
import type { Say } from "../example.js";

export default function Country({ say }: { readonly say: Say }) {
  const [country, setCountry] = useState("AT");
  return (
    <div className="fields">
      <Field label={say("Land", "Country")}>
        <CountryPicker
          value={country}
          onChange={setCountry}
          locale={say("de", "en")}
          texts={say(COUNTRY_PICKER_TEXTS_DE, COUNTRY_PICKER_TEXTS_EN)}
        />
      </Field>
    </div>
  );
}
