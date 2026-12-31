import { useState } from "react";
import { EntryList, ListEntry, Tag } from "@basis-app/ui";
import type { Say } from "../example.js";

export default function RoomList({ say }: { readonly say: Say }) {
  const [current, setCurrent] = useState("kitchen");
  const rooms = [
    { id: "kitchen", name: say("Küche", "Kitchen"), devices: 12 },
    { id: "hall", name: say("Flur", "Hallway"), devices: 3 },
    { id: "study", name: say("Arbeitszimmer", "Study"), devices: 7 },
  ];
  return (
    <EntryList label={say("Räume", "Rooms")}>
      {rooms.map((room) => (
        <ListEntry
          key={room.id}
          title={room.name}
          sub={`${String(room.devices)} ${say("Geräte", "devices")}`}
          tag={room.id === "hall" && <Tag tone="warn">{say("prüfen", "check")}</Tag>}
          current={room.id === current}
          onSelect={() => setCurrent(room.id)}
        />
      ))}
    </EntryList>
  );
}
