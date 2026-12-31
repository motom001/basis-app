import { useState } from "react";
import {
  Field,
  PERIOD_TEXTS_DE,
  PERIOD_TEXTS_EN,
  PercentInput,
  PeriodInput,
  readPercent,
  type Period,
} from "@basis-app/ui";
import type { Say } from "../example.js";

export default function Units({ say }: { readonly say: Say }) {
  const [every, setEvery] = useState<Period>({ count: "3", unit: "month" });
  const [humidity, setHumidity] = useState(say("52,5", "52.5"));
  return (
    <div className="fields">
      <Field label={say("Filter wechseln alle", "Change the filter every")}>
        <PeriodInput
          value={every}
          onChange={setEvery}
          texts={say(PERIOD_TEXTS_DE, PERIOD_TEXTS_EN)}
        />
      </Field>
      <Field
        label={say("Lüften ab einer Luftfeuchte von", "Air the room from a humidity of")}
        error={
          readPercent(humidity) === null ? say("Gib eine Zahl ein.", "Please enter a number.") : ""
        }
      >
        <PercentInput value={humidity} onChange={setHumidity} />
      </Field>
    </div>
  );
}
