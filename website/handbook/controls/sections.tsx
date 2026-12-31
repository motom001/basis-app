import { Section, SectionJumps, useSections } from "@basis-app/ui";
import type { Say } from "../example.js";

const PARTS = ["basics", "devices", "access"] as const;

export default function RoomPage({ say }: { readonly say: Say }) {
  const state = useSections(PARTS, ["basics"]);
  const names = {
    basics: say("Grunddaten", "Basics"),
    devices: say("Geräte", "Devices"),
    access: say("Zugriff", "Access"),
  };
  return (
    <>
      <SectionJumps
        state={state}
        names={names}
        label={say("Abschnitte", "Sections")}
        texts={{
          collapseAll: say("Alle zuklappen", "Collapse all"),
          expandAll: say("Alle aufklappen", "Expand all"),
          problem: say("bitte prüfen", "please check"),
        }}
        marked={(key) => key === "devices"}
      />
      <Section id="basics" state={state} title={names.basics} summary={say("Küche", "Kitchen")}>
        <p>{say("Küche, Erdgeschoss, 14 m²", "Kitchen, ground floor, 14 m²")}</p>
      </Section>
      <Section
        id="devices"
        state={state}
        title={names.devices}
        summary={say("12 Geräte", "12 devices")}
        marked
        problem={say("Bitte prüfen", "Please check")}
      >
        <p>{say("Der Backofen antwortet nicht.", "The oven does not answer.")}</p>
      </Section>
      <Section id="access" state={state} title={names.access} summary={say("Alle", "Everyone")}>
        <p>{say("Alle im Haus sehen diesen Raum.", "Everyone in the house sees this room.")}</p>
      </Section>
    </>
  );
}
