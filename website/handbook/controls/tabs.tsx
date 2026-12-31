import { useState } from "react";
import { TabPanel, Tabs } from "@basis-app/ui";
import type { Say } from "../example.js";

export default function RoomTabs({ say }: { readonly say: Say }) {
  const [tab, setTab] = useState<"devices" | "history">("devices");
  return (
    <>
      <Tabs
        id="room"
        label={say("Bereiche des Raums", "Parts of the room")}
        value={tab}
        onChange={setTab}
        choices={[
          { value: "devices", label: say("Geräte", "Devices"), count: 12 },
          {
            value: "history",
            label: say("Verlauf", "History"),
            errors: 2,
            errorLabel: say("2 Fehler", "2 errors"),
          },
        ]}
      />
      <TabPanel id="room" value={tab}>
        {tab === "devices"
          ? say("Zwölf Geräte, alle verbunden.", "Twelve devices, all connected.")
          : say("Zwei Aufrufe sind fehlgeschlagen.", "Two calls failed.")}
      </TabPanel>
    </>
  );
}
