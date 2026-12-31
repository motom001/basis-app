import { useState } from "react";
import { Field, Segments, Tag } from "@basis-app/ui";
import type { Say } from "../example.js";

export default function View({ say }: { readonly say: Say }) {
  const [view, setView] = useState<"list" | "month" | "year">("month");
  const [who, setWho] = useState<"me" | "house" | "all">("house");
  return (
    <div className="fields">
      <Segments
        label={say("Ansicht", "View")}
        value={view}
        onChange={setView}
        choices={[
          { value: "list", label: say("Liste", "List") },
          { value: "month", label: say("Monat", "Month") },
          { value: "year", label: say("Jahr", "Year") },
        ]}
      />
      <Field label={say("Wer darf das sehen?", "Who may see this?")}>
        <Segments
          large
          stack
          value={who}
          onChange={setWho}
          choices={[
            { value: "me", label: say("Nur ich", "Only me") },
            {
              value: "house",
              label: say("Alle im Haus", "Everyone in the house"),
              extra: (
                <Tag small tone="good">
                  {say("Empfohlen", "Recommended")}
                </Tag>
              ),
            },
            { value: "all", label: say("Auch Gäste", "Guests too") },
          ]}
        />
      </Field>
    </div>
  );
}
